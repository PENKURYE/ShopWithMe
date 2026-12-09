import { useCallback, useEffect, useState } from 'react';
import { signedMoney } from '@shopwithme/shared';
import { api } from '../../lib/api';
import { useRequireAuth } from '../../lib/useRequireAuth';
import { usePreferences } from '../../lib/PreferencesContext';

const WEEK = 7 * 24 * 60 * 60_000;
const shortId = (id) => id.slice(0, 8).toUpperCase();

function Khqr({ sellerId, alt }) {
  const { t } = usePreferences();
  const [url, setUrl] = useState('');
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let left = false;
    let made = '';
    api.adminKhqr(sellerId).then(({ data }) => {
      if (left) return;
      made = URL.createObjectURL(data);
      setUrl(made);
    }).catch(() => setFailed(true));
    return () => {
      left = true;
      if (made) URL.revokeObjectURL(made);
    };
  }, [sellerId]);
  if (failed) return <p className="commerce-error" role="alert">{t('admin.khqrError')}</p>;
  return url ? <img className="payout-khqr payout-khqr--scan" src={url} alt={alt} /> : null;
}

// A reference and the button that records it. `confirm` is asked first, because it can't be undone.
function ReferenceForm({ label, confirm, disabled, onSave }) {
  const { t } = usePreferences();
  const [reference, setReference] = useState('');
  function submit(event) {
    event.preventDefault();
    if (window.confirm(confirm)) onSave(reference);
  }
  return (
    <form className="admin-reference" onSubmit={submit}>
      <label className="seller-field">{t('admin.reference')}
        <input value={reference} maxLength={100} required onChange={(event) => setReference(event.target.value)} />
      </label>
      <button className="seller-button seller-button--primary" type="submit" disabled={disabled}>{label}</button>
    </form>
  );
}

// Only for the owner. The server checks it on every request; this page only hides what would fail.
export default function AdminPaymentsPage() {
  const { user, ready } = useRequireAuth();
  const { t } = usePreferences();
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const load = useCallback(async () => {
    try {
      setData((await api.adminPayments()).data);
    } catch (requestError) {
      setError(requestError?.response?.data?.error || t('admin.loadError'));
    }
  }, [t]);
  useEffect(() => { if (user?.isAdmin) load(); }, [user?.isAdmin, load]);

  async function run(request, message) {
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      await request();
      setSuccess(message);
    } catch (requestError) {
      setError(requestError?.response?.data?.error || t('pay.error'));
    }
    await load(); // after a refusal too: the amount may have changed
    setBusy(false);
  }

  if (!ready) return <div className="commerce-page" />;
  if (!user.isAdmin) return <div className="commerce-page"><section className="commerce-panel utility-empty-state"><h1>{t('admin.notOwner')}</h1></section></div>;

  return (
    <div className="commerce-page admin-page">
      <header className="commerce-page-heading">
        <span className="commerce-heading-icon" aria-hidden="true">$</span>
        <div><p className="commerce-eyebrow">{t('admin.eyebrow')}</p><h1>{t('admin.title')}</h1><p className="commerce-heading-copy">{t('admin.subtitle')}</p></div>
      </header>
      {error && <p className="commerce-error" role="alert">{error}</p>}
      {success && <p className="order-success-message" role="status">{success}</p>}
      {!data ? !error && <div className="seller-inline-skeleton" role="status" /> : (
        <>
          <section className="commerce-panel">
            <h2>{t('admin.toPay')}</h2>
            <p className="admin-hint">{t('admin.toPayHint')}</p>
            {!data.toPay.length && <p>{t('admin.nothingToPay')}</p>}
            {data.toPay.map(({ sellerId, storeName, email, readyMinor, paidOutMinor, items, details }) => {
              const amount = signedMoney(readyMinor);
              const recent = details && Date.now() - new Date(details.updatedAt) < WEEK;
              return (
                <article className="admin-card" key={sellerId} aria-label={storeName}>
                  <div className="admin-card-copy">
                    <h3>{storeName}</h3>
                    <p>{email}</p>
                    <p className="admin-amount">{amount}</p>
                    {!details ? <p className="refund-payment-warning">{t('admin.noDetails')}</p> : (
                      <>
                        <p>{t('payout.accountName')}: <strong>{details.accountName}</strong></p>
                        {details.method === 'BANK' && <p>{t('payout.bankName')}: <strong>{details.bankName}</strong></p>}
                        {details.method === 'BANK' && <p>{t('payout.accountNumber')}: <strong>{details.accountNumber}</strong></p>}
                        <p className={recent ? 'refund-payment-warning' : undefined}>{t(recent ? 'admin.changedRecently' : 'admin.changed', { date: new Date(details.updatedAt).toLocaleString() })}</p>
                        <ReferenceForm key={readyMinor} label={t('admin.record')} confirm={t('admin.recordConfirm', { amount, name: details.accountName })} disabled={busy}
                          onSave={(reference) => run(() => api.recordPayout({ sellerId, items, paidOutMinor, reference }), t('admin.recorded'))} />
                      </>
                    )}
                  </div>
                  {details?.method === 'KHQR' && <Khqr key={details.updatedAt} sellerId={sellerId} alt={t('admin.khqrAlt', { name: storeName })} />}
                </article>
              );
            })}
          </section>
          <section className="commerce-panel">
            <h2>{t('admin.attention')}</h2>
            {!data.attention.refunds.length && !data.attention.payments.length && <p>{t('admin.noAttention')}</p>}
            {data.attention.refunds.map((refund) => {
              const amount = signedMoney(refund.amountMinor);
              const failed = refund.status === 'FAILED';
              return (
                <article className="admin-card" key={refund.id}>
                  <div className="admin-card-copy">
                    <h3>{t(failed ? 'admin.refundFailed' : 'admin.refundStuck', { amount })}</h3>
                    <p>{t('pay.order', { id: shortId(refund.orderId) })}{refund.title ? ` · ${refund.title}` : ''}</p>
                    <p>{refund.buyer.fullName} · {refund.buyer.email}</p>
                    <p>{t('admin.companyNumber', { id: refund.tranId })}</p>
                    {failed && <p className="refund-payment-warning">{refund.failureReason}</p>}
                    <p className="admin-hint">{t(failed ? 'admin.refundHint' : 'admin.refundStuckHint')}</p>
                    {failed && <><button className="seller-button seller-button--quiet" type="button" disabled={busy} onClick={() => run(() => api.retryRefund(refund.id), t('admin.retried'))}>{t('common.tryAgain')}</button>
                    <ReferenceForm label={t('admin.markSent')} confirm={t('admin.markSentConfirm', { amount, name: refund.buyer.fullName })} disabled={busy}
                      onSave={(reference) => run(() => api.finishRefund(refund.id, reference), t('admin.recorded'))} /></>}
                  </div>
                </article>
              );
            })}
            {data.attention.payments.map((payment) => (
              <article className="admin-card" key={payment.id}>
                <div className="admin-card-copy">
                  <h3>{t('admin.wrongAmount', { amount: signedMoney(payment.amountMinor) })}</h3>
                  <p>{t('pay.order', { id: shortId(payment.orderId) })}</p>
                  <p>{payment.buyer.fullName} · {payment.buyer.email}</p>
                  <p>{t('admin.companyNumber', { id: payment.tranId })}</p>
                  {payment.details && <p className="refund-payment-warning">{payment.details}</p>}
                  <p className="admin-hint">{t('admin.wrongAmountHint')}</p>
                  <button className="seller-button seller-button--quiet" type="button" disabled={busy}
                    onClick={() => window.confirm(t('admin.solvedConfirm')) && run(() => api.solvePayment(payment.id), t('admin.recorded'))}>{t('admin.solved')}</button>
                </div>
              </article>
            ))}
          </section>
        </>
      )}
    </div>
  );
}
