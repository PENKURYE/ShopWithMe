import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { signedMoney } from '@shopwithme/shared';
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
  const [earnings, setEarnings] = useState(null);
  const [error, setError] = useState('');
  const settingUp = router.query.setup === '1'; // right after creating the store

  useEffect(() => {
    if (!user?.isSeller) return;
    Promise.all([api.payoutDetails(), api.sellerEarnings()])
      .then(([detailsResponse, earningsResponse]) => {
        setDetails(detailsResponse.data.details);
        setEarnings(earningsResponse.data);
      })
      .catch((requestError) => setError(requestError?.response?.data?.error || t('earnings.loadError')));
  }, [user?.id, user?.isSeller]);

  return (
    <SellerShell title={t('earnings.title')} description={t('earnings.subtitle')}>
      {error && <p className="seller-alert seller-alert--error" role="alert">{error}</p>}
      {earnings && !settingUp && (
        <div className="seller-sales-summary">
          {['waiting', 'ready', 'paidOut'].map((key) => (
            <div className="seller-panel" key={key}><small>{t(`earnings.${key}`)}</small><strong>{signedMoney(earnings[`${key}Minor`])}</strong><span>{t(`earnings.${key}Hint`)}</span></div>
          ))}
        </div>
      )}
      <section className="seller-panel earnings-panel">
        <div className="seller-panel-heading">
          <div><h2>{t('payout.title')}</h2><p>{t('payout.hint')}</p></div>
          {settingUp && <Link className="seller-button seller-button--quiet" href="/seller/dashboard">{t(details ? 'payout.continue' : 'payout.later')}</Link>}
        </div>
        {details === null && <p className="refund-payment-warning">{t('payout.missing')}</p>}
        {details === undefined ? !error && <div className="seller-inline-skeleton" role="status" /> : <PayoutDetailsForm details={details} onSaved={setDetails} />}
      </section>
      {earnings && !settingUp && (
        <>
          <section className="seller-panel earnings-panel">
            <div className="seller-panel-heading"><div><h2>{t('earnings.items')}</h2><p>{t('earnings.itemsHint')}</p></div></div>
            {!earnings.items.length ? <p>{t('earnings.noItems')}</p> : (
              <div className="seller-table-wrap">
                <table className="seller-table seller-table--compact">
                  <thead><tr>{['item', 'price', 'refunds', 'commission', 'owed', 'state'].map((key) => <th key={key}>{t(`earnings.col.${key}`)}</th>)}</tr></thead>
                  <tbody>
                    {earnings.items.map((item) => (
                      <tr key={item.id}>
                        <td>{item.title} × {item.quantity}<span className="seller-table-secondary">{t('pay.order', { id: item.orderId.slice(0, 8).toUpperCase() })}</span></td>
                        <td>{signedMoney(item.lineMinor)}</td>
                        <td>{signedMoney(-item.refundedMinor)}</td>
                        <td>{signedMoney(-item.commissionMinor)}</td>
                        <td><strong>{signedMoney(item.owedMinor)}</strong></td>
                        <td>{t(`earnings.state.${item.state}`)}{item.state === 'WAITING' && item.readyAt && <span className="seller-table-secondary">{t('earnings.readyFrom', { date: new Date(item.readyAt).toLocaleDateString() })}</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
          <section className="seller-panel earnings-panel">
            <div className="seller-panel-heading"><div><h2>{t('earnings.payouts')}</h2></div></div>
            {!earnings.payouts.length ? <p>{t('earnings.noPayouts')}</p> : (
              <ul className="earnings-payouts">
                {earnings.payouts.map((payout) => <li key={payout.id}><strong>{signedMoney(payout.amountMinor)}</strong> · {new Date(payout.createdAt).toLocaleDateString()} · {t('earnings.reference', { reference: payout.reference })}</li>)}
              </ul>
            )}
          </section>
        </>
      )}
    </SellerShell>
  );
}
