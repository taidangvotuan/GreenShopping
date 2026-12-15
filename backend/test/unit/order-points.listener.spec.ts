import type { Prisma } from '../../src/generated/prisma/client';
import type { GreenPointLedgerService } from '../../src/modules/green-coins/points/green-point-ledger.service';
import {
  DEFAULT_POINT_RULE,
  type GreenPointRulesService,
} from '../../src/modules/green-coins/points/green-point-rules.service';
import { OrderPointsListener } from '../../src/modules/green-coins/points/order-points.listener';

const USER_ID = '7d4f6f0e-2a59-4a8e-9a43-0b6f3f6b1c11';

function setup(subOrder: Record<string, unknown>, options: { earned?: { points: number } | null } = {}) {
  const tx = {
    referral: { updateMany: jest.fn() },
    subOrder: {
      findUniqueOrThrow: jest.fn().mockResolvedValue(subOrder),
      findMany: jest.fn().mockResolvedValue([
        { id: 'sub-a', pointDiscount: { toString: () => '1500' } },
        { id: 'sub-b', pointDiscount: { toString: () => '1500' } },
      ]),
    },
    greenPointTransaction: { findUnique: jest.fn().mockResolvedValue(options.earned ?? null) },
  };
  const ledger = {
    credit: jest.fn().mockResolvedValue({ applied: true }),
    debit: jest.fn().mockResolvedValue({ applied: true }),
  };
  const rules = {
    active: jest.fn().mockResolvedValue({ id: 'rule-1', version: 1, ...DEFAULT_POINT_RULE }),
  };
  const listener = new OrderPointsListener(
    ledger as unknown as GreenPointLedgerService,
    rules as unknown as GreenPointRulesService,
  );
  return { listener, ledger, referral: tx.referral, tx: tx as unknown as Prisma.TransactionClient };
}

const money = (value: number) => ({ toString: () => String(value) });
const event = (tx: Prisma.TransactionClient) => ({
  tx,
  subOrderId: 'sub-a',
  masterOrderId: 'order-1',
  userId: USER_ID,
  occurredAt: new Date(),
});

describe('OrderPointsListener — order.delivered (UC-08)', () => {
  it('cộng điểm theo quy tắc đang áp dụng với khóa earn:{subOrderId}', async () => {
    const { listener, ledger, tx } = setup({
      subtotal: money(259_000),
      voucherDiscount: money(0),
      pointDiscount: money(0),
      shippingMethod: 'GREEN',
      ecoPackaging: true,
      packagingOption: { isEco: true },
    });

    await listener.onSubOrderDelivered(event(tx));

    expect(ledger.credit).toHaveBeenCalledWith(tx, {
      userId: USER_ID,
      points: 42,
      type: 'EARN',
      idempotencyKey: 'earn:sub-a',
      masterOrderId: 'order-1',
      subOrderId: 'sub-a',
      ruleId: 'rule-1',
      note: 'Giao thành công: 25 điểm gốc, +12 giao xanh, +5 bao bì xanh',
    });
  });

  it('xác nhận lời mời dù đơn không phát sinh điểm và không ghi bút toán 0 điểm', async () => {
    const { listener, ledger, referral, tx } = setup({
      subtotal: money(5_000),
      voucherDiscount: money(0),
      pointDiscount: money(0),
      shippingMethod: 'STANDARD',
      ecoPackaging: false,
      packagingOption: null,
    });

    const delivered = event(tx);
    await expect(listener.onSubOrderDelivered(delivered)).resolves.toBeNull();
    expect(referral.updateMany).toHaveBeenCalledWith({
      where: { inviteeId: USER_ID, status: 'PENDING' },
      data: { status: 'QUALIFIED', qualifiedAt: delivered.occurredAt },
    });
    expect(ledger.credit).not.toHaveBeenCalled();
  });
});

describe('OrderPointsListener — sub-order.cancelled (UC-07)', () => {
  it('hoàn đúng phần điểm đã dùng của đơn con bị hủy, chưa từng giao → không thu hồi', async () => {
    const { listener, ledger, tx } = setup({});

    await expect(
      listener.onSubOrderCancelled({ ...event(tx), wasDelivered: false, reason: 'Đặt nhầm' }),
    ).resolves.toBe(15);
    expect(ledger.credit).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ points: 15, type: 'REFUND', idempotencyKey: 'refund:sub-a' }),
    );
    expect(ledger.debit).not.toHaveBeenCalled();
  });

  it('đơn con đã được cộng điểm → thu hồi (cho phép trừ một phần)', async () => {
    const { listener, ledger, tx } = setup({}, { earned: { points: 30 } });

    await listener.onSubOrderCancelled({ ...event(tx), wasDelivered: true, reason: 'Hoàn hàng' });
    expect(ledger.debit).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ points: 30, type: 'REVOKE', idempotencyKey: 'revoke:sub-a' }),
      { allowPartial: true },
    );
  });
});
