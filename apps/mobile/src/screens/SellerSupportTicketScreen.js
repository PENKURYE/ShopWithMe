import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, Linking } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { TICKET_PRIORITIES, TICKET_TRANSITIONS, nextStatuses } from '@shopwithme/shared';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import { ticketScreenFor } from '../services/orderSupport';
import Screen from '../components/Screen';
import GlassCard from '../components/GlassCard';
import Button from '../components/Button';
import TextField from '../components/TextField';
import Chips from '../components/Chips';
import StatusPill from '../components/StatusPill';
import Notice from '../components/Notice';
import PhotoPicker, { uploadPhotos } from '../components/PhotoPicker';
import SupportMessages from '../components/SupportMessages';
import { usePreferences, useThemedStyles } from '../context/PreferencesContext';

const shortId = (id) => id.slice(0, 8).toUpperCase();

// A ticket seen by the seller or their staff; mirrors the conversation and side panel on apps/web/pages/seller/support.js.
export default function SellerSupportTicketScreen({ route, navigation }) {
  const { type, t, statusLabel } = usePreferences();
  const styles = useThemedStyles(createStyles);
  const { ticketId } = route.params;
  const { user } = useAuth();
  const [ticket, setTicket] = useState(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [message, setMessage] = useState('');
  const [photos, setPhotos] = useState([]);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const { data } = await api.getSupportTicket(ticketId);
    if (ticketScreenFor(data.ticket, user?.id) === 'SupportTicket') return navigation.replace('SupportTicket', { ticketId });
    setTicket(data.ticket);
    navigation.setOptions({ title: data.ticket.subject });
  }, [ticketId, navigation, user?.id]);

  useFocusEffect(useCallback(() => {
    load().catch((requestError) => setError(requestError?.response?.data?.error || t('sellerSupport.loadTicketError')));
  }, [load]));

  // Runs one change, then reloads the ticket so status, notes and messages match the server.
  async function run(action, fallbackKey, successKey) {
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      await action();
      await load();
      if (successKey) setSuccess(t(successKey));
    } catch (requestError) {
      setError(requestError?.response?.data?.error || t(fallbackKey));
    } finally {
      setSaving(false);
    }
  }

  function sendReply() {
    if (!message.trim()) return setError(t('support.writeFirst'));
    return run(async () => {
      await api.sendSupportMessage(ticket.id, { body: message });
      setMessage('');
      const uploadError = await uploadPhotos(ticket.id, photos, t('support.retryUpload'));
      if (uploadError) setError(t('sellerSupport.replyUploadFailed', { reason: uploadError }));
      else setPhotos([]);
    }, 'sellerSupport.replyError');
  }

  function saveTicket(changes) {
    return run(() => api.updateSupportTicket(ticket.id, changes), 'sellerSupport.updateError', 'sellerSupport.updated');
  }

  function saveNote() {
    if (!note.trim()) return setError(t('support.writeFirst'));
    return run(async () => {
      await api.addSupportNote(ticket.id, { body: note });
      setNote('');
    }, 'sellerSupport.noteError', 'sellerSupport.noteAdded');
  }

  if (!ticket) {
    return (
      <Screen>
        <Notice text={error} />
        {error
          ? <Button title={t('delivery.back')} variant="quiet" onPress={() => navigation.goBack()} style={styles.back} />
          : <Text style={type.small}>{t('support.loadingConversation')}</Text>}
      </Screen>
    );
  }

  const order = ticket.order;
  const orderTotal = order?.items?.reduce((sum, item) => sum + Number(item.unitPrice) * item.quantity, 0) || 0;
  const statusOptions = [ticket.status, ...nextStatuses(TICKET_TRANSITIONS, ticket.status)].map((status) => ({ value: status, label: statusLabel(status) }));
  const priorityOptions = TICKET_PRIORITIES.map((priority) => ({ value: priority, label: statusLabel(priority) }));

  return (
    <Screen scroll contentContainerStyle={styles.container}>
      <GlassCard style={styles.section} padding={16}>
        <View style={styles.rowBetween}>
          <Text style={[type.category, styles.flex]}>#{shortId(ticket.id)} · {t('sellerSupport.priorityLine', { priority: statusLabel(ticket.priority), status: statusLabel(ticket.status) })}</Text>
          <StatusPill status={ticket.status} />
        </View>
        <Text style={styles.subject}>{ticket.subject}</Text>
        <Text style={styles.eyebrow}>{t('sellerSupport.customer')}</Text>
        <Text style={type.cardTitle}>{ticket.buyer.fullName}</Text>
        <Text style={styles.link} accessibilityRole="link" onPress={() => Linking.openURL(`mailto:${ticket.buyer.email}`)}>{ticket.buyer.email}</Text>
        {!!ticket.buyer.phone && <Text style={type.small}>{ticket.buyer.phone}</Text>}
        <Text style={styles.eyebrow}>{t('sellerSupport.relatedOrder')}</Text>
        {order ? (
          <>
            <Text style={type.small}>#{shortId(order.id)} · {statusLabel(order.status)} · ${orderTotal.toFixed(2)}</Text>
            {order.items?.map((item) => <Text key={item.id} style={type.small}>{item.product?.title} × {item.quantity}</Text>)}
          </>
        ) : <Text style={type.small}>{t('sellerSupport.noOrder')}</Text>}
        {ticket.product && <Text style={type.small}>{t('sellerSupport.product')} {ticket.product.title}</Text>}
        {ticket.warrantyClaim && <Text style={type.small}>{t('sellerSupport.warranty')} {statusLabel(ticket.warrantyClaim.status)} · {ticket.warrantyClaim.problem}</Text>}
        {ticket.refundRequest && <Text style={type.small}>{t('sellerSupport.refund')} {statusLabel(ticket.refundRequest.status)} · ${(ticket.refundRequest.requestedAmountMinor / 100).toFixed(2)}</Text>}
      </GlassCard>

      <SupportMessages ticket={ticket} userId={user?.id} />

      <Notice text={error} />
      <Notice text={success} tone="success" />
      {ticket.status === 'CLOSED' ? (
        <Text style={styles.note}>{t('sellerSupport.closedNote')}</Text>
      ) : (
        <GlassCard style={styles.section} padding={16}>
          <TextField label={t('sellerSupport.replyLabel')} placeholder={t('sellerSupport.replyPlaceholder')} multiline maxLength={5000} value={message} onChangeText={setMessage} />
          <PhotoPicker photos={photos} onChange={setPhotos} onError={setError} disabled={saving} />
          <Button title={t('sellerSupport.sendReply')} onPress={sendReply} loading={saving} />
        </GlassCard>
      )}

      <GlassCard style={styles.section} padding={16}>
        <Chips label={t('seller.col.statusFilter')} options={statusOptions} value={ticket.status} onChange={(status) => !saving && status !== ticket.status && saveTicket({ status })} />
        <Chips label={t('sellerSupport.priority')} options={priorityOptions} value={ticket.priority} onChange={(priority) => !saving && priority !== ticket.priority && saveTicket({ priority })} />
      </GlassCard>

      <GlassCard style={styles.section} padding={16}>
        <Text style={styles.eyebrow}>{t('sellerSupport.notes')}</Text>
        {ticket.notes?.map((item) => <Text key={item.id} style={[type.small, styles.noteItem]}><Text style={type.label}>{item.author?.fullName}:</Text> {item.body}</Text>)}
        <TextField label={t('sellerSupport.addNote')} multiline maxLength={5000} value={note} onChangeText={setNote} />
        <Button title={t('sellerSupport.saveNote')} variant="quiet" onPress={saveNote} disabled={saving} />
      </GlassCard>
    </Screen>
  );
}

const createStyles = (colors, type) => StyleSheet.create({
  flex: { flex: 1 },
  container: { paddingBottom: 32 },
  section: { marginTop: 4, marginBottom: 16, gap: 3 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  subject: { ...type.cardTitle, fontSize: 18, marginVertical: 4 },
  eyebrow: { ...type.category, marginTop: 10 },
  link: { ...type.small, color: colors.blue },
  note: { ...type.small, fontSize: 13, marginBottom: 12 },
  noteItem: { marginBottom: 6 },
  back: { alignSelf: 'flex-start', marginTop: 12 },
});
