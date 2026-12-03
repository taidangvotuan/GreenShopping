'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { certificationApi } from '../services/certification-api';
import { greenCriteriaApi } from '../services/green-evaluation-api';
import type { CertificationTypeInput, GreenCriterionInput } from '../types';

export const certificationKeys = {
  all: ['certification-types'] as const,
  list: () => [...certificationKeys.all, 'list'] as const,
  manage: () => [...certificationKeys.all, 'manage'] as const,
};

export const criteriaKeys = {
  all: ['green-criteria'] as const,
  active: () => [...criteriaKeys.all, 'active'] as const,
  versions: () => [...criteriaKeys.all, 'versions'] as const,
};

/** Loại chứng nhận đang sử dụng — Seller chọn khi khai báo. */
export function useCertificationTypes() {
  return useQuery({ queryKey: certificationKeys.list(), queryFn: certificationApi.list, staleTime: 5 * 60_000 });
}

/** UC-20: mọi loại chứng nhận kèm số hồ sơ tham chiếu (STAFF, ADMIN). */
export function useManagedCertificationTypes() {
  return useQuery({ queryKey: certificationKeys.manage(), queryFn: certificationApi.manage });
}

export function useCertificationTypeMutations() {
  const cache = useQueryClient();
  const refresh = () => cache.invalidateQueries({ queryKey: certificationKeys.all });
  return {
    create: useMutation({
      mutationFn: (input: CertificationTypeInput) => certificationApi.create(input),
      onSuccess: async () => {
        await refresh();
        toast.success('Đã thêm loại chứng nhận');
      },
    }),
    update: useMutation({
      mutationFn: ({ id, input }: { id: string; input: CertificationTypeInput }) => certificationApi.update(id, input),
      onSuccess: async () => {
        await refresh();
        toast.success('Đã cập nhật loại chứng nhận');
      },
    }),
    remove: useMutation({
      mutationFn: (id: string) => certificationApi.remove(id),
      onSuccess: async () => {
        await refresh();
        toast.success('Đã xóa loại chứng nhận');
      },
    }),
  };
}

/** Bộ tiêu chí đang áp dụng (công khai). */
export function useGreenCriteria() {
  return useQuery({ queryKey: criteriaKeys.active(), queryFn: greenCriteriaApi.active, staleTime: 60_000 });
}

/** Lịch sử phiên bản bộ tiêu chí (STAFF, ADMIN). */
export function useGreenCriteriaVersions() {
  return useQuery({ queryKey: criteriaKeys.versions(), queryFn: greenCriteriaApi.versions });
}

/** ADMIN công bố bộ tiêu chí mới (tổng trọng số = 100) → rule_version mới. */
export function usePublishGreenCriteria() {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: (criteria: GreenCriterionInput[]) => greenCriteriaApi.publish(criteria),
    onSuccess: async (set) => {
      await cache.invalidateQueries({ queryKey: criteriaKeys.all });
      toast.success(`Đã công bố bộ tiêu chí phiên bản ${set.ruleVersion}`);
    },
  });
}
