import React, { useCallback, useState } from 'react';
import { View, Text, FlatList, StyleSheet, Alert } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { activeTotal, canCancel, formatAddress } from '@shopwithme/shared';
import { api } from '../services/api';
import Screen from '../components/Screen';
import GlassCard from '../components/GlassCard';
import Notice from '../components/Notice';
import OrderLine from '../components/OrderLine';
import StatusPill from '../components/StatusPill';
import { usePreferences, useThemedStyles } from '../context/PreferencesContext';

export default function OrdersScreen() {
  const { type, t } = usePreferences();
  const styles = useThemedStyles(createStyles);
  const [orders, setOrders] = useState(null); // null until the first successful load
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const { data } = await api.myOrders();
      setOrders(data.orders);
      setError('');
    } catch (requestError) {
      setError(requestError?.response?.data?.error || t('orders.loadError'));
    }
  }, [t]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function cancelItem(item) {
    setBusy(true);
    try {
      await api.cancelOrderItem(item.id);
    } catch (requestError) {
      Alert.alert(t('delivery.updateError'), requestError?.response?.data?.error || t('auth.tryAgain'));
    }
    // Reload after a refusal too: the seller may have shipped the item meanwhile.
    await load();
    setBusy(false);
  }

  function confirmCancel(item) {
    Alert.alert(t('delivery.cancelItem'), t('delivery.cancelBuyerConfirm', { title: item.product?.title || t('orders.product') }), [
      { text: t('delivery.keepItem'), style: 'cancel' },
      { text: t('delivery.cancelItem'), style: 'destructive', onPress: () => cancelItem(item) },
    ]);
  }

  return (
    <Screen padded={false}>
      <FlatList
        data={orders || []}
        keyExtractor={(o) => o.id}
        contentContainerStyle={styles.list}
        ListHeaderComponent={<Notice text={error} />}
        renderItem={({ item: order }) => (
          <GlassCard style={styles.card} padding={14}>
            <View style={styles.row}>
              <Text style={type.small}>{new Date(order.createdAt).toLocaleDateString()}</Text>
              <StatusPill status={order.status} />
            </View>
            {order.items.map((item) => (
              <OrderLine key={item.id} item={item} disabled={busy} onCancel={canCancel(item, 'buyer', order) ? () => confirmCancel(item) : undefined} />
            ))}
            {order.address && <Text style={type.small}>{t('orders.deliveringTo', { address: formatAddress(order.address) })}</Text>}
            <Text style={styles.total}>{t('cart.totalAmount', { amount: activeTotal(order.items).toFixed(2) })}</Text>
          </GlassCard>
        )}
        ListEmptyComponent={orders ? <Text style={styles.empty}>{t('orders.empty')}</Text> : !error && <Text style={styles.empty}>{t('orders.loading')}</Text>}
      />
    </Screen>
  );
}

const createStyles = (colors, type) => StyleSheet.create({
  list: { padding: 16, paddingBottom: 24 },
  card: { marginBottom: 12, gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  total: { ...type.cardTitle, textAlign: 'right' },
  empty: { ...type.small, fontSize: 14, textAlign: 'center', marginTop: 40 },
});
