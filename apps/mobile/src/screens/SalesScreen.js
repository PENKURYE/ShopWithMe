import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, Alert, Linking } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { activeTotal, canCancel, formatAddress, groupSales, sellerActions } from '@shopwithme/shared';
import { api } from '../services/api';
import Screen from '../components/Screen';
import GlassCard from '../components/GlassCard';
import Button from '../components/Button';
import Notice from '../components/Notice';
import OrderLine from '../components/OrderLine';
import StatusPill from '../components/StatusPill';
import TextField from '../components/TextField';
import { usePreferences, useThemedStyles } from '../context/PreferencesContext';

// Same flow as apps/web/components/SellerOrderCards.js.
function SaleCard({ sale, reload }) {
  const { type, t } = usePreferences();
  const styles = useThemedStyles(createStyles);
  const [shipment, setShipment] = useState(null); // null = form closed
  const [correcting, setCorrecting] = useState(false); // the form edits tracking instead of shipping
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { orderId, buyer, address, items } = sale;
  const actions = sellerActions(items);
  const shipped = items.find((item) => item.status === 'SHIPPED');

  async function run(request) {
    setBusy(true);
    setError('');
    try {
      await request();
      setShipment(null);
      await reload();
    } catch (requestError) {
      setError(requestError?.response?.data?.error || t('delivery.updateError'));
      // Someone else changed the order: show its current state next to the message.
      if (requestError?.response?.status === 409) {
        setShipment(null);
        await reload();
      }
    } finally {
      setBusy(false);
    }
  }

  function openForm(isCorrection) {
    setCorrecting(isCorrection);
    setShipment(isCorrection
      ? { courier: shipped.courier || '', trackingNumber: shipped.trackingNumber || '', trackingUrl: shipped.trackingUrl || '' }
      : { courier: '', trackingNumber: '', trackingUrl: '' });
  }

  function confirmCancel(item) {
    Alert.alert(t('delivery.cancelItem'), t('delivery.cancelSellerConfirm', { title: item.product.title }), [
      { text: t('delivery.keepItem'), style: 'cancel' },
      { text: t('delivery.cancelItem'), style: 'destructive', onPress: () => run(() => api.updateSaleStatus(item.id, 'CANCELLED')) },
    ]);
  }

  return (
    <GlassCard style={styles.card} padding={14}>
      <View style={styles.row}>
        <Text style={type.cardTitle}>#{orderId.slice(0, 8).toUpperCase()}</Text>
        <StatusPill status={sale.status} />
      </View>
      <Text style={type.small}>{new Date(sale.createdAt).toLocaleDateString()}</Text>
      {items.map((item) => (
        <OrderLine key={item.id} item={item} disabled={busy} onCancel={canCancel(item, 'seller', item.order) ? () => confirmCancel(item) : undefined} />
      ))}
      <View style={styles.deliverTo}>
        <Text style={type.label}>{t('delivery.deliverTo')}</Text>
        <Text style={type.body} selectable>{buyer.fullName}</Text>
        {address.phone
          ? <Text style={styles.phone} accessibilityRole="link" onPress={() => Linking.openURL(`tel:${address.phone.replace(/[^\d+]/g, '')}`).catch(() => {})}>{address.phone}</Text>
          : <Text style={type.small}>{t('delivery.noPhone')}</Text>}
        <Text style={type.body} selectable>{formatAddress(address)}</Text>
      </View>
      <Text style={styles.total}>{t('cart.totalAmount', { amount: activeTotal(items).toFixed(2) })}</Text>
      <Notice text={error} />
      {shipment ? (
        <View>
          <TextField label={t('delivery.courier')} value={shipment.courier} maxLength={80} onChangeText={(courier) => setShipment((current) => ({ ...current, courier }))} />
          <TextField label={t('delivery.tracking')} value={shipment.trackingNumber} maxLength={120} autoCapitalize="characters" autoCorrect={false} onChangeText={(trackingNumber) => setShipment((current) => ({ ...current, trackingNumber }))} />
          <TextField label={t('delivery.trackingLink')} value={shipment.trackingUrl} maxLength={500} keyboardType="url" autoCapitalize="none" autoCorrect={false} placeholder="https://" onChangeText={(trackingUrl) => setShipment((current) => ({ ...current, trackingUrl }))} />
          <View style={styles.actions}>
            <Button title={t('delivery.back')} variant="quiet" onPress={() => setShipment(null)} disabled={busy} />
            <Button
              title={t(correcting ? 'delivery.saveTracking' : 'delivery.markShipped')}
              onPress={() => run(() => (correcting ? api.updateTracking(orderId, shipment) : api.updateOrderStatus(orderId, 'SHIPPED', shipment)))}
              loading={busy}
            />
          </View>
        </View>
      ) : (
        <View style={styles.actions}>
          {actions.includes('PAID') && <Button title={t('delivery.markPaid')} variant="quiet" onPress={() => run(() => api.updateOrderStatus(orderId, 'PAID'))} disabled={busy} />}
          {shipped && <Button title={t('delivery.editTracking')} variant="quiet" onPress={() => openForm(true)} disabled={busy} />}
          {actions.includes('DELIVERED') && <Button title={t('delivery.markDelivered')} onPress={() => run(() => api.updateOrderStatus(orderId, 'DELIVERED'))} disabled={busy} />}
          {actions.includes('SHIPPED') && <Button title={t('delivery.ship')} onPress={() => openForm(false)} disabled={busy} />}
        </View>
      )}
    </GlassCard>
  );
}

export default function SalesScreen() {
  const { t } = usePreferences();
  const styles = useThemedStyles(createStyles);
  const [items, setItems] = useState(null); // null until the first successful load
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const { data } = await api.mySales();
      setItems(data.items);
      setError('');
    } catch (requestError) {
      setError(requestError?.response?.data?.error || t('seller.orders.loadError'));
    }
  }, [t]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  // Screen's scroll view keeps the focused shipping field above the keyboard.
  return (
    <Screen scroll>
      <Notice text={error} />
      {items
        ? groupSales(items).map((sale) => <SaleCard key={sale.orderId} sale={sale} reload={load} />)
        : !error && <Text style={styles.empty}>{t('orders.loading')}</Text>}
      {items?.length === 0 && <Text style={styles.empty}>{t('sellerApp.noSales')}</Text>}
    </Screen>
  );
}

const createStyles = (colors, type) => StyleSheet.create({
  card: { marginBottom: 12, gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  deliverTo: { gap: 4, paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.inputBorder },
  phone: { ...type.body, color: colors.blue, paddingVertical: 4 },
  total: { ...type.cardTitle, textAlign: 'right' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8 },
  empty: { ...type.small, fontSize: 14, textAlign: 'center', marginTop: 40 },
});
