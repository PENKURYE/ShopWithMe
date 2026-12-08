import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import PayoutDetailsForm from '../../components/PayoutDetailsForm';
import SellerShell from '../../components/SellerShell';
import { useAuth } from '../../lib/AuthContext';
import { api } from '../../lib/api';
import { usePreferences } from '../../lib/PreferencesContext';

export default function SellerEarningsPage() {
  const { user } = useAuth();
  const { t } = usePreferences();
  const router = useRouter();
  const [details, setDetails] = useState(); // undefined while loading, null when there are none
  const [error, setError] = useState('');
  const settingUp = router.query.setup === '1'; // right after creating the store

  useEffect(() => {
    if (!user?.isSeller) return;
    api.payoutDetails()
      .then(({ data }) => setDetails(data.details))
      .catch((requestError) => setError(requestError?.response?.data?.error || t('earnings.loadError')));
  }, [user?.id, user?.isSeller]);

  return (
    <SellerShell title={t('earnings.title')} description={t('earnings.subtitle')}>
      {error && <p className="seller-alert seller-alert--error" role="alert">{error}</p>}
      <section className="seller-panel">
        <div className="seller-panel-heading">
          <div><h2>{t('payout.title')}</h2><p>{t('payout.hint')}</p></div>
          {settingUp && <Link className="seller-button seller-button--quiet" href="/seller/dashboard">{t(details ? 'payout.continue' : 'payout.later')}</Link>}
        </div>
        {details === null && <p className="refund-payment-warning">{t('payout.missing')}</p>}
        {details === undefined ? !error && <div className="seller-inline-skeleton" role="status" /> : <PayoutDetailsForm details={details} onSaved={setDetails} />}
      </section>
    </SellerShell>
  );
}
