import type { NextConfig } from 'next';

const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001/api').replace(/\/+$/, '');

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Ảnh sản phẩm Seller tải từ máy được lưu dạng đường dẫn tương đối "/api/product-images/<id>"
  // (không phụ thuộc địa chỉ backend) → chuyển tiếp về API để <img src> dùng được ở mọi trang.
  async rewrites() {
    return [{ source: '/api/product-images/:id', destination: `${API_BASE_URL}/product-images/:id` }];
  },
};

export default nextConfig;
