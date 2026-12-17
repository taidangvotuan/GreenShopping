import { ArrowRight } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';

const collections = [
  {
    title: 'Có chứng nhận xanh',
    description: 'Xem chứng nhận đã duyệt và còn hiệu lực.',
    href: '/products?cert=1',
    image: '/shopping/toothbrush.png',
  },
  {
    title: 'Được yêu thích nhất',
    description: 'Khám phá sản phẩm được nhiều người lưu.',
    href: '/products?sort=favorite_desc',
    image: '/shopping/bottle-side.png',
  },
];

export default function HomePage() {
  return (
    <div className="space-y-6">
      <section className="grid overflow-hidden rounded-2xl bg-earth-100 md:grid-cols-[1.1fr_1fr]">
        <div className="self-center p-6 sm:p-10 lg:p-14">
          <h1 className="text-3xl font-bold leading-tight text-balance text-primary-900 sm:text-4xl lg:text-5xl">
            Chọn đồ dùng xanh cho mỗi ngày
          </h1>
          <p className="mt-4 max-w-md text-gray-700">
            Xem nguồn gốc sản phẩm, so sánh chứng nhận và chọn bao bì khi đặt hàng.
          </p>
          <Link
            href="/products"
            className="mt-6 inline-flex items-center gap-3 rounded-xl bg-primary-900 px-5 py-3 text-sm font-semibold text-white hover:bg-primary-800"
          >
            Khám phá sản phẩm <ArrowRight className="size-5 shrink-0" aria-hidden />
          </Link>
        </div>
        <div className="relative aspect-[3/2] md:aspect-auto">
          <Image src="/shopping/tote.png" alt="" fill unoptimized className="object-cover" />
        </div>
      </section>
      <nav aria-label="Bộ sưu tập sản phẩm" className="grid gap-5 md:grid-cols-2">
        {collections.map(({ title, description, image, href }) => (
          <Link
            key={href}
            href={href}
            className="group flex items-center gap-4 overflow-hidden rounded-2xl border border-gray-200 bg-white pr-4 transition hover:border-primary-400 hover:shadow-sm sm:gap-6"
          >
            <div className="relative w-1/3 shrink-0 self-stretch">
              <Image src={image} alt="" fill unoptimized className="object-cover" />
            </div>
            <div className="flex-1 py-6">
              <h2 className="text-lg font-semibold text-primary-900 group-hover:underline">{title}</h2>
              <p className="mt-1 text-sm text-gray-600">{description}</p>
            </div>
            <ArrowRight className="hidden size-6 shrink-0 text-primary-800 lg:block" aria-hidden />
          </Link>
        ))}
      </nav>
    </div>
  );
}
