import {
  edgeRedirect,
  getPostLoginRedirect,
  LOGIN_PATH,
  REGISTER_PATH,
  withRedirect,
} from '../../src/shared/lib/route-permissions';

const redirectOf = (url: string) => new URLSearchParams(url.split('?')[1] ?? '').get('redirect');

/**
 * GS-15: khách mở /cart → /login?redirect=%2Fcart, bấm "Tạo tài khoản" (liên kết cứng /register), đăng ký xong về
 * /login?registered=<email> nên lần đăng nhập không còn đích /cart. Đích nội bộ phải đi qua liên kết đăng ký và
 * lần quay về đăng nhập; đích không hợp lệ (//evil.com, URL tuyệt đối) bị bỏ.
 */
describe('giữ trang cần quay lại qua đăng ký (GS-15)', () => {
  /** Chuỗi màn hình: route được bảo vệ → đăng nhập → đăng ký → đăng nhập lại → đích cuối cùng. */
  function journey(start: string) {
    const [pathname, query] = start.split('?');
    const login = edgeRedirect(pathname, query ? `?${query}` : '', null, null)!;
    const register = withRedirect(REGISTER_PATH, redirectOf(login));
    const backToLogin = withRedirect(LOGIN_PATH, redirectOf(register), { registered: 'khach@test.vn' });
    return { login, register, backToLogin, end: getPostLoginRedirect(['CUSTOMER'], redirectOf(backToLogin)) };
  }

  it('bắt đầu từ giỏ → đăng ký → đăng nhập → kết thúc ở /cart', () => {
    const steps = journey('/cart');
    expect(steps.register).toBe('/register?redirect=%2Fcart');
    expect(steps.backToLogin).toBe('/login?registered=khach%40test.vn&redirect=%2Fcart');
    expect(steps.end).toBe('/cart');
  });

  it('bắt đầu từ checkout có query chọn sản phẩm → query được giữ', () => {
    expect(journey('/checkout?items=a1,b2&buyNow=1').end).toBe('/checkout?items=a1,b2&buyNow=1');
  });

  it('redirect không phải đường dẫn nội bộ bị bỏ qua', () => {
    for (const unsafe of ['//evil.com', 'https://evil.com/cart', '/\\evil.com', 'cart']) {
      expect(withRedirect(REGISTER_PATH, unsafe)).toBe('/register');
      expect(withRedirect(LOGIN_PATH, unsafe, { registered: 'a@b.vn' })).toBe('/login?registered=a%40b.vn');
    }
  });

  it('không có đích hoặc đích là trang chủ → đường dẫn gọn', () => {
    expect(withRedirect(REGISTER_PATH, null)).toBe('/register');
    expect(withRedirect(LOGIN_PATH, '/')).toBe('/login');
  });
});
