import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/router';
import Link from 'next/link';
import GlassSelect from '../components/GlassSelect';
import { api } from '../lib/api';
import { useAuth } from '../lib/AuthContext';

function displayStatus(status) {
  return status.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function ticketTitle(ticket) {
  return ticket.seller?.sellerProfile?.storeName || ticket.seller?.fullName || 'Seller';
}

async function downloadAttachment(ticketId, attachment) {
  const response = await api.raw.get(`/support/tickets/${ticketId}/attachments/${attachment.id}`, { responseType: 'blob' });
  const url = URL.createObjectURL(response.data);
  const link = document.createElement('a');
  link.href = url;
  link.download = attachment.fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function SupportPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const [tickets, setTickets] = useState([]);
  const [orders, setOrders] = useState([]);
  const [sellerChoices, setSellerChoices] = useState([]);
  const [selectedId, setSelectedId] = useState('');
  const [ticket, setTicket] = useState(null);
  const [compose, setCompose] = useState({ sellerId: '', productId: '', orderId: '', subject: '', body: '' });
  const [message, setMessage] = useState('');
  const [files, setFiles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const [isComposing, setIsComposing] = useState(false);

  useEffect(() => {
    if (!router.isReady) return;
    setCompose((current) => ({
      ...current,
      sellerId: typeof router.query.sellerId === 'string' ? router.query.sellerId : current.sellerId,
      productId: typeof router.query.productId === 'string' ? router.query.productId : current.productId,
      orderId: typeof router.query.orderId === 'string' ? router.query.orderId : current.orderId,
      subject: typeof router.query.subject === 'string' ? router.query.subject : current.subject,
    }));
    if (router.query.compose === '1') setIsComposing(true);
  }, [router.isReady, router.query.compose, router.query.orderId, router.query.productId, router.query.sellerId, router.query.subject]);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setLoading(false);
      return;
    }
    Promise.all([api.mySupportTickets(), api.myOrders()])
      .then(([ticketResponse, orderResponse]) => {
        setTickets(ticketResponse.data.tickets);
        setOrders(orderResponse.data.orders);
        const sellers = new Map();
        orderResponse.data.orders.forEach((order) => order.items.forEach((item) => {
          const seller = item.product?.seller;
          if (seller) sellers.set(seller.id, { id: seller.id, name: seller.sellerProfile?.storeName || seller.fullName });
        }));
        setSellerChoices([...sellers.values()]);
        const requested = typeof router.query.ticket === 'string' ? router.query.ticket : '';
        setSelectedId(requested || ticketResponse.data.tickets[0]?.id || '');
      })
      .catch((requestError) => setError(requestError?.response?.data?.error || 'Could not load support tickets.'))
      .finally(() => setLoading(false));
  }, [authLoading, user, router.query.ticket]);

  useEffect(() => {
    if (!selectedId || isComposing) {
      setTicket(null);
      return;
    }
    api.getSupportTicket(selectedId)
      .then(({ data }) => {
        setTicket(data.ticket);
        setTickets((current) => current.map((item) => item.id === selectedId ? { ...item, unreadCount: 0 } : item));
      })
      .catch((requestError) => {
        setTicket(null);
        setError(requestError?.response?.data?.error || 'Could not load this conversation.');
      });
  }, [selectedId, isComposing]);

  const selectedSummary = useMemo(() => tickets.find((item) => item.id === selectedId), [tickets, selectedId]);
  const orderOptions = [
    { value: '', label: 'No order' },
    ...orders
      .filter((order) => order.items.some((item) => item.sellerId === compose.sellerId))
      .map((order) => ({ value: order.id, label: `#${order.id.slice(0, 8).toUpperCase()} · ${new Date(order.createdAt).toLocaleDateString()}` })),
    ...(!orders.some((order) => order.id === compose.orderId) && compose.orderId
      ? [{ value: compose.orderId, label: 'Selected order' }]
      : []),
  ];
  const relatedProducts = new Map();
  orders.forEach((order) => order.items
    .filter((item) => item.sellerId === compose.sellerId && (!compose.orderId || order.id === compose.orderId))
    .forEach((item) => relatedProducts.set(item.productId, item.product.title)));
  const productOptions = [
    { value: '', label: 'No product' },
    ...Array.from(relatedProducts, ([value, label]) => ({ value, label })),
    ...(!relatedProducts.has(compose.productId) && compose.productId
      ? [{ value: compose.productId, label: 'Selected product' }]
      : []),
  ];

  async function createTicket(event) {
    event.preventDefault();
    if (!compose.sellerId) {
      setError('Choose a seller before creating the ticket.');
      return;
    }
    setCreating(true);
    setError('');
    try {
      const { data } = await api.createSupportTicket(compose);
      setTickets((current) => [data.ticket, ...current]);
      setSelectedId(data.ticket.id);
      setIsComposing(false);
      setMessage('');
      await router.replace('/support', undefined, { shallow: true });
    } catch (requestError) {
      setError(requestError?.response?.data?.error || 'Could not create your support ticket.');
    } finally {
      setCreating(false);
    }
  }

  async function sendMessage(event) {
    event.preventDefault();
    if (!ticket) return;
    setSending(true);
    setError('');
    try {
      await api.sendSupportMessage(ticket.id, { body: message });
      setMessage('');
      if (files.length) {
        const formData = new FormData();
        files.forEach((file) => formData.append('files', file));
        try {
          await api.uploadSupportAttachments(ticket.id, formData);
          setFiles([]);
        } catch (uploadError) {
          setError(`Message sent, but the attachment upload failed: ${uploadError?.response?.data?.error || 'please try uploading again.'}`);
        }
      }
      const { data } = await api.getSupportTicket(ticket.id);
      setTicket(data.ticket);
      setTickets((current) => current.map((item) => item.id === ticket.id ? { ...item, lastActivityAt: data.ticket.lastActivityAt, unreadCount: 0 } : item));
    } catch (requestError) {
      setError(requestError?.response?.data?.error || 'Could not send your message.');
    } finally {
      setSending(false);
    }
  }

  if (authLoading || loading) return <div className="commerce-page"><div className="utility-empty-state" role="status">Loading customer service…</div></div>;

  return (
    <div className="commerce-page support-page">
      <header className="commerce-page-heading">
        <span className="commerce-heading-icon" aria-hidden="true">✉</span>
        <div><p className="commerce-eyebrow">HERE TO HELP</p><h1>Customer service</h1><p className="commerce-heading-copy">Contact sellers and keep every conversation in one place.</p></div>
        {user && <button className="seller-button seller-button--primary" type="button" onClick={() => { setIsComposing(true); setSelectedId(''); }}>New ticket</button>}
      </header>
      {error && <p className="seller-alert seller-alert--error" role="alert">{error}</p>}
      {!user ? (
        <section className="commerce-panel utility-empty-state"><h2>Sign in to contact a seller</h2><Link className="utility-action-link" href="/auth/login">Log in</Link></section>
      ) : (
        <div className="support-buyer-layout">
          <aside className="support-inbox commerce-panel">
            <div className="support-inbox-heading"><h2>Your tickets</h2><span>{tickets.length}</span></div>
            {tickets.length === 0 ? <p className="support-muted">No conversations yet.</p> : tickets.map((item) => (
              <button className={`support-ticket-link${selectedId === item.id && !isComposing ? ' is-selected' : ''}`} key={item.id} type="button" onClick={() => { setSelectedId(item.id); setIsComposing(false); }}>
                <span className="support-ticket-link-top"><strong>{ticketTitle(item)}</strong>{item.unreadCount > 0 && <b>{item.unreadCount}</b>}</span>
                <span>{item.subject}</span><small>{displayStatus(item.status)} · {new Date(item.lastActivityAt).toLocaleDateString()}</small>
              </button>
            ))}
          </aside>
          <section className="support-conversation commerce-panel">
            {isComposing ? (
              <form className="support-compose-form" onSubmit={createTicket}>
                <div><p className="commerce-eyebrow">NEW CONVERSATION</p><h2>Contact a seller</h2></div>
                <label className="seller-field">{sellerChoices.length ? 'Seller' : 'Seller account ID'}
                  {sellerChoices.length ? (
                    <GlassSelect
                      label="Seller account"
                      icon="category"
                      value={compose.sellerId}
                      options={[
                        { value: '', label: 'Choose a seller' },
                        ...sellerChoices.map((seller) => ({ value: seller.id, label: seller.name })),
                        ...(!sellerChoices.some((seller) => seller.id === compose.sellerId) && compose.sellerId
                          ? [{ value: compose.sellerId, label: 'Selected seller' }]
                          : []),
                      ]}
                      onChange={(sellerId) => setCompose((current) => ({ ...current, sellerId, productId: '', orderId: '' }))}
                    />
                  ) : <input value={compose.sellerId} onChange={(event) => setCompose((current) => ({ ...current, sellerId: event.target.value }))} required />}
                  <small>Product and order links fill this in automatically.</small>
                </label>
                <label className="seller-field">Related order (optional)
                  <GlassSelect
                    label="Related order"
                    value={compose.orderId}
                    options={orderOptions}
                    onChange={(orderId) => setCompose((current) => ({ ...current, orderId, productId: '' }))}
                  />
                </label>
                <label className="seller-field">Related product (optional)
                  <GlassSelect
                    label="Related product"
                    icon="category"
                    value={compose.productId}
                    options={productOptions}
                    onChange={(productId) => setCompose((current) => ({ ...current, productId }))}
                  />
                </label>
                <label className="seller-field">Subject
                  <input maxLength={160} value={compose.subject} onChange={(event) => setCompose((current) => ({ ...current, subject: event.target.value }))} required />
                </label>
                <label className="seller-field">Message
                  <textarea rows={5} maxLength={5000} value={compose.body} onChange={(event) => setCompose((current) => ({ ...current, body: event.target.value }))} required />
                </label>
                <button className="seller-button seller-button--primary" disabled={creating}>{creating ? 'Creating…' : 'Create support ticket'}</button>
              </form>
            ) : ticket ? (
              <>
                <div className="support-conversation-heading">
                  <div><p className="commerce-eyebrow">#{ticket.id.slice(0, 8).toUpperCase()} · {ticketTitle(ticket)}</p><h2>{ticket.subject}</h2></div>
                  <span className={`warranty-status warranty-status--${ticket.status.toLowerCase()}`}>{displayStatus(ticket.status)}</span>
                </div>
                <div className="support-message-list">
                  {ticket.messages.map((item) => (
                    <article className={`support-message${item.senderId === user.id ? ' is-own' : ''}`} key={item.id}>
                      <div><strong>{item.sender.fullName}</strong><time>{new Date(item.createdAt).toLocaleString()}</time></div>
                      <p>{item.body}</p>
                      {item.attachments.map((attachment) => <button className="support-attachment" type="button" key={attachment.id} onClick={() => downloadAttachment(ticket.id, attachment).catch(() => setError('Could not download this attachment.'))}>↧ {attachment.fileName}</button>)}
                    </article>
                  ))}
                  {ticket.attachments.map((attachment) => <button className="support-attachment" type="button" key={attachment.id} onClick={() => downloadAttachment(ticket.id, attachment).catch(() => setError('Could not download this attachment.'))}>↧ {attachment.fileName}</button>)}
                </div>
                {ticket.status === 'CLOSED' ? <p className="support-muted">This ticket is closed. Contact the seller to open a new conversation.</p> : (
                  <>
                    {ticket.status === 'RESOLVED' && <p className="support-muted">Sending a message will reopen this resolved ticket. Closed tickets cannot be reopened; start a new conversation with the seller instead.</p>}
                    <form className="support-message-form" onSubmit={sendMessage}>
                    <label className="seller-field"><span className="visually-hidden">Your message</span>
                      <textarea rows={3} maxLength={5000} placeholder="Write a message…" value={message} onChange={(event) => setMessage(event.target.value)} required />
                    </label>
                    <div className="support-message-actions">
                      <label className="support-file-picker">Attach images or PDF<input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" multiple onChange={(event) => setFiles(Array.from(event.target.files || []))} /></label>
                      {files.length > 0 && <span>{files.length} file(s) selected</span>}
                      <button className="seller-button seller-button--primary" disabled={sending}>{sending ? 'Sending…' : 'Send message'}</button>
                    </div>
                    </form>
                  </>
                )}
              </>
            ) : (
              <div className="utility-empty-state"><h2>Select a conversation</h2><p>{selectedSummary?.subject || 'Create a ticket to contact a seller.'}</p></div>
            )}
          </section>
          {ticket && (
            <aside className="support-customer-panel commerce-panel">
              <p className="commerce-eyebrow">ORDER & PRODUCT</p>
              <h2>{ticket.buyer.fullName}</h2>
              {ticket.order && <p>Order #{ticket.order.id.slice(0, 8).toUpperCase()} · {displayStatus(ticket.order.status)}</p>}
              {ticket.product && <p>{ticket.product.title}</p>}
              {ticket.warrantyClaim && <p>Warranty claim · {displayStatus(ticket.warrantyClaim.status)}</p>}
              {ticket.refundRequest && <p>Refund request · {displayStatus(ticket.refundRequest.status)}</p>}
            </aside>
          )}
        </div>
      )}
    </div>
  );
}
