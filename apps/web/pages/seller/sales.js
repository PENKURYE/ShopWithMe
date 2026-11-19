import SellerOrdersTable from '../../components/SellerOrdersTable';
import SellerShell from '../../components/SellerShell';

export default function SellerSalesPage() {
  return (
    <SellerShell title="Sales" description="Review revenue and track the fulfillment status of your sold items.">
      <SellerOrdersTable salesMode />
    </SellerShell>
  );
}
