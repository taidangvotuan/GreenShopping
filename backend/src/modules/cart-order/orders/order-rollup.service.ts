import type { Prisma } from '../../../generated/prisma/client';
import { releaseRedemption } from '../../promotion/promotions/release-redemption';
import { rollUpOrder } from '../sub-orders/sub-order.fsm';

/**
 * Tổng hợp trạng thái đơn tổng sau mỗi lần một đơn con đổi trạng thái (UC-16). Gọi TRONG transaction đã khóa
 * dòng master_order (SELECT ... FOR UPDATE) để các đơn con của cùng đơn tổng cập nhật tuần tự.
 *
 * COD: khi mọi đơn con còn hiệu lực đã giao (bỏ qua đơn con đã hủy), giao dịch chờ đối soát thủ công
 * (PENDING_MANUAL_RECONCILIATION) — không tự đánh dấu SUCCEEDED (NV-01), trừ khi số còn phải thu đã về 0
 * (COD-01). Vận đơn Ahamove Staging chỉ là thử nghiệm nên không chứng minh đã thu tiền → giữ nguyên PENDING.
 */
export async function refreshMasterOrder(db: Prisma.TransactionClient, masterOrderId: string) {
  const siblings = await db.subOrder.findMany({
    where: { masterOrderId },
    select: { status: true, shipment: { select: { provider: true } } },
  });
  const status = rollUpOrder(siblings.map((subOrder) => subOrder.status));
  const { payment } = await db.masterOrder.update({
    where: { id: masterOrderId },
    data: { status },
    select: { payment: true },
  });
  if (status === 'CANCELLED') {
    await releaseRedemption(db, masterOrderId);
    return status;
  }
  const active = siblings.filter((subOrder) => subOrder.status !== 'CANCELLED');
  if (
    status === 'COMPLETED' &&
    payment?.method === 'COD' &&
    payment.status === 'PENDING' &&
    !active.some((subOrder) => subOrder.shipment?.provider === 'AHAMOVE_STAGING')
  ) {
    // COD-01: các đơn con có tiền đều đã hủy nên không còn tiền thu hộ để đối soát (đối soát từ chối số
    // tiền 0) → kết thúc như đơn 0 ₫ lúc đặt hàng (SUCCEEDED, có resolvedAt), không kẹt ở "Chờ đối soát".
    const nothingToCollect = payment.amount.isZero();
    const next = nothingToCollect ? 'SUCCEEDED' : 'PENDING_MANUAL_RECONCILIATION';
    await db.payment.update({
      where: { id: payment.id },
      data: {
        status: next,
        ...(nothingToCollect && { resolvedAt: new Date() }),
        events: { create: { status: next } },
      },
    });
  }
  return status;
}

/** Khóa dòng đơn tổng để mọi cập nhật đơn con của nó chạy tuần tự (dùng chung cho vận chuyển, hủy, đối soát). */
export async function lockMasterOrder(db: Prisma.TransactionClient, masterOrderId: string) {
  await db.$queryRaw`SELECT master_order_id FROM master_order WHERE master_order_id = ${masterOrderId} FOR UPDATE`;
}
