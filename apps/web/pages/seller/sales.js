import SellerOrdersTable from '../../components/SellerOrdersTable';
import SellerShell from '../../components/SellerShell';
import { usePreferences } from '../../lib/PreferencesContext';

export default function SellerSalesPage() {
  const { t } = usePreferences();
  return (
    <SellerShell title={t('sellerSales.title')} description={t('sellerSales.subtitle')}>
      <SellerOrdersTable salesMode />
    </SellerShell>
  );
}
