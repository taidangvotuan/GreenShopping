'use client';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { moderationApi } from '../services/green-evaluation-api';
import type { ManagedProductParams, ReviewDecision, ReviewRound } from '../types';
import { productKeys } from './use-products';

export const moderationKeys = {
  all: ['moderation'] as const,
  queue: (page: number, search: string) => [...moderationKeys.all, 'queue', page, search] as const,
  dossier: (productId: string) => [...moderationKeys.all, 'dossier', productId] as const,
  products: (params: ManagedProductParams) => [...moderationKeys.all, 'products', params] as const,
};

function useRefreshModeration() {
  const cache = useQueryClient();
  return () =>
    Promise.all([
      cache.invalidateQueries({ queryKey: moderationKeys.all }),
      cache.invalidateQueries({ queryKey: productKeys.all }),
    ]);
}

const roundMessage = (round: ReviewRound) =>
  round.completed
    ? round.evaluation?.status === 'PUBLISHED'
      ? `Đã hoàn tất lượt duyệt · Green Score ${round.evaluation.score}/100 (phiên bản ${round.evaluation.version})`
      : `Đã hoàn tất lượt duyệt · Chưa công bố Green Score (thiếu tiêu chí bắt buộc)`
    : `Đã ghi nhận · còn ${round.remaining} hồ sơ chờ duyệt`;

/** UC-09: hàng đợi kiểm duyệt (cũ nhất trước). */
export function useModerationQueue(page: number, search: string) {
  return useQuery({
    queryKey: moderationKeys.queue(page, search),
    queryFn: () => moderationApi.queue(page, search),
    placeholderData: keepPreviousData,
  });
}

export function useModerationDossier(productId: string) {
  return useQuery({ queryKey: moderationKeys.dossier(productId), queryFn: () => moderationApi.dossier(productId) });
}

export type ReviewTarget = 'certification' | 'evidence' | 'claim';

/** Duyệt / từ chối / yêu cầu bổ sung một hồ sơ; backend tự hoàn tất lượt duyệt khi hết hồ sơ chờ. */
export function useReviewGreenItem() {
  const refresh = useRefreshModeration();
  return useMutation({
    mutationFn: ({
      target,
      id,
      decision,
      reviewNote,
      score,
    }: {
      target: ReviewTarget;
      id: string;
      decision: ReviewDecision;
      reviewNote?: string;
      score?: number;
    }): Promise<{ round: ReviewRound }> => {
      const body = { decision, reviewNote: reviewNote || undefined };
      if (target === 'certification') return moderationApi.reviewCertification(id, body);
      if (target === 'evidence') return moderationApi.reviewEvidence(id, { ...body, score });
      return moderationApi.reviewClaim(id, body);
    },
    onSuccess: async ({ round }) => {
      await refresh();
      toast.success(roundMessage(round));
    },
  });
}

export function useCompleteReview() {
  const refresh = useRefreshModeration();
  return useMutation({
    mutationFn: (productId: string) => moderationApi.complete(productId),
    onSuccess: async (round) => {
      await refresh();
      toast.success(roundMessage(round));
    },
  });
}

/** UC-22: tra cứu sản phẩm toàn sàn. */
export function useManagedProducts(params: ManagedProductParams) {
  return useQuery({
    queryKey: moderationKeys.products(params),
    queryFn: () => moderationApi.products(params),
    placeholderData: keepPreviousData,
  });
}

export function useProductModeration() {
  const refresh = useRefreshModeration();
  return {
    suspend: useMutation({
      mutationFn: ({ productId, reason }: { productId: string; reason: string }) =>
        moderationApi.suspend(productId, reason),
      onSuccess: async (product) => {
        await refresh();
        toast.success(`Đã tạm gỡ "${product.name}"`);
      },
    }),
    restore: useMutation({
      mutationFn: ({ productId, note }: { productId: string; note?: string }) => moderationApi.restore(productId, note),
      onSuccess: async (product) => {
        await refresh();
        toast.success(`Đã khôi phục "${product.name}"`);
      },
    }),
    sweep: useMutation({
      mutationFn: () => moderationApi.expirySweep(),
      onSuccess: async (result) => {
        await refresh();
        toast.success(
          `Đã quét hồ sơ: ${result.expiredCertifications} chứng nhận và ${result.expiredEvidences} minh chứng hết hạn, ` +
            `${result.activatedProducts} sản phẩm có minh chứng đến ngày hiệu lực, tính lại ${result.reevaluatedProducts} sản phẩm`,
        );
      },
    }),
  };
}
