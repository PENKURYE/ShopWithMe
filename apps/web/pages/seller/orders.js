import SellerOrdersTable from '../../components/SellerOrdersTable';
import SellerShell from '../../components/SellerShell';

export default function SellerOrdersPage() {
  return (
    <SellerShell title="Orders" description="Manage order items for products sold by your store.">
      <SellerOrdersTable />
    </SellerShell>
  );
}
