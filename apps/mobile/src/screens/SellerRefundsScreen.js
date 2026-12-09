import React, { useCallback, useRef, useState } from 'react';
import { View, Text, StyleSheet, Alert, RefreshControl } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { REFUND_TRANSITIONS, approvalSendsMoney, canSaveRefund, canSendRefund, nextStatuses, refundDraft, signedMoney } from '@shopwithme/shared';
import { api } from '../services/api';
import Screen from '../components/Screen';
import GlassCard from '../components/GlassCard';
import Button from '../components/Button';
import TextField from '../components/TextField';
import Chips from '../components/Chips';
import StatusPill from '../components/StatusPill';
import Notice from '../components/Notice';
import { usePreferences, useThemedStyles } from '../context/PreferencesContext';

const shortId = (id) => id.slice(0, 8).toUpperCase();

// Refund requests for the seller; mirrors apps/web/pages/seller/refunds.js.
export default function SellerRefundsScreen({ navigation }) {
  const { type, t, statusLabel } = usePreferences();
  const styles = useThemedStyles(createStyles);
  const [refunds, setRefunds] = useState([]);
  const [totals, setTotals] = useState({});
  const [drafts, setDrafts] = useState({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [savingId, setSavingId] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const busy = useRef(false); // state updates too late to stop a quick second tap from sending money twice

  const load = useCallback(async () => {
    try {
      const { data } = await api.sellerRefunds();
      setRefunds(data.refunds);
      setTotals(data.totals);
      setDrafts(Object.fromEntries(data.refunds.map((refund) => [refund.id, refundDraft(refund)])));
    } catch (requestError) {
      setError(requestError?.response?.data?.error || t('refunds.loadError'));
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

  function updateDraft(id, field, value) {
    setDrafts((current) => ({ ...current, [id]: { ...current[id], [field]: value } }));
  }

  async function run(id, action, fallbackKey) {
    if (busy.current) return;
    busy.current = true;
    setSavingId(id);
    setError('');
    setSuccess('');
    try {
      await action();
      await load();
      setSuccess(t('sellerRefunds.updated'));
    } catch (requestError) {
      setError(requestError?.response?.data?.error || t(fallbackKey));
    } finally {
      busy.current = false;
      setSavingId('');
    }
  }

  function saveReview(refund, draft) {
    const save = () => run(refund.id, () => api.updateSellerRefund(refund.id, draft), 'sellerRefunds.updateError');
    if (!approvalSendsMoney(refund, draft)) return save();
    const amount = `$${draft.approvedAmount}`;
    return Alert.alert(t('sellerRefunds.initiate', { amount }), t('sellerRefunds.sendConfirm', { amount }), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('sellerRefunds.initiate', { amount }), onPress: save },
    ]);
  }

  function sendMoney(refund) {
    const amount = signedMoney(refund.approvedAmountMinor);
    Alert.alert(t('sellerRefunds.initiate', { amount }), t('sellerRefunds.sendConfirm', { amount }), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('sellerRefunds.initiate', { amount }), onPress: () => run(refund.id, () => api.processSellerRefund(refund.id), 'sellerRefunds.paymentError') },
    ]);
  }

  if (loading) return <Screen><Text style={styles.muted}>{t('refunds.loading')}</Text></Screen>;

  const summary = [
    ['sellerRefunds.total', totals.total || 0],
    ['sellerRefunds.pending', totals.pending || 0],
    ['sellerRefunds.approved', totals.approved || 0],
    ['sellerRefunds.rejected', totals.rejected || 0],
    ['sellerRefunds.refunded', signedMoney(totals.refundedAmountMinor || 0)],
  ];

  return (
    <Screen scroll contentContainerStyle={styles.container} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}>
      <Notice text={error} />
      <Notice text={success} tone="success" />
      <View style={styles.summary}>
        {summary.map(([key, value]) => (
          <GlassCard key={key} style={styles.stat} padding={12}>
            <Text style={type.small}>{t(key)}</Text>
            <Text style={type.cardTitle}>{value}</Text>
          </GlassCard>
        ))}
      </View>

      <Text style={styles.sectionTitle}>{t('sellerRefunds.requests')}</Text>
      <Text style={styles.hint}>{t('sellerRefunds.requestsHint')}</Text>
      {refunds.length === 0 && <Text style={styles.hint}>{t('refunds.none')} {t('sellerRefunds.noneHint')}</Text>}
      {refunds.map((refund) => {
        const draft = drafts[refund.id] || refundDraft(refund);
        const actions = nextStatuses(REFUND_TRANSITIONS, refund.status);
        const saving = savingId === refund.id;
        const paidInApp = Boolean(refund.orderItem.order.payBy);
        return (
          <GlassCard key={refund.id} style={styles.card} padding={16}>
            <View style={styles.rowBetween}>
              <Text style={[type.category, styles.flex]}>{t('sellerRefunds.heading', { refund: shortId(refund.id), order: shortId(refund.orderItem.order.id) })}</Text>
              <StatusPill status={refund.status} />
            </View>
            <Text style={type.cardTitle}>{refund.orderItem.product.title}</Text>
            <Text style={type.small}>{t('sellerRefunds.meta', { buyer: refund.buyer.fullName, count: refund.quantity, date: new Date(refund.createdAt).toLocaleDateString() })}</Text>
            <Text style={type.small}>{t('sellerRefunds.reason', { reason: t(`refund.reason.${refund.reason}`) })}</Text>
            <Text style={type.small}>{t('sellerRefunds.requested', { amount: signedMoney(refund.requestedAmountMinor) })}</Text>
            <Text style={type.small}>{t('sellerRefunds.resolution', { resolution: t(`refund.resolution.${refund.requestedResolution}`) })}</Text>
            <Text style={[type.body, styles.description]}>{refund.description}</Text>
            {!!refund.rejectionReason && <Text style={type.small}><Text style={type.label}>{t('sellerRefunds.rejection')}</Text> {refund.rejectionReason}</Text>}

            {actions.length > 0 && (
              <View style={styles.controls}>
                <Chips label={t('sellerRefunds.action')} options={actions.map((status) => ({ value: status, label: statusLabel(status) }))} value={draft.status} onChange={(value) => updateDraft(refund.id, 'status', value)} />
                <TextField label={t('sellerRefunds.approvedAmount')} keyboardType="decimal-pad" value={draft.approvedAmount} onChangeText={(value) => updateDraft(refund.id, 'approvedAmount', value)} />
                <TextField label={t('sellerRefunds.tracking')} maxLength={120} value={draft.returnTrackingNumber} onChangeText={(value) => updateDraft(refund.id, 'returnTrackingNumber', value)} />
                {draft.status === 'REJECTED' && <TextField label={t('sellerRefunds.rejectionReason')} multiline maxLength={2000} value={draft.rejectionReason} onChangeText={(value) => updateDraft(refund.id, 'rejectionReason', value)} />}
                <Button title={t('sellerRefunds.saveReview')} onPress={() => saveReview(refund, draft)} disabled={saving || !canSaveRefund(draft)} loading={saving} />
              </View>
            )}
            {refund.status === 'APPROVED' && !paidInApp && <Text style={styles.warning}>{t('sellerRefunds.notPaidInApp')}</Text>}
            <View style={styles.actions}>
              {canSendRefund(refund) && <Button title={t('sellerRefunds.initiate', { amount: signedMoney(refund.approvedAmountMinor) })} variant="quiet" onPress={() => sendMoney(refund)} disabled={saving} />}
              {refund.supportTicket?.id && <Button title={t('support.openConversation')} variant="quiet" onPress={() => navigation.navigate('SellerSupportTicket', { ticketId: refund.supportTicket.id })} disabled={saving} />}
            </View>
          </GlassCard>
        );
      })}
    </Screen>
  );
}

const createStyles = (colors, type) => StyleSheet.create({
  flex: { flex: 1 },
  container: { paddingBottom: 32 },
  muted: { ...type.small, fontSize: 14 },
  summary: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
  stat: { flexGrow: 1, minWidth: 96, gap: 2 },
  sectionTitle: { ...type.cardTitle, fontSize: 18, marginBottom: 4 },
  hint: { ...type.small, fontSize: 13, marginBottom: 12 },
  card: { marginBottom: 16, gap: 3 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  description: { marginVertical: 6 },
  controls: { marginTop: 10 },
  warning: { ...type.small, color: colors.error, marginTop: 8 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
});
