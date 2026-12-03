import { apiClient, apiRequest } from '../../../shared/lib/api-client';
import type { ApiSuccessResponse } from '../../../shared/types/api-response.types';
import type { CertificationRecord, SellerCertificationData } from '../types';

type ReviewDecision = { status: 'APPROVED' } | { status: 'REJECTED'; note: string };

export const certificationKeys = {
  all: ['certifications'] as const,
  seller: (viewerId: string) => ['certifications', 'seller', viewerId] as const,
  review: (viewerId: string) => ['certifications', 'review', viewerId] as const,
};

export const certificationApi = {
  listSeller: () => apiRequest<SellerCertificationData>('get', '/certifications/seller'),
  submit: async (productId: string, fields: FormData) => {
    const response = await apiClient.post<ApiSuccessResponse<CertificationRecord>>(
      `/certifications/products/${productId}`,
      fields,
      {
        headers: { 'Content-Type': 'multipart/form-data' },
      },
    );
    return response.data.data;
  },
  listReview: () => apiRequest<CertificationRecord[]>('get', '/certifications/review'),
  review: (id: string, decision: ReviewDecision) =>
    apiRequest<CertificationRecord>('patch', `/certifications/${id}/review`, decision),
  readPdf: async (id: string) => {
    const response = await apiClient.get<Blob>(`/certifications/${id}/document`, {
      responseType: 'blob',
    });
    return response.data;
  },
};
