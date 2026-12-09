import Link from 'next/link';
import SellerShell from '../../components/SellerShell';
import { usePreferences } from '../../lib/PreferencesContext';

export default function SellerSettingsPage() {
  const { t } = usePreferences();
  return (
    <SellerShell title={t('settings.title')} description={t('settings.subtitle')}>
      <section className="seller-panel seller-settings-panel">
        <div className="seller-panel-heading"><div><h2>{t('settings.storeConfig')}</h2><p>{t('settings.storeConfigHint')}</p></div></div>
        <Link className="seller-settings-link" href="/seller/store">
          <span className="seller-category-glyph">⌂</span>
          <span><strong>{t('seller.nav.storeProfile')}</strong><small>{t('settings.storeProfileHint')}</small></span>
          <b aria-hidden="true">→</b>
        </Link>
        <Link className="seller-settings-link" href="/seller/earnings">
          <span className="seller-category-glyph">$</span>
          <span><strong>{t('payout.title')}</strong><small>{t('payout.hint')}</small></span>
          <b aria-hidden="true">→</b>
        </Link>
      </section>
    </SellerShell>
  );
}
