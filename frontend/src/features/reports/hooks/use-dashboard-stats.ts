'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { reportApi, reportKey } from '../services/report-api';

/** Giữ khung số liệu cũ khi đổi khoảng ngày (không nhấp nháy skeleton). */
export function useDashboardStats(days: number) {
  return useQuery({
    queryKey: [...reportKey, 'overview', days],
    queryFn: () => reportApi.overview(days),
    placeholderData: keepPreviousData,
  });
}
