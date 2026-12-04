import React, { useCallback, useState } from 'react';
import { View, Text, Pressable, StyleSheet, Alert } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { api } from '../services/api';
import { formatStatus, refundableItems } from '../services/orderSupport';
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

const reasons = [
  { value: 'DAMAGED_PRODUCT', label: 'Damaged' },
  { value: 'WRONG_PRODUCT', label: 'Wrong product' },
  { value: 'NOT_AS_DESCRIBED', label: 'Not as described' },
  { value: 'MISSING_ITEMS', label: 'Missing items' },
  { value: 'DEFECTIVE_PRODUCT', label: 'Defective' },
  { value: 'OTHER', label: 'Other' },
];
const resolutions = [
  { value: 'REFUND', label: 'Refund' },
  { value: 'REPLACEMENT', label: 'Replacement' },
  { value: 'REPAIR', label: 'Repair' },
];
const cancelableStatuses = ['SUBMITTED', 'UNDER_REVIEW'];
const shortId = (id) => id.slice(0, 8).toUpperCase();
const money = (minor) => `$${(minor / 100).toFixed(2)}`;
const emptyForm = (item) => ({ quantity: 1, reason: 'OTHER', requestedResolution: 'REFUND', requestedAmount: Number(item.unitPrice).toFixed(2), description: '' });

export default function RefundsScreen({ navigation }) {
  const { type } = usePreferences();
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
      .catch((requestError) => setError(requestError?.response?.data?.error || 'Could not load refund requests.'))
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
    if (!form.description.trim()) return setError('Describe the problem before submitting.');
    if (!(amount > 0) || amount > maxAmount + 1e-9) return setError(`Requested amount must be between $0.01 and $${maxAmount.toFixed(2)}.`);
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      const { data } = await api.requestRefund({ orderItemId: item.id, ...form });
      setRefunds((current) => [data.refund, ...current]);
      setSelectedId('');
      setSuccess('Your refund request was submitted.');
      const uploadError = await uploadPhotos(data.refund.supportTicketId, photos);
      if (uploadError) setError(`Refund request submitted, but photo upload failed: ${uploadError}`);
      setPhotos([]);
    } catch (requestError) {
      setError(requestError?.response?.data?.error || 'Could not submit the refund request.');
    } finally {
      setSaving(false);
    }
  }

  function cancel(refund) {
    Alert.alert('Cancel this refund request?', refund.orderItem?.product?.title || '', [
      { text: 'Keep it', style: 'cancel' },
      { text: 'Cancel request', style: 'destructive', onPress: async () => {
        setError('');
        try {
          const { data } = await api.cancelRefund(refund.id);
          setRefunds((current) => current.map((entry) => entry.id === refund.id ? { ...entry, ...data.refund } : entry));
        } catch (requestError) {
          setError(requestError?.response?.data?.error || 'Could not cancel this refund request.');
        }
      } },
    ]);
  }

  if (loading) return <Screen><Text style={styles.muted}>Loading refunds…</Text></Screen>;

  return (
    <Screen scroll contentContainerStyle={styles.container}>
      <Notice text={error} />
      <Notice text={success} tone="success" />

      {!formsOpen && (
        <GlassCard style={[styles.section, styles.empty]} padding={24}>
          <Text style={styles.emptyTitle}>No refund requests</Text>
          {items.length === 0 ? (
            <>
              <Text style={styles.muted}>No order items are available for a refund.</Text>
              <Button title="View orders" variant="quiet" onPress={() => navigation.navigate('Orders')} style={styles.emptyButton} />
            </>
          ) : (
            <Button title="Request a refund" onPress={() => setStarted(true)} style={styles.emptyButton} />
          )}
        </GlassCard>
      )}

      {refunds.length > 0 && (
        <GlassCard style={styles.section} padding={16}>
          <Text style={styles.sectionTitle}>Refund history</Text>
          <Text style={styles.hint}>Each request stays linked to its order item and seller conversation.</Text>
          {refunds.map((refund) => (
            <View key={refund.id} style={styles.box}>
              <View style={styles.rowBetween}>
                <Text style={type.category}>Refund #{shortId(refund.id)}</Text>
                <StatusPill status={formatStatus(refund.status)} />
              </View>
              <Text style={type.cardTitle}>{refund.orderItem?.product?.title}</Text>
              <Text style={type.small}>Order #{shortId(refund.orderItem?.order?.id || '')} · Qty {refund.quantity}</Text>
              <Text style={type.small}>Requested {money(refund.requestedAmountMinor)} · {formatStatus(refund.reason)} · {new Date(refund.createdAt).toLocaleDateString()}</Text>
              {refund.approvedAmountMinor != null && <Text style={styles.approved}>Approved amount: {money(refund.approvedAmountMinor)}</Text>}
              {!!refund.rejectionReason && <Text style={styles.rejected}>{refund.rejectionReason}</Text>}
              <View style={styles.actions}>
                <Button title="Open conversation" variant="quiet" style={styles.small} onPress={() => navigation.navigate('SupportTicket', { ticketId: refund.supportTicket?.id || refund.supportTicketId })} />
                {cancelableStatuses.includes(refund.status) && <Button title="Cancel request" variant="danger" style={styles.small} onPress={() => cancel(refund)} />}
              </View>
            </View>
          ))}
        </GlassCard>
      )}

      {formsOpen && (
        <GlassCard style={styles.section} padding={16}>
          <Text style={styles.sectionTitle}>Request a refund</Text>
          <Text style={styles.hint}>Choose an item. Quantity and amount are checked again by the server.</Text>
          {items.length === 0 && <Text style={styles.muted}>No order items available.</Text>}
          {items.map((item) => {
            const open = selectedId === item.id;
            return (
              <View key={item.id} style={[styles.box, open && styles.boxOpen]}>
                <Pressable onPress={() => select(item)} accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={`${item.product?.title}, ${item.available} available`}>
                  <Text style={type.category}>Order #{shortId(item.order.id)}</Text>
                  <Text style={type.cardTitle}>{item.product?.title || 'Product'}</Text>
                  <Text style={type.small}>{item.available} of {item.quantity} available · ${Number(item.unitPrice).toFixed(2)} each</Text>
                </Pressable>
                {open && form && (
                  <View style={styles.form}>
                    <Text style={type.label}>Quantity</Text>
                    <View style={styles.stepper}>
                      <QuantityStepper value={form.quantity} min={1} max={item.available} label={item.product?.title} onChange={(quantity) => setForm((current) => ({ ...current, quantity }))} />
                    </View>
                    <Chips label="Reason" options={reasons} value={form.reason} onChange={(reason) => setForm((current) => ({ ...current, reason }))} />
                    <Chips label="Requested resolution" options={resolutions} value={form.requestedResolution} onChange={(requestedResolution) => setForm((current) => ({ ...current, requestedResolution }))} />
                    <TextField label="Requested amount (USD)" keyboardType="decimal-pad" value={form.requestedAmount} onChangeText={(requestedAmount) => setForm((current) => ({ ...current, requestedAmount }))} />
                    <TextField label="Description" multiline maxLength={5000} value={form.description} onChangeText={(description) => setForm((current) => ({ ...current, description }))} />
                    <PhotoPicker photos={photos} onChange={setPhotos} onError={setError} disabled={saving} />
                    <Button title="Submit refund request" onPress={() => submit(item)} loading={saving} />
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
