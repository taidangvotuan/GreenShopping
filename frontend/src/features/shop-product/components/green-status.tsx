import { StatusBadge } from '../../cart-order/components/order-status-timeline';
import type {
  CategoryStatus,
  ClaimStatus,
  ClaimType,
  GreenEvaluationStatus,
  ProductStatus,
  ShopStatus,
  VerificationStatus,
} from '../types';

type Tone = 'neutral' | 'green' | 'amber' | 'red' | 'blue' | 'purple';
type Labeled = { label: string; tone: Tone };

export const productStatusMeta: Record<ProductStatus, Labeled> = {
  DRAFT: { label: 'Bản nháp', tone: 'neutral' },
  PENDING_REVIEW: { label: 'Chờ duyệt', tone: 'amber' },
  ACTIVE: { label: 'Đang bán', tone: 'green' },
  HIDDEN: { label: 'Đang ẩn', tone: 'blue' },
  SUSPENDED: { label: 'Bị tạm gỡ', tone: 'red' },
};

export const shopStatusMeta: Record<ShopStatus, Labeled> = {
  PENDING: { label: 'Chờ duyệt', tone: 'amber' },
  ACTIVE: { label: 'Đang hoạt động', tone: 'green' },
  SUSPENDED: { label: 'Tạm ngưng', tone: 'red' },
  REJECTED: { label: 'Bị từ chối', tone: 'red' },
};

export const verificationMeta: Record<VerificationStatus, Labeled> = {
  PENDING: { label: 'Chờ duyệt', tone: 'amber' },
  APPROVED: { label: 'Đã duyệt', tone: 'green' },
  REJECTED: { label: 'Bị từ chối', tone: 'red' },
  EXPIRED: { label: 'Hết hạn', tone: 'neutral' },
};

export const claimStatusMeta: Record<ClaimStatus, Labeled> = {
  PENDING: { label: 'Chờ duyệt', tone: 'amber' },
  APPROVED: { label: 'Đã duyệt', tone: 'green' },
  REJECTED: { label: 'Bị từ chối', tone: 'red' },
  NEEDS_INFO: { label: 'Cần bổ sung', tone: 'purple' },
  WITHDRAWN: { label: 'Đã rút', tone: 'neutral' },
};

export const evaluationMeta: Record<GreenEvaluationStatus, Labeled> = {
  PUBLISHED: { label: 'Đã công bố', tone: 'green' },
  INCOMPLETE: { label: 'Chưa đủ tiêu chí', tone: 'amber' },
  SUPERSEDED: { label: 'Đã thay thế', tone: 'neutral' },
};

export const categoryStatusMeta: Record<CategoryStatus, Labeled> = {
  ACTIVE: { label: 'Đang hiển thị', tone: 'green' },
  INACTIVE: { label: 'Đang ẩn', tone: 'neutral' },
};

export const claimTypeLabels: Record<ClaimType, string> = {
  RECYCLED: 'Vật liệu tái chế',
  ORGANIC: 'Hữu cơ',
  LOW_CARBON: 'Phát thải thấp',
};

export function MetaBadge({ meta }: { meta: Labeled }) {
  return <StatusBadge label={meta.label} tone={meta.tone} />;
}

/** Giải thích chung cho Seller: tiêu chí nào chặn gửi duyệt / công bố điểm, tiêu chí nào chỉ cộng điểm. */
export const CRITERION_REQUIREMENT_NOTE =
  'Tiêu chí "Bắt buộc" phải có minh chứng thì sản phẩm mới gửi duyệt được, và minh chứng phải được duyệt thì Green ' +
  'Score mới được công bố. Tiêu chí "Không bắt buộc" có thể bỏ qua; có minh chứng thì được cộng điểm theo trọng số.';

/** Nhãn ghi rõ cho MỌI tiêu chí: bắt buộc hay không, để không nhầm tiêu chí cộng điểm là bắt buộc. */
export function CriterionRequirementBadge({ required }: { required: boolean }) {
  return required ? (
    <span className="ml-1 inline-flex rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-800">Bắt buộc</span>
  ) : (
    <span className="ml-1 inline-flex rounded-full bg-gray-100 px-2 py-0.5 text-xs font-semibold text-gray-700">
      Không bắt buộc · cộng điểm
    </span>
  );
}
