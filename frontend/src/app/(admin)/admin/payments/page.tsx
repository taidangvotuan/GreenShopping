import { PaymentManagement } from '../../../../features/payment-refund/components/payment-history';
import { RefundManagement } from '../../../../features/payment-refund/components/refund-management';

export default function AdminPaymentsPage() {
  return (
    <div className="space-y-6">
      <PaymentManagement />
      <RefundManagement />
    </div>
  );
}
