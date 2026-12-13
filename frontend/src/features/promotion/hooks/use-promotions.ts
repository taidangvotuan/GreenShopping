'use client';

import { useQuery } from '@tanstack/react-query';
import { useCurrentUser } from '../../auth-user/hooks/use-current-user';
import { promotionApi, promotionsKey } from '../services/promotion-api';

export function usePromotions(enabled = true) {
  const { user, isAuthenticated, isResolving } = useCurrentUser();
  const userId = isAuthenticated ? user?.userId : undefined;
  return useQuery({
    queryKey: [...promotionsKey, userId ?? null],
    queryFn: () => promotionApi.list(!!userId),
    enabled: enabled && !isResolving,
    // Lượt dùng và số bạn được tính có thể thay đổi ở một phiên khác.
    staleTime: 0,
    refetchOnWindowFocus: true,
  });
}
