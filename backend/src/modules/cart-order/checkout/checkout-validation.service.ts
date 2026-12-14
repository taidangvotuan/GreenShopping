import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma, ShippingMethod } from '../../../generated/prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import {
  computeEarnedPoints,
  GreenPointRulesService,
  POINT_VALUE,
} from '../../green-coins/points/green-point-rules.service';
import {
  accountPromotions,
  evaluatePromotion,
  type PromotionEvaluation,
} from '../../promotion/promotions/promotions.service';
import {
  calculateCarbon,
  FALLBACK_PACKAGING,
} from '../../shipment-carbon/carbon/carbon-calculator.service';
import { publicGreenScore, validCertificationWhere } from '../../shop-product/products/public-product';
import { CartService, checkStock } from '../cart/cart.service';
import { PackagingService } from '../packaging/packaging.service';
import { MAX_POINTS, MAX_TOTAL, type QuoteDto } from './dto/checkout.dto';
import { splitDiscounts } from './order-split.service';

export { POINT_VALUE };
const GREEN_SHIPMENT_WEIGHT_LIMIT = 10_000;

export interface QuoteLine {
  cartItemId: string | null;
  cartRevision: number | null;
  productId: string;
  name: string;
  imageUrl: string | null;
  quantity: number;
  unitPrice: number;
  weightGrams: number | null;
}
type ShopGroup = {
  shopId: string;
  shopName: string;
  /** Tỉnh gửi hàng của shop (ước lượng quãng đường khi tính CO2e). */
  province: string | null;
  shippingMethod: ShippingMethod;
  shippingFee: number;
  subtotal: number;
  shipmentWeightGrams: number | null;
  items: QuoteLine[];
};

function greenShippingUnavailableReason(weightGrams: number | null) {
  if (weightGrams === null) return 'UNKNOWN_WEIGHT';
  return weightGrams > GREEN_SHIPMENT_WEIGHT_LIMIT ? 'OVER_WEIGHT_LIMIT' : null;
}

/** UC-18: cùng quy tắc công bố điểm với trang sản phẩm. Không lấy điểm của dòng giỏ chưa chọn. */
export async function maxPublicGreenScore(db: Prisma.TransactionClient, productIds: string[], now: Date) {
  const products = await db.product.findMany({
    where: { id: { in: productIds } },
    select: {
      greenScore: true,
      greenEvaluationStatus: true,
      _count: { select: { certifications: { where: validCertificationWhere(now) } } },
    },
  });
  let highest: number | null = null;
  for (const product of products) {
    const score = publicGreenScore(product.greenScore, product.greenEvaluationStatus, product._count.certifications);
    if (score !== null && (highest === null || score > highest)) highest = score;
  }
  return highest;
}

@Injectable()
export class CheckoutValidationService {
  constructor(
    private readonly db: PrismaService,
    private readonly cart: CartService,
    private readonly packaging: PackagingService,
    private readonly pointRules: GreenPointRulesService,
  ) {}

  /** destinationProvince: tỉnh nhận hàng để ước lượng quãng đường CO2e (mặc định lấy input.province của báo giá). */
  async quote(
    userId: string,
    input: QuoteDto,
    db: Prisma.TransactionClient = this.db,
    destinationProvince = input.province,
  ) {
    if (input.buyNow && input.cartItemIds) {
      throw new BadRequestException('Chọn mua ngay hoặc thanh toán từ giỏ hàng.');
    }

    const rows = input.buyNow
      ? [
          {
            id: null,
            revision: null,
            quantity: input.buyNow.quantity,
            product: await this.cart.product(input.buyNow.productId, db),
          },
        ]
      : await this.cart.list(userId, db, input.cartItemIds);
    if (input.cartItemIds && rows.length !== input.cartItemIds.length) {
      throw new BadRequestException('Giỏ hàng đã thay đổi. Vui lòng chọn lại sản phẩm.');
    }
    if (!rows.length) throw new BadRequestException('Vui lòng chọn sản phẩm để thanh toán.');

    const shippingSelections = new Map(
      input.shippingSelections?.map(({ shopId, method }) => [shopId, method]),
    );
    const groups = new Map<string, ShopGroup>();
    for (const row of rows) {
      const product = row.product;
      checkStock(product, row.quantity);
      const shop = product.shop;
      let group = groups.get(shop.id);
      if (!group) {
        group = {
          shopId: shop.id,
          shopName: shop.name,
          province: shop.province,
          shippingMethod: shippingSelections.get(shop.id) ?? ShippingMethod.STANDARD,
          subtotal: 0,
          shippingFee: Number(shop.shippingFee),
          shipmentWeightGrams: 0,
          items: [],
        };
        groups.set(shop.id, group);
      }
      const unitPrice = Number(product.price);
      group.subtotal += unitPrice * row.quantity;
      group.shipmentWeightGrams =
        group.shipmentWeightGrams !== null && product.weightGrams !== null
          ? group.shipmentWeightGrams + product.weightGrams * row.quantity
          : null;
      group.items.push({
        cartItemId: row.id,
        cartRevision: row.revision,
        productId: product.id,
        name: product.name,
        // Ảnh chính (product_image sort_order nhỏ nhất) được chụp lại vào order_item.image_url
        imageUrl: product.images[0]?.imageUrl ?? null,
        quantity: row.quantity,
        unitPrice,
        weightGrams: product.weightGrams,
      });
    }

    for (const shopId of shippingSelections.keys()) {
      if (!groups.has(shopId)) {
        throw new BadRequestException('Lựa chọn giao hàng không khớp với cửa hàng trong đơn.');
      }
    }
    const packagingSelections = new Map(
      input.packagingSelections?.map(({ shopId, packagingOptionId }) => [shopId, packagingOptionId]),
    );
    for (const shopId of packagingSelections.keys()) {
      if (!groups.has(shopId)) {
        throw new BadRequestException('Lựa chọn bao bì không khớp với cửa hàng trong đơn.');
      }
    }
    const packaging = await this.packaging.resolve(packagingSelections, db);
    const pointRule = await this.pointRules.active(db);

    const shops = [...groups.values()];
    const subtotal = shops.reduce((sum, shop) => sum + shop.subtotal, 0);
    const shippingFee = shops.reduce((sum, shop) => sum + shop.shippingFee, 0);
    if (!Number.isSafeInteger(subtotal + shippingFee) || subtotal + shippingFee > MAX_TOTAL) {
      throw new BadRequestException('Giá trị đơn hàng vượt giới hạn.');
    }

    const code = input.voucherCode?.toUpperCase();
    const now = new Date();
    // Trả điểm ngay cả khi chưa chọn mã để bộ chọn voucher kiểm tra đúng các dòng đang báo giá.
    const [maxGreenScore, offers] = await Promise.all([
      maxPublicGreenScore(db, rows.map((row) => row.product.id), now),
      code ? accountPromotions(db, userId, code) : [],
    ]);
    const [offer] = offers;
    const promo: PromotionEvaluation = code
      ? evaluatePromotion(offer, subtotal, now, maxGreenScore)
      : { code: null, discount: 0, error: null, minSubtotal: null, shortfall: 0 };
    const account = await db.greenPointAccount.findUnique({
      where: { userId },
      select: { balance: true },
    });
    const balance = account?.balance ?? 0n;
    const pointLimit = Math.min(
      Number(balance),
      MAX_POINTS,
      Math.floor((subtotal - promo.discount) / POINT_VALUE),
    );

    const requestedPoints = input.points ?? 0;
    const pointsError =
      requestedPoints > pointLimit
        ? requestedPoints > balance
          ? 'Số dư Điểm xanh không đủ.'
          : `Tối đa ${pointLimit.toLocaleString('vi-VN')} Điểm xanh cho đơn này sau khi áp voucher.`
        : null;
    const pointsUsed = pointsError ? 0 : requestedPoints;
    const pointDiscount = pointsUsed * POINT_VALUE;
    const pricedShops = splitDiscounts(shops, subtotal, promo.discount, pointDiscount);

    const baselinePackaging = packaging.fallback ?? FALLBACK_PACKAGING;
    const quotedShops = pricedShops.map((shop) => {
      const unavailableReason = greenShippingUnavailableReason(shop.shipmentWeightGrams);
      const methods = unavailableReason ? [ShippingMethod.STANDARD] : Object.values(ShippingMethod);
      const shippingMethod = unavailableReason ? ShippingMethod.STANDARD : shop.shippingMethod;
      const chosenPackaging = packaging.byShop(shop.shopId);
      // Carbon Footprint: E = W/1000 · D · EF_mode + EF_pack, so với giao STANDARD + bao bì mặc định.
      const carbon = calculateCarbon({
        items: shop.items,
        shippingMethod,
        packaging: chosenPackaging ?? FALLBACK_PACKAGING,
        baselinePackaging,
        originProvince: shop.province,
        destinationProvince,
      });
      // UC-08: điểm dự kiến nhận khi đơn con giao thành công (theo quy tắc đang áp dụng).
      const estimatedPoints = computeEarnedPoints(pointRule, {
        subtotal: shop.subtotal,
        voucherDiscount: shop.voucherDiscount,
        pointDiscount: shop.pointDiscount,
        shippingMethod,
        ecoPackaging: chosenPackaging?.isEco ?? false,
      }).points;
      return {
        ...shop,
        shippingMethod,
        greenShippingUnavailableReason: unavailableReason,
        shippingOptions: methods.map((method) => ({ method, shippingFee: shop.shippingFee })),
        packagingOptionId: chosenPackaging?.id ?? null,
        ecoPackaging: chosenPackaging?.isEco ?? false,
        carbon,
        estimatedPoints,
      };
    });

    return {
      shops: quotedShops,
      carbon: {
        totalGrams: quotedShops.reduce((sum, shop) => sum + shop.carbon.totalGrams, 0),
        baselineGrams: quotedShops.reduce((sum, shop) => sum + shop.carbon.baselineGrams, 0),
        savedGrams: quotedShops.reduce((sum, shop) => sum + shop.carbon.savedGrams, 0),
        factorVersion: quotedShops[0]?.carbon.factorVersion ?? null,
      },
      estimatedPoints: quotedShops.reduce((sum, shop) => sum + shop.estimatedPoints, 0),
      subtotal,
      shippingFee,
      maxGreenScore,
      voucherCode: promo.code,
      promotionId: promo.code ? offer.promotion.id : null,
      promotionMinGreenScore: offer?.promotion.minGreenScore?.toNumber() ?? null,
      voucherDiscount: promo.discount,
      promotionError: promo.error,
      promotionMinSubtotal: promo.minSubtotal,
      promotionShortfall: promo.shortfall,
      pointsError,
      pointsUsed,
      pointDiscount,
      pointBalance: balance.toString(),
      pointValue: POINT_VALUE,
      pointLimit,
      grandTotal: subtotal + shippingFee - promo.discount - pointDiscount,
    };
  }
}
