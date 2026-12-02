/** Slug dạng `chu-thuong-khong-dau` — cùng quy ước với products.json và bộ lọc GET /products. */
export const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** "Đồ gia dụng Xanh!" → "do-gia-dung-xanh". Bỏ dấu tiếng Việt (gồm đ/Đ), ký tự lạ thành dấu gạch. */
export function slugify(value: string, maxLength = 180): string {
  const slug = value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug.slice(0, maxLength).replace(/-+$/g, '');
}

/**
 * Slug chưa bị dùng: thử `base`, rồi `base-2`, `base-3`... `exists` kiểm tra trong CSDL (UNIQUE vẫn là chốt chặn
 * cuối khi hai yêu cầu cùng lúc chọn trùng một slug → P2002 → 409).
 */
export async function uniqueSlug(
  base: string,
  exists: (slug: string) => Promise<boolean>,
  maxLength = 180,
): Promise<string> {
  const root = base || 'muc';
  for (let attempt = 1; attempt <= 50; attempt++) {
    const suffix = attempt === 1 ? '' : `-${attempt}`;
    const candidate = `${root.slice(0, maxLength - suffix.length).replace(/-+$/g, '')}${suffix}`;
    if (!(await exists(candidate))) return candidate;
  }
  return `${root.slice(0, maxLength - 9)}-${Date.now().toString(36)}`;
}
