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
  ProductUpdateInput,
  SellerProduct,
  UploadedProductImage,
} from '../types';
import { query } from './green-evaluation-api';

/** JSON khi không có tệp; multipart/form-data (trường tệp `document`) khi Seller tải tệp PDF/ảnh lên. */
async function sendWithDocument<T>(
  method: 'post' | 'patch',
  endpoint: string,
  { document, ...fields }: { document?: File },
): Promise<T> {
  if (!document) return apiRequest<T>(method, endpoint, fields);
  const form = new FormData();
  // Các trường còn lại của EvidenceSubmission / ClaimSubmission đều là chuỗi
  for (const [key, value] of Object.entries(fields)) if (value !== undefined) form.set(key, String(value));
  form.set('document', document);
  const response = await apiClient.request<ApiSuccessResponse<T>>({
    method,
    url: endpoint,
    data: form,
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return response.data.data;
}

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
  update: (productId: string, input: ProductUpdateInput) =>
    apiRequest<SellerProduct>('patch', `/seller/products/${productId}`, input),
  remove: (productId: string) => apiRequest<{ id: string }>('delete', `/seller/products/${productId}`),
  setVisibility: (productId: string, visible: boolean) =>
    apiRequest<SellerProduct>('patch', `/seller/products/${productId}/visibility`, { visible }),
  submit: (productId: string) =>
    apiRequest<{ product: SellerProduct; projected: GreenScoreResult }>('post', `/seller/products/${productId}/submit`),
  preview: (productId: string) =>
    apiRequest<GreenScorePreview>('get', `/seller/products/${productId}/green-score-preview`),
  /** Tải một ảnh sản phẩm từ máy (trường `image`); không gắn với sản phẩm nào cho tới khi lưu `images`. */
  uploadImage: async (file: File) => {
    const form = new FormData();
    form.set('image', file);
    const response = await apiClient.post<ApiSuccessResponse<UploadedProductImage>>('/seller/product-images', form, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 60_000,
    });
    return response.data.data;
  },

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
    sendWithDocument<EvidenceRecord>('post', `/seller/products/${productId}/evidences`, input),
  withdrawEvidence: (productId: string, itemId: string) =>
    apiRequest<{ id: string }>('delete', `/seller/products/${productId}/evidences/${itemId}`),
  submitClaim: (productId: string, input: ClaimSubmission) =>
    sendWithDocument<ClaimRecord>('post', `/seller/products/${productId}/claims`, input),
  updateClaim: (productId: string, itemId: string, input: Partial<ClaimSubmission>) =>
    sendWithDocument<ClaimRecord>('patch', `/seller/products/${productId}/claims/${itemId}`, input),

  /** Tệp minh chứng riêng tư (chủ shop hoặc Staff/Admin) — trả Blob để tải về. */
  readEvidenceDocument: (itemId: string) => readBlob(`/green-documents/evidences/${itemId}`),
  readClaimDocument: (itemId: string) => readBlob(`/green-documents/claims/${itemId}`),
  withdrawClaim: (productId: string, itemId: string) =>
    apiRequest<ClaimRecord>('post', `/seller/products/${productId}/claims/${itemId}/withdraw`),

  alerts: () => apiRequest<GreenAlert[]>('get', '/seller/green-alerts'),
};

async function readBlob(url: string): Promise<Blob> {
  const response = await apiClient.get<Blob>(url, { responseType: 'blob' });
  return response.data;
}
