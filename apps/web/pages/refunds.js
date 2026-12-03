import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import Link from 'next/link';
import GlassSelect from '../components/GlassSelect';
import { api } from '../lib/api';
import { useAuth } from '../lib/AuthContext';

const reasons = [
  ['DAMAGED_PRODUCT', 'Damaged product'],
  ['WRONG_PRODUCT', 'Wrong product'],
  ['NOT_AS_DESCRIBED', 'Product not as described'],
  ['MISSING_ITEMS', 'Missing items'],
  ['DEFECTIVE_PRODUCT', 'Defective product'],
  ['OTHER', 'Other'],
];
const activeStatuses = ['SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'AWAITING_RETURN', 'RETURN_RECEIVED', 'REFUND_PROCESSING', 'REFUNDED'];
const cancelableStatuses = ['SUBMITTED', 'UNDER_REVIEW'];
const resolutionOptions = [
  { value: 'REFUND', label: 'Refund' },
  { value: 'REPLACEMENT', label: 'Replacement' },
  { value: 'REPAIR', label: 'Repair' },
];

function formatStatus(status) {
  return status.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function money(minor) {
  return `$${(minor / 100).toFixed(2)}`;
}

export default function RefundsPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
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
      .catch((requestError) => setError(requestError?.response?.data?.error || 'Could not load refund requests.'))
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
      setSuccess('Your refund request was submitted.');
      if (files.length) {
        const formData = new FormData();
        files.forEach((file) => formData.append('files', file));
        try {
          await api.uploadSupportAttachments(data.refund.supportTicketId, formData);
        } catch (uploadError) {
          setError(`Refund request submitted, but evidence upload failed: ${uploadError?.response?.data?.error || 'please try again in the conversation.'}`);
        }
      }
    } catch (requestError) {
      setError(requestError?.response?.data?.error || 'Could not submit the refund request.');
    } finally {
      setSavingId('');
    }
  }

  async function cancelRequest(refund) {
    if (!window.confirm('Cancel this refund request?')) return;
    setError('');
    try {
      const { data } = await api.cancelRefund(refund.id);
      setRefunds((current) => current.map((item) => item.id === refund.id ? { ...item, ...data.refund } : item));
    } catch (requestError) {
      setError(requestError?.response?.data?.error || 'Could not cancel this refund request.');
    }
  }

  const allItems = orders.flatMap((order) => order.items.map((item) => ({ ...item, order })));
  const eligibleItems = allItems.filter((item) => (
    item.status !== 'CANCELLED'
    && item.order.status !== 'CANCELLED'
    && item.quantity - refunds
      .filter((refund) => refund.orderItemId === item.id && activeStatuses.includes(refund.status))
      .reduce((sum, refund) => sum + refund.quantity, 0) > 0
  )).sort((a, b) => (
    a.id === router.query.orderItem ? -1 : b.id === router.query.orderItem ? 1 : 0
  ));
  // No history: one button first; the forms open after a click or via ?orderItem from Orders.
  // Derived each render: router.query is empty until hydration, then fills in.
  const formsOpen = refunds.length > 0 || showRequestForm || Boolean(router.query.orderItem);

  if (authLoading || loading) return <div className="commerce-page"><div className="utility-empty-state" role="status">Loading refunds…</div></div>;

  return (
    <div className="commerce-page refund-page">
      <header className="commerce-page-heading">
        <span className="commerce-heading-icon" aria-hidden="true">↩</span>
        <div><p className="commerce-eyebrow">ORDER SUPPORT</p><h1>Refunds</h1><p className="commerce-heading-copy">Request a resolution and follow progress with the seller.</p></div>
      </header>
      {error && <p className="commerce-error" role="alert">{error}</p>}
      {success && <p className="order-success-message" role="status">{success}</p>}
      {!user ? (
        <section className="commerce-panel utility-empty-state"><h2>Sign in to manage refunds</h2><Link className="utility-action-link" href="/auth/login">Log in</Link></section>
      ) : (
        <>
          {(refunds.length > 0 || !formsOpen || eligibleItems.length === 0) &&<section className="commerce-panel refund-history-panel">
            <div className="seller-panel-heading"><div><h2>Refund history</h2><p>Each request remains linked to its order item and seller conversation.</p></div></div>
            {refunds.length === 0 ? (
              <div className="utility-empty-state">
                <h2>No refund requests</h2>
                {eligibleItems.length === 0 ? (
                  <><p>No order items are available for a refund.</p><Link className="utility-action-link" href="/orders">View orders</Link></>
                ) : (
                  <button className="seller-button seller-button--primary" type="button" onClick={() => setShowRequestForm(true)}>Request a refund</button>
                )}
              </div>
            ) : (
              <div className="refund-history-list">
                {refunds.map((refund) => (
                  <article className="refund-history-card" key={refund.id}>
                    <div className="refund-history-heading"><div><p className="commerce-eyebrow">REFUND #{refund.id.slice(0, 8).toUpperCase()}</p><h3>{refund.orderItem.product.title}</h3><p>Order #{refund.orderItem.order.id.slice(0, 8).toUpperCase()} · Qty {refund.quantity}</p></div><span className={`warranty-status warranty-status--${refund.status.toLowerCase()}`}>{formatStatus(refund.status)}</span></div>
                    <div className="refund-history-details"><span>Requested {money(refund.requestedAmountMinor)}</span><span>{formatStatus(refund.reason)}</span><span>{new Date(refund.createdAt).toLocaleDateString()}</span></div>
                    {refund.approvedAmountMinor != null && <p className="refund-approved-amount">Approved amount: <strong>{money(refund.approvedAmountMinor)}</strong></p>}
                    {refund.rejectionReason && <p className="warranty-problem">{refund.rejectionReason}</p>}
                    <Link href={`/support?ticket=${refund.supportTicket?.id || refund.supportTicketId}`}>Open seller conversation</Link>
                    {cancelableStatuses.includes(refund.status) && <button className="warranty-cancel-button" type="button" onClick={() => cancelRequest(refund)}>Cancel request</button>}
                  </article>
                ))}
              </div>
            )}
          </section>}
          {formsOpen && (refunds.length > 0 || eligibleItems.length > 0) && <section className="commerce-panel refund-eligible-panel">
            <div className="seller-panel-heading"><div><h2 ref={requestHeadingRef} tabIndex={-1}>Request a refund</h2><p>Available quantity and amount are checked again by the server before submission.</p></div></div>
            {eligibleItems.length === 0 ? <div className="utility-empty-state"><h2>No order items available</h2><Link className="utility-action-link" href="/orders">View orders</Link></div> : (
              <div className="refund-eligible-list">
                {eligibleItems.map((item) => {
                  const reserved = refunds.filter((refund) => refund.orderItemId === item.id && activeStatuses.includes(refund.status));
                  const available = item.quantity - reserved.reduce((sum, refund) => sum + refund.quantity, 0);
                  const form = formFor(item);
                  const maxAmount = Number(item.unitPrice) * Number(form.quantity);
                  return (
                    <form className={`refund-eligible-card${item.id === router.query.orderItem ? ' is-highlighted' : ''}`} key={item.id} onSubmit={(event) => submitRequest(event, item)}>
                      <div><p className="commerce-eyebrow">ORDER #{item.order.id.slice(0, 8).toUpperCase()}</p><h3>{item.product.title}</h3><p>{available} of {item.quantity} items available · ${Number(item.unitPrice).toFixed(2)} each</p></div>
                      <div className="refund-form-grid">
                        <label className="seller-field">Quantity
                          <input type="number" min="1" max={available} value={form.quantity} onChange={(event) => updateForm(item, 'quantity', Number(event.target.value))} required />
                        </label>
                        <label className="seller-field">Reason
                          <GlassSelect
                            label={`Refund reason for ${item.product.title}`}
                            value={form.reason}
                            options={reasons.map(([value, label]) => ({ value, label }))}
                            onChange={(value) => updateForm(item, 'reason', value)}
                          />
                        </label>
                        <label className="seller-field">Requested resolution
                          <GlassSelect
                            label={`Requested resolution for ${item.product.title}`}
                            icon="status"
                            value={form.requestedResolution}
                            options={resolutionOptions}
                            onChange={(value) => updateForm(item, 'requestedResolution', value)}
                          />
                        </label>
                        <label className="seller-field">Requested amount (USD)
                          <input type="number" min="0.01" max={maxAmount.toFixed(2)} step="0.01" value={form.requestedAmount} onChange={(event) => updateForm(item, 'requestedAmount', event.target.value)} required />
                        </label>
                        <label className="seller-field refund-field-wide">Description
                          <textarea rows={3} maxLength={5000} value={form.description} onChange={(event) => updateForm(item, 'description', event.target.value)} required />
                        </label>
                        <label className="support-file-picker refund-field-wide">Attach images or PDF<input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" multiple onChange={(event) => updateForm(item, 'files', Array.from(event.target.files || []))} /></label>
                        {form.files.length > 0 && <span className="support-muted">{form.files.length} file(s) selected</span>}
                      </div>
                      <button className="seller-button seller-button--primary" disabled={savingId === item.id}>{savingId === item.id ? 'Submitting…' : 'Submit refund request'}</button>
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
