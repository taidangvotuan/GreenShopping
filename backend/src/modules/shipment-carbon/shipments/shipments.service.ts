import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { DomainEvent, type SubOrderDeliveredEvent } from '../../../common/events/domain-events';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-request.interface';
import {
  Prisma,
  ShippingMethod,
  type ShipmentEventSource,
  type SubOrderStatus,
} from '../../../generated/prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { lockMasterOrder, refreshMasterOrder } from '../../cart-order/orders/order-rollup.service';
import { subOrderSearch } from '../../cart-order/orders/order-search';
import {
  deliveryAttemptViolation,
  nextAttemptCount,
  shipmentTransitions,
} from '../../cart-order/sub-orders/sub-order.fsm';
import {
  cancelSubOrderInTransaction,
  lockCancellationUsers,
} from '../../cart-order/sub-orders/sub-orders.service';
import {
  AhamoveDispatchService,
  ahamoveRecreationsLeft,
  ahamoveReference,
  carrierCancelled,
  countCarrierCancellations,
  MAX_AHAMOVE_RECREATIONS,
} from './ahamove-dispatch.service';
import type { AhamoveWebhookEvent } from './ahamove-webhook-event';
import type { ShipmentFilterDto } from './dto/shipment-filter.dto';
import type { UpdateShipmentStatusDto } from './dto/update-shipment-status.dto';

export const trackingSelect = {
  trackingCode: true,
  provider: true,
  dispatchStatus: true,
  dispatchStartedAt: true,
  // GS-07: mốc tiến độ mới nhất của hãng; giao diện dùng để khóa / mở nút chuyển giao mô phỏng.
  providerStatusAt: true,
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
  // Người bán cần biết khách chọn bao bì nào để đóng gói đúng (Eco-Packaging).
  packagingOption: { select: { code: true, name: true, isEco: true } },
  carbonMetric: { select: { totalGrams: true, savedGrams: true, distanceBand: true } },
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
/** Mã đối chiếu: mã đơn con, kèm hậu tố -2, -3… khi vận đơn được tạo lại (ahamoveReference). */
const referencePattern = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:-\d+)?$/i;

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
 * - READY hoặc hủy khi còn PROCESSING → SELLER (chỉ người bán của shop);
 * - hủy sau khi giao thất bại → MANUAL (ADMIN/STAFF, bắt buộc lý do);
 * - các mốc vận chuyển còn lại → SIMULATION (ADMIN/STAFF đóng vai đơn vị vận chuyển).
 */
function resolveSource(user: AuthenticatedUser, input: UpdateShipmentStatusDto): ShipmentEventSource {
  if (input.override) {
    if (!isOperator(user)) {
      throw new ForbiddenException('Chỉ Admin hoặc Staff được cập nhật ngoại lệ.');
    }
    return 'MANUAL';
  }
  if (input.status === 'CANCELLED') {
    if (input.expectedStatus === 'PROCESSING' && user.roles.includes('SELLER')) {
      return 'SELLER';
    }
    if (!isOperator(user)) {
      throw new ForbiddenException('Chỉ Admin hoặc Staff được hủy đơn con và hoàn hàng về shop.');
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
    private readonly events: EventEmitter2,
  ) {}

  async list(user: AuthenticatedUser, { page = 1, status, search }: ShipmentFilterDto) {
    const where: Prisma.SubOrderWhereInput = {
      ...scope(user),
      status: { equals: status, notIn: ['AWAITING_PAYMENT', 'CANCELLED'] },
      ...(search && subOrderSearch(search)),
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
    const sellerCancellation = input.status === 'CANCELLED' && source === 'SELLER';
    const target = await this.db.subOrder.findFirst({
      where: { id, ...orderScope },
      select: {
        masterOrderId: true,
        masterOrder: sellerCancellation && { select: { userId: true } },
      },
    });
    if (!target) throw new NotFoundException('Không tìm thấy đơn con trong phạm vi quản lý.');
    const detail = await this.db.$transaction(
      async (db) => {
        if (sellerCancellation) {
          await lockCancellationUsers(db, user.userId, target.masterOrder.userId);
        }
        // Concurrent updates for different shops of one order must roll up in sequence.
        await lockMasterOrder(db, target.masterOrderId);
        const order = await db.subOrder.findFirst({
          where: { id, ...orderScope },
          include: {
            masterOrder: {
              select: { userId: true, payment: { select: { method: true, status: true } } },
            },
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
        const cancellationAllowed =
          input.status !== 'CANCELLED' ||
          order.status === (source === 'SELLER' ? 'PROCESSING' : 'DELIVERY_FAILED');
        if (!cancellationAllowed || !shipmentTransitions[order.status].includes(input.status)) {
          throw new BadRequestException(
            'Không thể chuyển sang mốc giao hàng này từ trạng thái hiện tại.',
          );
        }
        // UC-12: hết lượt giao lại thì chỉ còn hủy và hoàn hàng về shop.
        const attemptViolation = deliveryAttemptViolation(order.status, input.status, order.attemptCount);
        if (attemptViolation) throw new BadRequestException(attemptViolation);
        const note = input.note?.trim();
        if (source === 'MANUAL' && !note) {
          throw new BadRequestException('Vui lòng ghi lý do cập nhật ngoại lệ.');
        }
        if (input.status === 'CANCELLED') {
          if (!note) throw new BadRequestException('Vui lòng ghi lý do hủy và hoàn hàng về shop.');
          await cancelSubOrderInTransaction(db, this.events, {
            subOrderId: id,
            actorUserId: user.userId,
            source,
            reason: note,
          });
          await refreshMasterOrder(db, order.masterOrderId);
          return this.detail(db, id);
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
            attemptCount: nextAttemptCount(order.attemptCount, input.status),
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
        if (input.status === 'DELIVERED') {
          await this.emitDelivered(db, id, order.masterOrderId, order.masterOrder.userId);
        }

        await refreshMasterOrder(db, order.masterOrderId);
        return this.detail(db, id);
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
    if (
      input.status !== 'CANCELLED' &&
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
    // Chỉ chặn lần tạo mới; vận đơn đang tạo dở (CREATING/UNKNOWN) vẫn tra cứu được.
    const cancellations = countCarrierCancellations(order.history);
    if (order.shipment.dispatchStatus === 'FAILED' && !ahamoveRecreationsLeft(cancellations)) {
      throw new ConflictException(
        `Ahamove đã hủy vận đơn ${cancellations} lần, hết ${MAX_AHAMOVE_RECREATIONS} lần tạo lại. ` +
          'Admin hoặc Staff cần chuyển đơn sang giao mô phỏng.',
      );
    }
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
        await lockMasterOrder(db, target.masterOrderId);
        const order = await db.subOrder.findUnique({
          where: { id },
          select: {
            status: true,
            shipment: {
              select: {
                id: true,
                provider: true,
                dispatchStatus: true,
                trackingCode: true,
                createdAt: true,
                providerStatusAt: true,
              },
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
        // Mốc tiến độ gần nhất: nhật ký nội bộ (webhook Ahamove đổi trạng thái hoặc lúc người bán xác nhận
        // READY) hoặc tin mới nhất của hãng, kể cả tin không đổi trạng thái nội bộ như ACCEPTED khi đang READY (GS-07).
        const lastProgressAt = Math.max(
          (order.history[0]?.createdAt ?? shipment.createdAt).getTime(),
          shipment.providerStatusAt?.getTime() ?? 0,
        );
        const stuck =
          order.status === 'DELIVERY_FAILED' ||
          shipment.dispatchStatus === 'FAILED' ||
          lastProgressAt + AHAMOVE_FALLBACK_AFTER_MS <= Date.now();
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
    const select = {
      id: true,
      subOrder: { select: { id: true, masterOrderId: true, masterOrder: { select: { userId: true } } } },
    } as const;
    let target = await this.db.shipment.findFirst({ where: byTracking, select });
    const referencedSubOrderId = reference && referencePattern.exec(reference)?.[1];
    if (!target && referencedSubOrderId) {
      // A webhook may arrive before the create-order response. Only bind an in-flight request.
      target = await this.db.shipment.findFirst({
        where: {
          provider: 'AHAMOVE_STAGING', subOrderId: referencedSubOrderId,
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
      await lockMasterOrder(db, subOrder.masterOrderId);
      const shipment = await db.shipment.findUnique({
        where: { id },
        select: {
          trackingCode: true,
          providerStatusAt: true,
          subOrder: { select: { status: true, attemptCount: true } },
        },
      });
      if (!shipment) return;
      if (!shipment.trackingCode) {
        // Tin đến muộn của vận đơn đã hủy mang mã đối chiếu cũ → không gắn vào vận đơn đang tạo lại.
        if (reference !== (await ahamoveReference(db, subOrder.id))) return;
        await db.shipment.updateMany({
          where: { id, trackingCode: null, dispatchStatus: { in: ['CREATING', 'UNKNOWN'] } },
          data: { trackingCode: event.orderId, dispatchStatus: 'CREATED' },
        });
        const linked = await db.shipment.findUnique({ where: { id }, select: { trackingCode: true } });
        if (linked?.trackingCode !== event.orderId) return;
      } else if (shipment.trackingCode !== event.orderId) return;

      if (event.occurredAt && shipment.providerStatusAt && event.occurredAt < shipment.providerStatusAt) return;
      if (event.cancelledBeforePickup && shipment.subOrder.status === 'READY') {
        // Hàng chưa rời shop: giữ READY, không tính lượt giao thất bại. FAILED + chưa có mã → dispatch() tạo lại được;
        // dispatchStartedAt = null phân biệt "Ahamove hủy" với "tạo vận đơn lỗi" trên giao diện.
        const recreationsLeft = ahamoveRecreationsLeft(
          1 + (await db.orderStatusEvent.count({ where: { subOrderId: subOrder.id, ...carrierCancelled } })),
        );
        const next = recreationsLeft
          ? `chờ tạo lại vận đơn (còn ${recreationsLeft}/${MAX_AHAMOVE_RECREATIONS} lần)`
          : `đã hết ${MAX_AHAMOVE_RECREATIONS} lần tạo lại, chờ điều phối chuyển cách giao`;
        await db.subOrder.update({
          where: { id: subOrder.id },
          data: {
            history: {
              create: {
                ...carrierCancelled,
                note: `Ahamove đã hủy vận đơn ${event.orderId} trước khi lấy hàng, ${next}.`,
              },
            },
            shipment: {
              update: { trackingCode: null, dispatchStatus: 'FAILED', dispatchStartedAt: null, providerStatusAt: null },
            },
          },
        });
        return;
      }
      if (!ahamoveTransitions[shipment.subOrder.status]?.includes(event.status)) {
        // GS-07: tin mới của hãng giữ nguyên trạng thái nội bộ (vd. đang READY, Ahamove báo ACCEPTED) vẫn là
        // tiến độ → ghi mốc để không chuyển sang giao mô phỏng quá sớm. Tin trùng hoặc cũ (mốc không mới hơn) bỏ qua.
        if (
          event.status === shipment.subOrder.status &&
          event.occurredAt &&
          (!shipment.providerStatusAt || event.occurredAt > shipment.providerStatusAt)
        ) {
          await db.shipment.update({ where: { id }, data: { providerStatusAt: event.occurredAt } });
        }
        return;
      }

      await db.subOrder.update({
        where: { id: subOrder.id },
        data: {
          status: event.status,
          attemptCount: nextAttemptCount(shipment.subOrder.attemptCount, event.status),
          history: { create: { status: event.status, source: 'AHAMOVE' } },
          shipment: event.occurredAt ? { update: { providerStatusAt: event.occurredAt } } : undefined,
        },
      });
      if (event.status === 'DELIVERED') {
        await this.emitDelivered(db, subOrder.id, subOrder.masterOrderId, subOrder.masterOrder.userId);
      }
      await refreshMasterOrder(db, subOrder.masterOrderId);
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
  }

  /** UC-08: phát order.delivered TRONG transaction → Green Coins cộng điểm cùng commit với trạng thái DELIVERED. */
  private async emitDelivered(
    db: Prisma.TransactionClient,
    subOrderId: string,
    masterOrderId: string,
    userId: string,
  ) {
    const event: SubOrderDeliveredEvent = {
      tx: db,
      subOrderId,
      masterOrderId,
      userId,
      occurredAt: new Date(),
    };
    await this.events.emitAsync(DomainEvent.SubOrderDelivered, event);
  }

  private async detail(db: Prisma.TransactionClient, id: string) {
    return db.subOrder.findUniqueOrThrow({ where: { id }, include });
  }
}
