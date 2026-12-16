'use client';

import {
  keepPreviousData,
  mutationOptions,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import { toast } from 'sonner';
import { getApiErrorMessage } from '../../../shared/lib/api-client';
import { useCurrentUser } from '../../auth-user';
import { productApi } from '../services/product-api';
import type { FilterParams, Product, ProductDetail, ProductListResponse } from '../types';

/**
 * Khóa cache có `viewer` (userId hoặc 'guest'): isFavorited phụ thuộc người xem, nên đăng nhập/đăng xuất
 * phải tạo khóa mới thay vì dùng lại danh sách đã lưu của Guest (useLogin không xóa cache).
 */
export const productKeys = {
  all: ['products'] as const,
  lists: () => [...productKeys.all, 'list'] as const,
  list: (viewer: string, params: FilterParams) => [...productKeys.lists(), viewer, params] as const,
  details: () => [...productKeys.all, 'detail'] as const,
  detail: (viewer: string, id: string) => [...productKeys.details(), viewer, id] as const,
};

function useViewer() {
  const { user, isResolving } = useCurrentUser();
  return { viewer: user?.userId ?? 'guest', isResolving };
}

export function useProductList(params: FilterParams) {
  const { viewer, isResolving } = useViewer();
  return useQuery({
    queryKey: productKeys.list(viewer, params),
    queryFn: () => productApi.list(params),
    // Chờ biết người xem là ai để không tải 2 lần (Guest rồi Customer)
    enabled: !isResolving,
    // Đổi bộ lọc/trang: giữ kết quả cũ (làm mờ) thay vì nháy về skeleton
    placeholderData: keepPreviousData,
  });
}

export function useProductDetail(id: string) {
  const { viewer, isResolving } = useViewer();
  return useQuery({
    queryKey: productKeys.detail(viewer, id),
    queryFn: () => productApi.get(id),
    enabled: !isResolving,
  });
}

type FavoriteTarget = Pick<Product, 'id' | 'isFavorited' | 'favoriteCount'>;
type FavoriteState = Pick<Product, 'isFavorited' | 'favoriteCount'>;

const listHas = (data: unknown, id: string) =>
  (data as ProductListResponse | undefined)?.items.some((item) => item.id === id) ?? false;
const detailIs = (data: unknown, id: string) => (data as ProductDetail | undefined)?.id === id;

/**
 * Thả tim / bỏ tim với Optimistic UI:
 *  1. đổi ngay trạng thái tim + số lượt thích ở MỌI danh sách/chi tiết đang lưu có sản phẩm này;
 *  2. gọi POST /products/:id/favorite;
 *  3. lỗi → trả riêng sản phẩm này về trạng thái lúc bấm + toast; thành công → ghi giá trị thật từ server.
 */
export function useToggleFavorite() {
  return useMutation(favoriteToggleOptions(useQueryClient()));
}

/** Cấu hình mutation của useToggleFavorite, tách khỏi hook để kiểm thử với QueryClient thật. */
export function favoriteToggleOptions(queryClient: QueryClient) {
  const apply = (id: string, state: FavoriteState) => {
    queryClient.setQueriesData<ProductListResponse>({ queryKey: productKeys.lists() }, (old) =>
      old && listHas(old, id)
        ? { ...old, items: old.items.map((item) => (item.id === id ? { ...item, ...state } : item)) }
        : old,
    );
    queryClient.setQueriesData<ProductDetail>({ queryKey: productKeys.details() }, (old) =>
      old && old.id === id ? { ...old, ...state } : old,
    );
  };

  return mutationOptions({
    mutationFn: (product: FavoriteTarget) => productApi.toggleFavorite(product.id),
    onMutate: async (product) => {
      // Chỉ hủy các lượt tải đang chứa sản phẩm này (không hủy trang mới chưa có dữ liệu)
      await Promise.all([
        queryClient.cancelQueries({
          queryKey: productKeys.lists(),
          predicate: (query) => listHas(query.state.data, product.id),
        }),
        queryClient.cancelQueries({
          queryKey: productKeys.details(),
          predicate: (query) => detailIs(query.state.data, product.id),
        }),
      ]);
      apply(product.id, {
        isFavorited: !product.isFavorited,
        favoriteCount: Math.max(0, product.favoriteCount + (product.isFavorited ? -1 : 1)),
      });
    },
    onError: (error, product) => {
      // GS-17: chỉ hoàn tác sản phẩm này, theo id. Không chép đè cả danh sách/chi tiết bằng ảnh chụp lúc bấm:
      // mỗi nút tim có mutation riêng, trong lúc chờ khách có thể đã thả tim sản phẩm khác và lượt đó đã lưu.
      apply(product.id, { isFavorited: product.isFavorited, favoriteCount: product.favoriteCount });
      // Yêu cầu lỗi vẫn có thể đã ghi ở máy chủ (vd. hết thời gian chờ): đánh dấu cũ nơi có sản phẩm này để lần
      // mở sau đọc lại. Không tải lại ngay: thẻ có thể nhảy chỗ (như onSuccess), và nếu mạng vẫn chưa thông thì
      // lượt tải lại lỗi sẽ thay cả trang chi tiết bằng thông báo lỗi (product-detail.tsx).
      void queryClient.invalidateQueries({
        queryKey: productKeys.lists(),
        predicate: (query) => listHas(query.state.data, product.id),
        refetchType: 'none',
      });
      void queryClient.invalidateQueries({
        queryKey: productKeys.details(),
        predicate: (query) => detailIs(query.state.data, product.id),
        refetchType: 'none',
      });
      toast.error(getApiErrorMessage(error, 'Chưa cập nhật được mục yêu thích, vui lòng thử lại.'));
    },
    onSuccess: (result) => {
      apply(result.productId, { isFavorited: result.isFavorited, favoriteCount: result.favoriteCount });
      // Thứ tự "Được yêu thích nhất" có thể đổi: đánh dấu cũ để lần mở sau tải lại,
      // không tải lại ngay để thẻ không nhảy chỗ dưới tay người dùng.
      void queryClient.invalidateQueries({ queryKey: productKeys.lists(), refetchType: 'none' });
    },
  });
}
