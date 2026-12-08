import { ConflictException, Injectable } from '@nestjs/common';
import type { GreenPointTransactionType, Prisma } from '../../../generated/prisma/client';

export interface LedgerEntry {
  userId: string;
  /** Độ lớn (> 0). Dấu do credit/debit quyết định. */
  points: number;
  type: GreenPointTransactionType;
  /** Khóa chống ghi trùng, vd. earn:{subOrderId}, spend:{masterOrderId}, refund:{subOrderId}. */
  idempotencyKey: string;
  masterOrderId?: string;
  subOrderId?: string;
  ruleId?: string | null;
  note?: string;
}

export interface DebitOptions {
  /** Thông điệp khi số dư không đủ. */
  insufficientMessage?: string;
  /** true: trừ tối đa phần số dư còn lại thay vì báo lỗi (dùng khi thu hồi điểm đã cộng). */
  allowPartial?: boolean;
}

export interface LedgerResult {
  /** false khi khóa đã được ghi trước đó (lặp lại thao tác/webhook) hoặc không còn gì để trừ. */
  applied: boolean;
  transactionId: string | null;
  points: number;
  balanceAfter: bigint;
}

/**
 * Sổ cái Green Coins — nơi DUY NHẤT thay đổi green_point_account.balance (UC-08, UC-07).
 * Mọi hàm nhận transaction của bên gọi (`tx`) để bút toán commit/rollback cùng nghiệp vụ gốc
 * (đặt hàng, giao thành công, hủy đơn). Mỗi lần ghi:
 *   1) khóa dòng tài khoản (SELECT ... FOR UPDATE) → các bút toán của một khách chạy tuần tự;
 *   2) nếu idempotency_key đã có → trả về applied = false, không đổi số dư (chống cộng/trừ trùng);
 *   3) cập nhật số dư (không âm, có thêm CHECK ở CSDL) và ghi một dòng green_point_transaction với balance_after.
 */
@Injectable()
export class GreenPointLedgerService {
  credit(tx: Prisma.TransactionClient, entry: LedgerEntry): Promise<LedgerResult> {
    return this.post(tx, entry, 1, {});
  }

  debit(
    tx: Prisma.TransactionClient,
    entry: LedgerEntry,
    options: DebitOptions = {},
  ): Promise<LedgerResult> {
    return this.post(tx, entry, -1, options);
  }

  private async post(
    tx: Prisma.TransactionClient,
    entry: LedgerEntry,
    sign: 1 | -1,
    options: DebitOptions,
  ): Promise<LedgerResult> {
    if (!Number.isSafeInteger(entry.points) || entry.points <= 0) {
      throw new Error(`Số điểm bút toán không hợp lệ: ${entry.points}`);
    }
    const account = await this.lockAccount(tx, entry.userId);
    const existing = await tx.greenPointTransaction.findUnique({
      where: { idempotencyKey: entry.idempotencyKey },
      select: { id: true, points: true, balanceAfter: true },
    });
    if (existing) {
      return {
        applied: false,
        transactionId: existing.id,
        points: existing.points,
        balanceAfter: existing.balanceAfter,
      };
    }

    let delta = BigInt(sign * entry.points);
    if (account.balance + delta < 0n) {
      if (!options.allowPartial) {
        throw new ConflictException(options.insufficientMessage ?? 'Số dư Điểm xanh không đủ.');
      }
      delta = -account.balance;
      if (delta === 0n) {
        return { applied: false, transactionId: null, points: 0, balanceAfter: account.balance };
      }
    }

    const balanceAfter = account.balance + delta;
    await tx.greenPointAccount.update({
      where: { id: account.id },
      data: { balance: balanceAfter },
    });
    const created = await tx.greenPointTransaction.create({
      data: {
        accountId: account.id,
        type: entry.type,
        points: Number(delta),
        balanceAfter,
        idempotencyKey: entry.idempotencyKey,
        masterOrderId: entry.masterOrderId,
        subOrderId: entry.subOrderId,
        ruleId: entry.ruleId ?? undefined,
        note: entry.note?.slice(0, 255),
      },
      select: { id: true },
    });
    return { applied: true, transactionId: created.id, points: Number(delta), balanceAfter };
  }

  private async lockAccount(tx: Prisma.TransactionClient, userId: string) {
    await tx.$queryRaw`SELECT account_id FROM green_point_account WHERE user_id = ${userId} FOR UPDATE`;
    const account = await tx.greenPointAccount.findUnique({
      where: { userId },
      select: { id: true, balance: true },
    });
    // Tài khoản tạo trước khi đăng ký tự mở ví điểm: mở ví số dư 0 ngay trong transaction.
    return account ?? tx.greenPointAccount.create({ data: { userId }, select: { id: true, balance: true } });
  }
}
