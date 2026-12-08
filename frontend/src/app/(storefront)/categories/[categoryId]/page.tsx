import { redirect } from 'next/navigation';

// Danh mục được lọc trên trang sản phẩm (/products?category=<slug>, gồm cả danh mục con).
export default async function CategoryPage({ params }: { params: Promise<{ categoryId: string }> }) {
  const { categoryId } = await params;
  redirect(`/products?category=${encodeURIComponent(categoryId)}`);
}
