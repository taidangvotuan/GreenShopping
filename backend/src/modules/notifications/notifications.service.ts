import { Injectable } from '@nestjs/common';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-request.interface';
import type { PaymentStatus, Prisma, Promotion, SubOrderStatus } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { accountPromotions, eligibilityError } from '../promotion/promotions/promotions.service';
import { EXPIRING_SOON_DAYS, GreenDossierService } from '../shop-product/certifications/green-dossier.service';
import {
  ahamoveRecreationsLeft,
  carrierCancelled,
  countCarrierCancellations,
  MAX_AHAMOVE_RECREATIONS,
} from '../shipment-carbon/shipments/ahamove-dispatch.service';
import type { NotificationDto, NotificationListDto } from './dto/notification-response.dto';

export const NOTIFICATION_LIMIT = 20;

const DAY_MS = 24 * 60 * 60 * 1000;
const WINDOW_MS = 30 * DAY_MS;

const vnd = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' });
const coins = new Intl.NumberFormat('vi-VN');
const orderCode = (id: string) => `GS-${id.slice(0, 8).toUpperCase()}`;
/** 'YYYY-MM-DD' → dd/mm/yyyy (cách hiển thị ngày thống nhất trên giao diện). */
const viDate = (date: string) => date.split('-').reverse().join('/');
const noteOf = (label: string | null, note: string | null) => (label && note ? `. ${label}: ${note}` : '');

const claimReviews = {
  APPROVED: { title: 'Tuyên bố xanh đã được duyệt', label: null },
  REJECTED: { title: 'Tuyên bố xanh bị từ chối', label: 'Lý do' },
  NEEDS_INFO: { title: 'Tuyên bố xanh cần bổ sung', label: 'Cần bổ sung' },
} as const;

const paymentTitles: Partial<Record<PaymentStatus, string>> = {
  SUCCEEDED: 'Thanh toán thành công',
  FAILED: 'Thanh toán không thành công',
  EXPIRED: 'Đã hết hạn thanh toán',
  CANCELLED: 'Thanh toán đã bị hủy',
};
const deliveryTitles: Partial<Record<SubOrderStatus, string>> = {
  READY: 'Shop đã chuẩn bị xong hàng',
  IN_TRANSIT: 'Đơn hàng đang được vận chuyển',
  OUT_FOR_DELIVERY: 'Đơn hàng đang giao đến bạn',
  DELIVERED: 'Giao hàng thành công',
  DELIVERY_FAILED: 'Giao hàng chưa thành công',
  CANCELLED: 'Đơn hàng đã bị hủy',
};

type Entry = Omit<NotificationDto, 'unread'>;

const statusEventSelect = {
  id: true,
  status: true,
  source: true,
  createdAt: true,
  note: true,
  subOrder: {
    select: {
      shopName: true,
      masterOrderId: true,
      grandTotal: true,
      history: { orderBy: { id: 'asc' }, select: { id: true, status: true, source: true } },
    },
  },
} as const satisfies Prisma.OrderStatusEventSelect;
type StatusEvent = Prisma.OrderStatusEventGetPayload<{ select: typeof statusEventSelect }>;

/** Dòng ghi chú giữ nguyên trạng thái (hãng hủy trước khi lấy hàng, chuyển giao mô phỏng) không phải tiến độ mới. */
function changesStatus({ id, status, subOrder: { history } }: StatusEvent) {
  return history[history.findIndex((event) => event.id === id) - 1]?.status !== status;
}

const describe = ({ subOrder }: StatusEvent) => `${orderCode(subOrder.masterOrderId)} · ${subOrder.shopName}`;

/** Ahamove hủy trước khi lấy hàng: đơn giữ READY, chờ bấm Tạo lại vận đơn; hết lượt thì phải đổi cách giao. */
function carrierCancellation(event: StatusEvent, whenExhausted: string) {
  const left = ahamoveRecreationsLeft(
    countCarrierCancellations(event.subOrder.history.filter(({ id }) => id <= event.id)),
  );
  return left
    ? {
        title: 'Ahamove hủy vận đơn, cần tạo lại',
        message: `${describe(event)} · Còn ${left}/${MAX_AHAMOVE_RECREATIONS} lần tạo lại`,
      }
    : { title: 'Ahamove hủy vận đơn, hết lượt tạo lại', message: `${describe(event)} · ${whenExhausted}` };
}

const reasonOf = ({ note }: StatusEvent) => (note ? `. Lý do: ${note}` : '');

/**
 * R-06: mốc báo một voucher là lúc khách bắt đầu dùng được nó, muộn nhất trong: lúc Admin tạo, lúc bắt đầu,
 * lúc Admin bật lại (activated_at) và, với voucher REFERRER, lúc lời mời thứ min_referrals đủ điều kiện
 * (xếp qualified_at tăng dần; lời mời đủ điều kiện sau đó không dời mốc). qualified_at NULL coi như rất cũ.
 */
export function promotionNoticeAt(
  promotion: Pick<Promotion, 'createdAt' | 'startsAt' | 'activatedAt' | 'eligibility' | 'minReferrals'>,
  qualifiedAt: readonly (Date | null)[],
): Date {
  const times = [promotion.createdAt.getTime(), promotion.startsAt.getTime()];
  if (promotion.activatedAt) times.push(promotion.activatedAt.getTime());
  if (promotion.eligibility === 'REFERRER') {
    const reached = qualifiedAt
      .map((at) => at?.getTime() ?? Number.NEGATIVE_INFINITY)
      .toSorted((a, b) => a - b)[Math.max(promotion.minReferrals, 1) - 1];
    if (reached !== undefined) times.push(reached);
  }
  return new Date(Math.max(...times));
}

/**
 * Chuông thông báo. Nội dung dựng từ các bảng lịch sử đã ghi cùng transaction với nghiệp vụ
 * (payment_event, order_status_event, refund, promotion, green_point_transaction, kết quả duyệt hồ sơ xanh),
 * nên không thể thiếu hay lệch so với nghiệp vụ.
 *  - Khách: thanh toán, hoàn tiền, tiến độ giao, khuyến mãi, Green Coins được cộng/hoàn.
 *  - Người bán: việc cần làm với đơn của shop mình (đơn mới, đơn bị hủy, hãng hủy vận đơn); kết quả duyệt minh chứng,
 *    tuyên bố xanh và chứng nhận/minh chứng sắp hết hạn hoặc đã hết hạn.
 *  - Staff/Admin: giao thất bại, hãng hủy vận đơn; riêng Admin có yêu cầu hoàn tiền (khớp quyền trang Thanh toán).
 */
@Injectable()
export class NotificationsService {
  constructor(
    private readonly db: PrismaService,
    private readonly dossiers: GreenDossierService,
  ) {}

  async list(user: AuthenticatedUser, now = new Date()): Promise<NotificationListDto> {
    const { userId, roles } = user;
    const isAdmin = roles.includes('ADMIN');
    const [state, ...sources] = await Promise.all([
      this.db.notificationState.findUnique({ where: { userId } }),
      ...(roles.includes('CUSTOMER')
        ? [
            this.payments(userId, now),
            this.codOrders(userId, now),
            this.refunds(userId, now),
            this.deliveries(userId, now),
            this.promotions(userId, now),
            this.greenCoins(userId, now),
          ]
        : []),
      ...(roles.includes('SELLER') ? [this.shopOrders(userId, now), this.greenDossier(user, now)] : []),
      ...(isAdmin || roles.includes('STAFF') ? [this.deliveryIssues(now)] : []),
      ...(isAdmin ? [this.refundRequests(now)] : []),
    ]);
    const items = sources
      .flat()
      .toSorted((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, NOTIFICATION_LIMIT)
      .map((entry) => ({ ...entry, unread: !state || entry.createdAt > state.seenAt }));
    return { items, unreadCount: items.filter((item) => item.unread).length };
  }

  /** Mốc đã xem chỉ tiến tới: hai tab gửi lệch thứ tự không làm thông báo cũ hiện lại là chưa đọc. */
  async markSeen(userId: string, until: Date, now = new Date()) {
    const seenAt = until > now ? now : until;
    await this.db.notificationState.createMany({ data: { userId, seenAt }, skipDuplicates: true });
    await this.db.notificationState.updateMany({ where: { userId, seenAt: { lt: seenAt } }, data: { seenAt } });
    return { seen: true };
  }

  private async payments(userId: string, now: Date): Promise<Entry[]> {
    const events = await this.db.paymentEvent.findMany({
      where: {
        createdAt: since(now),
        status: { in: Object.keys(paymentTitles) as PaymentStatus[] },
        payment: { method: { not: 'COD' }, masterOrder: { userId } },
      },
      orderBy: { id: 'desc' },
      take: NOTIFICATION_LIMIT,
      select: {
        id: true,
        status: true,
        createdAt: true,
        payment: { select: { method: true, amount: true, masterOrderId: true } },
      },
    });
    return events.map(({ id, status, createdAt, payment }) => ({
      id: `payment:${id}`,
      type: 'PAYMENT',
      title: paymentTitles[status] ?? '',
      message: `${orderCode(payment.masterOrderId)} · ${vnd.format(Number(payment.amount))} qua ${payment.method === 'VNPAY' ? 'VNPAY' : 'cổng mô phỏng'}`,
      href: `/orders/${payment.masterOrderId}`,
      createdAt,
    }));
  }

  private async codOrders(userId: string, now: Date): Promise<Entry[]> {
    const orders = await this.db.masterOrder.findMany({
      where: { userId, createdAt: since(now), payment: { method: 'COD' } },
      orderBy: { createdAt: 'desc' },
      take: NOTIFICATION_LIMIT,
      select: { id: true, createdAt: true, grandTotal: true },
    });
    return orders.map(({ id, createdAt, grandTotal }) => ({
      id: `order:${id}`,
      type: 'PAYMENT',
      title: 'Đặt hàng thành công',
      message: `${orderCode(id)} · ${vnd.format(Number(grandTotal))}, thanh toán khi nhận hàng`,
      href: `/orders/${id}`,
      createdAt,
    }));
  }

  private async refunds(userId: string, now: Date): Promise<Entry[]> {
    const refunds = await this.db.refund.findMany({
      where: { status: 'COMPLETED', processedAt: since(now), subOrder: { masterOrder: { userId } } },
      orderBy: { processedAt: 'desc' },
      take: NOTIFICATION_LIMIT,
      select: {
        id: true,
        amount: true,
        processedAt: true,
        subOrder: { select: { shopName: true, masterOrderId: true } },
      },
    });
    return refunds.flatMap(({ id, amount, processedAt, subOrder }) =>
      processedAt
        ? {
            id: `refund:${id}`,
            type: 'PAYMENT' as const,
            title: 'Đã hoàn tiền',
            message: `${orderCode(subOrder.masterOrderId)} · ${vnd.format(Number(amount))} từ ${subOrder.shopName}`,
            href: `/orders/${subOrder.masterOrderId}`,
            createdAt: processedAt,
          }
        : [],
    );
  }

  private async deliveries(userId: string, now: Date): Promise<Entry[]> {
    const events = await this.statusEvents(now, {
      subOrder: { masterOrder: { userId } },
      OR: [
        { status: { in: ['READY', 'IN_TRANSIT', 'OUT_FOR_DELIVERY', 'DELIVERED', 'DELIVERY_FAILED'] } },
        // Khách tự hủy thì đã biết; hủy do thanh toán lỗi (không có source) đã báo ở phần thanh toán.
        { status: 'CANCELLED', source: { in: ['SELLER', 'MANUAL'] } },
      ],
    });
    return events.filter(changesStatus).map((event) => ({
      id: `delivery:${event.id}`,
      type: 'DELIVERY',
      title: deliveryTitles[event.status] ?? '',
      message: `${describe(event)}${event.status === 'CANCELLED' ? reasonOf(event) : ''}`,
      href: `/orders/${event.subOrder.masterOrderId}`,
      createdAt: event.createdAt,
    }));
  }

  private async shopOrders(ownerId: string, now: Date): Promise<Entry[]> {
    const events = await this.statusEvents(now, {
      subOrder: { shop: { ownerId } },
      // Người bán tự hủy (SELLER) thì đã biết; PROCESSING = đơn COD vừa đặt hoặc đơn online vừa trả tiền xong.
      OR: [
        { status: 'PROCESSING' },
        { status: 'CANCELLED', source: { in: ['CUSTOMER', 'MANUAL'] } },
        carrierCancelled,
      ],
    });
    return events.map((event) => {
      const base = { id: `shop:${event.id}`, href: '/seller/shipments', createdAt: event.createdAt };
      if (event.status === 'PROCESSING') {
        const total = vnd.format(Number(event.subOrder.grandTotal));
        return { ...base, type: 'ORDER', title: 'Đơn hàng mới', message: `${describe(event)} · ${total}` };
      }
      if (event.status === 'CANCELLED') {
        const title = event.source === 'CUSTOMER' ? 'Khách đã hủy đơn' : 'Đơn đã hủy, hàng hoàn về shop';
        return { ...base, type: 'ORDER', title, message: `${describe(event)}${reasonOf(event)}` };
      }
      return { ...base, type: 'DELIVERY', ...carrierCancellation(event, 'Chờ điều phối chuyển cách giao') };
    });
  }

  private async deliveryIssues(now: Date): Promise<Entry[]> {
    const events = await this.statusEvents(now, { OR: [{ status: 'DELIVERY_FAILED' }, carrierCancelled] });
    return events
      .filter((event) => event.status === 'READY' || changesStatus(event))
      .map((event) => ({
        id: `ops:${event.id}`,
        type: 'DELIVERY',
        ...(event.status === 'READY'
          ? carrierCancellation(event, 'Cần chuyển sang giao mô phỏng')
          : { title: 'Giao thất bại, cần xử lý', message: describe(event) }),
        href: '/admin/shipments',
        createdAt: event.createdAt,
      }));
  }

  private async refundRequests(now: Date): Promise<Entry[]> {
    const refunds = await this.db.refund.findMany({
      where: { createdAt: since(now) },
      orderBy: { createdAt: 'desc' },
      take: NOTIFICATION_LIMIT,
      select: {
        id: true,
        amount: true,
        status: true,
        reason: true,
        createdAt: true,
        subOrder: { select: { shopName: true, masterOrderId: true } },
      },
    });
    return refunds.map(({ id, amount, status, reason, createdAt, subOrder }) => {
      const pending = status === 'PENDING';
      return {
        id: `refund-request:${id}`,
        type: 'PAYMENT',
        title: pending ? 'Yêu cầu hoàn tiền mới' : 'Yêu cầu hoàn tiền (đã xử lý)',
        message: `${orderCode(subOrder.masterOrderId)} · ${subOrder.shopName} · ${vnd.format(Number(amount))}. Lý do hủy: ${reason}`,
        // Trang Thanh toán mở sẵn bộ lọc "Chờ xử lý" nên yêu cầu đã xong dẫn thẳng tới đơn.
        href: pending ? '/admin/payments' : `/admin/orders/${subOrder.masterOrderId}`,
        createdAt,
      };
    });
  }

  /** X-01: Green Coins được cộng khi đơn con giao thành công (EARN) hoặc được hoàn (REFUND), đọc từ sổ cái điểm. */
  private async greenCoins(userId: string, now: Date): Promise<Entry[]> {
    const entries = await this.db.greenPointTransaction.findMany({
      where: { account: { userId }, type: { in: ['EARN', 'REFUND'] }, createdAt: since(now) },
      orderBy: { createdAt: 'desc' },
      take: NOTIFICATION_LIMIT,
      select: { id: true, type: true, points: true, masterOrderId: true, note: true, createdAt: true },
    });
    return entries.map(({ id, type, points, masterOrderId, note, createdAt }) => {
      const order = masterOrderId ? ` · ${orderCode(masterOrderId)}` : '';
      return {
        id: `green-coins:${id}`,
        type: 'GREEN_COINS' as const,
        title: type === 'EARN' ? 'Bạn được cộng Green Coins' : 'Đã hoàn Green Coins',
        message: `+${coins.format(points)} Green Coins${order}${type === 'REFUND' && note ? ` · ${note}` : ''}`,
        href: '/account/green-coins',
        createdAt,
      };
    });
  }

  /**
   * X-01: hồ sơ xanh của shop. Kết quả duyệt minh chứng / tuyên bố xanh lấy mốc reviewed_at trên chính dòng hồ sơ
   * (bảng chỉ giữ kết quả gần nhất: tuyên bố sửa lại về PENDING thì tin cũ không còn). Hạn hiệu lực dùng lại
   * GreenDossierService.alerts: sắp hết hạn tính từ (ngày hết hạn − EXPIRING_SOON_DAYS), đã hết hạn tính từ ngày hết hạn.
   */
  private async greenDossier(actor: AuthenticatedUser, now: Date): Promise<Entry[]> {
    const owned = { product: { shop: { ownerId: actor.userId } } };
    const [evidences, claims, alerts] = await Promise.all([
      this.db.productGreenEvidence.findMany({
        where: { ...owned, reviewedAt: since(now), verificationStatus: { in: ['APPROVED', 'REJECTED'] } },
        orderBy: { reviewedAt: 'desc' },
        take: NOTIFICATION_LIMIT,
        select: {
          id: true,
          verificationStatus: true,
          reviewedAt: true,
          reviewNote: true,
          productId: true,
          product: { select: { name: true } },
          criterion: { select: { name: true } },
        },
      }),
      this.db.greenClaim.findMany({
        where: { ...owned, reviewedAt: since(now), status: { in: ['APPROVED', 'REJECTED', 'NEEDS_INFO'] } },
        orderBy: { reviewedAt: 'desc' },
        take: NOTIFICATION_LIMIT,
        select: {
          id: true,
          status: true,
          reviewedAt: true,
          reviewNote: true,
          claimTitle: true,
          productId: true,
          product: { select: { name: true } },
        },
      }),
      this.dossiers.alerts(actor, now),
    ]);

    const reviewed = evidences.flatMap((item) => {
      if (!item.reviewedAt) return [];
      const rejected = item.verificationStatus === 'REJECTED';
      return {
        id: `evidence-review:${item.id}`,
        type: 'GREEN_DOSSIER' as const,
        title: rejected ? 'Minh chứng bị từ chối' : 'Minh chứng đã được duyệt',
        message: `${item.product.name} · Tiêu chí ${item.criterion.name}${noteOf(rejected ? 'Lý do' : null, item.reviewNote)}`,
        href: `/seller/products/${item.productId}`,
        createdAt: item.reviewedAt,
      };
    });
    const claimed = claims.flatMap((item) => {
      const review = claimReviews[item.status as keyof typeof claimReviews];
      if (!review || !item.reviewedAt) return [];
      return {
        id: `claim-review:${item.id}`,
        type: 'GREEN_DOSSIER' as const,
        title: review.title,
        message: `${item.product.name} · "${item.claimTitle}"${noteOf(review.label, item.reviewNote)}`,
        href: `/seller/products/${item.productId}`,
        createdAt: item.reviewedAt,
      };
    });
    const oldest = now.getTime() - WINDOW_MS;
    const expiring = alerts.flatMap((alert) => {
      if ((alert.type !== 'EXPIRING_SOON' && alert.type !== 'EXPIRED') || !alert.date) return [];
      const until = new Date(`${alert.date}T00:00:00.000Z`);
      const soon = alert.type === 'EXPIRING_SOON';
      const createdAt = soon ? new Date(until.getTime() - EXPIRING_SOON_DAYS * DAY_MS) : until;
      if (createdAt.getTime() < oldest || createdAt > now) return [];
      return {
        id: `green-expiry:${alert.type}:${alert.itemId}`,
        type: 'GREEN_DOSSIER' as const,
        title: `${alert.title} ${soon ? 'sắp hết hạn' : 'đã hết hạn'}`,
        message: `${alert.productName} · ${soon ? 'Hết hạn ngày' : 'Hết hạn từ ngày'} ${viDate(alert.date)}`,
        href: `/seller/products/${alert.productId}`,
        createdAt,
      };
    });
    return [...reviewed, ...claimed, ...expiring];
  }

  private statusEvents(now: Date, where: Prisma.OrderStatusEventWhereInput) {
    return this.db.orderStatusEvent.findMany({
      where: { ...where, createdAt: since(now) },
      orderBy: { id: 'desc' },
      take: NOTIFICATION_LIMIT,
      select: statusEventSelect,
    });
  }

  private async promotions(userId: string, now: Date): Promise<Entry[]> {
    const oldest = now.getTime() - WINDOW_MS;
    const offers = await accountPromotions(this.db, userId);
    const qualifiedAt = offers.some(({ promotion }) => promotion.eligibility === 'REFERRER')
      ? (
          await this.db.referral.findMany({
            where: { inviterId: userId, status: 'QUALIFIED' },
            select: { qualifiedAt: true },
          })
        ).map((referral) => referral.qualifiedAt)
      : [];
    return offers.flatMap(({ promotion, account }) => {
      const createdAt = promotionNoticeAt(promotion, qualifiedAt);
      if (createdAt.getTime() < oldest || eligibilityError(promotion, account)) return [];
      return {
        id: `promotion:${promotion.id}`,
        type: 'PROMOTION' as const,
        title: 'Ưu đãi dành cho bạn',
        message: `${promotion.name} · Mã ${promotion.code}`,
        href: '/promotions',
        createdAt,
      };
    });
  }
}

function since(now: Date) {
  return { gte: new Date(now.getTime() - WINDOW_MS) };
}
