'use client';

import { Heart } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { buildLoginUrl, canPurchase } from '../../../shared/lib/route-permissions';
import { cn } from '../../../shared/utils/cn.util';
import { useCurrentUser } from '../../auth-user';
import { useToggleFavorite } from '../hooks/use-products';
import type { Product } from '../types';

/**
 * Nút trái tim + số lượt thích.
 *  - Guest: toast mời đăng nhập (kèm nút "Đăng nhập" giữ lại trang hiện tại), không gọi API.
 *  - Seller/Staff/Admin: chỉ Customer được thả tim (khớp @Roles('CUSTOMER') ở backend).
 *  - Customer: đổi ngay (optimistic), khóa nút tới khi server trả lời; lỗi → khôi phục + toast.
 */
export function FavoriteButton({
  product,
  className,
}: {
  product: Pick<Product, 'id' | 'name' | 'isFavorited' | 'favoriteCount'>;
  className?: string;
}) {
  const router = useRouter();
  const { user, isResolving } = useCurrentUser();
  const toggle = useToggleFavorite();
  const count = product.favoriteCount.toLocaleString('vi-VN');

  function onClick() {
    if (isResolving) return;
    if (!user) {
      toast.info('Đăng nhập để lưu sản phẩm yêu thích.', {
        action: {
          label: 'Đăng nhập',
          onClick: () =>
            router.push(buildLoginUrl(`${window.location.pathname}${window.location.search}`)),
        },
      });
      return;
    }
    if (!canPurchase(user.roles)) {
      toast.info('Chỉ tài khoản Khách hàng mới có thể thả tim sản phẩm.');
      return;
    }
    const { id, isFavorited, favoriteCount } = product;
    toggle.mutate({ id, isFavorited, favoriteCount, viewer: user.userId });
  }

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={isResolving || toggle.isPending}
      aria-busy={toggle.isPending}
      aria-pressed={product.isFavorited}
      aria-label={`Yêu thích ${product.name} (${count} lượt thích)`}
      title={product.isFavorited ? 'Bỏ yêu thích' : 'Yêu thích'}
      className={cn(
        'inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-3 text-sm font-medium tabular-nums transition-colors',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500',
        'disabled:cursor-wait',
        product.isFavorited
          ? 'bg-rose-50 text-rose-700 hover:bg-rose-100'
          : 'bg-gray-50 text-gray-600 hover:bg-rose-50 hover:text-rose-700',
        className,
      )}
    >
      <Heart
        className={cn('size-5 transition-transform', product.isFavorited && 'scale-110 fill-current')}
        aria-hidden
      />
      <span>{count}</span>
    </button>
  );
}
