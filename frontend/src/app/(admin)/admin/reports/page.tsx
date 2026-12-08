import type { Metadata } from 'next';
import { ReportsDashboard } from '../../../../features/reports';

export const metadata: Metadata = { title: 'Báo cáo' };

export default function AdminReportsPage() {
  return <ReportsDashboard />;
}
