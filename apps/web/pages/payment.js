import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { minutesLeft, watchPayment } from '@shopwithme/shared';
import PaymentMethod from '../components/PaymentMethod';
import { api } from '../lib/api';
import { useRequireAuth } from '../lib/useRequireAuth';
import { usePreferences } from '../lib/PreferencesContext';

const TEXT = { WAITING: 'waiting', DECLINED: 'declined', PAID: 'paid', CANCELLED: 'cancelled', PROBLEM: 'problem' };

// The buyer returns here after the payment company's page, and comes here from Orders to pay.
// Only the server knows whether an order is paid; coming back proves nothing.
export default function PaymentPage() {
  const router = useRouter();
  const { user, ready } = useRequireAuth();
  const { t } = usePreferences();
  const [payment, setPayment] = useState(null); // { status, payBy }
  const [method, setMethod] = useState('KHQR');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const orderId = typeof router.query.order === 'string' ? router.query.order : '';

  useEffect(() => {
    if (!user || !router.isReady) return undefined;
    setPayment(orderId ? null : { status: 'NOT_FOUND' });
    return orderId ? watchPayment(api, orderId, setPayment) : undefined;
  }, [user?.id, router.isReady, orderId]);

  async function run(request) {
    setBusy(true);
    setError('');
    try {
      await request();
    } catch (requestError) {
      setError(requestError?.response?.data?.error || t('pay.error'));
    } finally {
      setBusy(false); // also when leaving, because Back can show this page as it was
    }
  }

  function pay(event) {
    event.preventDefault();
    run(async () => {
      const { data } = await api.payOrder(orderId, { method, client: 'web' });
      if (data.payUrl) window.location.assign(data.payUrl);
      else setPayment((current) => ({ ...current, status: data.status }));
    });
  }

  function cancel() {
    if (!window.confirm(t('pay.cancelConfirm'))) return;
    run(async () => {
      const { data } = await api.cancelOrder(orderId);
      setPayment((current) => ({ ...current, status: data.status }));
    });
  }

  const status = ready && payment?.status;
  const unpaid = status === 'WAITING' || status === 'DECLINED';
  const left = unpaid ? minutesLeft(payment) : 0;

  return (
    <div className="commerce-page">
      <section className="commerce-panel payment-panel" aria-label={t('pay.eyebrow')}>
        {orderId && <p className="commerce-eyebrow">{t('pay.order', { id: orderId.slice(0, 8).toUpperCase() })}</p>}
        <div role="status">
          {!status && <h1>{t('pay.checking')}</h1>}
          {status === 'NOT_FOUND' && <h1>{t('pay.notFound')}</h1>}
          {TEXT[status] && <h1>{t(`pay.${TEXT[status]}`)}</h1>}
          {TEXT[status] && <p>{t(`pay.${TEXT[status]}Hint`)}</p>}
        </div>
        {unpaid && <p><strong>{left ? t('pay.timeLeft', { count: left }) : t('pay.timeUp')}</strong></p>}
        {unpaid && left > 0 && (
          <form className="checkout-form" onSubmit={pay}>
            <PaymentMethod value={method} onChange={setMethod} />
            <button className="commerce-primary-button checkout-button" type="submit" disabled={busy}>
              {busy ? t('pay.opening') : t(status === 'DECLINED' ? 'common.tryAgain' : 'pay.payNow')}
            </button>
            <button className="order-line-action is-danger" type="button" disabled={busy} onClick={cancel}>{t('pay.cancelOrder')}</button>
          </form>
        )}
        {error && <p className="commerce-error" role="alert">{error}</p>}
        {status && <Link className={unpaid ? 'order-line-action' : 'utility-action-link'} href={status === 'PAID' ? `/orders?placed=${encodeURIComponent(orderId)}` : '/orders'}>{t('pay.viewOrders')}</Link>}
      </section>
    </div>
  );
}
