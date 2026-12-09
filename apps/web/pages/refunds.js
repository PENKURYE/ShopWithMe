import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import Link from 'next/link';
import { awaitingPayment } from '@shopwithme/shared';
import GlassSelect from '../components/GlassSelect';
import { api } from '../lib/api';
import { useAuth } from '../lib/AuthContext';
import { usePreferences } from '../lib/PreferencesContext';

const reasons = ['DAMAGED_PRODUCT', 'WRONG_PRODUCT', 'NOT_AS_DESCRIBED', 'MISSING_ITEMS', 'DEFECTIVE_PRODUCT', 'OTHER'];
const activeStatuses = ['SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'AWAITING_RETURN', 'RETURN_RECEIVED', 'REFUND_PROCESSING', 'REFUNDED'];
const cancelableStatuses = ['SUBMITTED', 'UNDER_REVIEW'];
const resolutions = ['REFUND', 'REPLACEMENT', 'REPAIR'];

function money(minor) {
  return `$${(minor / 100).toFixed(2)}`;
}

export default function RefundsPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const { t, statusLabel } = usePreferences();
  const [orders, setOrders] = useState([]);
  const [refunds, setRefunds] = useState([]);
  const [forms, setForms] = useState({});
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [showRequestForm, setShowRequestForm] = useState(false);
  const requestHeadingRef = useRef(null);

  useEffect(() => {
    if (showRequestForm) requestHeadingRef.current?.focus();
  }, [showRequestForm]);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setLoading(false);
      return;
    }
    Promise.all([api.myOrders(), api.myRefunds()])
      .then(([ordersResponse, refundsResponse]) => {
        setOrders(ordersResponse.data.orders);
        setRefunds(refundsResponse.data.refunds);
      })
      .catch((requestError) => setError(requestError?.response?.data?.error || t('refunds.loadError')))
      .finally(() => setLoading(false));
  }, [authLoading, user]);

  function formFor(item) {
    return forms[item.id] || {
      quantity: 1,
      reason: 'OTHER',
      description: '',
      requestedResolution: 'REFUND',
      requestedAmount: Number(item.unitPrice).toFixed(2),
      files: [],
    };
  }

  function updateForm(item, field, value) {
    setForms((current) => ({ ...current, [item.id]: { ...formFor(item), [field]: value } }));
  }

  async function submitRequest(event, item) {
    event.preventDefault();
    const form = formFor(item);
    setSavingId(item.id);
    setError('');
    setSuccess('');
    try {
      const { files, ...details } = form;
      const { data } = await api.requestRefund({ orderItemId: item.id, ...details });
      setRefunds((current) => [data.refund, ...current]);
      setSuccess(t('refunds.submitted'));
      if (files.length) {
        const formData = new FormData();
        files.forEach((file) => formData.append('files', file));
        try {
          await api.uploadSupportAttachments(data.refund.supportTicketId, formData);
        } catch (uploadError) {
          setError(t('refunds.uploadFailed', { reason: uploadError?.response?.data?.error || t('support.retryInConversation') }));
        }
      }
    } catch (requestError) {
      setError(requestError?.response?.data?.error || t('refunds.submitError'));
    } finally {
      setSavingId('');
    }
  }

  async function cancelRequest(refund) {
    if (!window.confirm(t('refunds.cancelConfirm'))) return;
    setError('');
    try {
      const { data } = await api.cancelRefund(refund.id);
      setRefunds((current) => current.map((item) => item.id === refund.id ? { ...item, ...data.refund } : item));
    } catch (requestError) {
      setError(requestError?.response?.data?.error || t('refunds.cancelError'));
    }
  }

  const allItems = orders.flatMap((order) => order.items.map((item) => ({ ...item, order })));
  const eligibleItems = allItems.filter((item) => (
    item.status !== 'CANCELLED'
    && item.order.status !== 'CANCELLED'
    && !awaitingPayment(item.order)
    && item.quantity - refunds
      .filter((refund) => refund.orderItemId === item.id && activeStatuses.includes(refund.status))
      .reduce((sum, refund) => sum + refund.quantity, 0) > 0
  )).sort((a, b) => (
    a.id === router.query.orderItem ? -1 : b.id === router.query.orderItem ? 1 : 0
  ));
  // No history: one button first; the forms open after a click or via ?orderItem from Orders.
  // Derived each render: router.query is empty until hydration, then fills in.
  const formsOpen = refunds.length > 0 || showRequestForm || Boolean(router.query.orderItem);

  if (authLoading || loading) return <div className="commerce-page"><div className="utility-empty-state" role="status">{t('refunds.loading')}</div></div>;

  return (
    <div className="commerce-page refund-page">
      <header className="commerce-page-heading">
        <span className="commerce-heading-icon" aria-hidden="true">↩</span>
        <div><p className="commerce-eyebrow">{t('support.eyebrow')}</p><h1>{t('refunds.title')}</h1><p className="commerce-heading-copy">{t('refunds.subtitle')}</p></div>
      </header>
      {error && <p className="commerce-error" role="alert">{error}</p>}
      {success && <p className="order-success-message" role="status">{success}</p>}
      {!user ? (
        <section className="commerce-panel utility-empty-state"><h2>{t('refunds.signIn')}</h2><Link className="utility-action-link" href="/auth/login">{t('nav.login')}</Link></section>
      ) : (
        <>
          {(refunds.length > 0 || !formsOpen || eligibleItems.length === 0) &&<section className="commerce-panel refund-history-panel">
            <div className="seller-panel-heading"><div><h2>{t('refunds.history')}</h2><p>{t('refunds.historyHint')}</p></div></div>
            {refunds.length === 0 ? (
              <div className="utility-empty-state">
                <h2>{t('refunds.none')}</h2>
                {eligibleItems.length === 0 ? (
                  <><p>{t('refunds.noItems')}</p><Link className="utility-action-link" href="/orders">{t('refunds.viewOrders')}</Link></>
                ) : (
                  <button className="seller-button seller-button--primary" type="button" onClick={() => setShowRequestForm(true)}>{t('refunds.request')}</button>
                )}
              </div>
            ) : (
              <div className="refund-history-list">
                {refunds.map((refund) => (
                  <article className="refund-history-card" key={refund.id}>
                    <div className="refund-history-heading"><div><p className="commerce-eyebrow">{t('refunds.refundNumber', { id: refund.id.slice(0, 8).toUpperCase() })}</p><h3>{refund.orderItem.product.title}</h3><p>{t('refunds.orderQty', { id: refund.orderItem.order.id.slice(0, 8).toUpperCase(), count: refund.quantity })}</p></div><span className={`warranty-status warranty-status--${refund.status.toLowerCase()}`}>{statusLabel(refund.status)}</span></div>
                    <div className="refund-history-details"><span>{t('refunds.requestedAmount', { amount: money(refund.requestedAmountMinor) })}</span><span>{t(`refund.reason.${refund.reason}`)}</span><span>{new Date(refund.createdAt).toLocaleDateString()}</span></div>
                    {refund.approvedAmountMinor != null && <p className="refund-approved-amount">{t('refunds.approvedAmount')} <strong>{money(refund.approvedAmountMinor)}</strong></p>}
                    {refund.rejectionReason && <p className="warranty-problem">{refund.rejectionReason}</p>}
                    <Link href={`/support?ticket=${refund.supportTicket?.id || refund.supportTicketId}`}>{t('refunds.openConversation')}</Link>
                    {cancelableStatuses.includes(refund.status) && <button className="warranty-cancel-button" type="button" onClick={() => cancelRequest(refund)}>{t('refunds.cancelRequest')}</button>}
                  </article>
                ))}
              </div>
            )}
          </section>}
          {formsOpen && (refunds.length > 0 || eligibleItems.length > 0) && <section className="commerce-panel refund-eligible-panel">
            <div className="seller-panel-heading"><div><h2 ref={requestHeadingRef} tabIndex={-1}>{t('refunds.request')}</h2><p>{t('refunds.checkedAgain')}</p></div></div>
            {eligibleItems.length === 0 ? <div className="utility-empty-state"><h2>{t('refunds.noItemsAvailable')}</h2><Link className="utility-action-link" href="/orders">{t('refunds.viewOrders')}</Link></div> : (
              <div className="refund-eligible-list">
                {eligibleItems.map((item) => {
                  const reserved = refunds.filter((refund) => refund.orderItemId === item.id && activeStatuses.includes(refund.status));
                  const available = item.quantity - reserved.reduce((sum, refund) => sum + refund.quantity, 0);
                  const form = formFor(item);
                  const maxAmount = Number(item.unitPrice) * Number(form.quantity);
                  return (
                    <form className={`refund-eligible-card${item.id === router.query.orderItem ? ' is-highlighted' : ''}`} key={item.id} onSubmit={(event) => submitRequest(event, item)}>
                      <div><p className="commerce-eyebrow">{t('refunds.orderNumber', { id: item.order.id.slice(0, 8).toUpperCase() })}</p><h3>{item.product.title}</h3><p>{t('refunds.available', { available, count: item.quantity, price: Number(item.unitPrice).toFixed(2) })}</p></div>
                      <div className="refund-form-grid">
                        <label className="seller-field">{t('product.quantity')}
                          <input type="number" min="1" max={available} value={form.quantity} onChange={(event) => updateForm(item, 'quantity', Number(event.target.value))} required />
                        </label>
                        <label className="seller-field">{t('refunds.reason')}
                          <GlassSelect
                            label={t('refunds.reasonFor', { title: item.product.title })}
                            value={form.reason}
                            options={reasons.map((value) => ({ value, label: t(`refund.reason.${value}`) }))}
                            onChange={(value) => updateForm(item, 'reason', value)}
                          />
                        </label>
                        <label className="seller-field">{t('refunds.resolution')}
                          <GlassSelect
                            label={t('refunds.resolutionFor', { title: item.product.title })}
                            icon="status"
                            value={form.requestedResolution}
                            options={resolutions.map((value) => ({ value, label: t(`refund.resolution.${value}`) }))}
                            onChange={(value) => updateForm(item, 'requestedResolution', value)}
                          />
                        </label>
                        <label className="seller-field">{t('refunds.amount')}
                          <input type="number" min="0.01" max={maxAmount.toFixed(2)} step="0.01" value={form.requestedAmount} onChange={(event) => updateForm(item, 'requestedAmount', event.target.value)} required />
                        </label>
                        <label className="seller-field refund-field-wide">{t('common.description')}
                          <textarea rows={3} maxLength={5000} value={form.description} onChange={(event) => updateForm(item, 'description', event.target.value)} required />
                        </label>
                        <label className="support-file-picker refund-field-wide">{t('support.attach')}<input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" multiple onChange={(event) => updateForm(item, 'files', Array.from(event.target.files || []))} /></label>
                        {form.files.length > 0 && <span className="support-muted">{t('support.filesSelected', { count: form.files.length })}</span>}
                      </div>
                      <button className="seller-button seller-button--primary" disabled={savingId === item.id}>{savingId === item.id ? t('common.submitting') : t('refunds.submit')}</button>
                    </form>
                  );
                })}
              </div>
            )}
          </section>}
        </>
      )}
    </div>
  );
}
