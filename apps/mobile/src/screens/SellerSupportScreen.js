import React, { useCallback, useState } from 'react';
import { View, Text, Pressable, StyleSheet, RefreshControl } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { TICKET_STATUSES } from '@shopwithme/shared';
import { api } from '../services/api';
import Screen from '../components/Screen';
import GlassCard from '../components/GlassCard';
import Chips from '../components/Chips';
import Notice from '../components/Notice';
import { radii } from '../theme';
import { usePreferences, useThemedStyles } from '../context/PreferencesContext';

// The seller's support inbox; mirrors the ticket list on apps/web/pages/seller/support.js.
export default function SellerSupportScreen({ navigation }) {
  const { type, t, statusLabel } = usePreferences();
  const styles = useThemedStyles(createStyles);
  const [tickets, setTickets] = useState([]);
  const [counts, setCounts] = useState({});
  const [scope, setScope] = useState('owner');
  const [filter, setFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const { data } = await api.sellerSupportTickets();
      setTickets(data.tickets);
      setCounts(data.counts);
      setScope(data.scope);
      setError('');
    } catch (requestError) {
      setError(requestError?.response?.data?.error || t('sellerSupport.loadError'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function refresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  if (loading) return <Screen><Text style={styles.muted}>{t('support.loading')}</Text></Screen>;

  const assigned = scope === 'assigned';
  const filterOptions = [
    { value: 'ALL', label: `${t(assigned ? 'sellerSupport.assignedToMe' : 'sellerSupport.allAccessible')} (${counts.all || 0})` },
    ...TICKET_STATUSES.map((status) => ({ value: status, label: `${statusLabel(status)} (${counts[status.toLowerCase()] || 0})` })),
  ];
  const visible = tickets.filter((ticket) => filter === 'ALL' || ticket.status === filter);

  return (
    <Screen scroll contentContainerStyle={styles.container} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}>
      <Notice text={error} />
      <GlassCard style={styles.section} padding={16}>
        <Text style={styles.sectionTitle}>{t(assigned ? 'sellerSupport.assigned' : 'sellerSupport.store')}</Text>
        <Text style={styles.hint}>{t(assigned ? 'sellerSupport.assignedHint' : 'sellerSupport.storeHint')}</Text>
        <Chips label={t('seller.col.statusFilter')} options={filterOptions} value={filter} onChange={setFilter} />
        {visible.length === 0 && <Text style={styles.hint}>{t('sellerSupport.noTickets')}</Text>}
        {visible.map((ticket) => (
          <Pressable
            key={ticket.id}
            onPress={() => navigation.navigate('SellerSupportTicket', { ticketId: ticket.id })}
            accessibilityRole="button"
            accessibilityLabel={`${t('support.ticketLabel', { seller: ticket.buyer.fullName, subject: ticket.subject })}${ticket.unreadCount ? t('support.unreadSuffix', { count: ticket.unreadCount }) : ''}`}
            style={({ pressed }) => [styles.ticket, pressed && styles.pressed]}
          >
            <View style={styles.rowBetween}>
              <Text style={[type.cardTitle, styles.flex]} numberOfLines={1}>{ticket.buyer.fullName}</Text>
              {ticket.unreadCount > 0 && <Text style={styles.unread}>{ticket.unreadCount}</Text>}
            </View>
            <Text style={type.body} numberOfLines={1}>{ticket.subject}</Text>
            <Text style={type.small}>{t('sellerSupport.priorityLine', { priority: statusLabel(ticket.priority), status: statusLabel(ticket.status) })}</Text>
            {!!ticket.messages?.[0]?.body && <Text style={type.small} numberOfLines={1}>{ticket.messages[0].body}</Text>}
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
  sectionTitle: { ...type.cardTitle, fontSize: 18, marginBottom: 4 },
  hint: { ...type.small, fontSize: 13, marginBottom: 12 },
  muted: { ...type.small, fontSize: 14 },
  ticket: { padding: 14, gap: 3, marginBottom: 10, borderWidth: 1, borderColor: colors.inputBorder, borderRadius: radii.input, backgroundColor: colors.inputFill },
  pressed: { opacity: 0.6 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  unread: { minWidth: 22, textAlign: 'center', paddingHorizontal: 6, paddingVertical: 2, borderRadius: radii.pill, overflow: 'hidden', backgroundColor: colors.blue, color: colors.white, fontSize: 11, fontWeight: '800' },
});
