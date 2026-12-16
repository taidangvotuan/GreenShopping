/**
 * Quy tắc phân quyền route — dùng chung cho middleware.ts (Edge) và RoleGuard (client).
 * Hàm thuần, không phụ thuộc DOM/Node để chạy được ở cả hai môi trường.
 */
export type RoleName = 'CUSTOMER' | 'SELLER' | 'STAFF' | 'ADMIN';

/** Thứ tự ưu tiên khi user có nhiều role. */
export const ROLE_PRIORITY: RoleName[] = ['ADMIN', 'STAFF', 'SELLER', 'CUSTOMER'];

export const LOGIN_PATH = '/login';
export const REGISTER_PATH = '/register';
export const AUTH_PAGES = [LOGIN_PATH, REGISTER_PATH];

/** Khách (chưa đăng nhập) được vào. `/**` = cả route con. */
export const PUBLIC_ROUTES = [
  '/',
  LOGIN_PATH,
  REGISTER_PATH,
  '/products/**',
  '/categories/**',
  '/shops/**',
  '/promotions',
];

/** Route yêu cầu đăng nhập; `roles` rỗng = mọi role đã đăng nhập. Khớp theo thứ tự. */
export const PROTECTED_ROUTES: { pattern: string; roles: RoleName[] }[] = [
  { pattern: '/admin/promotions', roles: ['ADMIN'] },
  { pattern: '/admin/payments', roles: ['ADMIN'] },
  { pattern: '/admin/**', roles: ['ADMIN', 'STAFF'] },
  { pattern: '/seller/shop', roles: ['SELLER'] },
  { pattern: '/seller/**', roles: ['SELLER', 'ADMIN'] },
  // Mua hàng chỉ dành cho CUSTOMER — khớp @Roles('CUSTOMER') ở Cart/Checkout/Orders controller
  { pattern: '/cart', roles: ['CUSTOMER'] },
  { pattern: '/checkout/**', roles: ['CUSTOMER'] },
  { pattern: '/orders/**', roles: ['CUSTOMER'] },
  { pattern: '/account/open-shop', roles: ['SELLER'] },
  { pattern: '/account/green-coins', roles: ['CUSTOMER'] },
  { pattern: '/account/**', roles: [] },
];

/** User có được mua hàng (giỏ hàng / mua ngay / thanh toán) không. */
export const canPurchase = (roles: readonly string[] | undefined): boolean =>
  !!roles?.includes('CUSTOMER');

/** `/x/**` khớp `/x` và mọi `/x/...`; mẫu khác khớp chính xác. */
export function matchRoute(pathname: string, pattern: string): boolean {
  if (pattern.endsWith('/**')) {
    const base = pattern.slice(0, -3);
    return pathname === base || pathname.startsWith(`${base}/`);
  }
  return pathname === pattern;
}

export const isPublicRoute = (pathname: string) =>
  PUBLIC_ROUTES.some((p) => matchRoute(pathname, p));

export const findProtectedRoute = (pathname: string) =>
  PROTECTED_ROUTES.find((r) => matchRoute(pathname, r.pattern));

export function hasAnyRole(userRoles: readonly string[], required: readonly RoleName[]): boolean {
  return required.length === 0 || userRoles.some((r) => required.includes(r as RoleName));
}

/** User (đã đăng nhập) có được vào pathname không. */
export function canAccess(pathname: string, userRoles: readonly string[]): boolean {
  const rule = findProtectedRoute(pathname);
  return !rule || hasAnyRole(userRoles, rule.roles);
}

/** Role cao nhất theo ADMIN > STAFF > SELLER > CUSTOMER. */
export function getPrimaryRole(roles: readonly string[]): RoleName | null {
  return ROLE_PRIORITY.find((r) => roles.includes(r)) ?? null;
}

/**
 * Màn hình đích sau đăng nhập theo role (Figma: Customer → Home, Seller/Staff/Admin → Dashboard riêng).
 * STAFF dùng chung khung /admin (RoleGuard ADMIN|STAFF) nhưng trang tổng quan hiển thị bản Staff.
 */
export function getHomeForRoles(roles: readonly string[]): string {
  switch (getPrimaryRole(roles)) {
    case 'ADMIN':
    case 'STAFF':
      return '/admin/dashboard';
    case 'SELLER':
      return '/seller/dashboard';
    default:
      return '/';
  }
}

/**
 * Chống Open Redirect: chỉ chấp nhận đường dẫn NỘI BỘ dạng "/abc".
 * Loại bỏ "//evil.com", "/\\evil.com", "http://...", ký tự điều khiển.
 */
export function sanitizeRedirect(raw: string | null | undefined): string | null {
  if (!raw) return null;
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/\\')) return null;
  if (/[\u0000-\u001f\\]/.test(raw)) return null;
  try {
    const url = new URL(raw, 'http://internal.local');
    if (url.origin !== 'http://internal.local') return null;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return null;
  }
}

/** Đích sau đăng nhập: `redirect` nội bộ hợp lệ & đủ quyền, nếu không → trang theo role. */
export function getPostLoginRedirect(roles: readonly string[], redirect?: string | null): string {
  const safe = sanitizeRedirect(redirect);
  if (safe) {
    const pathname = safe.split(/[?#]/)[0];
    if (!AUTH_PAGES.includes(pathname) && canAccess(pathname, roles)) return safe;
  }
  return getHomeForRoles(roles);
}

export function buildLoginUrl(redirectPath?: string): string {
  const safe = sanitizeRedirect(redirectPath);
  return safe && safe !== '/' ? `${LOGIN_PATH}?redirect=${encodeURIComponent(safe)}` : LOGIN_PATH;
}

/**
 * GS-15: đường dẫn trang đăng nhập / đăng ký mang theo đích nội bộ đã kiểm tra (sanitizeRedirect), để khách đi
 * đăng ký rồi đăng nhập vẫn quay về đúng trang (kể cả query, vd. lựa chọn sản phẩm ở checkout). Đích không hợp lệ
 * hoặc là trang chủ thì bỏ.
 */
export function withRedirect(path: string, redirect?: string | null, params: Record<string, string> = {}): string {
  const query = new URLSearchParams(params);
  const safe = sanitizeRedirect(redirect);
  if (safe && safe !== '/') query.set('redirect', safe);
  const text = query.toString();
  return text ? `${path}?${text}` : path;
}

/**
 * Quyết định của middleware (Edge) theo phiên đọc từ cookie: đường dẫn cần chuyển tới, hoặc null để cho qua.
 * GS-12: chỉ chặn khi chưa đăng nhập. Vai trò trong token có thể đã cũ (Admin cấp / thu hồi sau khi đăng nhập,
 * API đọc vai trò từ CSDL ở mỗi yêu cầu), nên điều hướng theo vai trò do RoleGuard làm với /auth/me hiện hành.
 */
export function edgeRedirect(
  pathname: string,
  search: string,
  session: { roles: string[] } | null,
  redirectParam: string | null,
): string | null {
  // 1) Trang đăng nhập/đăng ký: đã đăng nhập thì chuyển đi
  if (AUTH_PAGES.includes(pathname)) {
    return session ? getPostLoginRedirect(session.roles, redirectParam) : null;
  }
  const rule = findProtectedRoute(pathname);
  if (!rule) return null; // route công khai (/, /products/**, ...)
  // 2) Route cần đăng nhập
  return session ? null : buildLoginUrl(`${pathname}${search}`);
}
