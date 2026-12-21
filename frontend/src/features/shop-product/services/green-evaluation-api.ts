import { apiRequest } from '../../../shared/lib/api-client';
import type {
  ExpirySweepResult,
  GreenCriteriaSet,
  GreenCriterionInput,
  ManagedProduct,
  ManagedProductParams,
  ModerationQueueItem,
  Paged,
  ProductDossier,
  ReviewDecision,
  ReviewRound,
  CertificationRecord,
  ClaimRecord,
  EvidenceRecord,
} from '../types';

export const query = (params: Record<string, string | number | undefined | null>) => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : '';
};

/** UC-20 — bộ tiêu chí xanh có phiên bản (ADMIN công bố). */
export const greenCriteriaApi = {
  active: () => apiRequest<GreenCriteriaSet>('get', '/green-criteria'),
  versions: () => apiRequest<GreenCriteriaSet[]>('get', '/green-criteria/versions'),
  publish: (criteria: GreenCriterionInput[]) => apiRequest<GreenCriteriaSet>('put', '/green-criteria', { criteria }),
};

interface ReviewBody {
  decision: ReviewDecision;
  reviewNote?: string;
}

/** UC-09 (kiểm duyệt từng hồ sơ) + UC-22 (tạm gỡ / khôi phục) — STAFF, ADMIN. */
export const moderationApi = {
  queue: (page: number, search: string) =>
    apiRequest<Paged<ModerationQueueItem>>('get', `/green-moderation/queue${query({ page, search })}`),
  dossier: (productId: string) => apiRequest<ProductDossier>('get', `/green-moderation/products/${productId}`),
  reviewCertification: (id: string, body: ReviewBody) =>
    apiRequest<{ item: CertificationRecord; round: ReviewRound }>('patch', `/green-moderation/certifications/${id}`, body),
  reviewEvidence: (id: string, body: ReviewBody & { score?: number }) =>
    apiRequest<{ item: EvidenceRecord; round: ReviewRound }>('patch', `/green-moderation/evidences/${id}`, body),
  reviewClaim: (id: string, body: ReviewBody) =>
    apiRequest<{ item: ClaimRecord; round: ReviewRound }>('patch', `/green-moderation/claims/${id}`, body),
  complete: (productId: string) =>
    apiRequest<ReviewRound>('post', `/green-moderation/products/${productId}/complete`),
  products: (params: ManagedProductParams) =>
    apiRequest<Paged<ManagedProduct>>('get', `/green-moderation/products${query({ ...params })}`),
  suspend: (productId: string, reason: string) =>
    apiRequest<ManagedProduct>('post', `/green-moderation/products/${productId}/suspend`, { reason }),
  restore: (productId: string, note?: string) =>
    apiRequest<ManagedProduct>('post', `/green-moderation/products/${productId}/restore`, note ? { note } : {}),
  expirySweep: () => apiRequest<ExpirySweepResult>('post', '/green-moderation/expiry-sweep'),
};
