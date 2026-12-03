import React, { useCallback, useState } from 'react';
import { Text, FlatList, StyleSheet } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { api } from '../services/api';
import Screen from '../components/Screen';
import GlassCard from '../components/GlassCard';
import StatusPill from '../components/StatusPill';
import { type } from '../theme';

export default function OrdersScreen() {
  const [orders, setOrders] = useState([]);

  useFocusEffect(
    useCallback(() => {
      api.myOrders().then(({ data }) => setOrders(data.orders));
    }, [])
  );

  return (
    <Screen padded={false}>
      <FlatList
        data={orders}
        keyExtractor={(o) => o.id}
        contentContainerStyle={styles.list}
        renderItem={({ item }) => (
          <GlassCard style={styles.card} padding={14}>
            <StatusPill status={item.status} />
            <Text style={[type.cardTitle, styles.summary]}>{item.items.length} item(s) · ${Number(item.totalAmount).toFixed(2)}</Text>
            <Text style={type.small}>{new Date(item.createdAt).toLocaleDateString()}</Text>
          </GlassCard>
        )}
        ListEmptyComponent={<Text style={styles.empty}>No orders yet.</Text>}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingBottom: 24 },
  card: { marginBottom: 12, gap: 6 },
  summary: { marginTop: 4 },
  empty: { ...type.small, fontSize: 14, textAlign: 'center', marginTop: 40 },
});
