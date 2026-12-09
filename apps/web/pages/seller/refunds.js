import { useEffect, useState } from 'react';
import SellerShell from '../../components/SellerShell';
import GlassSelect from '../../components/GlassSelect';
import { api } from '../../lib/api';
import { usePreferences } from '../../lib/PreferencesContext';
import { REFUND_TRANSITIONS as reviewTransitions, approvalSendsMoney } from '@shopwithme/shared';


function money(minor) {
  return `$${(minor / 100).toFixed(2)}`;
}

export default function SellerRefundsPage() {
  const { t, statusLabel: formatStatus } = usePreferences();
  const [refunds, setRefunds] = useState([]);
  const [totals, setTotals] = useState({});
  const [drafts, setDrafts] = useState({});
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  async function load() {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.sellerRefunds();
      setRefunds(data.refunds);
      setTotals(data.totals);
      setDrafts(Object.fromEntries(data.refunds.map((refund) => [refund.id, {
        status: '',
        approvedAmount: refund.approvedAmountMinor == null ? (refund.requestedAmountMinor / 100).toFixed(2) : (refund.approvedAmountMinor / 100).toFixed(2),
        rejectionReason: refund.rejectionReason || '',
        returnTrackingNumber: refund.returnTrackingNumber || '',
      }])));
    } catch (requestError) {
      setError(requestError?.response?.data?.error || t('refunds.loadError'));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  function updateDraft(id, field, value) {
    setDrafts((current) => ({ ...current, [id]: { ...current[id], [field]: value } }));
  }

  async function updateRefund(id) {
    const refund = refunds.find((item) => item.id === id);
    if (approvalSendsMoney(refund, drafts[id]) && !window.confirm(t('sellerRefunds.sendConfirm', { amount: `$${drafts[id].approvedAmount}` }))) return;
    setSavingId(id);
    setError('');
    setSuccess('');
    try {
      const { data } = await api.updateSellerRefund(id, drafts[id]);
      setRefunds((current) => current.map((refund) => refund.id === id ? { ...refund, ...data.refund } : refund));
      setSuccess(t('sellerRefunds.updated'));
      await load();
    } catch (requestError) {
      setError(requestError?.response?.data?.error || t('sellerRefunds.updateError'));
    } finally {
      setSavingId('');
    }
  }

  async function sendMoney(refund) {
    if (!window.confirm(t('sellerRefunds.sendConfirm', { amount: money(refund.approvedAmountMinor) }))) return;
    setSavingId(refund.id);
    setError('');
    setSuccess('');
    try {
      await api.processSellerRefund(refund.id);
      setSuccess(t('sellerRefunds.updated'));
      await load();
    } catch (requestError) {
      setError(requestError?.response?.data?.error || t('sellerRefunds.paymentError'));
    } finally {
      setSavingId('');
    }
  }

  return (
    <SellerShell title={t('sellerRefunds.title')} description={t('sellerRefunds.subtitle')}>
      {error && <p className="seller-alert seller-alert--error" role="alert">{error}</p>}
      {success && <p className="seller-alert seller-alert--success" role="status">{success}</p>}
      <div className="seller-sales-summary refund-summary">
        <div className="seller-panel"><small>{t('sellerRefunds.total')}</small><strong>{totals.total || 0}</strong></div>
        <div className="seller-panel"><small>{t('sellerRefunds.pending')}</small><strong>{totals.pending || 0}</strong></div>
        <div className="seller-panel"><small>{t('sellerRefunds.approved')}</small><strong>{totals.approved || 0}</strong></div>
        <div className="seller-panel"><small>{t('sellerRefunds.rejected')}</small><strong>{totals.rejected || 0}</strong></div>
        <div className="seller-panel"><small>{t('sellerRefunds.refunded')}</small><strong>{money(totals.refundedAmountMinor || 0)}</strong></div>
      </div>
      <section className="seller-panel">
        <div className="seller-panel-heading"><div><h2>{t('sellerRefunds.requests')}</h2><p>{t('sellerRefunds.requestsHint')}</p></div></div>
        {loading ? <div className="seller-inline-skeleton" role="status" /> : refunds.length === 0 ? (
          <div className="seller-empty-state"><h2>{t('refunds.none')}</h2><p>{t('sellerRefunds.noneHint')}</p></div>
        ) : (
          <div className="refund-seller-list">
            {refunds.map((refund) => {
              const draft = drafts[refund.id] || {};

              return (
                <article className="refund-seller-card" key={refund.id}>
                  <div className="refund-history-heading"><div><p className="commerce-eyebrow">{t('sellerRefunds.heading', { refund: refund.id.slice(0, 8).toUpperCase(), order: refund.orderItem.order.id.slice(0, 8).toUpperCase() })}</p><h3>{refund.orderItem.product.title}</h3><p>{t('sellerRefunds.meta', { buyer: refund.buyer.fullName, count: refund.quantity, date: new Date(refund.createdAt).toLocaleDateString() })}</p></div><span className={`warranty-status warranty-status--${refund.status.toLowerCase()}`}>{formatStatus(refund.status)}</span></div>
                  <div className="refund-history-details"><span>{t('sellerRefunds.reason', { reason: t(`refund.reason.${refund.reason}`) })}</span><span>{t('sellerRefunds.requested', { amount: money(refund.requestedAmountMinor) })}</span><span>{t('sellerRefunds.resolution', { resolution: t(`refund.resolution.${refund.requestedResolution}`) })}</span></div>
                  <p className="warranty-problem">{refund.description}</p>
                  {refund.rejectionReason && <p className="refund-rejection-reason"><strong>{t('sellerRefunds.rejection')}</strong> {refund.rejectionReason}</p>}
                  {reviewTransitions[refund.status] && (
                    <div className="refund-review-controls">
                      <label className="seller-field">{t('sellerRefunds.action')}
                        <GlassSelect
                          label={t('sellerRefunds.actionFor', { id: refund.id.slice(0, 8) })}
                          icon="status"
                          value={draft.status || ''}
                          options={[
                            { value: '', label: t('sellerRefunds.chooseAction') },
                            ...reviewTransitions[refund.status].map((status) => ({ value: status, label: formatStatus(status) })),
                          ]}
                          onChange={(value) => updateDraft(refund.id, 'status', value)}
                        />
                      </label>
                      <label className="seller-field">{t('sellerRefunds.approvedAmount')}
                        <input type="number" min="0.01" max={(refund.requestedAmountMinor / 100).toFixed(2)} step="0.01" value={draft.approvedAmount || ''} onChange={(event) => updateDraft(refund.id, 'approvedAmount', event.target.value)} />
                      </label>
                      <label className="seller-field">{t('sellerRefunds.tracking')}
                        <input maxLength="120" value={draft.returnTrackingNumber || ''} onChange={(event) => updateDraft(refund.id, 'returnTrackingNumber', event.target.value)} />
                      </label>
                      {draft.status === 'REJECTED' && <label className="seller-field refund-field-wide">{t('sellerRefunds.rejectionReason')}<textarea rows={2} maxLength="2000" value={draft.rejectionReason || ''} onChange={(event) => updateDraft(refund.id, 'rejectionReason', event.target.value)} required /></label>}
                    </div>
                  )}
                  {refund.status === 'APPROVED' && !refund.orderItem.order.payBy && <p className="refund-payment-warning">{t('sellerRefunds.notPaidInApp')}</p>}
                  <div className="warranty-form-actions">
                    {reviewTransitions[refund.status] && <button className="seller-button seller-button--primary" type="button" disabled={savingId === refund.id || !draft.status} onClick={() => updateRefund(refund.id)}>{savingId === refund.id ? t('common.saving') : t('sellerRefunds.saveReview')}</button>}
                    {refund.status === 'APPROVED' && refund.orderItem.order.payBy && <button className="seller-button seller-button--quiet" type="button" disabled={savingId === refund.id} onClick={() => sendMoney(refund)}>{t('sellerRefunds.initiate', { amount: money(refund.approvedAmountMinor) })}</button>}
                    <a className="seller-button seller-button--quiet" href={`/support?ticket=${refund.supportTicket.id}`}>{t('support.openConversation')}</a>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </SellerShell>
  );
}
