import Link from 'next/link';
import SellerShell from '../../components/SellerShell';

export default function SellerSettingsPage() {
  return (
    <SellerShell title="Settings" description="Manage your seller account and store preferences.">
      <section className="seller-panel seller-settings-panel">
        <div className="seller-panel-heading"><div><h2>Store configuration</h2><p>Update your public information and business contact details.</p></div></div>
        <Link className="seller-settings-link" href="/seller/store">
          <span className="seller-category-glyph">⌂</span>
          <span><strong>My Store Profile</strong><small>Store name, logo, banner, contact, and address</small></span>
          <b aria-hidden="true">→</b>
        </Link>
        <p className="seller-settings-note">Payment processing and seller payouts are not configured in this application yet.</p>
      </section>
    </SellerShell>
  );
}
