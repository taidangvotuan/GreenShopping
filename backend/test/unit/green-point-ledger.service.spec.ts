import { ConflictException } from '@nestjs/common';
import type { Prisma } from '../../src/generated/prisma/client';
import { GreenPointLedgerService } from '../../src/modules/green-coins/points/green-point-ledger.service';

const USER_ID = '7d4f6f0e-2a59-4a8e-9a43-0b6f3f6b1c11';
const ACCOUNT_ID = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';

function tx(options: { balance?: bigint | null; existing?: { id: string; points: number; balanceAfter: bigint } }) {
  const client = {
    $queryRaw: jest.fn(),
    greenPointAccount: {
      findUnique: jest
        .fn()
        .mockResolvedValue(
          options.balance === null ? null : { id: ACCOUNT_ID, balance: options.balance ?? 0n },
        ),
      create: jest.fn().mockResolvedValue({ id: ACCOUNT_ID, balance: 0n }),
      update: jest.fn(),
    },
    greenPointTransaction: {
      findUnique: jest.fn().mockResolvedValue(options.existing ?? null),
      create: jest.fn().mockResolvedValue({ id: 'tx-1' }),
    },
  };
  return client as typeof client & Prisma.TransactionClient;
}

const earn = {
  userId: USER_ID,
  points: 30,
  type: 'EARN' as const,
  idempotencyKey: 'earn:sub-1',
  subOrderId: 'sub-1',
  masterOrderId: 'order-1',
  ruleId: 'rule-1',
};

describe('GreenPointLedgerService — sổ cái Green Coins', () => {
  const ledger = new GreenPointLedgerService();

  it('cộng điểm: khóa tài khoản, cập nhật số dư và ghi bút toán kèm balance_after', async () => {
    const client = tx({ balance: 100n });

    await expect(ledger.credit(client, earn)).resolves.toEqual({
      applied: true,
      transactionId: 'tx-1',
      points: 30,
      balanceAfter: 130n,
    });
    expect(client.$queryRaw).toHaveBeenCalledTimes(1);
    expect(client.greenPointAccount.update).toHaveBeenCalledWith({
      where: { id: ACCOUNT_ID },
      data: { balance: 130n },
    });
    expect(client.greenPointTransaction.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        accountId: ACCOUNT_ID,
        type: 'EARN',
        points: 30,
        balanceAfter: 130n,
        idempotencyKey: 'earn:sub-1',
        ruleId: 'rule-1',
      }),
      select: { id: true },
    });
  });

  it('lặp lại cùng idempotency_key → không cộng lần 2 (webhook/thao tác lặp)', async () => {
    const client = tx({ balance: 130n, existing: { id: 'tx-1', points: 30, balanceAfter: 130n } });

    await expect(ledger.credit(client, earn)).resolves.toMatchObject({ applied: false, transactionId: 'tx-1' });
    expect(client.greenPointAccount.update).not.toHaveBeenCalled();
    expect(client.greenPointTransaction.create).not.toHaveBeenCalled();
  });

  it('trừ điểm vượt số dư → 409 với thông điệp của bên gọi, số dư không âm', async () => {
    const client = tx({ balance: 10n });

    await expect(
      ledger.debit(
        client,
        { ...earn, type: 'SPEND', idempotencyKey: 'spend:order-1', points: 11 },
        { insufficientMessage: 'Số dư Điểm xanh đã thay đổi.' },
      ),
    ).rejects.toThrow(new ConflictException('Số dư Điểm xanh đã thay đổi.'));
    expect(client.greenPointAccount.update).not.toHaveBeenCalled();
  });

  it('trừ điểm hợp lệ → bút toán âm', async () => {
    const client = tx({ balance: 50n });

    await expect(
      ledger.debit(client, { ...earn, type: 'SPEND', idempotencyKey: 'spend:order-1', points: 20 }),
    ).resolves.toMatchObject({ applied: true, points: -20, balanceAfter: 30n });
  });

  it('thu hồi cho phép trừ một phần khi khách đã tiêu bớt điểm', async () => {
    const client = tx({ balance: 12n });

    await expect(
      ledger.debit(
        client,
        { ...earn, type: 'REVOKE', idempotencyKey: 'revoke:sub-1', points: 30 },
        { allowPartial: true },
      ),
    ).resolves.toMatchObject({ applied: true, points: -12, balanceAfter: 0n });
  });

  it('thu hồi khi số dư 0 → không ghi bút toán 0 điểm', async () => {
    const client = tx({ balance: 0n });

    await expect(
      ledger.debit(
        client,
        { ...earn, type: 'REVOKE', idempotencyKey: 'revoke:sub-1', points: 30 },
        { allowPartial: true },
      ),
    ).resolves.toMatchObject({ applied: false, points: 0 });
    expect(client.greenPointTransaction.create).not.toHaveBeenCalled();
  });

  it('tài khoản cũ chưa có ví điểm → tự mở ví số dư 0 trong transaction', async () => {
    const client = tx({ balance: null });

    await ledger.credit(client, earn);
    expect(client.greenPointAccount.create).toHaveBeenCalledWith({
      data: { userId: USER_ID },
      select: { id: true, balance: true },
    });
  });

  it.each([0, -5, 1.5])('từ chối số điểm không hợp lệ %s', async (points) => {
    await expect(ledger.credit(tx({ balance: 0n }), { ...earn, points })).rejects.toThrow(
      'Số điểm bút toán không hợp lệ',
    );
  });
});
