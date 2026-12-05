import { apiClient, apiRequest } from '../../../shared/lib/api-client';
import type { CertificationType, CertificationTypeInput, ManagedCertificationType } from '../types';

/** UC-20 — loại chứng nhận. GET /certifications công khai (chỉ loại đang sử dụng). */
export const certificationApi = {
  list: () => apiRequest<CertificationType[]>('get', '/certifications'),
  manage: () => apiRequest<ManagedCertificationType[]>('get', '/certifications/manage'),
  create: (input: CertificationTypeInput) => apiRequest<CertificationType>('post', '/certifications', input),
  update: (id: string, input: CertificationTypeInput) =>
    apiRequest<CertificationType>('patch', `/certifications/${id}`, input),
  remove: (id: string) => apiRequest<{ id: string }>('delete', `/certifications/${id}`),
  readPdf: async (id: string) => {
    const response = await apiClient.get<Blob>(`/certifications/${id}/document`, { responseType: 'blob' });
    return response.data;
  },
};
