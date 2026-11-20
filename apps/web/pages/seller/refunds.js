import { useEffect, useState } from 'react';
import SellerShell from '../../components/SellerShell';
import GlassSelect from '../../components/GlassSelect';
import { api } from '../../lib/api';

const reviewTransitions = {
  SUBMITTED: ['UNDER_REVIEW', 'APPROVED', 'REJECTED', 'AWAITING_RETURN'],
  UNDER_REVIEW: ['APPROVED', 'REJECTED', 'AWAITING_RETURN'],
  AWAITING_RETURN: ['RETURN_RECEIVED', 'REJECTED'],
  RETURN_RECEIVED: ['APPROVED', 'REJECTED'],
};

function formatStatus(status) {
  return status.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function money(minor) {
  return `$${(minor / 100).toFixed(2)}`;
}

export default function SellerRefundsPage() {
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
      setError(requestError?.response?.data?.error || 'Could not load refund requests.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  function updateDraft(id, field, value) {
    setDrafts((current) => ({ ...current, [id]: { ...current[id], [field]: value } }));
  }

  async function updateRefund(id) {
    setSavingId(id);
    setError('');
    setSuccess('');
    try {
      const { data } = await api.updateSellerRefund(id, drafts[id]);
      setRefunds((current) => current.map((refund) => refund.id === id ? { ...refund, ...data.refund } : refund));
      setSuccess('Refund request updated.');
      await load();
    } catch (requestError) {
      setError(requestError?.response?.data?.error || 'Could not update this refund request.');
    } finally {
      setSavingId('');
    }
  }

  async function attemptProcessing(refund) {
    setSavingId(refund.id);
    setError('');
    try {
      await api.processSellerRefund(refund.id);
    } catch (requestError) {
      setError(requestError?.response?.data?.error || 'Payment refund could not be initiated.');
    } finally {
      setSavingId('');
    }
  }

  return (
    <SellerShell title="Refund management" description="Review requests and track approved amounts separately from payment execution.">
      {error && <p className="seller-alert seller-alert--error" role="alert">{error}</p>}
      {success && <p className="seller-alert seller-alert--success" role="status">{success}</p>}
      <div className="seller-sales-summary refund-summary">
        <div className="seller-panel"><small>Total requests</small><strong>{totals.total || 0}</strong></div>
        <div className="seller-panel"><small>Pending</small><strong>{totals.pending || 0}</strong></div>
        <div className="seller-panel"><small>Approved</small><strong>{totals.approved || 0}</strong></div>
        <div className="seller-panel"><small>Rejected</small><strong>{totals.rejected || 0}</strong></div>
        <div className="seller-panel"><small>Total refunded</small><strong>{money(totals.refundedAmountMinor || 0)}</strong></div>
      </div>
      <section className="seller-panel">
        <div className="seller-panel-heading"><div><h2>Refund requests</h2><p>Approval does not execute or confirm a payment.</p></div></div>
        <div className="refund-payment-warning" role="note">Payment processing is not configured in this application. Approved requests remain approved; ShopWithMe will not mark them refunded without a provider confirmation.</div>
        {loading ? <div className="seller-inline-skeleton" role="status" /> : refunds.length === 0 ? (
          <div className="seller-empty-state"><h2>No refund requests</h2><p>Buyer requests will appear here.</p></div>
        ) : (
          <div className="refund-seller-list">
            {refunds.map((refund) => {
              const draft = drafts[refund.id] || {};

              return (
                <article className="refund-seller-card" key={refund.id}>
                  <div className="refund-history-heading"><div><p className="commerce-eyebrow">REFUND #{refund.id.slice(0, 8).toUpperCase()} · ORDER #{refund.orderItem.order.id.slice(0, 8).toUpperCase()}</p><h3>{refund.orderItem.product.title}</h3><p>{refund.buyer.fullName} · Qty {refund.quantity} · {new Date(refund.createdAt).toLocaleDateString()}</p></div><span className={`warranty-status warranty-status--${refund.status.toLowerCase()}`}>{formatStatus(refund.status)}</span></div>
                  <div className="refund-history-details"><span>Reason: {formatStatus(refund.reason)}</span><span>Requested: {money(refund.requestedAmountMinor)}</span><span>Resolution: {formatStatus(refund.requestedResolution)}</span></div>
                  <p className="warranty-problem">{refund.description}</p>
                  {refund.rejectionReason && <p className="refund-rejection-reason"><strong>Rejection:</strong> {refund.rejectionReason}</p>}
                  {reviewTransitions[refund.status] && (
                    <div className="refund-review-controls">
                      <label className="seller-field">Action
                        <GlassSelect
                          label={`Review action for refund ${refund.id.slice(0, 8)}`}
                          icon="status"
                          value={draft.status || ''}
                          options={[
                            { value: '', label: 'Choose action' },
                            ...reviewTransitions[refund.status].map((status) => ({ value: status, label: formatStatus(status) })),
                          ]}
                          onChange={(value) => updateDraft(refund.id, 'status', value)}
                        />
                      </label>
                      <label className="seller-field">Approved amount (USD)
                        <input type="number" min="0.01" max={(refund.requestedAmountMinor / 100).toFixed(2)} step="0.01" value={draft.approvedAmount || ''} onChange={(event) => updateDraft(refund.id, 'approvedAmount', event.target.value)} />
                      </label>
                      <label className="seller-field">Return tracking number
                        <input maxLength="120" value={draft.returnTrackingNumber || ''} onChange={(event) => updateDraft(refund.id, 'returnTrackingNumber', event.target.value)} />
                      </label>
                      {draft.status === 'REJECTED' && <label className="seller-field refund-field-wide">Reason for rejection<textarea rows={2} maxLength="2000" value={draft.rejectionReason || ''} onChange={(event) => updateDraft(refund.id, 'rejectionReason', event.target.value)} required /></label>}
                    </div>
                  )}
                  <div className="warranty-form-actions">
                    {reviewTransitions[refund.status] && <button className="seller-button seller-button--primary" type="button" disabled={savingId === refund.id || !draft.status} onClick={() => updateRefund(refund.id)}>{savingId === refund.id ? 'Saving…' : 'Save review'}</button>}
                    {refund.status === 'APPROVED' && <button className="seller-button seller-button--quiet" type="button" disabled={savingId === refund.id} onClick={() => attemptProcessing(refund)}>Initiate payment refund</button>}
                    <a className="seller-button seller-button--quiet" href={`/support?ticket=${refund.supportTicket.id}`}>Open conversation</a>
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
