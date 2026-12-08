import { Injectable } from '@nestjs/common';
import type { GreenPointTransactionType, Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';

const transactionSelect = {
  id: true,
  type: true,
  points: true,
  balanceAfter: true,
  note: true,
  createdAt: true,
  masterOrderId: true,
  subOrderId: true,
  subOrder: { select: { shopName: true } },
  rule: { select: { version: true } },
} satisfies Prisma.GreenPointTransactionSelect;

type TransactionRow = Prisma.GreenPointTransactionGetPayload<{ select: typeof transactionSelect }>;

const TYPES: GreenPointTransactionType[] = ['EARN', 'SPEND', 'REFUND', 'REVOKE', 'ADJUST'];

/** BigInt không tự chuyển JSON → trả số dư dạng chuỗi (giống GET /users/me/green-coins). */
function serialize(row: TransactionRow) {
  return { ...row, balanceAfter: row.balanceAfter.toString() };
}

function totalsByType(rows: { type: GreenPointTransactionType; _sum: { points: number | null } }[]) {
  const totals = Object.fromEntries(TYPES.map((type) => [type, 0])) as Record<
    GreenPointTransactionType,
    number
  >;
  for (const row of rows) totals[row.type] = row._sum.points ?? 0;
  return totals;
}

@Injectable()
export class GreenPointAccountsService {
  constructor(private readonly db: PrismaService) {}

  /** GET /me/green-points — số dư + lịch sử bút toán của khách đang đăng nhập (UC-08). */
  async history(userId: string, page: number, pageSize: number, type?: GreenPointTransactionType) {
    const account = await this.db.greenPointAccount.findUnique({
      where: { userId },
      select: { id: true, balance: true },
    });
    if (!account) {
      return { balance: '0', totals: totalsByType([]), items: [], total: 0, page, pageSize };
    }
    const where: Prisma.GreenPointTransactionWhereInput = { accountId: account.id, type };
    const [items, total, sums] = await this.db.$transaction([
      this.db.greenPointTransaction.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: transactionSelect,
      }),
      this.db.greenPointTransaction.count({ where }),
      this.db.greenPointTransaction.groupBy({
        by: ['type'],
        where: { accountId: account.id },
        orderBy: { type: 'asc' },
        _sum: { points: true },
      }),
    ]);
    return {
      balance: account.balance.toString(),
      totals: totalsByType(sums),
      items: items.map(serialize),
      total,
      page,
      pageSize,
    };
  }

  /** Tổng quan cho Admin/Staff: điểm đã phát, đã tiêu, đã hoàn, đã thu hồi, số dư đang lưu hành, giao dịch gần nhất. */
  async summary() {
    const [sums, outstanding, accounts, recent] = await this.db.$transaction([
      this.db.greenPointTransaction.groupBy({
        by: ['type'],
        orderBy: { type: 'asc' },
        _sum: { points: true },
      }),
      this.db.greenPointAccount.aggregate({ _sum: { balance: true } }),
      this.db.greenPointAccount.count({ where: { balance: { gt: 0 } } }),
      this.db.greenPointTransaction.findMany({
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 20,
        select: {
          ...transactionSelect,
          account: { select: { user: { select: { fullName: true, email: true } } } },
        },
      }),
    ]);
    return {
      totals: totalsByType(sums),
      outstandingBalance: (outstanding._sum.balance ?? 0n).toString(),
      accountsWithBalance: accounts,
      recent: recent.map(({ account, ...row }) => ({ ...serialize(row), user: account.user })),
    };
  }
}
