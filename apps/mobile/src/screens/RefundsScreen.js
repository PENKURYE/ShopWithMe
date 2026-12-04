import React, { useCallback, useState } from 'react';
import { View, Text, Pressable, StyleSheet, Alert } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { api } from '../services/api';
import { refundableItems } from '../services/orderSupport';
import Screen from '../components/Screen';
import GlassCard from '../components/GlassCard';
import Button from '../components/Button';
import TextField from '../components/TextField';
import QuantityStepper from '../components/QuantityStepper';
import StatusPill from '../components/StatusPill';
import Chips from '../components/Chips';
import Notice from '../components/Notice';
import PhotoPicker, { uploadPhotos } from '../components/PhotoPicker';
import { radii } from '../theme';
import { usePreferences, useThemedStyles } from '../context/PreferencesContext';

const reasons = ['DAMAGED_PRODUCT', 'WRONG_PRODUCT', 'NOT_AS_DESCRIBED', 'MISSING_ITEMS', 'DEFECTIVE_PRODUCT', 'OTHER'];
const resolutions = ['REFUND', 'REPLACEMENT', 'REPAIR'];
const cancelableStatuses = ['SUBMITTED', 'UNDER_REVIEW'];
const shortId = (id) => id.slice(0, 8).toUpperCase();
const money = (minor) => `$${(minor / 100).toFixed(2)}`;
const emptyForm = (item) => ({ quantity: 1, reason: 'OTHER', requestedResolution: 'REFUND', requestedAmount: Number(item.unitPrice).toFixed(2), description: '' });

export default function RefundsScreen({ navigation }) {
  const { type, t } = usePreferences();
  const styles = useThemedStyles(createStyles);
  const [orders, setOrders] = useState([]);
  const [refunds, setRefunds] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [started, setStarted] = useState(false);
  const [selectedId, setSelectedId] = useState('');
  const [form, setForm] = useState(null);
  const [photos, setPhotos] = useState([]);
  const [saving, setSaving] = useState(false);

  useFocusEffect(useCallback(() => {
    Promise.all([api.myOrders(), api.myRefunds()])
      .then(([ordersResponse, refundsResponse]) => {
        setOrders(ordersResponse.data.orders);
        setRefunds(refundsResponse.data.refunds);
      })
      .catch((requestError) => setError(requestError?.response?.data?.error || t('refunds.loadError')))
      .finally(() => setLoading(false));
  }, []));

  const items = refundableItems(orders, refunds);
  const formsOpen = started || refunds.length > 0;

  function select(item) {
    if (selectedId === item.id) {
      setSelectedId('');
      return;
    }
    setSelectedId(item.id);
    setForm(emptyForm(item));
    setPhotos([]);
  }

  async function submit(item) {
    const amount = Number(form.requestedAmount);
    const maxAmount = Number(item.unitPrice) * form.quantity;
    if (!form.description.trim()) return setError(t('refunds.describeFirst'));
    if (!(amount > 0) || amount > maxAmount + 1e-9) return setError(t('refunds.amountRange', { max: maxAmount.toFixed(2) }));
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      const { data } = await api.requestRefund({ orderItemId: item.id, ...form });
      setRefunds((current) => [data.refund, ...current]);
      setSelectedId('');
      setSuccess(t('refunds.submitted'));
      const uploadError = await uploadPhotos(data.refund.supportTicketId, photos, t('support.retryInConversation'));
      if (uploadError) setError(t('refunds.photoUploadFailed', { reason: uploadError }));
      setPhotos([]);
    } catch (requestError) {
      setError(requestError?.response?.data?.error || t('refunds.submitError'));
    } finally {
      setSaving(false);
    }
  }

  function cancel(refund) {
    Alert.alert(t('refunds.cancelConfirm'), refund.orderItem?.product?.title || '', [
      { text: t('refunds.keepIt'), style: 'cancel' },
      { text: t('refunds.cancelRequest'), style: 'destructive', onPress: async () => {
        setError('');
        try {
          const { data } = await api.cancelRefund(refund.id);
          setRefunds((current) => current.map((entry) => entry.id === refund.id ? { ...entry, ...data.refund } : entry));
        } catch (requestError) {
          setError(requestError?.response?.data?.error || t('refunds.cancelError'));
        }
      } },
    ]);
  }

  if (loading) return <Screen><Text style={styles.muted}>{t('refunds.loading')}</Text></Screen>;

  return (
    <Screen scroll contentContainerStyle={styles.container}>
      <Notice text={error} />
      <Notice text={success} tone="success" />

      {!formsOpen && (
        <GlassCard style={[styles.section, styles.empty]} padding={24}>
          <Text style={styles.emptyTitle}>{t('refunds.none')}</Text>
          {items.length === 0 ? (
            <>
              <Text style={styles.muted}>{t('refunds.noItems')}</Text>
              <Button title={t('refunds.viewOrders')} variant="quiet" onPress={() => navigation.navigate('Orders')} style={styles.emptyButton} />
            </>
          ) : (
            <Button title={t('refunds.request')} onPress={() => setStarted(true)} style={styles.emptyButton} />
          )}
        </GlassCard>
      )}

      {refunds.length > 0 && (
        <GlassCard style={styles.section} padding={16}>
          <Text style={styles.sectionTitle}>{t('refunds.history')}</Text>
          <Text style={styles.hint}>{t('refunds.historyHintShort')}</Text>
          {refunds.map((refund) => (
            <View key={refund.id} style={styles.box}>
              <View style={styles.rowBetween}>
                <Text style={type.category}>{t('refunds.refundShort', { id: shortId(refund.id) })}</Text>
                <StatusPill status={refund.status} />
              </View>
              <Text style={type.cardTitle}>{refund.orderItem?.product?.title}</Text>
              <Text style={type.small}>{t('refunds.orderQty', { id: shortId(refund.orderItem?.order?.id || ''), count: refund.quantity })}</Text>
              <Text style={type.small}>{t('refunds.requestedLine', { amount: money(refund.requestedAmountMinor), reason: t(`refund.reasonShort.${refund.reason}`), date: new Date(refund.createdAt).toLocaleDateString() })}</Text>
              {refund.approvedAmountMinor != null && <Text style={styles.approved}>{t('refunds.approvedLine', { amount: money(refund.approvedAmountMinor) })}</Text>}
              {!!refund.rejectionReason && <Text style={styles.rejected}>{refund.rejectionReason}</Text>}
              <View style={styles.actions}>
                <Button title={t('support.openConversation')} variant="quiet" style={styles.small} onPress={() => navigation.navigate('SupportTicket', { ticketId: refund.supportTicket?.id || refund.supportTicketId })} />
                {cancelableStatuses.includes(refund.status) && <Button title={t('refunds.cancelRequest')} variant="danger" style={styles.small} onPress={() => cancel(refund)} />}
              </View>
            </View>
          ))}
        </GlassCard>
      )}

      {formsOpen && (
        <GlassCard style={styles.section} padding={16}>
          <Text style={styles.sectionTitle}>{t('refunds.request')}</Text>
          <Text style={styles.hint}>{t('refunds.chooseItem')}</Text>
          {items.length === 0 && <Text style={styles.muted}>{t('refunds.noItemsAvailable')}</Text>}
          {items.map((item) => {
            const open = selectedId === item.id;
            return (
              <View key={item.id} style={[styles.box, open && styles.boxOpen]}>
                <Pressable onPress={() => select(item)} accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={t('refunds.itemAvailable', { title: item.product?.title, count: item.available })}>
                  <Text style={type.category}>{t('refunds.orderShort', { id: shortId(item.order.id) })}</Text>
                  <Text style={type.cardTitle}>{item.product?.title || t('orders.product')}</Text>
                  <Text style={type.small}>{t('refunds.available', { available: item.available, count: item.quantity, price: Number(item.unitPrice).toFixed(2) })}</Text>
                </Pressable>
                {open && form && (
                  <View style={styles.form}>
                    <Text style={type.label}>{t('product.quantity')}</Text>
                    <View style={styles.stepper}>
                      <QuantityStepper value={form.quantity} min={1} max={item.available} label={item.product?.title} onChange={(quantity) => setForm((current) => ({ ...current, quantity }))} />
                    </View>
                    <Chips label={t('refunds.reason')} options={reasons.map((value) => ({ value, label: t(`refund.reasonShort.${value}`) }))} value={form.reason} onChange={(reason) => setForm((current) => ({ ...current, reason }))} />
                    <Chips label={t('refunds.resolution')} options={resolutions.map((value) => ({ value, label: t(`refund.resolution.${value}`) }))} value={form.requestedResolution} onChange={(requestedResolution) => setForm((current) => ({ ...current, requestedResolution }))} />
                    <TextField label={t('refunds.amount')} keyboardType="decimal-pad" value={form.requestedAmount} onChangeText={(requestedAmount) => setForm((current) => ({ ...current, requestedAmount }))} />
                    <TextField label={t('common.description')} multiline maxLength={5000} value={form.description} onChangeText={(description) => setForm((current) => ({ ...current, description }))} />
                    <PhotoPicker photos={photos} onChange={setPhotos} onError={setError} disabled={saving} />
                    <Button title={t('refunds.submit')} onPress={() => submit(item)} loading={saving} />
                  </View>
                )}
              </View>
            );
          })}
        </GlassCard>
      )}
    </Screen>
  );
}

const createStyles = (colors, type) => StyleSheet.create({
  container: { paddingBottom: 32 },
  section: { marginBottom: 20 },
  empty: { alignItems: 'center', minHeight: 200, justifyContent: 'center' },
  emptyTitle: { ...type.cardTitle, fontSize: 18 },
  emptyButton: { marginTop: 18, alignSelf: 'center' },
  sectionTitle: { ...type.cardTitle, fontSize: 18, marginBottom: 4 },
  hint: { ...type.small, fontSize: 13, marginBottom: 12 },
  muted: { ...type.small, fontSize: 14, marginTop: 6 },
  box: { marginBottom: 10, padding: 14, gap: 4, borderWidth: 1, borderColor: colors.inputBorder, borderRadius: radii.input, backgroundColor: colors.inputFill },
  boxOpen: { borderColor: colors.blue },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  approved: { ...type.body, color: colors.success, fontWeight: '600' },
  rejected: { ...type.body, color: colors.error },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  small: { minHeight: 36 },
  form: { marginTop: 12 },
  stepper: { marginTop: 7, marginBottom: 12 },
});
