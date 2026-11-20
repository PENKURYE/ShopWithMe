import { useEffect, useMemo, useState } from 'react';
import SellerShell from '../../components/SellerShell';
import GlassSelect from '../../components/GlassSelect';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/AuthContext';

const ticketStatuses = ['OPEN', 'IN_PROGRESS', 'WAITING_FOR_BUYER', 'RESOLVED', 'CLOSED'];
const priorities = ['LOW', 'NORMAL', 'HIGH', 'URGENT'];
const ticketTransitions = {
  OPEN: ['IN_PROGRESS', 'WAITING_FOR_BUYER', 'RESOLVED', 'CLOSED'],
  IN_PROGRESS: ['OPEN', 'WAITING_FOR_BUYER', 'RESOLVED', 'CLOSED'],
  WAITING_FOR_BUYER: ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'],
  RESOLVED: ['OPEN', 'CLOSED'],
  CLOSED: [],
};

function label(value) {
  return value?.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase()) || '';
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

export default function SellerSupportPage() {
  const { user } = useAuth();
  const [tickets, setTickets] = useState([]);
  const [counts, setCounts] = useState({});
  const [scope, setScope] = useState('owner');
  const [staff, setStaff] = useState([]);
  const [filter, setFilter] = useState('ALL');
  const [selectedId, setSelectedId] = useState('');
  const [ticket, setTicket] = useState(null);
  const [canAssign, setCanAssign] = useState(false);
  const [message, setMessage] = useState('');
  const [note, setNote] = useState('');
  const [files, setFiles] = useState([]);
  const [staffEmail, setStaffEmail] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  async function loadTickets() {
    const [{ data: ticketData }, { data: staffData }] = await Promise.all([
      api.sellerSupportTickets(),
      api.sellerSupportStaff(),
    ]);
    setTickets(ticketData.tickets);
    setCounts(ticketData.counts);
    setScope(ticketData.scope);
    setStaff(staffData.staff);
    setSelectedId((current) => current || ticketData.tickets[0]?.id || '');
  }

  useEffect(() => {
    loadTickets()
      .catch((requestError) => setError(requestError?.response?.data?.error || 'Could not load customer service tickets.'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!selectedId) {
      setTicket(null);
      return;
    }
    api.getSupportTicket(selectedId)
      .then(({ data }) => {
        setTicket(data.ticket);
        setCanAssign(Boolean(data.permissions?.canAssign));
        setTickets((current) => current.map((item) => item.id === selectedId ? { ...item, unreadCount: 0 } : item));
      })
      .catch((requestError) => {
        setTicket(null);
        setError(requestError?.response?.data?.error || 'Could not load this ticket.');
      });
  }, [selectedId]);

  const visibleTickets = useMemo(() => (
    tickets.filter((item) => filter === 'ALL' || item.status === filter)
  ), [tickets, filter]);

  async function reloadTicket() {
    const [{ data }, { data: ticketData }] = await Promise.all([
      api.getSupportTicket(selectedId),
      api.sellerSupportTickets(),
    ]);
    setTicket(data.ticket);
    setCanAssign(Boolean(data.permissions?.canAssign));
    setTickets(ticketData.tickets);
    setCounts(ticketData.counts);
  }

  async function sendMessage(event) {
    event.preventDefault();
    if (!ticket) return;
    setSaving(true);
    setError('');
    setSuccess('');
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
          setError(`Reply sent, but attachment upload failed: ${uploadError?.response?.data?.error || 'please try uploading again.'}`);
        }
      }
      await reloadTicket();
    } catch (requestError) {
      setError(requestError?.response?.data?.error || 'Could not send this reply.');
    } finally {
      setSaving(false);
    }
  }

  async function saveTicket(changes) {
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      await api.updateSupportTicket(ticket.id, changes);
      await reloadTicket();
      setSuccess('Ticket updated.');
    } catch (requestError) {
      setError(requestError?.response?.data?.error || 'Could not update this ticket.');
    } finally {
      setSaving(false);
    }
  }

  async function addInternalNote(event) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      await api.addSupportNote(ticket.id, { body: note });
      setNote('');
      await reloadTicket();
      setSuccess('Internal note added.');
    } catch (requestError) {
      setError(requestError?.response?.data?.error || 'Could not add this internal note.');
    } finally {
      setSaving(false);
    }
  }

  async function addStaffMember(event) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      await api.addSellerSupportStaff({ email: staffEmail });
      setStaffEmail('');
      await loadTickets();
      setSuccess('Staff member added.');
    } catch (requestError) {
      setError(requestError?.response?.data?.error || 'Could not add this staff member.');
    } finally {
      setSaving(false);
    }
  }

  async function removeStaffMember(staffId) {
    if (!window.confirm('Remove this staff member from your store?')) return;
    try {
      await api.removeSellerSupportStaff(staffId);
      setStaff((current) => current.filter((membership) => membership.staffId !== staffId));
    } catch (requestError) {
      setError(requestError?.response?.data?.error || 'Could not remove this staff member.');
    }
  }

  const statusKey = (status) => status.toLowerCase();

  return (
    <SellerShell title="Customer service" description="Manage buyer conversations, related orders, and after-sales requests.">
      {error && <p className="seller-alert seller-alert--error" role="alert">{error}</p>}
      {success && <p className="seller-alert seller-alert--success" role="status">{success}</p>}
      {loading ? <div className="seller-form-skeleton" role="status"><span /><span /><span /></div> : (
        <div className="support-dashboard-grid">
          <aside className="support-inbox seller-panel">
            <div className="support-inbox-heading"><h2>{scope === 'assigned' ? 'Assigned tickets' : 'Store tickets'}</h2><span>{counts.all || 0}</span></div>
            <p className="support-muted">{scope === 'assigned' ? 'You can access tickets assigned to you. Store owners can view all store tickets.' : 'Store owners can view all store tickets. Staff can access only tickets assigned to them.'}</p>
            <div className="support-filter-list">
              <button type="button" className={filter === 'ALL' ? 'is-selected' : ''} onClick={() => setFilter('ALL')}>{scope === 'assigned' ? 'Assigned to me' : 'All accessible tickets'} <b>{counts.all || 0}</b></button>
              {ticketStatuses.map((status) => <button type="button" key={status} className={filter === status ? 'is-selected' : ''} onClick={() => setFilter(status)}>{label(status)} <b>{counts[statusKey(status)] || 0}</b></button>)}
            </div>
            <div className="support-ticket-list">
              {visibleTickets.length === 0 ? <p className="support-muted">No tickets in this view.</p> : visibleTickets.map((item) => (
                <button className={`support-ticket-link${selectedId === item.id ? ' is-selected' : ''}`} key={item.id} type="button" onClick={() => setSelectedId(item.id)}>
                  <span className="support-ticket-link-top"><strong>{item.buyer.fullName}</strong>{item.unreadCount > 0 && <b>{item.unreadCount}</b>}</span>
                  <span>{item.subject}</span><small>{label(item.priority)} priority · {label(item.status)}</small>
                  {item.messages[0]?.body && <small className="support-last-message">{item.messages[0].body}</small>}
                </button>
              ))}
            </div>
          </aside>

          <section className="support-conversation seller-panel">
            {ticket ? (
              <>
                <div className="support-conversation-heading">
                  <div><p className="commerce-eyebrow">TICKET #{ticket.id.slice(0, 8).toUpperCase()} · {label(ticket.priority)} PRIORITY</p><h2>{ticket.subject}</h2><p>{ticket.buyer.fullName} · {new Date(ticket.createdAt).toLocaleDateString()}</p></div>
                  <span className={`warranty-status warranty-status--${ticket.status.toLowerCase()}`}>{label(ticket.status)}</span>
                </div>
                <div className="support-message-list">
                  {ticket.messages.map((item) => (
                    <article className={`support-message${item.senderId === user?.id ? ' is-own' : ''}`} key={item.id}>
                      <div><strong>{item.sender.fullName}</strong><time>{new Date(item.createdAt).toLocaleString()}</time></div>
                      <p>{item.body}</p>
                      {item.attachments.map((attachment) => <button className="support-attachment" type="button" key={attachment.id} onClick={() => downloadAttachment(ticket.id, attachment).catch(() => setError('Could not download this attachment.'))}>↧ {attachment.fileName}</button>)}
                    </article>
                  ))}
                  {ticket.attachments.map((attachment) => <button className="support-attachment" type="button" key={attachment.id} onClick={() => downloadAttachment(ticket.id, attachment).catch(() => setError('Could not download this attachment.'))}>↧ {attachment.fileName}</button>)}
                </div>
                {ticket.status !== 'CLOSED' && (
                  <form className="support-message-form" onSubmit={sendMessage}>
                    <label className="seller-field"><span className="visually-hidden">Reply to buyer</span><textarea rows={3} maxLength={5000} placeholder="Reply to the buyer…" value={message} onChange={(event) => setMessage(event.target.value)} required /></label>
                    <div className="support-message-actions">
                      <label className="support-file-picker">Attach images or PDF<input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" multiple onChange={(event) => setFiles(Array.from(event.target.files || []))} /></label>
                      {files.length > 0 && <span>{files.length} file(s) selected</span>}
                      <button className="seller-button seller-button--primary" disabled={saving}>{saving ? 'Sending…' : 'Send reply'}</button>
                    </div>
                  </form>
                )}
              </>
            ) : <div className="seller-empty-state"><h2>Select a ticket</h2><p>Choose a customer conversation from the inbox.</p></div>}
          </section>

          <aside className="support-customer-panel seller-panel">
            {ticket ? (
              <>
                <p className="commerce-eyebrow">CUSTOMER</p>
                <h2>{ticket.buyer.fullName}</h2>
                <a href={`mailto:${ticket.buyer.email}`}>{ticket.buyer.email}</a>
                {ticket.buyer.phone && <p>{ticket.buyer.phone}</p>}
                <div className="support-detail-divider" />
                <p className="commerce-eyebrow">RELATED ORDER</p>
                {ticket.order ? (
                  <div><strong>#{ticket.order.id.slice(0, 8).toUpperCase()}</strong><p>{label(ticket.order.status)} · ${ticket.order.items.reduce((sum, item) => sum + Number(item.unitPrice) * item.quantity, 0).toFixed(2)}</p>{ticket.order.items.map((item) => <p key={item.id}>{item.product.title} × {item.quantity}</p>)}</div>
                ) : <p className="support-muted">No order linked</p>}
                {ticket.product && <p><strong>Product:</strong> {ticket.product.title}</p>}
                {ticket.warrantyClaim && <p><strong>Warranty:</strong> {label(ticket.warrantyClaim.status)} — {ticket.warrantyClaim.problem}</p>}
                {ticket.refundRequest && <p><strong>Refund:</strong> {label(ticket.refundRequest.status)} — ${(ticket.refundRequest.requestedAmountMinor / 100).toFixed(2)}</p>}
                <div className="support-detail-divider" />
                <label className="seller-field">Status
                  <GlassSelect
                    label={`Status for ticket ${ticket.id.slice(0, 8)}`}
                    icon="status"
                    triggerClassName={`seller-status--${ticket.status.toLowerCase()}`}
                    value={ticket.status}
                    options={[
                      { value: ticket.status, label: label(ticket.status) },
                      ...ticketTransitions[ticket.status].map((status) => ({ value: status, label: label(status) })),
                    ]}
                    onChange={(status) => saveTicket({ status })}
                  />
                </label>
                <label className="seller-field">Priority
                  <GlassSelect
                    label={`Priority for ticket ${ticket.id.slice(0, 8)}`}
                    icon="status"
                    value={ticket.priority}
                    options={priorities.map((priority) => ({ value: priority, label: label(priority) }))}
                    onChange={(priority) => saveTicket({ priority })}
                  />
                </label>
                {canAssign && <label className="seller-field">Assigned staff
                  <GlassSelect
                    label={`Assigned staff for ticket ${ticket.id.slice(0, 8)}`}
                    value={ticket.assignedToId || ''}
                    options={[
                      { value: '', label: 'Unassigned' },
                      { value: ticket.sellerId, label: 'Store owner' },
                      ...staff.filter((member) => member.sellerId === ticket.sellerId).map((member) => ({ value: member.staffId, label: member.staff.fullName })),
                    ]}
                    onChange={(assignedToId) => saveTicket({ assignedToId: assignedToId || null })}
                  />
                </label>}
                {ticket.notes?.length > 0 && (
                  <div className="support-internal-notes"><p className="commerce-eyebrow">INTERNAL NOTES</p>{ticket.notes.map((item) => <p key={item.id}><strong>{item.author.fullName}:</strong> {item.body}</p>)}</div>
                )}
                <form className="support-note-form" onSubmit={addInternalNote}>
                  <label className="seller-field">Add internal note<textarea rows={2} maxLength={5000} value={note} onChange={(event) => setNote(event.target.value)} required /></label>
                  <button className="seller-button seller-button--quiet" disabled={saving}>Save note</button>
                </form>
              </>
            ) : <p className="support-muted">Customer and order details appear here.</p>}
          </aside>
        </div>
      )}

      {user?.isSeller && (
        <section className="seller-panel support-staff-panel">
          <div className="seller-panel-heading"><div><h2>Support staff</h2><p>Grant access to existing ShopWithMe accounts.</p></div></div>
          <form className="support-staff-form" onSubmit={addStaffMember}>
            <label className="seller-field">Staff account email<input type="email" value={staffEmail} onChange={(event) => setStaffEmail(event.target.value)} required /></label>
            <button className="seller-button seller-button--primary" disabled={saving}>{saving ? 'Saving…' : 'Add staff member'}</button>
          </form>
          <div className="support-staff-list">
            {staff.filter((member) => member.sellerId === user.id).map((member) => (
              <div key={member.staffId}><span>{member.staff.fullName} · {member.staff.email}</span><button className="warranty-cancel-button" type="button" onClick={() => removeStaffMember(member.staffId)}>Remove access</button></div>
            ))}
          </div>
        </section>
      )}
    </SellerShell>
  );
}
