import { redirect } from 'next/navigation';

// Đổi Green Coins lấy voucher là hướng phát triển; điểm hiện được dùng trực tiếp khi thanh toán.
export default function AccountRewardsPage() {
  redirect('/account/green-coins');
}
