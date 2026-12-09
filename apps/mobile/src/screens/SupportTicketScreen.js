import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import { sellerName } from '../services/orderSupport';
import Screen from '../components/Screen';
import GlassCard from '../components/GlassCard';
import Button from '../components/Button';
import TextField from '../components/TextField';
import StatusPill from '../components/StatusPill';
import Notice from '../components/Notice';
import PhotoPicker, { uploadPhotos } from '../components/PhotoPicker';
import SupportMessages from '../components/SupportMessages';
import { usePreferences, useThemedStyles } from '../context/PreferencesContext';

export default function SupportTicketScreen({ route, navigation }) {
  const { type, t, statusLabel } = usePreferences();
  const styles = useThemedStyles(createStyles);
  const { ticketId } = route.params;
  const { user } = useAuth();
  const [ticket, setTicket] = useState(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [photos, setPhotos] = useState([]);
  const [sending, setSending] = useState(false);

  const load = useCallback(async () => {
    const { data } = await api.getSupportTicket(ticketId);
    setTicket(data.ticket);
    navigation.setOptions({ title: data.ticket.subject });
  }, [ticketId, navigation]);

  useFocusEffect(useCallback(() => {
    load().catch((requestError) => setError(requestError?.response?.data?.error || t('support.loadTicketError')));
  }, [load]));

  async function send() {
    if (!message.trim()) return setError(t('support.writeFirst'));
    setSending(true);
    setError('');
    try {
      await api.sendSupportMessage(ticket.id, { body: message });
      setMessage('');
      const uploadError = await uploadPhotos(ticket.id, photos, t('support.retryInConversation'));
      if (uploadError) setError(t('support.photoUploadFailed', { reason: uploadError }));
      else setPhotos([]);
      await load();
    } catch (requestError) {
      setError(requestError?.response?.data?.error || t('support.sendError'));
    } finally {
      setSending(false);
    }
  }

  if (!ticket) return <Screen><Notice text={error} />{!error && <Text style={type.small}>{t('support.loadingConversation')}</Text>}</Screen>;

  return (
    <Screen scroll contentContainerStyle={styles.container}>
      <GlassCard style={styles.section} padding={16}>
        <View style={styles.rowBetween}>
          <Text style={[type.category, styles.flex]}>#{ticket.id.slice(0, 8).toUpperCase()} · {sellerName(ticket.seller, t('support.seller'))}</Text>
          <StatusPill status={ticket.status} />
        </View>
        <Text style={styles.subject}>{ticket.subject}</Text>
        {ticket.order && <Text style={type.small}>{t('support.orderStatus', { id: ticket.order.id.slice(0, 8).toUpperCase(), status: statusLabel(ticket.order.status) })}</Text>}
        {ticket.product && <Text style={type.small}>{ticket.product.title}</Text>}
        {ticket.warrantyClaim && <Text style={type.small}>{t('support.warrantyClaim', { status: statusLabel(ticket.warrantyClaim.status) })}</Text>}
        {ticket.refundRequest && <Text style={type.small}>{t('support.refundRequest', { status: statusLabel(ticket.refundRequest.status) })}</Text>}
      </GlassCard>

      <SupportMessages ticket={ticket} userId={user?.id} />

      <Notice text={error} />
      {ticket.status === 'CLOSED' ? (
        <Text style={styles.note}>{t('support.closedNote')}</Text>
      ) : (
        <GlassCard style={styles.section} padding={16}>
          {ticket.status === 'RESOLVED' && <Text style={styles.note}>{t('support.resolvedNoteShort')}</Text>}
          <TextField label={t('support.yourMessage')} placeholder={t('support.writeMessage')} multiline maxLength={5000} value={message} onChangeText={setMessage} />
          <PhotoPicker photos={photos} onChange={setPhotos} onError={setError} disabled={sending} />
          <Button title={t('support.send')} onPress={send} loading={sending} />
        </GlassCard>
      )}
    </Screen>
  );
}

const createStyles = (colors, type) => StyleSheet.create({
  flex: { flex: 1 },
  container: { paddingBottom: 32 },
  section: { marginTop: 4, marginBottom: 16, gap: 3 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  subject: { ...type.cardTitle, fontSize: 18, marginVertical: 4 },
  note: { ...type.small, fontSize: 13, marginBottom: 12 },
});
