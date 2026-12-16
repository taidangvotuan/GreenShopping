import type { Metadata } from 'next';
import Link from 'next/link';
import { RegisterForm } from '../../../features/auth-user';
import { LOGIN_PATH, withRedirect } from '../../../shared/lib/route-permissions';

export const metadata: Metadata = { title: 'Đăng ký' };

export default async function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<{ ref?: string | string[]; redirect?: string | string[] }>;
}) {
  const { ref, redirect: rawRedirect } = await searchParams;
  const referralCode = (Array.isArray(ref) ? ref[0] : ref)?.trim().toUpperCase() ?? '';
  // GS-15: trang cần quay lại sau khi đăng ký rồi đăng nhập (chỉ giữ đường dẫn nội bộ hợp lệ)
  const redirect = Array.isArray(rawRedirect) ? rawRedirect[0] : rawRedirect;

  return (
    <>
      <div className="mb-6 space-y-3">
        <h1 className="text-2xl font-semibold text-gray-900">Tạo tài khoản xanh</h1>
        <p className="text-sm text-gray-700">
          Đã có tài khoản?{' '}
          <Link href={withRedirect(LOGIN_PATH, redirect)} className="font-medium text-primary-900 hover:underline">
            Đăng nhập →
          </Link>
        </p>
      </div>
      <RegisterForm key={referralCode} referralCode={referralCode} redirect={redirect} />
    </>
  );
}
