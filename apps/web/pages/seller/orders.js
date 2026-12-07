import SellerOrderCards from '../../components/SellerOrderCards';
import SellerShell from '../../components/SellerShell';
import { usePreferences } from '../../lib/PreferencesContext';

export default function SellerOrdersPage() {
  const { t } = usePreferences();
  return (
    <SellerShell title={t('sellerOrders.title')} description={t('sellerOrders.subtitle')}>
      <SellerOrderCards />
    </SellerShell>
  );
}
