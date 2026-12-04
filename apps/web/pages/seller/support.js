import { useEffect, useMemo, useState } from 'react';
import SellerShell from '../../components/SellerShell';
import GlassSelect from '../../components/GlassSelect';
import { api } from '../../lib/api';
import { usePreferences } from '../../lib/PreferencesContext';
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
  const { t, statusLabel } = usePreferences();
  const label = (value) => (value ? statusLabel(value) : '');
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
      .catch((requestError) => setError(requestError?.response?.data?.error || t('sellerSupport.loadError')))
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
        setError(requestError?.response?.data?.error || t('sellerSupport.loadTicketError'));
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
          setError(t('sellerSupport.replyUploadFailed', { reason: uploadError?.response?.data?.error || t('support.retryUpload') }));
        }
      }
      await reloadTicket();
    } catch (requestError) {
      setError(requestError?.response?.data?.error || t('sellerSupport.replyError'));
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
      setSuccess(t('sellerSupport.updated'));
    } catch (requestError) {
      setError(requestError?.response?.data?.error || t('sellerSupport.updateError'));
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
      setSuccess(t('sellerSupport.noteAdded'));
    } catch (requestError) {
      setError(requestError?.response?.data?.error || t('sellerSupport.noteError'));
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
      setSuccess(t('sellerSupport.staffAdded'));
    } catch (requestError) {
      setError(requestError?.response?.data?.error || t('sellerSupport.staffError'));
    } finally {
      setSaving(false);
    }
  }

  async function removeStaffMember(staffId) {
    if (!window.confirm(t('sellerSupport.removeStaffConfirm'))) return;
    try {
      await api.removeSellerSupportStaff(staffId);
      setStaff((current) => current.filter((membership) => membership.staffId !== staffId));
    } catch (requestError) {
      setError(requestError?.response?.data?.error || t('sellerSupport.removeStaffError'));
    }
  }

  const statusKey = (status) => status.toLowerCase();

  return (
    <SellerShell title={t('seller.nav.support')} description={t('sellerSupport.subtitle')}>
      {error && <p className="seller-alert seller-alert--error" role="alert">{error}</p>}
      {success && <p className="seller-alert seller-alert--success" role="status">{success}</p>}
      {loading ? <div className="seller-form-skeleton" role="status"><span /><span /><span /></div> : (
        <div className="support-dashboard-grid">
          <aside className="support-inbox seller-panel">
            <div className="support-inbox-heading"><h2>{t(scope === 'assigned' ? 'sellerSupport.assigned' : 'sellerSupport.store')}</h2><span>{counts.all || 0}</span></div>
            <p className="support-muted">{t(scope === 'assigned' ? 'sellerSupport.assignedHint' : 'sellerSupport.storeHint')}</p>
            <div className="support-filter-list">
              <button type="button" className={filter === 'ALL' ? 'is-selected' : ''} onClick={() => setFilter('ALL')}>{t(scope === 'assigned' ? 'sellerSupport.assignedToMe' : 'sellerSupport.allAccessible')} <b>{counts.all || 0}</b></button>
              {ticketStatuses.map((status) => <button type="button" key={status} className={filter === status ? 'is-selected' : ''} onClick={() => setFilter(status)}>{label(status)} <b>{counts[statusKey(status)] || 0}</b></button>)}
            </div>
            <div className="support-ticket-list">
              {visibleTickets.length === 0 ? <p className="support-muted">{t('sellerSupport.noTickets')}</p> : visibleTickets.map((item) => (
                <button className={`support-ticket-link${selectedId === item.id ? ' is-selected' : ''}`} key={item.id} type="button" onClick={() => setSelectedId(item.id)}>
                  <span className="support-ticket-link-top"><strong>{item.buyer.fullName}</strong>{item.unreadCount > 0 && <b>{item.unreadCount}</b>}</span>
                  <span>{item.subject}</span><small>{t('sellerSupport.priorityLine', { priority: label(item.priority), status: label(item.status) })}</small>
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
                      {item.attachments.map((attachment) => <button className="support-attachment" type="button" key={attachment.id} onClick={() => downloadAttachment(ticket.id, attachment).catch(() => setError(t('support.downloadError')))}>↧ {attachment.fileName}</button>)}
                    </article>
                  ))}
                  {ticket.attachments.map((attachment) => <button className="support-attachment" type="button" key={attachment.id} onClick={() => downloadAttachment(ticket.id, attachment).catch(() => setError(t('support.downloadError')))}>↧ {attachment.fileName}</button>)}
                </div>
                {ticket.status !== 'CLOSED' && (
                  <form className="support-message-form" onSubmit={sendMessage}>
                    <label className="seller-field"><span className="visually-hidden">{t('sellerSupport.replyLabel')}</span><textarea rows={3} maxLength={5000} placeholder={t('sellerSupport.replyPlaceholder')} value={message} onChange={(event) => setMessage(event.target.value)} required /></label>
                    <div className="support-message-actions">
                      <label className="support-file-picker">{t('support.attach')}<input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" multiple onChange={(event) => setFiles(Array.from(event.target.files || []))} /></label>
                      {files.length > 0 && <span>{t('support.filesSelected', { count: files.length })}</span>}
                      <button className="seller-button seller-button--primary" disabled={saving}>{saving ? t('support.sending') : t('sellerSupport.sendReply')}</button>
                    </div>
                  </form>
                )}
              </>
            ) : <div className="seller-empty-state"><h2>{t('sellerSupport.selectTicket')}</h2><p>{t('sellerSupport.selectTicketHint')}</p></div>}
          </section>

          <aside className="support-customer-panel seller-panel">
            {ticket ? (
              <>
                <p className="commerce-eyebrow">{t('sellerSupport.customer')}</p>
                <h2>{ticket.buyer.fullName}</h2>
                <a href={`mailto:${ticket.buyer.email}`}>{ticket.buyer.email}</a>
                {ticket.buyer.phone && <p>{ticket.buyer.phone}</p>}
                <div className="support-detail-divider" />
                <p className="commerce-eyebrow">{t('sellerSupport.relatedOrder')}</p>
                {ticket.order ? (
                  <div><strong>#{ticket.order.id.slice(0, 8).toUpperCase()}</strong><p>{label(ticket.order.status)} · ${ticket.order.items.reduce((sum, item) => sum + Number(item.unitPrice) * item.quantity, 0).toFixed(2)}</p>{ticket.order.items.map((item) => <p key={item.id}>{item.product.title} × {item.quantity}</p>)}</div>
                ) : <p className="support-muted">{t('sellerSupport.noOrder')}</p>}
                {ticket.product && <p><strong>{t('sellerSupport.product')}</strong> {ticket.product.title}</p>}
                {ticket.warrantyClaim && <p><strong>{t('sellerSupport.warranty')}</strong> {label(ticket.warrantyClaim.status)} — {ticket.warrantyClaim.problem}</p>}
                {ticket.refundRequest && <p><strong>{t('sellerSupport.refund')}</strong> {label(ticket.refundRequest.status)} — ${(ticket.refundRequest.requestedAmountMinor / 100).toFixed(2)}</p>}
                <div className="support-detail-divider" />
                <label className="seller-field">{t('seller.col.statusFilter')}
                  <GlassSelect
                    label={t('sellerSupport.statusFor', { id: ticket.id.slice(0, 8) })}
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
                <label className="seller-field">{t('sellerSupport.priority')}
                  <GlassSelect
                    label={t('sellerSupport.priorityFor', { id: ticket.id.slice(0, 8) })}
                    icon="status"
                    value={ticket.priority}
                    options={priorities.map((priority) => ({ value: priority, label: label(priority) }))}
                    onChange={(priority) => saveTicket({ priority })}
                  />
                </label>
                {canAssign && <label className="seller-field">{t('sellerSupport.assignedStaff')}
                  <GlassSelect
                    label={t('sellerSupport.assignedStaffFor', { id: ticket.id.slice(0, 8) })}
                    value={ticket.assignedToId || ''}
                    options={[
                      { value: '', label: t('sellerSupport.unassigned') },
                      { value: ticket.sellerId, label: t('sellerSupport.owner') },
                      ...staff.filter((member) => member.sellerId === ticket.sellerId).map((member) => ({ value: member.staffId, label: member.staff.fullName })),
                    ]}
                    onChange={(assignedToId) => saveTicket({ assignedToId: assignedToId || null })}
                  />
                </label>}
                {ticket.notes?.length > 0 && (
                  <div className="support-internal-notes"><p className="commerce-eyebrow">{t('sellerSupport.notes')}</p>{ticket.notes.map((item) => <p key={item.id}><strong>{item.author.fullName}:</strong> {item.body}</p>)}</div>
                )}
                <form className="support-note-form" onSubmit={addInternalNote}>
                  <label className="seller-field">{t('sellerSupport.addNote')}<textarea rows={2} maxLength={5000} value={note} onChange={(event) => setNote(event.target.value)} required /></label>
                  <button className="seller-button seller-button--quiet" disabled={saving}>{t('sellerSupport.saveNote')}</button>
                </form>
              </>
            ) : <p className="support-muted">{t('sellerSupport.detailsHint')}</p>}
          </aside>
        </div>
      )}

      {user?.isSeller && (
        <section className="seller-panel support-staff-panel">
          <div className="seller-panel-heading"><div><h2>{t('sellerSupport.staff')}</h2><p>{t('sellerSupport.staffHint')}</p></div></div>
          <form className="support-staff-form" onSubmit={addStaffMember}>
            <label className="seller-field">{t('sellerSupport.staffEmail')}<input type="email" value={staffEmail} onChange={(event) => setStaffEmail(event.target.value)} required /></label>
            <button className="seller-button seller-button--primary" disabled={saving}>{saving ? t('common.saving') : t('sellerSupport.addStaff')}</button>
          </form>
          <div className="support-staff-list">
            {staff.filter((member) => member.sellerId === user.id).map((member) => (
              <div key={member.staffId}><span>{member.staff.fullName} · {member.staff.email}</span><button className="warranty-cancel-button" type="button" onClick={() => removeStaffMember(member.staffId)}>{t('sellerSupport.removeAccess')}</button></div>
            ))}
          </div>
        </section>
      )}
    </SellerShell>
  );
}
