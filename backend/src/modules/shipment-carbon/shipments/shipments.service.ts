import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-request.interface';
import {
  Prisma,
  ShippingMethod,
  type ShipmentEventSource,
  type SubOrderStatus,
} from '../../../generated/prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { rollUpOrder, shipmentTransitions } from '../../cart-order/sub-orders/sub-order.fsm';
import type { UpdateShipmentStatusDto } from './dto/update-shipment-status.dto';

const include = {
  masterOrder: {
    select: {
      id: true,
      recipientName: true,
      phone: true,
      province: true,
      ward: true,
      addressLine: true,
      payment: { select: { method: true, codReconciledAt: true } },
    },
  },
  shipment: { select: { trackingCode: true } },
  items: { select: { productName: true, quantity: true } },
  history: {
    orderBy: { id: 'asc' },
    select: { id: true, status: true, source: true, note: true, createdAt: true },
  },
} as const;

function isOperator(user: AuthenticatedUser) {
  return user.roles.includes('ADMIN') || user.roles.includes('STAFF');
}

function scope(user: AuthenticatedUser, source?: ShipmentEventSource): Prisma.SubOrderWhereInput {
  return isOperator(user) && source !== 'SELLER' ? {} : { shop: { ownerId: user.userId } };
}

@Injectable()
export class ShipmentsService {
  constructor(private readonly db: PrismaService) {}

  async list(user: AuthenticatedUser, page: number, status?: SubOrderStatus) {
    const where: Prisma.SubOrderWhereInput = {
      ...scope(user),
      status: { equals: status, notIn: ['AWAITING_PAYMENT', 'CANCELLED'] },
    };
    const [items, total] = await this.db.$transaction([
      this.db.subOrder.findMany({
        where,
        include,
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
        take: 25,
        skip: (page - 1) * 25,
      }),
      this.db.subOrder.count({ where }),
    ]);
    return { items, total, pageSize: 25 };
  }

  async update(user: AuthenticatedUser, id: string, input: UpdateShipmentStatusDto) {
    const isSeller = user.roles.includes('SELLER');
    const source = input.source ?? (
      input.status !== 'READY' ? 'SIMULATION' : isSeller ? 'SELLER' : 'MANUAL'
    );
    if (source === 'SELLER' ? !isSeller || input.status !== 'READY' : !isOperator(user)) {
      throw new ForbiddenException('Bạn không có quyền thực hiện mốc giao hàng này.');
    }
    if (source === 'SIMULATION' && input.status === 'READY') {
      throw new BadRequestException('Người bán cần xác nhận sẵn sàng trước khi mô phỏng giao hàng.');
    }
    const orderScope = scope(user, source);
    const target = await this.db.subOrder.findFirst({
      where: { id, ...orderScope },
      select: { masterOrderId: true },
    });
    if (!target) throw new NotFoundException('Không tìm thấy đơn con trong phạm vi quản lý.');
    return this.db.$transaction(
      async (db) => {
        // Concurrent updates for different shops of one order must roll up in sequence.
        await db.$queryRaw`SELECT master_order_id FROM master_order WHERE master_order_id = ${target.masterOrderId} FOR UPDATE`;
        const order = await db.subOrder.findFirst({
          where: { id, ...orderScope },
          include: { masterOrder: { select: { payment: { select: { method: true, status: true } } } } },
        });
        if (!order || order.status === 'AWAITING_PAYMENT' || order.status === 'CANCELLED') {
          throw new NotFoundException('Không tìm thấy đơn con trong phạm vi quản lý.');
        }
        // Đồng bộ thanh toán ↔ vận chuyển (phòng thủ thêm ngoài FSM): đơn thanh toán online
        // chỉ được giao khi giao dịch đã SUCCEEDED; PENDING/FAILED/EXPIRED/CANCELLED → không giao.
        const payment = order.masterOrder.payment;
        if (!payment || (payment.method === 'MOCK' && payment.status !== 'SUCCEEDED')) {
          throw new ConflictException('Đơn chưa thanh toán thành công nên không thể giao hàng.');
        }
        if (order.status === input.status) return this.detail(db, id);
        if (order.status !== input.expectedStatus) {
          throw new ConflictException('Trạng thái đã thay đổi. Vui lòng tải lại dữ liệu.');
        }
        if (!shipmentTransitions[order.status].includes(input.status)) {
          throw new BadRequestException(
            'Không thể chuyển sang mốc giao hàng này từ trạng thái hiện tại.',
          );
        }
        const note = input.note?.trim();
        if (source === 'MANUAL' && !note) {
          throw new BadRequestException('Vui lòng ghi lý do cập nhật ngoại lệ.');
        }

        const trackingPrefix = order.shippingMethod === ShippingMethod.GREEN ? 'SIM-GREEN' : 'SIM';
        const trackingCode = `${trackingPrefix}-${order.id.toUpperCase()}`;
        await db.subOrder.update({
          where: { id },
          data: {
            status: input.status,
            history: {
              create: {
                status: input.status,
                source,
                actorUserId: user.userId,
                note: note || undefined,
              },
            },
            shipment: input.status === 'READY' ? { create: { trackingCode } } : undefined,
          },
        });

        const siblings = await db.subOrder.findMany({
          where: { masterOrderId: order.masterOrderId },
          select: { status: true },
        });
        const status = rollUpOrder(siblings.map((subOrder) => subOrder.status));
        const master = await db.masterOrder.update({
          where: { id: order.masterOrderId },
          data: { status },
          select: { payment: true },
        });
        if (
          status === 'COMPLETED' &&
          master.payment?.method === 'COD' &&
          master.payment.status === 'PENDING'
        ) {
          // NV-01: giao đủ KHÔNG đồng nghĩa nền tảng đã nhận tiền. Chưa có nguồn ghi nhận thu COD độc lập
          // → chuyển sang chờ đối soát thủ công thay vì tự SUCCEEDED; resolvedAt để trống vì tiền chưa xác nhận.
          await db.payment.update({
            where: { id: master.payment.id },
            data: {
              status: 'PENDING_MANUAL_RECONCILIATION',
              events: { create: { status: 'PENDING_MANUAL_RECONCILIATION' } },
            },
          });
        }
        return this.detail(db, id);
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
  }

  private async detail(db: Prisma.TransactionClient, id: string) {
    return db.subOrder.findUniqueOrThrow({ where: { id }, include });
  }
}
