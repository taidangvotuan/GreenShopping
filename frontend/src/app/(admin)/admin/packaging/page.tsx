import type { Metadata } from 'next';
import { CarbonFactorTable } from '../../../../features/shipment-carbon/components/carbon-factor-table';

export const metadata: Metadata = { title: 'Bao bì & hệ số CO2e' };

export default function AdminPackagingPage() {
  return <CarbonFactorTable />;
}
