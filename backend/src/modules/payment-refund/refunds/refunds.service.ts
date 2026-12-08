import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, type RefundStatus } from '../../../generated/prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';

const refundInclude = {
  subOrder: { select: { id: true, shopName: true, masterOrderId: true, status: true } },
  payment: { select: { method: true, vnpayTransactionNo: true } },
  requestedBy: { select: { fullName: true, email: true } },
  processedBy: { select: { fullName: true, email: true } },
} as const satisfies Prisma.RefundInclude;

/**
 * UC-19 — hoàn tiền cho đơn con đã thanh toán online rồi bị hủy. Refund được tạo tự động khi hủy
 * (cancelSubOrderInTransaction). Ranh giới demo/tiền thật: hệ thống KHÔNG gọi API hoàn tiền của VNPAY/cổng thật;
 * Admin hoàn thủ công ngoài hệ thống rồi bấm xác nhận để ghi nhận COMPLETED (có audit log).
 */
@Injectable()
export class RefundsService {
  constructor(private readonly db: PrismaService) {}

  async list(page: number, status?: RefundStatus) {
    const where: Prisma.RefundWhereInput = { status };
    const [items, total] = await this.db.$transaction([
      this.db.refund.findMany({
        where,
        include: refundInclude,
        orderBy: [{ status: 'asc' }, { createdAt: 'desc' }, { id: 'desc' }],
        take: 25,
        skip: (page - 1) * 25,
      }),
      this.db.refund.count({ where }),
    ]);
    return { items, total, pageSize: 25 };
  }

  async complete(actorUserId: string, id: string, note?: string) {
    return this.db.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT refund_id FROM refund WHERE refund_id = ${id} FOR UPDATE`;
        const refund = await tx.refund.findUnique({ where: { id } });
        if (!refund) throw new NotFoundException('Không tìm thấy yêu cầu hoàn tiền.');
        if (refund.status === 'COMPLETED') {
          return tx.refund.findUniqueOrThrow({ where: { id }, include: refundInclude });
        }
        const now = new Date();
        const updated = await tx.refund.update({
          where: { id },
          data: {
            status: 'COMPLETED',
            processedById: actorUserId,
            processedAt: now,
            processNote: note || undefined,
          },
          include: refundInclude,
        });
        await tx.auditLog.create({
          data: {
            actorUserId,
            action: 'REFUND_COMPLETED',
            entityType: 'REFUND',
            entityId: id,
            oldValue: { status: refund.status },
            newValue: {
              status: 'COMPLETED',
              amount: refund.amount.toString(),
              subOrderId: refund.subOrderId,
              processedAt: now.toISOString(),
            },
            note: note || undefined,
          },
        });
        return updated;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
  }
}
