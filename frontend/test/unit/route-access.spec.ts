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
