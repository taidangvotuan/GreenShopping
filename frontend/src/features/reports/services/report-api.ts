import { apiRequest } from '../../../shared/lib/api-client';
import type { ReportOverview } from '../types';

export const reportKey = ['reports'] as const;
export const reportApi = {
  overview: (days: number) => apiRequest<ReportOverview>('get', `/reports/overview?days=${days}`),
};
