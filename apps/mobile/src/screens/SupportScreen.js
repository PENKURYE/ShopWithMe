import React, { useCallback, useState } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { api } from '../services/api';
import { formatStatus, sellerName } from '../services/orderSupport';
import Screen from '../components/Screen';
import GlassCard from '../components/GlassCard';
import Button from '../components/Button';
import TextField from '../components/TextField';
import Chips from '../components/Chips';
import Notice from '../components/Notice';
import { radii } from '../theme';
import { usePreferences, useThemedStyles } from '../context/PreferencesContext';

const emptyCompose = { sellerId: '', subject: '', body: '' };

export default function SupportScreen({ navigation }) {
  const { type } = usePreferences();
  const styles = useThemedStyles(createStyles);
  const [tickets, setTickets] = useState([]);
  const [sellers, setSellers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [composing, setComposing] = useState(false);
  const [compose, setCompose] = useState(emptyCompose);
  const [creating, setCreating] = useState(false);

  useFocusEffect(useCallback(() => {
    Promise.all([api.mySupportTickets(), api.myOrders()])
      .then(([ticketResponse, orderResponse]) => {
        setTickets(ticketResponse.data.tickets);
        // Sellers the buyer has ordered from, as the web compose form builds them.
        const unique = new Map();
        orderResponse.data.orders.forEach((order) => order.items.forEach((item) => {
          const seller = item.product?.seller;
          if (seller) unique.set(seller.id, { value: seller.id, label: sellerName(seller) });
        }));
        setSellers([...unique.values()]);
      })
      .catch((requestError) => setError(requestError?.response?.data?.error || 'Could not load support tickets.'))
      .finally(() => setLoading(false));
  }, []));

  async function createTicket() {
    if (!compose.sellerId) return setError('Choose a seller before creating the ticket.');
    if (!compose.subject.trim() || !compose.body.trim()) return setError('Add a subject and a message.');
    setCreating(true);
    setError('');
    try {
      const { data } = await api.createSupportTicket(compose);
      setTickets((current) => [data.ticket, ...current]);
      setComposing(false);
      setCompose(emptyCompose);
      navigation.navigate('SupportTicket', { ticketId: data.ticket.id });
    } catch (requestError) {
      setError(requestError?.response?.data?.error || 'Could not create your support ticket.');
    } finally {
      setCreating(false);
    }
  }

  if (loading) return <Screen><Text style={styles.muted}>Loading customer service…</Text></Screen>;

  return (
    <Screen scroll contentContainerStyle={styles.container}>
      <Notice text={error} />
      {composing ? (
        <GlassCard style={styles.section} padding={16}>
          <Text style={styles.sectionTitle}>Contact a seller</Text>
          {sellers.length ? (
            <Chips label="Seller" options={sellers} value={compose.sellerId} onChange={(sellerId) => setCompose((current) => ({ ...current, sellerId }))} />
          ) : (
            <Text style={styles.hint}>Sellers you have ordered from appear here. To ask about a product first, use the web site.</Text>
          )}
          <TextField label="Subject" maxLength={160} value={compose.subject} onChangeText={(subject) => setCompose((current) => ({ ...current, subject }))} />
          <TextField label="Message" multiline maxLength={5000} value={compose.body} onChangeText={(body) => setCompose((current) => ({ ...current, body }))} />
          <View style={styles.actions}>
            <Button title="Create support ticket" onPress={createTicket} loading={creating} disabled={!sellers.length} />
            <Button title="Cancel" variant="quiet" onPress={() => setComposing(false)} disabled={creating} />
          </View>
        </GlassCard>
      ) : (
        <Button title="New ticket" icon="plus" onPress={() => { setError(''); setComposing(true); }} style={styles.newButton} />
      )}

      <GlassCard style={styles.section} padding={16}>
        <Text style={styles.sectionTitle}>Your tickets ({tickets.length})</Text>
        {tickets.length === 0 && <Text style={styles.hint}>No conversations yet.</Text>}
        {tickets.map((ticket) => (
          <Pressable
            key={ticket.id}
            onPress={() => navigation.navigate('SupportTicket', { ticketId: ticket.id })}
            accessibilityRole="button"
            accessibilityLabel={`${sellerName(ticket.seller)}: ${ticket.subject}${ticket.unreadCount ? `, ${ticket.unreadCount} unread` : ''}`}
            style={({ pressed }) => [styles.ticket, pressed && styles.pressed]}
          >
            <View style={styles.rowBetween}>
              <Text style={[type.cardTitle, styles.flex]} numberOfLines={1}>{sellerName(ticket.seller)}</Text>
              {ticket.unreadCount > 0 && <Text style={styles.unread}>{ticket.unreadCount}</Text>}
            </View>
            <Text style={type.body} numberOfLines={1}>{ticket.subject}</Text>
            <Text style={type.small}>{formatStatus(ticket.status)} · {new Date(ticket.lastActivityAt).toLocaleDateString()}</Text>
          </Pressable>
        ))}
      </GlassCard>
    </Screen>
  );
}

const createStyles = (colors, type) => StyleSheet.create({
  flex: { flex: 1 },
  container: { paddingBottom: 32 },
  section: { marginBottom: 20 },
  sectionTitle: { ...type.cardTitle, fontSize: 18, marginBottom: 10 },
  hint: { ...type.small, fontSize: 13, marginBottom: 12 },
  muted: { ...type.small, fontSize: 14 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  newButton: { alignSelf: 'flex-start', marginBottom: 16 },
  ticket: { padding: 14, gap: 3, marginBottom: 10, borderWidth: 1, borderColor: colors.inputBorder, borderRadius: radii.input, backgroundColor: colors.inputFill },
  pressed: { opacity: 0.6 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  unread: { minWidth: 22, textAlign: 'center', paddingHorizontal: 6, paddingVertical: 2, borderRadius: radii.pill, overflow: 'hidden', backgroundColor: colors.blue, color: colors.white, fontSize: 11, fontWeight: '800' },
});
