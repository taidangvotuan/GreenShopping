import { CheckoutForm } from '../../../features/cart-order/components/checkout-form';
import type { ShippingSelection } from '../../../features/cart-order/types';

type Search = Record<string, string | string[] | undefined>;

export default async function CheckoutPage({ searchParams }: { searchParams: Promise<Search> }) {
  const { product, quantity, item, voucher, points, greenShop, retry } = await searchParams;
  const source =
    typeof product === 'string'
      ? { buyNow: { productId: product, quantity: Number(quantity ?? 1) } }
      : { cartItemIds: typeof item === 'string' ? [item] : item };
  const initialDiscounts = {
    voucherCode: typeof voucher === 'string' ? voucher : undefined,
    points: typeof points === 'string' ? Number(points) : undefined,
  };
  const greenShopIds = typeof greenShop === 'string' ? [greenShop] : (greenShop ?? []);
  const initialShippingSelections: ShippingSelection[] = [...new Set(greenShopIds)]
    .sort()
    .map((shopId) => ({ shopId, method: 'GREEN' }));
  // GS-05: chỉ mã đơn trước đi qua URL; địa chỉ và bao bì được đọc lại bằng API của tài khoản.
  const retryOrderId = typeof retry === 'string' ? retry : undefined;
  return (
    <CheckoutForm
      key={JSON.stringify([source, initialDiscounts, initialShippingSelections, retryOrderId])}
      source={source}
      initialDiscounts={initialDiscounts}
      initialShippingSelections={initialShippingSelections}
      retryOrderId={retryOrderId}
    />
  );
}
