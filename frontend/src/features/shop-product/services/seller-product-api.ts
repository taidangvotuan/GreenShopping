import { apiClient, apiRequest } from '../../../shared/lib/api-client';
import type { ApiSuccessResponse } from '../../../shared/types/api-response.types';
import type {
  CertificationRecord,
  CertificationSubmission,
  ClaimRecord,
  ClaimSubmission,
  EvidenceRecord,
  EvidenceSubmission,
  GreenAlert,
  GreenScorePreview,
  GreenScoreResult,
  ManagedProductParams,
  Paged,
  ProductDossier,
  ProductInput,
  SellerProduct,
} from '../types';
import { query } from './green-evaluation-api';

/**
 * UC-11 — Kênh người bán. Backend kiểm ShopOwnershipGuard ở mọi route có :shopId/:productId
 * (Seller khác → 403), giao diện chỉ gọi với shop/sản phẩm của chính người dùng.
 */
export const sellerProductApi = {
  list: (shopId: string, params: ManagedProductParams) =>
    apiRequest<Paged<SellerProduct>>('get', `/seller/shops/${shopId}/products${query({ ...params, shopId: undefined })}`),
  create: (shopId: string, input: ProductInput) =>
    apiRequest<SellerProduct>('post', `/seller/shops/${shopId}/products`, input),
  get: (productId: string) => apiRequest<ProductDossier>('get', `/seller/products/${productId}`),
  update: (productId: string, input: ProductInput) =>
    apiRequest<SellerProduct>('patch', `/seller/products/${productId}`, input),
  remove: (productId: string) => apiRequest<{ id: string }>('delete', `/seller/products/${productId}`),
  setVisibility: (productId: string, visible: boolean) =>
    apiRequest<SellerProduct>('patch', `/seller/products/${productId}/visibility`, { visible }),
  submit: (productId: string) =>
    apiRequest<{ product: SellerProduct; projected: GreenScoreResult }>('post', `/seller/products/${productId}/submit`),
  preview: (productId: string) =>
    apiRequest<GreenScorePreview>('get', `/seller/products/${productId}/green-score-preview`),

  submitCertification: async (productId: string, { document, documentUrl, ...fields }: CertificationSubmission) => {
    const endpoint = `/seller/products/${productId}/certifications`;
    if (!document) return apiRequest<CertificationRecord>('post', endpoint, { ...fields, documentUrl });

    const form = new FormData();
    for (const [key, value] of Object.entries(fields)) form.set(key, value);
    form.set('document', document);
    const response = await apiClient.post<ApiSuccessResponse<CertificationRecord>>(endpoint, form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return response.data.data;
  },
  withdrawCertification: (productId: string, itemId: string) =>
    apiRequest<{ id: string }>('delete', `/seller/products/${productId}/certifications/${itemId}`),
  submitEvidence: (productId: string, input: EvidenceSubmission) =>
    apiRequest<EvidenceRecord>('post', `/seller/products/${productId}/evidences`, input),
  withdrawEvidence: (productId: string, itemId: string) =>
    apiRequest<{ id: string }>('delete', `/seller/products/${productId}/evidences/${itemId}`),
  submitClaim: (productId: string, input: ClaimSubmission) =>
    apiRequest<ClaimRecord>('post', `/seller/products/${productId}/claims`, input),
  updateClaim: (productId: string, itemId: string, input: Partial<ClaimSubmission>) =>
    apiRequest<ClaimRecord>('patch', `/seller/products/${productId}/claims/${itemId}`, input),
  withdrawClaim: (productId: string, itemId: string) =>
    apiRequest<ClaimRecord>('post', `/seller/products/${productId}/claims/${itemId}/withdraw`),

  alerts: () => apiRequest<GreenAlert[]>('get', '/seller/green-alerts'),
};
