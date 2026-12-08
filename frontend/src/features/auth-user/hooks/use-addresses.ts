'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { addressApi, addressKey, type AddressInput } from '../services/address-api';

/** Sổ địa chỉ dùng chung khóa cache với checkout (['shopping','addresses']) nên đổi ở đây checkout thấy ngay. */
export function useAddresses(enabled: boolean) {
  const cache = useQueryClient();
  const refresh = () => cache.invalidateQueries({ queryKey: addressKey });
  return {
    list: useQuery({ queryKey: addressKey, queryFn: addressApi.list, enabled }),
    create: useMutation({ mutationFn: (input: AddressInput) => addressApi.create(input), onSuccess: refresh }),
    update: useMutation({
      mutationFn: ({ id, input }: { id: string; input: Partial<AddressInput> }) => addressApi.update(id, input),
      onSuccess: refresh,
    }),
    setDefault: useMutation({ mutationFn: (id: string) => addressApi.setDefault(id), onSuccess: refresh }),
    remove: useMutation({ mutationFn: (id: string) => addressApi.remove(id), onSuccess: refresh }),
  };
}
