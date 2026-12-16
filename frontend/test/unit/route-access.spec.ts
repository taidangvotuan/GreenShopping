import { AxiosError, type AxiosResponse } from 'axios';
import { roleGuardDecision } from '../../src/features/auth-user/role-guard-decision';
import { edgeRedirect } from '../../src/shared/lib/route-permissions';

const customer = { roles: ['CUSTOMER'] };
const staff = { roles: ['CUSTOMER', 'STAFF'] };

/**
 * GS-12: Admin cấp / thu hồi vai trò cho tài khoản đang đăng nhập. API đọc vai trò từ CSDL ở mỗi yêu cầu nên đổi
 * quyền có hiệu lực ngay; token trong cookie vẫn mang vai trò cũ. Middleware chỉ chặn khi chưa đăng nhập, điều
 * hướng theo vai trò do RoleGuard quyết định bằng /auth/me đọc lại cho trang đang mở.
 */
describe('middleware chỉ chặn khi chưa đăng nhập (GS-12)', () => {
  it('token cũ chỉ có CUSTOMER vẫn được vào khu nhân viên; RoleGuard sẽ kiểm bằng /auth/me', () => {
    expect(edgeRedirect('/admin/dashboard', '', customer, null)).toBeNull();
    expect(edgeRedirect('/seller/dashboard', '', customer, null)).toBeNull();
  });

  it('chưa đăng nhập vào route cần đăng nhập → /login giữ đích cũ kèm query', () => {
    expect(edgeRedirect('/admin/dashboard', '', null, null)).toBe('/login?redirect=%2Fadmin%2Fdashboard');
    expect(edgeRedirect('/checkout', '?items=a,b', null, null)).toBe('/login?redirect=%2Fcheckout%3Fitems%3Da%2Cb');
  });

  it('route công khai cho qua; đã đăng nhập mở /login thì chuyển về đích hợp lệ', () => {
    expect(edgeRedirect('/products/abc', '', null, null)).toBeNull();
    expect(edgeRedirect('/login', '', null, '/cart')).toBeNull();
    expect(edgeRedirect('/login', '', customer, '/cart')).toBe('/cart');
  });
});

describe('RoleGuard quyết định theo /auth/me hiện hành (GS-12)', () => {
  const base = { hasSession: true, error: null, allow: ['ADMIN', 'STAFF'] as const };

  it('vừa được cấp STAFF: dữ liệu đệm còn CUSTOMER thì chờ đọc lại, không đẩy về trang chủ', () => {
    expect(roleGuardDecision({ ...base, user: customer, fresh: false })).toBe('checking');
    expect(roleGuardDecision({ ...base, user: staff, fresh: true })).toBe('allow');
  });

  it('vừa bị thu hồi STAFF: sau khi đọc lại thì về trang theo vai trò', () => {
    expect(roleGuardDecision({ ...base, user: customer, fresh: true })).toBe('home');
  });

  it('chưa đọc cookie → đang kiểm tra; không có phiên → đăng nhập', () => {
    expect(roleGuardDecision({ ...base, hasSession: null, user: null, fresh: false })).toBe('checking');
    expect(roleGuardDecision({ ...base, hasSession: false, user: null, fresh: false })).toBe('login');
  });
});

/**
 * GS-13: /auth/me trả 503 khi mở khu Seller / Admin. RoleGuard từng chuyển về đăng nhập, còn middleware thấy cookie
 * hợp lệ nên đưa người dùng quay lại → lặp. Chỉ 401 (phiên hết) mới về đăng nhập; lỗi mạng / 5xx hiện thông báo
 * kèm nút thử lại tại chỗ.
 */
describe('RoleGuard phân biệt hết phiên với lỗi mạng / máy chủ (GS-13)', () => {
  const base = { hasSession: true, user: null, fresh: true, allow: ['ADMIN', 'STAFF'] as const };
  const httpError = (status: number) =>
    new AxiosError('Request failed', 'ERR_BAD_RESPONSE', undefined, undefined, { status } as AxiosResponse);

  it('503 hoặc mất mạng → báo lỗi và cho thử lại, không chuyển trang', () => {
    expect(roleGuardDecision({ ...base, error: httpError(503) })).toBe('error');
    expect(roleGuardDecision({ ...base, error: new AxiosError('Network Error', 'ERR_NETWORK') })).toBe('error');
  });

  it('401 → về đăng nhập', () => {
    expect(roleGuardDecision({ ...base, error: httpError(401) })).toBe('login');
  });

  it('đọc lại lỗi 503 nhưng dữ liệu đệm vẫn đủ quyền → giữ trang; thiếu quyền thì báo lỗi thay vì đẩy đi', () => {
    expect(roleGuardDecision({ ...base, user: staff, error: httpError(503) })).toBe('allow');
    expect(roleGuardDecision({ ...base, user: customer, error: httpError(503) })).toBe('error');
  });
});
