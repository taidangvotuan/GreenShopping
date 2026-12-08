/**
 * Kịch bản demo (kế hoạch nước rút, mục 3.2) — chỉ chạy khi SEED_DEMO=true, sau seedCatalog/seedGreenCriteria.
 * IDEMPOTENT: mọi bản ghi có khóa cố định (mã bao bì, id sản phẩm, requestId của đơn lịch sử, idempotency_key).
 *
 * - Dữ liệu tham chiếu: 3 loại bao bì, quy tắc Green Coins v1 (migration đã có — seed chỉ bổ sung nếu thiếu).
 * - Shop A (Mộc Living): chứng nhận đủ, "Bình giữ nhiệt" Green Score 86 (seedGreenScoreExample).
 * - Shop B (EcoLife): một chứng nhận còn 3 ngày hết hạn → minh họa scheduler hết hạn / cảnh báo người bán.
 * - Shop C (GreenHome): sản phẩm tự nhận "phân hủy sinh học 100%" nhưng thiếu minh chứng tiêu chí bắt buộc
 *   → GreenEvaluation INCOMPLETE, không công bố điểm.
 * - Lịch sử: ~36 đơn trong 14 ngày gần nhất của customer@ (trộn giao STANDARD/GREEN, 3 loại bao bì) để trang báo cáo
 *   có biểu đồ CO2e theo ngày. Đây là DỮ LIỆU NỀN cho biểu đồ; các luồng P0 (đặt hàng, giao, cộng điểm) vẫn phải
 *   bấm trực tiếp khi demo, không seed sẵn.
 * - Số dư customer@: bút toán ADJUST đầu kỳ + EARN của đơn lịch sử, tổng = 1.240 điểm (sổ cái khớp số dư).
 */
import { createHash } from 'node:crypto';
import type { PrismaClient, ShippingMethod, SubOrderStatus } from '../src/generated/prisma/client';
import { lockProduct } from '../src/modules/shop-product/green-evaluation/green-evaluation.service';
import { computeGreenScore } from '../src/modules/shop-product/green-evaluation/green-score';
import {
  computeEarnedPoints,
  DEFAULT_POINT_RULE,
  describeEarn,
} from '../src/modules/green-coins/points/green-point-rules.service';
import { splitDiscounts } from '../src/modules/cart-order/checkout/order-split.service';
import { calculateCarbon } from '../src/modules/shipment-carbon/carbon/carbon-calculator.service';

const DAY_MS = 86_400_000;
const HISTORY_CUSTOMER = 'customer@greenshopping.vn';
const HISTORY_ORDERS = 36;
const TARGET_BALANCE = 1_240;
/** Mỗi đơn lịch sử thứ 6 (index % 6 === 3) dùng điểm khi thanh toán → sổ cái có cả bút toán SPEND. */
const HISTORY_POINTS_USED = 120;
const POINT_VALUE = 100;

/** Khớp dòng INSERT trong migration 20261209090000 (id cố định). */
const PACKAGING_OPTIONS = [
  {
    id: '58747e91-2bc8-4469-9c54-3d6311cfcb36',
    code: 'STANDARD_BOX',
    name: 'Hộp carton mới, chèn nilon/xốp',
    description: 'Đóng gói thông thường: hộp carton mới kèm túi nilon hoặc xốp chống sốc.',
    emissionGrams: 170,
    isEco: false,
    isDefault: true,
    sortOrder: 1,
  },
  {
    id: '9e27108b-6db1-45be-9556-6459b22a8abf',
    code: 'RECYCLED_PAPER',
    name: 'Hộp giấy tái chế, chèn giấy vụn',
    description: 'Không dùng nhựa: hộp carton tái chế, chèn bằng giấy vụn.',
    emissionGrams: 70,
    isEco: true,
    isDefault: false,
    sortOrder: 2,
  },
  {
    id: '6d96bbe4-f3d6-42fa-bbe4-8e07b68997e0',
    code: 'REUSABLE_BAG',
    name: 'Túi giao hàng tái sử dụng',
    description: 'Túi bền dùng nhiều lần; phát thải chế tạo chia đều cho khoảng 20 lượt giao.',
    emissionGrams: 25,
    isEco: true,
    isDefault: false,
    sortOrder: 3,
  },
] as const;

/** Shop B: chứng nhận ORGANIC của "Xà phòng thiên nhiên dầu dừa 100g" (products.json). */
const EXPIRING = { productId: 'd630a25a', seededExpiresAt: '2028-02-29' };

/** Shop C: sản phẩm tự nhận "phân hủy sinh học 100%" nhưng hồ sơ thiếu tiêu chí bắt buộc. */
const INCOMPLETE_PRODUCT = {
  id: '9c41d6b2-7f0e-4c35-8a6d-2b3e4f5a6c7d',
  shopSlug: 'greenhome',
  categorySlug: 'do-gia-dung',
  name: 'Túi đựng rác phân hủy sinh học 100% (cuộn 50 túi)',
  description:
    'Người bán quảng cáo "phân hủy sinh học 100% trong 180 ngày". Hồ sơ mới có minh chứng bao bì; chưa có minh chứng ' +
    'nguyên liệu (tiêu chí bắt buộc) nên Green Score chưa được công bố.',
  price: 45_000,
  stock: 80,
  weightGrams: 300,
  imageFrom: 'a88c9a96', // dùng lại ảnh "Túi rác sinh học phân hủy (3 cuộn)"
};

const DESTINATIONS = [
  { province: 'TP Hồ Chí Minh', ward: 'Phường Bến Thành', addressLine: '01 Lê Lợi', weight: 6 },
  { province: 'Hà Nội', ward: 'Phường Hoàn Kiếm', addressLine: '12 Tràng Tiền', weight: 3 },
  { province: 'Đà Nẵng', ward: 'Phường Hải Châu', addressLine: '25 Bạch Đằng', weight: 2 },
];

/** PRNG xác định (mulberry32) → chạy seed nhiều lần cho cùng kế hoạch đơn lịch sử. */
function random(seed: number) {
  let state = seed;
  return () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

function pick<T>(next: () => number, items: readonly T[]): T {
  return items[Math.floor(next() * items.length)];
}

function weighted<T extends { weight: number }>(next: () => number, items: readonly T[]): T {
  const total = items.reduce((sum, item) => sum + item.weight, 0);
  let roll = next() * total;
  for (const item of items) {
    roll -= item.weight;
    if (roll < 0) return item;
  }
  return items[items.length - 1];
}

/** UUID dạng v4 suy ra từ chuỗi (requestId của đơn lịch sử phải là UUID và cố định giữa các lần seed). */
function stableUuid(label: string) {
  const hex = createHash('sha256').update(label).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

const dateOnly = (value: Date) => new Date(`${value.toISOString().slice(0, 10)}T00:00:00.000Z`);

export async function seedDemoScenario(prisma: PrismaClient) {
  await seedReferenceData(prisma);
  await seedExpiringCertificate(prisma);
  await seedIncompleteProduct(prisma);
  await seedOrderHistory(prisma);
}

async function seedReferenceData(prisma: PrismaClient) {
  for (const { id, code, ...option } of PACKAGING_OPTIONS) {
    await prisma.packagingOption.upsert({ where: { code }, create: { id, code, ...option }, update: {} });
  }
  if (!(await prisma.greenPointRule.count())) {
    await prisma.greenPointRule.create({
      data: { version: 1, ...DEFAULT_POINT_RULE, isActive: true, effectiveFrom: new Date() },
    });
  }
  console.log(`✔ ${PACKAGING_OPTIONS.length} loại bao bì, quy tắc Green Coins đang áp dụng`);
}

/** Shop B: chứng nhận còn 3 ngày — chỉ đổi khi vẫn là giá trị gốc của seed (không ghi đè hồ sơ đã sửa/duyệt lại). */
async function seedExpiringCertificate(prisma: PrismaClient) {
  const product = await prisma.product.findFirst({
    where: { id: { startsWith: EXPIRING.productId } },
    select: { id: true, name: true },
  });
  if (!product) return;
  const target = dateOnly(new Date(Date.now() + 3 * DAY_MS));
  const updated = await prisma.productCertification.updateMany({
    where: {
      productId: product.id,
      currentVersion: true,
      verificationStatus: 'APPROVED',
      expiresAt: new Date(`${EXPIRING.seededExpiresAt}T00:00:00.000Z`),
    },
    data: { expiresAt: target },
  });
  if (updated.count) {
    console.log(`✔ Shop B: chứng nhận của "${product.name}" hết hạn ${target.toISOString().slice(0, 10)} (còn 3 ngày)`);
  }
}

/** Shop C: sản phẩm INCOMPLETE — chỉ có minh chứng bao bì, thiếu RECYCLED_MATERIAL (bắt buộc). */
async function seedIncompleteProduct(prisma: PrismaClient) {
  const exists = await prisma.product.findUnique({ where: { id: INCOMPLETE_PRODUCT.id }, select: { id: true } });
  if (exists) return;
  const shop = await prisma.shop.findUnique({ where: { slug: INCOMPLETE_PRODUCT.shopSlug }, select: { id: true } });
  const category = await prisma.category.findUnique({
    where: { slug: INCOMPLETE_PRODUCT.categorySlug },
    select: { id: true },
  });
  const image = await prisma.productImage.findFirst({
    where: { productId: { startsWith: INCOMPLETE_PRODUCT.imageFrom } },
    orderBy: { sortOrder: 'asc' },
    select: { imageUrl: true },
  });
  const criteria = await prisma.greenCriterion.findMany({ where: { isActive: true } });
  const packagingCriterion = criteria.find((criterion) => criterion.code === 'ECO_PACKAGING');
  if (!shop || !category || !packagingCriterion) return;

  const now = new Date();
  const validFrom = dateOnly(now);
  const validTo = dateOnly(new Date(now.getTime() + 365 * DAY_MS));
  await prisma.$transaction(async (tx) => {
    await tx.product.create({
      data: {
        id: INCOMPLETE_PRODUCT.id,
        shopId: shop.id,
        categoryId: category.id,
        name: INCOMPLETE_PRODUCT.name,
        description: INCOMPLETE_PRODUCT.description,
        price: INCOMPLETE_PRODUCT.price,
        stock: INCOMPLETE_PRODUCT.stock,
        weightGrams: INCOMPLETE_PRODUCT.weightGrams,
        status: 'ACTIVE',
        images: image ? { create: { imageUrl: image.imageUrl, sortOrder: 0 } } : undefined,
      },
    });
    await lockProduct(tx, INCOMPLETE_PRODUCT.id);
    const evidence = await tx.productGreenEvidence.create({
      data: {
        productId: INCOMPLETE_PRODUCT.id,
        criterionId: packagingCriterion.id,
        documentUrl: 'https://example.com/demo/green-score/greenhome-packaging',
        source: 'Dữ liệu minh họa',
        description: 'Ảnh chụp bao bì giấy kraft của sản phẩm.',
        verificationStatus: 'APPROVED',
        verifiedScore: 80,
        validFrom,
        validTo,
        reviewedAt: now,
      },
    });
    const result = computeGreenScore(
      criteria.map((criterion) => ({ ...criterion, weight: Number(criterion.weight) })),
      [
        {
          id: evidence.id,
          criterionCode: 'ECO_PACKAGING',
          status: 'APPROVED',
          verifiedScore: 80,
          validFrom,
          validTo,
        },
      ],
      now,
    );
    await tx.greenEvaluation.create({
      data: {
        productId: INCOMPLETE_PRODUCT.id,
        version: 1,
        score: result.score,
        status: result.status,
        explanation: `Dữ liệu minh họa. ${result.explanation}`,
        details: {
          create: result.details.map((detail) => ({
            criterionId: detail.criterionId,
            score: detail.score,
            weightSnapshot: detail.weight,
            result: detail.result,
            evidenceId: detail.evidenceId,
            explanation: detail.explanation,
          })),
        },
      },
    });
    await tx.product.update({
      where: { id: INCOMPLETE_PRODUCT.id },
      data: { greenScore: result.score, greenEvaluationStatus: result.status },
    });
  });
  console.log(`✔ Shop C: "${INCOMPLETE_PRODUCT.name}" — hồ sơ xanh INCOMPLETE, không công bố điểm`);
}

interface PlannedSubOrder {
  subtotal: number;
  pointDiscount: number;
  shopId: string;
  shopName: string;
  shopProvince: string | null;
  shippingFee: number;
  shippingMethod: ShippingMethod;
  packaging: (typeof PACKAGING_OPTIONS)[number];
  status: SubOrderStatus;
  items: { productId: string; name: string; imageUrl: string | null; unitPrice: number; quantity: number; weightGrams: number | null }[];
}

interface PlannedOrder {
  requestId: string;
  createdAt: Date;
  pointsUsed: number;
  destination: (typeof DESTINATIONS)[number];
  subOrders: PlannedSubOrder[];
}

async function seedOrderHistory(prisma: PrismaClient) {
  const customer = await prisma.user.findUnique({
    where: { email: HISTORY_CUSTOMER },
    select: { id: true, fullName: true, phone: true, greenPointAccount: { select: { id: true } } },
  });
  if (!customer?.greenPointAccount) return;
  const plans = Array.from({ length: HISTORY_ORDERS }, (_, index) => stableUuid(`demo-history-order-${index}`));
  const existing = await prisma.masterOrder.count({ where: { userId: customer.id, requestId: { in: plans } } });
  if (existing) {
    console.log('• Lịch sử đơn demo đã tồn tại, giữ nguyên');
    return;
  }

  const shops = await prisma.shop.findMany({
    where: { status: 'ACTIVE', products: { some: { status: 'ACTIVE', weightGrams: { not: null } } } },
    orderBy: { slug: 'asc' },
    select: {
      id: true,
      name: true,
      province: true,
      shippingFee: true,
      products: {
        where: { status: 'ACTIVE', weightGrams: { not: null } },
        orderBy: { id: 'asc' },
        select: {
          id: true,
          name: true,
          price: true,
          weightGrams: true,
          images: { orderBy: { sortOrder: 'asc' }, take: 1, select: { imageUrl: true } },
        },
      },
    },
  });
  if (shops.length < 2) return;

  const next = random(20261209);
  const now = Date.now();
  const orders: PlannedOrder[] = plans.map((requestId, index) => {
    const dayOffset = 13 - Math.floor((index * 14) / HISTORY_ORDERS);
    const createdAt = new Date(now - dayOffset * DAY_MS - Math.floor(next() * 10) * 3_600_000 - 60_000);
    const shopCount = next() < 0.45 ? 2 : 1;
    const chosen = [...shops].sort(() => next() - 0.5).slice(0, shopCount);
    const destination = weighted(next, DESTINATIONS);
    const planned: PlannedOrder = {
      requestId,
      createdAt,
      destination,
      pointsUsed: index % 6 === 3 ? HISTORY_POINTS_USED : 0,
      subOrders: chosen.map((shop) => {
        const lines = [...shop.products].sort(() => next() - 0.5).slice(0, next() < 0.6 ? 1 : 2);
        const items = lines.map((product) => ({
          productId: product.id,
          name: product.name,
          imageUrl: product.images[0]?.imageUrl ?? null,
          unitPrice: Number(product.price),
          quantity: next() < 0.75 ? 1 : 2,
          weightGrams: product.weightGrams,
        }));
        const weight = items.reduce((sum, item) => sum + (item.weightGrams ?? 0) * item.quantity, 0);
        // Đơn 2 ngày gần nhất còn đang xử lý/vận chuyển; các ngày trước đã giao xong.
        const status: SubOrderStatus =
          dayOffset >= 2 ? 'DELIVERED' : pick(next, ['PROCESSING', 'IN_TRANSIT', 'DELIVERED'] as const);
        return {
          subtotal: items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0),
          pointDiscount: 0,
          shopId: shop.id,
          shopName: shop.name,
          shopProvince: shop.province,
          shippingFee: Number(shop.shippingFee),
          shippingMethod: weight <= 10_000 && next() < 0.55 ? 'GREEN' : 'STANDARD',
          packaging: next() < 0.5 ? PACKAGING_OPTIONS[0] : next() < 0.6 ? PACKAGING_OPTIONS[1] : PACKAGING_OPTIONS[2],
          status,
          items,
        };
      }),
    };
    // Chia phần điểm đã dùng cho từng đơn con đúng như checkout (order-split.service).
    if (planned.pointsUsed) {
      const subtotal = planned.subOrders.reduce((sum, subOrder) => sum + subOrder.subtotal, 0);
      const split = splitDiscounts(
        planned.subOrders.map((subOrder) => ({
          shopId: subOrder.shopId,
          shopName: subOrder.shopName,
          subtotal: subOrder.subtotal,
          shippingFee: subOrder.shippingFee,
        })),
        subtotal,
        0,
        planned.pointsUsed * POINT_VALUE,
      );
      planned.subOrders.forEach((subOrder, position) => {
        subOrder.pointDiscount = split[position].pointDiscount;
      });
    }
    return planned;
  });

  const rule =
    (await prisma.greenPointRule.findFirst({ where: { isActive: true }, orderBy: { version: 'desc' } })) ?? null;
  const ruleValues = rule ?? DEFAULT_POINT_RULE;
  const earnOf = (subOrder: PlannedSubOrder) =>
    subOrder.status === 'DELIVERED'
      ? computeEarnedPoints(ruleValues, {
          subtotal: subOrder.subtotal,
          voucherDiscount: 0,
          pointDiscount: subOrder.pointDiscount,
          shippingMethod: subOrder.shippingMethod,
          ecoPackaging: subOrder.packaging.isEco,
        })
      : null;
  const plannedEarn = orders
    .flatMap((order) => order.subOrders)
    .reduce((sum, subOrder) => sum + (earnOf(subOrder)?.points ?? 0), 0);
  const plannedSpend = orders.reduce((sum, order) => sum + order.pointsUsed, 0);

  // Số dư đầu kỳ: chỉ với tài khoản mới (chưa có bút toán) → đầu kỳ + tích lũy − đã dùng = 1.240 điểm.
  const accountId = customer.greenPointAccount.id;
  if (!(await prisma.greenPointTransaction.count({ where: { accountId } }))) {
    const opening = Math.max(0, TARGET_BALANCE - plannedEarn + plannedSpend);
    await prisma.$transaction(async (tx) => {
      await tx.greenPointAccount.update({ where: { id: accountId }, data: { balance: BigInt(opening) } });
      if (opening > 0) {
        await tx.greenPointTransaction.create({
          data: {
            accountId,
            type: 'ADJUST',
            points: opening,
            balanceAfter: BigInt(opening),
            idempotencyKey: `opening:${accountId}`,
            note: 'Số dư đầu kỳ (dữ liệu demo)',
            createdAt: new Date(now - 30 * DAY_MS),
          },
        });
      }
    });
  }

  let created = 0;
  for (const order of orders) {
    await prisma.$transaction(async (tx) => {
      const subtotals = order.subOrders.map((subOrder) => subOrder.subtotal);
      const subtotal = subtotals.reduce((sum, value) => sum + value, 0);
      const shippingFee = order.subOrders.reduce((sum, subOrder) => sum + subOrder.shippingFee, 0);
      const pointDiscount = order.pointsUsed * POINT_VALUE;
      const grandTotal = subtotal + shippingFee - pointDiscount;
      const statuses = order.subOrders.map((subOrder) => subOrder.status);
      const orderStatus = statuses.every((status) => status === 'DELIVERED')
        ? 'COMPLETED'
        : statuses.some((status) => status !== 'PROCESSING')
          ? 'SHIPPING'
          : 'PROCESSING';
      const paidAt = new Date(order.createdAt.getTime() + 60_000);
      const master = await tx.masterOrder.create({
        data: {
          userId: customer.id,
          requestId: order.requestId,
          requestHash: createHash('sha256').update(order.requestId).digest('hex'),
          status: orderStatus,
          recipientName: customer.fullName,
          phone: customer.phone ?? '0900000004',
          province: order.destination.province,
          ward: order.destination.ward,
          addressLine: order.destination.addressLine,
          subtotal,
          shippingFee,
          voucherDiscount: 0,
          pointsUsed: order.pointsUsed,
          pointDiscount,
          grandTotal,
          createdAt: order.createdAt,
          payment: {
            create: {
              method: 'MOCK',
              status: 'SUCCEEDED',
              amount: grandTotal,
              createdAt: order.createdAt,
              resolvedAt: paidAt,
              events: {
                create: [
                  { status: 'PENDING', createdAt: order.createdAt },
                  { status: 'SUCCEEDED', createdAt: paidAt },
                ],
              },
            },
          },
        },
        select: { id: true },
      });
      if (order.pointsUsed) {
        const account = await tx.greenPointAccount.update({
          where: { id: accountId },
          data: { balance: { decrement: BigInt(order.pointsUsed) } },
          select: { balance: true },
        });
        await tx.greenPointTransaction.create({
          data: {
            accountId,
            type: 'SPEND',
            points: -order.pointsUsed,
            balanceAfter: account.balance,
            idempotencyKey: `spend:${master.id}`,
            masterOrderId: master.id,
            note: `Dùng điểm thanh toán đơn hàng (-${pointDiscount.toLocaleString('vi-VN')} ₫)`,
            createdAt: order.createdAt,
          },
        });
      }

      for (const [index, subOrder] of order.subOrders.entries()) {
        const steps: SubOrderStatus[] =
          subOrder.status === 'DELIVERED'
            ? ['PROCESSING', 'READY', 'IN_TRANSIT', 'OUT_FOR_DELIVERY', 'DELIVERED']
            : subOrder.status === 'IN_TRANSIT'
              ? ['PROCESSING', 'READY', 'IN_TRANSIT']
              : ['PROCESSING'];
        const at = (step: number) => new Date(paidAt.getTime() + step * 5 * 3_600_000);
        const carbon = calculateCarbon({
          items: subOrder.items,
          shippingMethod: subOrder.shippingMethod,
          packaging: subOrder.packaging,
          baselinePackaging: PACKAGING_OPTIONS[0],
          originProvince: subOrder.shopProvince,
          destinationProvince: order.destination.province,
        });
        const row = await tx.subOrder.create({
          data: {
            masterOrderId: master.id,
            shopId: subOrder.shopId,
            shopName: subOrder.shopName,
            status: subOrder.status,
            shippingMethod: subOrder.shippingMethod,
            ecoPackaging: subOrder.packaging.isEco,
            packagingOptionId: subOrder.packaging.id,
            subtotal: subtotals[index],
            shippingFee: subOrder.shippingFee,
            voucherDiscount: 0,
            pointDiscount: subOrder.pointDiscount,
            grandTotal: subtotals[index] + subOrder.shippingFee - subOrder.pointDiscount,
            items: {
              create: subOrder.items.map((item) => ({
                productId: item.productId,
                productName: item.name,
                imageUrl: item.imageUrl,
                unitPrice: item.unitPrice,
                quantity: item.quantity,
              })),
            },
            history: {
              create: steps.map((status, step) => ({
                status,
                source: step === 0 ? null : step === 1 ? 'SELLER' : 'SIMULATION',
                createdAt: step === 0 ? paidAt : at(step),
              })),
            },
            carbonMetric: { create: { ...carbon, createdAt: order.createdAt } },
          },
          select: { id: true },
        });
        if (subOrder.status !== 'PROCESSING') {
          await tx.shipment.create({
            data: {
              subOrderId: row.id,
              provider: 'SIMULATION',
              dispatchStatus: 'CREATED',
              trackingCode: `${subOrder.shippingMethod === 'GREEN' ? 'SIM-GREEN' : 'SIM'}-${row.id.toUpperCase()}`,
              createdAt: at(1),
            },
          });
        }
        const earned = earnOf(subOrder);
        if (earned && earned.points > 0) {
          const account = await tx.greenPointAccount.update({
            where: { id: accountId },
            data: { balance: { increment: BigInt(earned.points) } },
            select: { balance: true },
          });
          await tx.greenPointTransaction.create({
            data: {
              accountId,
              type: 'EARN',
              points: earned.points,
              balanceAfter: account.balance,
              idempotencyKey: `earn:${row.id}`,
              masterOrderId: master.id,
              subOrderId: row.id,
              ruleId: rule?.id,
              note: describeEarn(earned),
              createdAt: at(steps.length - 1),
            },
          });
        }
      }
    });
    created++;
  }
  const balance = await prisma.greenPointAccount.findUnique({ where: { id: accountId }, select: { balance: true } });
  console.log(
    `✔ ${created} đơn lịch sử trong 14 ngày cho ${HISTORY_CUSTOMER} (+${plannedEarn} tích lũy, -${plannedSpend} đã dùng, số dư ${balance?.balance ?? 0n})`,
  );
}
