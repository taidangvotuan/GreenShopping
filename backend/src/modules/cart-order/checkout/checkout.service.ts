import { createHash } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { PaymentMethod, Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import {
  PAYMENT_WINDOW_MS,
  PaymentsService,
  clearPurchasedCartItems,
} from '../../payment-refund/payments/payments.service';
import { VNPAY_MAX_AMOUNT, VNPAY_MIN_AMOUNT } from '../../payment-refund/payments/vnpay-sandbox.adapter';
import { lockCustomer } from '../cart/cart.service';
import { CheckoutValidationService } from './checkout-validation.service';
import type { CheckoutDto, QuoteDto } from './dto/checkout.dto';

@Injectable()
export class CheckoutService {
  constructor(
    private readonly db: PrismaService,
    private readonly validation: CheckoutValidationService,
    private readonly payments: PaymentsService,
  ) {}

  private paymentMethods(total: number): PaymentMethod[] {
    const methods: PaymentMethod[] = [];
    if (this.payments.vnpayEnabled && total >= VNPAY_MIN_AMOUNT && total <= VNPAY_MAX_AMOUNT) {
      methods.push(PaymentMethod.VNPAY);
    }
    if (this.payments.mockEnabled) methods.push(PaymentMethod.MOCK);
    methods.push(PaymentMethod.COD);
    return methods;
  }

  async quote(userId: string, input: QuoteDto) {
    await this.payments.expirePending(userId);
    const quote = await this.validation.quote(userId, input);
    return { ...quote, paymentMethods: this.paymentMethods(quote.grandTotal) };
  }

  async place(userId: string, input: CheckoutDto) {
    const { requestId, address, paymentMethod } = input;
    // SECURITY (NV-01): không tạo giao dịch MOCK khi cổng mô phỏng bị tắt — đơn sẽ không thể thanh toán
    if (paymentMethod === PaymentMethod.MOCK && !this.payments.mockEnabled) {
      throw new ForbiddenException(
        'Thanh toán online mô phỏng đang tắt trong môi trường này. Vui lòng chọn thanh toán khi nhận hàng (COD).',
      );
    }
    await this.payments.expirePending(userId);
    const shippingSelections = input.shippingSelections
      ?.toSorted((left, right) => left.shopId.localeCompare(right.shopId))
      .map(({ shopId, method }) => [shopId, method]);
    const requestHash = createHash('sha256')
      .update(
        JSON.stringify([
          Object.values(addressInput(address)),
          paymentMethod,
          input.expectedTotal,
          input.buyNow?.productId,
          input.buyNow?.quantity,
          input.cartItemIds?.toSorted(),
          input.voucherCode?.toUpperCase(),
          input.points ?? 0,
          input.ecoShopIds?.toSorted() ?? [],
          // Keep the original request hash for earlier orders without an explicit selection.
          ...(shippingSelections?.length ? [shippingSelections] : []),
        ]),
      )
      .digest('hex');
    return this.db.$transaction(
      async (db) => {
        await lockCustomer(db, userId);
        const prior = await db.masterOrder.findUnique({
          where: { userId_requestId: { userId, requestId } },
        });
        if (prior) {
          if (prior.requestHash !== requestHash)
            throw new ConflictException('Yêu cầu đặt hàng đã được sử dụng.');
          return { id: prior.id };
        }

        const quote = await this.validation.quote(userId, input, db);
        if (quote.promotionError || quote.pointsError) {
          throw new BadRequestException(quote.promotionError ?? quote.pointsError);
        }
        if (input.expectedTotal !== quote.grandTotal) {
          throw new ConflictException('Tổng thanh toán đã thay đổi. Vui lòng kiểm tra lại đơn.');
        }
        const availableMethods = new Map(quote.shops.map((shop) => [shop.shopId, shop.shippingMethod]));
        if (input.shippingSelections?.some(({ shopId, method }) => availableMethods.get(shopId) !== method)) {
          throw new ConflictException('Hình thức giao hàng đã thay đổi. Vui lòng kiểm tra lại đơn.');
        }
        if (paymentMethod === PaymentMethod.VNPAY) {
          if (!this.payments.vnpayEnabled) {
            throw new ForbiddenException('VNPAY Sandbox chưa được bật trong môi trường này.');
          }
          if (quote.grandTotal < VNPAY_MIN_AMOUNT || quote.grandTotal > VNPAY_MAX_AMOUNT) {
            throw new BadRequestException(
              'VNPAY Sandbox chỉ áp dụng cho đơn từ 5.000 ₫ đến 1.000.000.000 ₫. Vui lòng chọn phương thức khác.',
            );
          }
        }
        const ecoShops = new Set(input.ecoShopIds);
        if ([...ecoShops].some((id) => !quote.shops.some((shop) => shop.shopId === id))) {
          throw new BadRequestException('Lựa chọn đóng gói không khớp với cửa hàng trong đơn.');
        }
        const items = quote.shops.flatMap((shop) => shop.items);
        const greenProductIds = new Set(
          quote.shops
            .filter((shop) => shop.shippingMethod === 'GREEN')
            .flatMap((shop) => shop.items.map((item) => item.productId)),
        );
        const cartIds = items.flatMap((item) => (item.cartItemId ? [item.cartItemId] : []));
        const heldInOrder = cartIds.length
          ? await db.orderItem.findFirst({
              where: {
                sourceCartItemId: { in: cartIds },
                subOrder: { masterOrder: { userId, status: 'AWAITING_PAYMENT' } },
              },
              select: { id: true },
            })
          : null;
        if (heldInOrder) {
          throw new ConflictException(
            'Mặt hàng đã có trong đơn chờ thanh toán. Vui lòng kiểm tra Đơn hàng của bạn.',
          );
        }

        // Giữ tồn kho và kiểm tra lại khối lượng dùng để xác định khả năng giao xanh trong cùng lần ghi.
        for (const item of items.toSorted((a, b) => a.productId.localeCompare(b.productId))) {
          const reserved = await db.product.updateMany({
            where: {
              id: item.productId,
              price: item.unitPrice,
              weightGrams: greenProductIds.has(item.productId) ? item.weightGrams : undefined,
              stock: { gte: item.quantity },
              status: 'ACTIVE',
              shop: { status: 'ACTIVE' },
            },
            data: { stock: { decrement: item.quantity } },
          });
          if (!reserved.count) {
            throw new ConflictException(
              `Giá, tồn kho hoặc thông tin vận chuyển của ${item.name} đã thay đổi.`,
            );
          }
        }
        if (quote.pointsUsed) {
          const debit = await db.greenPointAccount.updateMany({
            where: { userId, balance: { gte: BigInt(quote.pointsUsed) } },
            data: { balance: { decrement: BigInt(quote.pointsUsed) } },
          });
          if (!debit.count) throw new ConflictException('Số dư Điểm xanh đã thay đổi.');
        }

        const now = new Date();
        const isFree = quote.grandTotal === 0;
        const waiting = paymentMethod !== PaymentMethod.COD && !isFree;
        const status = waiting ? 'AWAITING_PAYMENT' : 'PROCESSING';
        const paymentStatus = isFree ? 'SUCCEEDED' : 'PENDING';
        const order = await db.masterOrder.create({
          data: {
            userId,
            requestId,
            requestHash,
            status,
            ...addressInput(address),
            subtotal: quote.subtotal,
            shippingFee: quote.shippingFee,
            voucherCode: quote.voucherCode,
            voucherDiscount: quote.voucherDiscount,
            pointsUsed: quote.pointsUsed,
            pointDiscount: quote.pointDiscount,
            grandTotal: quote.grandTotal,
            payment: {
              create: {
                method: paymentMethod,
                amount: quote.grandTotal,
                status: paymentStatus,
                expiresAt: waiting ? new Date(now.getTime() + PAYMENT_WINDOW_MS) : null,
                resolvedAt: isFree ? now : null,
                events: { create: { status: paymentStatus } },
              },
            },
            subOrders: {
              create: quote.shops.map((shop) => ({
                shopId: shop.shopId,
                shopName: shop.shopName,
                shippingMethod: shop.shippingMethod,
                subtotal: shop.subtotal,
                shippingFee: shop.shippingFee,
                voucherDiscount: shop.voucherDiscount,
                pointDiscount: shop.pointDiscount,
                grandTotal: shop.grandTotal,
                status,
                ecoPackaging: ecoShops.has(shop.shopId),
                history: { create: { status } },
                items: {
                  create: shop.items.map((item) => ({
                    productId: item.productId,
                    productName: item.name,
                    imageUrl: item.imageUrl,
                    unitPrice: item.unitPrice,
                    quantity: item.quantity,
                    sourceCartItemId: item.cartItemId,
                    sourceCartRevision: item.cartRevision,
                  })),
                },
              })),
            },
          },
          select: { id: true },
        });
        if (!waiting) await clearPurchasedCartItems(db, userId, order.id);
        return order;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
  }
}

function addressInput(address: CheckoutDto['address']) {
  return {
    recipientName: address.recipientName,
    phone: address.phone,
    province: address.province,
    ward: address.ward,
    addressLine: address.addressLine,
  };
}
