import type { Prisma } from '../../../generated/prisma/client';

/** Chỉ gọi khi đơn tổng chuyển sang CANCELLED, trong cùng giao dịch với thay đổi trạng thái. */
export async function releaseRedemption(db: Prisma.TransactionClient, masterOrderId: string) {
  await db.promotionRedemption.updateMany({
    where: { masterOrderId, status: 'APPLIED' },
    data: { status: 'RELEASED', releasedAt: new Date() },
  });
}
