import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import {
  DomainEvent,
  LISTEN_IN_TRANSACTION,
  type SubOrderCancelledEvent,
  type SubOrderDeliveredEvent,
} from '../../../common/events/domain-events';
import { GreenPointLedgerService } from './green-point-ledger.service';
import {
  allocateSpentPoints,
  computeEarnedPoints,
  describeEarn,
  GreenPointRulesService,
} from './green-point-rules.service';

/**
 * Nghe sự kiện đơn hàng và ghi sổ cái điểm TRONG transaction của bên phát (xem domain-events.ts).
 * Khóa chống trùng: earn:{subOrderId}, refund:{subOrderId}, revoke:{subOrderId}.
 */
@Injectable()
export class OrderPointsListener {
  constructor(
    private readonly ledger: GreenPointLedgerService,
    private readonly rules: GreenPointRulesService,
  ) {}

  /** UC-08: cộng Green Coins khi một đơn con giao thành công — điểm chỉ phát sinh khi giao thật. */
  @OnEvent(DomainEvent.SubOrderDelivered, LISTEN_IN_TRANSACTION)
  async onSubOrderDelivered(event: SubOrderDeliveredEvent) {
    const { tx } = event;
    // Lần giao đầu tiên xác nhận lời mời, kể cả đơn không được cộng điểm.
    await tx.referral.updateMany({
      where: { inviteeId: event.userId, status: 'PENDING' },
      data: { status: 'QUALIFIED', qualifiedAt: event.occurredAt },
    });
    const subOrder = await tx.subOrder.findUniqueOrThrow({
      where: { id: event.subOrderId },
      select: {
        subtotal: true,
        voucherDiscount: true,
        pointDiscount: true,
        shippingMethod: true,
        ecoPackaging: true,
        packagingOption: { select: { isEco: true } },
      },
    });
    const rule = await this.rules.active(tx);
    const earned = computeEarnedPoints(rule, {
      subtotal: Number(subOrder.subtotal),
      voucherDiscount: Number(subOrder.voucherDiscount),
      pointDiscount: Number(subOrder.pointDiscount),
      shippingMethod: subOrder.shippingMethod,
      ecoPackaging: subOrder.packagingOption?.isEco ?? subOrder.ecoPackaging,
    });
    if (earned.points <= 0) return null;
    return this.ledger.credit(tx, {
      userId: event.userId,
      points: earned.points,
      type: 'EARN',
      idempotencyKey: `earn:${event.subOrderId}`,
      masterOrderId: event.masterOrderId,
      subOrderId: event.subOrderId,
      ruleId: rule.id,
      note: describeEarn(earned),
    });
  }

  /** UC-07: hoàn phần điểm đã tiêu của đơn con bị hủy; thu hồi điểm đã cộng nếu đơn con từng giao thành công. */
  @OnEvent(DomainEvent.SubOrderCancelled, LISTEN_IN_TRANSACTION)
  async onSubOrderCancelled(event: SubOrderCancelledEvent) {
    const { tx } = event;
    const siblings = await tx.subOrder.findMany({
      where: { masterOrderId: event.masterOrderId },
      select: { id: true, pointDiscount: true },
    });
    const refundPoints =
      allocateSpentPoints(
        siblings.map((subOrder) => ({ id: subOrder.id, pointDiscount: Number(subOrder.pointDiscount) })),
      ).get(event.subOrderId) ?? 0;
    if (refundPoints > 0) {
      await this.ledger.credit(tx, {
        userId: event.userId,
        points: refundPoints,
        type: 'REFUND',
        idempotencyKey: `refund:${event.subOrderId}`,
        masterOrderId: event.masterOrderId,
        subOrderId: event.subOrderId,
        note: 'Hoàn điểm đã dùng cho đơn con bị hủy',
      });
    }

    const earned = await tx.greenPointTransaction.findUnique({
      where: { idempotencyKey: `earn:${event.subOrderId}` },
      select: { points: true },
    });
    if (earned && earned.points > 0) {
      await this.ledger.debit(
        tx,
        {
          userId: event.userId,
          points: earned.points,
          type: 'REVOKE',
          idempotencyKey: `revoke:${event.subOrderId}`,
          masterOrderId: event.masterOrderId,
          subOrderId: event.subOrderId,
          note: 'Thu hồi điểm đã cộng do đơn con bị hủy',
        },
        { allowPartial: true },
      );
    }
    return refundPoints;
  }
}
