import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { pageArgs, pageMeta } from '../../../common/utils/pagination.util';
import type { Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { PaymentsService, paymentStatusWhere } from '../../payment-refund/payments/payments.service';
import { trackingSelect } from '../../shipment-carbon/shipments/shipments.service';
import { escapeLike } from '../../shop-product/products/product-search.service';
import type { OrderFilterDto } from './dto/order-filter.dto';

// GS-02: amount là số hiện hành (COD đã trừ các đơn con bị hủy); grandTotal của đơn vẫn là tổng ban đầu.
const paymentSummary = {
  method: true, status: true, amount: true, expiresAt: true, resolvedAt: true, codReconciledAt: true,
} as const;
const subOrderDetail = {
  shipment: { select: trackingSelect },
  history: {
    orderBy: { id: 'asc' },
    select: { id: true, status: true, source: true, note: true, createdAt: true },
  },
  // Lõi xanh: bao bì đã chọn, snapshot CO2e, hoàn tiền (nếu hủy sau khi trả online), điểm phát sinh theo đơn con.
  packagingOption: { select: { code: true, name: true, isEco: true, emissionGrams: true } },
  carbonMetric: { omit: { id: true, subOrderId: true } },
  refund: {
    select: { id: true, amount: true, status: true, reason: true, createdAt: true, processedAt: true },
  },
  pointTransactions: {
    orderBy: { createdAt: 'asc' },
    select: { id: true, type: true, points: true, note: true, createdAt: true },
  },
} as const;

/** Mã hiển thị GS-XXXXXXXX là 8 ký tự đầu UUID. Điện thoại lưu theo địa chỉ lúc đặt. */
function orderSearch(search: string): Prisma.MasterOrderWhereInput {
  const phone = search.replace(/[\s().-]/g, '');
  if (/^(?:0|\+?84)\d{9}$/.test(phone)) {
    const number = phone.slice(-9);
    return { phone: { in: [`0${number}`, `+84${number}`] } };
  }
  const code = search.replace(/^GS-(?=[a-f\d])/i, '').toLowerCase();
  const byId = { id: { startsWith: escapeLike(code) } };
  return /^\+?\d+$/.test(phone) ? { OR: [byId, { phone: { contains: phone } }] } : byId;
}

function managedOrderWhere(filter: OrderFilterDto): Prisma.MasterOrderWhereInput {
  const { search, shop, status, paymentStatus, from, to } = filter;
  if (from && to && from > to) {
    throw new BadRequestException('Ngày bắt đầu không được sau ngày kết thúc.');
  }
  const where: Prisma.MasterOrderWhereInput = search ? orderSearch(search) : {};
  if (status) where.status = status;
  if (paymentStatus) where.payment = { is: paymentStatusWhere(paymentStatus) };
  if (shop) where.subOrders = { some: { shopName: { contains: escapeLike(shop) } } };
  if (from || to) {
    where.createdAt = {
      gte: from ? new Date(`${from}T00:00:00.000+07:00`) : undefined,
      lte: to ? new Date(`${to}T23:59:59.999+07:00`) : undefined,
    };
  }
  return where;
}

@Injectable()
export class OrdersService {
  constructor(
    private readonly db: PrismaService,
    private readonly payments: PaymentsService,
  ) {}

  async list(userId: string, page: number) {
    await this.payments.expirePending(userId);
    const where = { userId };
    const [items, total] = await this.db.$transaction([
      this.db.masterOrder.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 25,
        skip: (page - 1) * 25,
        select: {
          id: true,
          status: true,
          grandTotal: true,
          createdAt: true,
          payment: { select: paymentSummary },
          subOrders: {
            select: {
              id: true,
              shopName: true,
              shippingMethod: true,
              status: true,
              shipment: { select: { provider: true } },
              carbonMetric: { select: { totalGrams: true, savedGrams: true } },
              items: { select: { productName: true, quantity: true } },
            },
          },
        },
      }),
      this.db.masterOrder.count({ where }),
    ]);
    return { items, total, pageSize: 25 };
  }

  // UC-21 chỉ đọc. Việc xử lý thanh toán hết hạn thuộc bộ quét và luồng của khách.
  async manage(filter: OrderFilterDto) {
    const { page, limit, skip, take } = pageArgs(filter);
    const where = managedOrderWhere(filter);
    const [orders, total] = await this.db.$transaction([
      this.db.masterOrder.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take,
        select: {
          id: true,
          createdAt: true,
          recipientName: true,
          phone: true,
          status: true,
          grandTotal: true,
          payment: { select: paymentSummary },
          _count: { select: { subOrders: true } },
          subOrders: {
            where: { shipment: { provider: 'AHAMOVE_STAGING' } },
            select: { id: true },
            take: 1,
          },
        },
      }),
      this.db.masterOrder.count({ where }),
    ]);
    return {
      items: orders.map(({ _count, subOrders, ...order }) => ({
        ...order,
        subOrderCount: _count.subOrders,
        hasStagingShipment: subOrders.length > 0,
      })),
      meta: pageMeta(total, page, limit),
    };
  }

  async managedDetail(id: string) {
    const order = await this.readDetail({ id });
    if (!order.payment) throw new ConflictException('Dữ liệu thanh toán của đơn hàng chưa sẵn sàng.');
    return order;
  }

  async detail(userId: string, id: string) {
    await this.payments.expirePending(userId, id);
    return this.readDetail({ id, userId });
  }

  private async readDetail(where: { id: string; userId?: string }) {
    const order = await this.db.masterOrder.findFirst({
      where,
      omit: { requestHash: true, requestId: true, userId: true },
      include: {
        payment: { select: paymentSummary },
        subOrders: {
          include: {
            ...subOrderDetail,
            // Chỉ khách cần mã dòng giỏ hàng để thử thanh toán lại.
            items: { omit: { sourceCartRevision: true, sourceCartItemId: where.userId === undefined } },
          },
          orderBy: { id: 'asc' },
        },
        pointTransactions: {
          where: { subOrderId: null },
          orderBy: { createdAt: 'asc' },
          select: { id: true, type: true, points: true, note: true, createdAt: true },
        },
      },
    });
    if (!order) throw new NotFoundException('Không tìm thấy đơn hàng.');
    return { ...order, serverTime: new Date() };
  }
}
