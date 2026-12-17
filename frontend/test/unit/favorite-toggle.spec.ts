import { MutationObserver, QueryClient, type QueryKey } from '@tanstack/react-query';
import { toast } from 'sonner';
import { favoriteToggleOptions, productKeys } from '../../src/features/shop-product/hooks/use-products';
import type {
  FavoriteResponse,
  Product,
  ProductDetail,
  ProductListResponse,
} from '../../src/features/shop-product/types';

// use-products.ts đọc người xem qua auth-user (kéo theo cả component); phần cache thả tim không cần tới.
jest.mock('../../src/features/auth-user', () => ({ useCurrentUser: jest.fn() }));
jest.mock('sonner', () => ({ toast: { error: jest.fn() } }));

/**
 * GS-17: mỗi FavoriteButton có useMutation riêng, nên khách bấm được tim A rồi tim B khi A chưa có phản hồi.
 * Test chạy cấu hình mutation thật trên QueryClient thật; test quyết định máy chủ trả lời gì và theo thứ tự nào.
 */
type Heart = Pick<Product, 'id' | 'isFavorited' | 'favoriteCount'>;

const A: Heart = { id: 'A', isFavorited: false, favoriteCount: 5 };
const B: Heart = { id: 'B', isFavorited: false, favoriteCount: 12 };
const C: Heart = { id: 'C', isFavorited: true, favoriteCount: 3 };

const viewer = 'customer-1';
const homeKey = productKeys.list(viewer, { page: 1 }); // trang chủ: A, B
const shopKey = productKeys.list(viewer, { shopSlug: 'shop-c' }); // cửa hàng khác: chỉ C
const detailKey = (id: string) => productKeys.detail(viewer, id);

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** Chờ các bước async của onMutate (hủy lượt tải, đổi cache) chạy xong. */
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

function setup() {
  // gcTime vô hạn: không để lại hẹn giờ dọn cache sau khi test xong.
  const cache = new QueryClient({
    defaultOptions: { queries: { gcTime: Infinity }, mutations: { gcTime: Infinity } },
  });
  cache.setQueryData(homeKey, { items: [A, B] } as ProductListResponse);
  cache.setQueryData(shopKey, { items: [C] } as ProductListResponse);
  cache.setQueryData(detailKey('A'), { ...A } as ProductDetail);
  cache.setQueryData(detailKey('B'), { ...B } as ProductDetail);

  /** Bấm một nút tim. Lời đáp của máy chủ để ngỏ, test tự quyết thành công / lỗi và lúc nào. */
  function click(product: Heart) {
    const reply = deferred<FavoriteResponse>();
    const button = new MutationObserver(cache, {
      ...favoriteToggleOptions(cache),
      mutationFn: () => reply.promise,
    });
    const settled = button.mutate({ ...product, viewer }).catch(() => undefined);
    return { reply, settled };
  }

  /** Tim và số lượt thích của một sản phẩm trong một danh sách hoặc trang chi tiết đang lưu. */
  function heart(key: QueryKey, id: string) {
    const data = cache.getQueryData<ProductListResponse | ProductDetail>(key);
    const product = data && 'items' in data ? data.items.find((item) => item.id === id) : data;
    return product && { isFavorited: product.isFavorited, favoriteCount: product.favoriteCount };
  }

  return { cache, click, heart };
}

beforeEach(() => jest.clearAllMocks());

describe('thả tim nhiều sản phẩm liên tiếp (GS-17)', () => {
  it('B lưu xong trước khi A lỗi: A về như cũ, B giữ tim và số lượt thích của máy chủ', async () => {
    const { cache, click, heart } = setup();
    const a = click(A);
    await tick();
    const b = click(B);
    await tick();
    expect(heart(homeKey, 'A')).toEqual({ isFavorited: true, favoriteCount: 6 });
    expect(heart(homeKey, 'B')).toEqual({ isFavorited: true, favoriteCount: 13 });

    // Máy chủ đếm 14 (có người khác vừa thả tim B), khác số 13 giao diện đoán trước.
    b.reply.resolve({ productId: 'B', isFavorited: true, favoriteCount: 14 });
    await b.settled;
    a.reply.reject(new Error('Network Error'));
    await a.settled;

    expect(heart(homeKey, 'A')).toEqual({ isFavorited: false, favoriteCount: 5 });
    expect(heart(detailKey('A'), 'A')).toEqual({ isFavorited: false, favoriteCount: 5 });
    expect(heart(homeKey, 'B')).toEqual({ isFavorited: true, favoriteCount: 14 });
    expect(heart(detailKey('B'), 'B')).toEqual({ isFavorited: true, favoriteCount: 14 });
    expect(toast.error).toHaveBeenCalledTimes(1);
    cache.clear();
  });

  it('A lỗi rồi B cũng lỗi: hoàn tác B không bật lại tim của A', async () => {
    const { cache, click, heart } = setup();
    const a = click(A);
    await tick();
    const b = click(B);
    await tick();

    a.reply.reject(new Error('Network Error'));
    await a.settled;
    b.reply.reject(new Error('Network Error'));
    await b.settled;

    expect(heart(homeKey, 'A')).toEqual({ isFavorited: false, favoriteCount: 5 });
    expect(heart(detailKey('A'), 'A')).toEqual({ isFavorited: false, favoriteCount: 5 });
    expect(heart(homeKey, 'B')).toEqual({ isFavorited: false, favoriteCount: 12 });
    expect(heart(detailKey('B'), 'B')).toEqual({ isFavorited: false, favoriteCount: 12 });
    expect(cache.getQueryState(detailKey('A'))?.isInvalidated).toBe(true);
    expect(cache.getQueryState(detailKey('B'))?.isInvalidated).toBe(true);
    cache.clear();
  });

  it('A lỗi muộn giữ nguyên cờ tải lại của danh sách chỉ có B đã lưu', async () => {
    const { cache, click, heart } = setup();
    const popularKey = productKeys.list(viewer, { sortBy: 'favorite_desc', page: 2 });
    cache.setQueryData(popularKey, { items: [B] } as ProductListResponse);
    const a = click(A);
    await tick();
    const b = click(B);
    await tick();
    b.reply.resolve({ productId: 'B', isFavorited: true, favoriteCount: 14 });
    await b.settled;
    expect(cache.getQueryState(popularKey)?.isInvalidated).toBe(true);
    const detailB = cache.getQueryState(detailKey('B'));

    a.reply.reject(new Error('Network Error'));
    await a.settled;
    expect(heart(popularKey, 'B')).toEqual({ isFavorited: true, favoriteCount: 14 });
    expect(cache.getQueryState(popularKey)?.isInvalidated).toBe(true);
    expect(cache.getQueryState(detailKey('B'))).toBe(detailB);
    cache.clear();
  });

  it('không ghi tim của khách đã đăng nhập vào danh sách và chi tiết của khách vãng lai', async () => {
    const { cache, click, heart } = setup();
    const guestList = productKeys.list('guest', { page: 1 });
    const guestDetail = productKeys.detail('guest', 'B');
    cache.setQueryData(guestList, { items: [A, B] } as ProductListResponse);
    cache.setQueryData(guestDetail, { ...B } as ProductDetail);
    const a = click(A);
    const b = click(B);
    await tick();
    expect(heart(guestList, 'A')?.isFavorited).toBe(false);
    expect(heart(guestDetail, 'B')?.isFavorited).toBe(false);

    b.reply.resolve({ productId: 'B', isFavorited: true, favoriteCount: 14 });
    await b.settled;
    a.reply.reject(new Error('Network Error'));
    await a.settled;
    expect(heart(guestList, 'B')?.isFavorited).toBe(false);
    expect(heart(guestDetail, 'B')?.isFavorited).toBe(false);
    expect(cache.getQueryState(guestDetail)?.isInvalidated).toBe(true);
    cache.clear();
  });

  it('lỗi: danh sách và trang chi tiết có sản phẩm đó bị đánh dấu cũ, nơi khác giữ nguyên', async () => {
    const { cache, click } = setup();
    const a = click(A);
    await tick();
    a.reply.reject(new Error('timeout of 15000ms exceeded'));
    await a.settled;

    expect(cache.getQueryState(homeKey)?.isInvalidated).toBe(true);
    expect(cache.getQueryState(detailKey('A'))?.isInvalidated).toBe(true);
    expect(cache.getQueryState(shopKey)?.isInvalidated).toBe(false);
    expect(cache.getQueryState(detailKey('B'))?.isInvalidated).toBe(false);
    cache.clear();
  });
});
