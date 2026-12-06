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
import { AhamoveDispatchService } from './ahamove-dispatch.service';
import type { AhamoveWebhookEvent } from './ahamove-webhook-event';
import type { UpdateShipmentStatusDto } from './dto/update-shipment-status.dto';

export const trackingSelect = {
  trackingCode: true,
  provider: true,
  dispatchStatus: true,
  dispatchStartedAt: true,
  createdAt: true,
} as const;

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
  shipment: { select: trackingSelect },
  items: { select: { productName: true, quantity: true } },
  history: {
    orderBy: { id: 'asc' },
    select: { id: true, status: true, source: true, note: true, createdAt: true },
  },
} as const;

const ahamoveTransitions: Partial<Record<SubOrderStatus, readonly SubOrderStatus[]>> = {
  READY: ['IN_TRANSIT', 'OUT_FOR_DELIVERY', 'DELIVERED', 'DELIVERY_FAILED'],
  IN_TRANSIT: ['OUT_FOR_DELIVERY', 'DELIVERED', 'DELIVERY_FAILED'],
  OUT_FOR_DELIVERY: ['DELIVERED', 'DELIVERY_FAILED'],
};
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Vận đơn Ahamove không có cập nhật trạng thái lâu hơn mốc này được phép chuyển sang giao mô phỏng. */
export const AHAMOVE_FALLBACK_AFTER_MS = 60 * 60 * 1000;
/**
 * Các mốc của vận đơn Ahamove được phép chuyển sang giao mô phỏng. READY/IN_TRANSIT/OUT_FOR_DELIVERY
 * bị coi là kẹt khi im lặng quá lâu; DELIVERY_FAILED thì chuyển được ngay vì không webhook nào
 * đưa đơn đi tiếp từ mốc này (xem ahamoveTransitions).
 */
const AHAMOVE_FALLBACK_STATUSES: readonly SubOrderStatus[] = [
  'READY',
  'IN_TRANSIT',
  'OUT_FOR_DELIVERY',
  'DELIVERY_FAILED',
];

function isOperator(user: AuthenticatedUser) {
  return user.roles.includes('ADMIN') || user.roles.includes('STAFF');
}

/**
 * Server tự suy ra nguồn của mốc giao hàng để nhật ký luôn phản ánh đúng ai đã làm gì:
 * - override → MANUAL (ADMIN/STAFF, bắt buộc lý do);
 * - READY → SELLER (chỉ người bán của shop);
 * - các mốc vận chuyển còn lại → SIMULATION (ADMIN/STAFF đóng vai đơn vị vận chuyển).
 */
function resolveSource(user: AuthenticatedUser, input: UpdateShipmentStatusDto): ShipmentEventSource {
  if (input.override) {
    if (!isOperator(user)) {
      throw new ForbiddenException('Chỉ Admin hoặc Staff được cập nhật ngoại lệ.');
    }
    return 'MANUAL';
  }
  if (input.status === 'READY') {
    if (!user.roles.includes('SELLER')) {
      throw new ForbiddenException(
        'Việc xác nhận sẵn sàng thuộc về người bán. Dùng cập nhật ngoại lệ kèm lý do nếu cần hỗ trợ thay.',
      );
    }
    return 'SELLER';
  }
  if (!isOperator(user)) {
    throw new ForbiddenException('Bạn không có quyền thực hiện mốc giao hàng này.');
  }
  return 'SIMULATION';
}

function scope(user: AuthenticatedUser, source?: ShipmentEventSource): Prisma.SubOrderWhereInput {
  return isOperator(user) && source !== 'SELLER' ? {} : { shop: { ownerId: user.userId } };
}

@Injectable()
export class ShipmentsService {
  constructor(
    private readonly db: PrismaService,
    private readonly ahamove: AhamoveDispatchService,
  ) {}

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
    const carrierMode = this.ahamove.enabled ? 'AHAMOVE_STAGING' : 'SIMULATION';
    return { items, total, pageSize: 25, carrierMode };
  }

  async update(user: AuthenticatedUser, id: string, input: UpdateShipmentStatusDto) {
    const source = resolveSource(user, input);
    const orderScope = scope(user, source);
    const target = await this.db.subOrder.findFirst({
      where: { id, ...orderScope },
      select: { masterOrderId: true },
    });
    if (!target) throw new NotFoundException('Không tìm thấy đơn con trong phạm vi quản lý.');
    const detail = await this.db.$transaction(
      async (db) => {
        // Concurrent updates for different shops of one order must roll up in sequence.
        await db.$queryRaw`SELECT master_order_id FROM master_order WHERE master_order_id = ${target.masterOrderId} FOR UPDATE`;
        const order = await db.subOrder.findFirst({
          where: { id, ...orderScope },
          include: {
            masterOrder: { select: { payment: { select: { method: true, status: true } } } },
            shipment: { select: { provider: true } },
          },
        });
        if (!order || order.status === 'AWAITING_PAYMENT' || order.status === 'CANCELLED') {
          throw new NotFoundException('Không tìm thấy đơn con trong phạm vi quản lý.');
        }
        // Đồng bộ thanh toán ↔ vận chuyển (phòng thủ thêm ngoài FSM): đơn thanh toán online
        // chỉ được giao khi giao dịch đã SUCCEEDED; PENDING/FAILED/EXPIRED/CANCELLED → không giao.
        const payment = order.masterOrder.payment;
        if (!payment || (payment.method !== 'COD' && payment.status !== 'SUCCEEDED')) {
          throw new ConflictException('Đơn chưa thanh toán thành công nên không thể giao hàng.');
        }
        if (order.status === input.status) return this.detail(db, id);
        if (order.shipment?.provider === 'AHAMOVE_STAGING') {
          throw new ConflictException('Hành trình của vận đơn thử nghiệm do Ahamove cập nhật.');
        }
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

        const green = order.shippingMethod === ShippingMethod.GREEN;
        const trackingPrefix = green ? 'SIM-GREEN' : 'SIM';
        const shipment = !green && this.ahamove.enabled
          ? { provider: 'AHAMOVE_STAGING', dispatchStatus: 'PENDING' } as const
          : { trackingCode: `${trackingPrefix}-${order.id.toUpperCase()}` };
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
            shipment: input.status === 'READY' ? { create: shipment } : undefined,
          },
        });

        await this.refreshMasterOrder(db, order.masterOrderId);
        return this.detail(db, id);
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
    if (
      this.ahamove.enabled &&
      detail.shipment?.provider === 'AHAMOVE_STAGING' &&
      detail.shipment.dispatchStatus === 'PENDING'
    ) {
      await this.ahamove.dispatch(id);
      return this.detail(this.db, id);
    }
    return detail;
  }

  async dispatch(user: AuthenticatedUser, id: string) {
    if (!this.ahamove.enabled) throw new ConflictException('Ahamove Staging đang tắt.');
    const order = await this.db.subOrder.findFirst({ where: { id, ...scope(user) }, include });
    if (!order) throw new NotFoundException('Không tìm thấy đơn con trong phạm vi quản lý.');
    if (order.shipment?.provider !== 'AHAMOVE_STAGING') {
      throw new ConflictException('Đơn con này không có vận đơn Ahamove Staging.');
    }
    if (order.shipment.dispatchStatus === 'CREATED') return order;
    if (order.status !== 'READY') throw new ConflictException('Đơn con chưa sẵn sàng giao hàng.');
    const event = await this.ahamove.dispatch(id);
    if (event) await this.applyAhamoveStatus(event);
    return this.detail(this.db, id);
  }

  /**
   * Lối thoát khi vận đơn Ahamove Staging bị kẹt: ADMIN/STAFF chuyển đơn con sang giao mô phỏng.
   * Áp dụng khi Ahamove báo giao thất bại (DELIVERY_FAILED), hoặc đơn đang READY, IN_TRANSIT,
   * OUT_FOR_DELIVERY mà việc tạo vận đơn đã thất bại hay mốc trạng thái gần nhất đã cũ hơn
   * AHAMOVE_FALLBACK_AFTER_MS. Đơn giữ nguyên trạng thái hiện tại rồi đi tiếp bằng mô phỏng
   * (DELIVERY_FAILED → IN_TRANSIT để giao lại). Sau khi chuyển, webhook Ahamove của vận đơn cũ bị bỏ qua
   * vì applyAhamoveStatus chỉ tìm vận đơn có provider AHAMOVE_STAGING.
   */
  async fallbackToSimulation(user: AuthenticatedUser, id: string, reason: string) {
    if (!isOperator(user)) {
      throw new ForbiddenException('Chỉ Admin hoặc Staff được chuyển vận đơn sang giao mô phỏng.');
    }
    const note = reason.trim();
    if (!note) throw new BadRequestException('Vui lòng ghi lý do chuyển sang giao mô phỏng.');
    const target = await this.db.subOrder.findUnique({ where: { id }, select: { masterOrderId: true } });
    if (!target) throw new NotFoundException('Không tìm thấy đơn con trong phạm vi quản lý.');

    return this.db.$transaction(
      async (db) => {
        await db.$queryRaw`SELECT master_order_id FROM master_order WHERE master_order_id = ${target.masterOrderId} FOR UPDATE`;
        const order = await db.subOrder.findUnique({
          where: { id },
          select: {
            status: true,
            shipment: {
              select: { id: true, provider: true, dispatchStatus: true, trackingCode: true, createdAt: true },
            },
            history: { orderBy: { id: 'desc' }, take: 1, select: { createdAt: true } },
          },
        });
        const shipment = order?.shipment;
        if (!order || !shipment || shipment.provider !== 'AHAMOVE_STAGING') {
          throw new ConflictException('Đơn con này không có vận đơn Ahamove Staging.');
        }
        if (!AHAMOVE_FALLBACK_STATUSES.includes(order.status)) {
          throw new ConflictException(
            'Chỉ chuyển được vận đơn Ahamove đang chờ lấy hàng, đang vận chuyển, đang giao hoặc giao thất bại.',
          );
        }
        // Mốc trạng thái gần nhất (webhook Ahamove hoặc lúc người bán xác nhận READY).
        const lastProgressAt = order.history[0]?.createdAt ?? shipment.createdAt;
        const stuck =
          order.status === 'DELIVERY_FAILED' ||
          shipment.dispatchStatus === 'FAILED' ||
          lastProgressAt.getTime() + AHAMOVE_FALLBACK_AFTER_MS <= Date.now();
        if (!stuck) {
          throw new ConflictException(
            'Vận đơn Ahamove chưa lỗi và vừa có cập nhật trong 1 giờ qua nên chưa thể chuyển sang giao mô phỏng.',
          );
        }

        const previous = shipment.trackingCode ? ` (vận đơn Ahamove cũ: ${shipment.trackingCode})` : '';
        await db.subOrder.update({
          where: { id },
          data: {
            history: {
              create: {
                status: order.status,
                source: 'MANUAL',
                actorUserId: user.userId,
                note: `Chuyển sang giao mô phỏng${previous}. Lý do: ${note}`,
              },
            },
            shipment: {
              update: {
                provider: 'SIMULATION',
                trackingCode: `SIM-${id.toUpperCase()}`,
                dispatchStatus: 'CREATED',
                providerStatusAt: null,
              },
            },
          },
        });
        return this.detail(db, id);
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
  }

  async applyAhamoveStatus(event: AhamoveWebhookEvent): Promise<void> {
    if (!this.ahamove.enabled) return;
    const reference = event.trackingNumber;
    const byTracking = { provider: 'AHAMOVE_STAGING', trackingCode: event.orderId } as const;
    const select = { id: true, subOrder: { select: { id: true, masterOrderId: true } } } as const;
    let target = await this.db.shipment.findFirst({ where: byTracking, select });
    if (!target && reference && uuid.test(reference)) {
      // A webhook may arrive before the create-order response. Only bind an in-flight request.
      target = await this.db.shipment.findFirst({
        where: {
          provider: 'AHAMOVE_STAGING', subOrderId: reference,
          OR: [
            { trackingCode: event.orderId },
            { trackingCode: null, dispatchStatus: { in: ['CREATING', 'UNKNOWN'] } },
          ],
        },
        select,
      });
    }
    if (!target) return;
    const { subOrder, id } = target;

    await this.db.$transaction(async (db) => {
      await db.$queryRaw`SELECT master_order_id FROM master_order WHERE master_order_id = ${subOrder.masterOrderId} FOR UPDATE`;
      const shipment = await db.shipment.findUnique({
        where: { id },
        select: { trackingCode: true, providerStatusAt: true, subOrder: { select: { status: true } } },
      });
      if (!shipment) return;
      if (!shipment.trackingCode) {
        await db.shipment.updateMany({
          where: { id, trackingCode: null, dispatchStatus: { in: ['CREATING', 'UNKNOWN'] } },
          data: { trackingCode: event.orderId, dispatchStatus: 'CREATED' },
        });
        const linked = await db.shipment.findUnique({ where: { id }, select: { trackingCode: true } });
        if (linked?.trackingCode !== event.orderId) return;
      } else if (shipment.trackingCode !== event.orderId) return;

      if (event.occurredAt && shipment.providerStatusAt && event.occurredAt < shipment.providerStatusAt) return;
      if (!ahamoveTransitions[shipment.subOrder.status]?.includes(event.status)) return;

      await db.subOrder.update({
        where: { id: subOrder.id },
        data: {
          status: event.status,
          history: { create: { status: event.status, source: 'AHAMOVE' } },
          shipment: event.occurredAt ? { update: { providerStatusAt: event.occurredAt } } : undefined,
        },
      });
      await this.refreshMasterOrder(db, subOrder.masterOrderId);
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
  }

  private async refreshMasterOrder(db: Prisma.TransactionClient, id: string) {
    const siblings = await db.subOrder.findMany({
      where: { masterOrderId: id },
      select: { status: true, shipment: { select: { provider: true } } },
    });
    const status = rollUpOrder(siblings.map((subOrder) => subOrder.status));
    const { payment } = await db.masterOrder.update({
      where: { id }, data: { status }, select: { payment: true },
    });
    if (
      status === 'COMPLETED' &&
      payment?.method === 'COD' &&
      payment.status === 'PENDING' &&
      !siblings.some((subOrder) => subOrder.shipment?.provider === 'AHAMOVE_STAGING')
    ) {
      // Chờ Admin đối soát COD. Vận đơn sandbox không xác nhận rằng đã giao hàng hay thu tiền thật.
      await db.payment.update({
        where: { id: payment.id },
        data: {
          status: 'PENDING_MANUAL_RECONCILIATION',
          events: { create: { status: 'PENDING_MANUAL_RECONCILIATION' } },
        },
      });
    }
  }

  private async detail(db: Prisma.TransactionClient, id: string) {
    return db.subOrder.findUniqueOrThrow({ where: { id }, include });
  }
}
