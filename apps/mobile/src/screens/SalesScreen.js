import React, { useCallback, useState } from 'react';
import { Text, FlatList, StyleSheet } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { api } from '../services/api';
import Screen from '../components/Screen';
import GlassCard from '../components/GlassCard';
import StatusPill from '../components/StatusPill';
import { usePreferences, useThemedStyles } from '../context/PreferencesContext';

export default function SalesScreen() {
  const { type, t } = usePreferences();
  const styles = useThemedStyles(createStyles);
  const [items, setItems] = useState([]);

  useFocusEffect(
    useCallback(() => {
      api.mySales().then(({ data }) => setItems(data.items));
    }, [])
  );

  return (
    <Screen padded={false}>
      <FlatList
        data={items}
        keyExtractor={(i) => i.id}
        contentContainerStyle={styles.list}
        renderItem={({ item }) => (
          <GlassCard style={styles.card} padding={14}>
            <Text style={type.cardTitle} numberOfLines={2}>{item.product.title} × {item.quantity}</Text>
            <Text style={styles.buyer}>{t('sellerApp.buyer', { name: item.order.buyer.fullName })}</Text>
            <StatusPill status={item.order.status} />
          </GlassCard>
        )}
        ListEmptyComponent={<Text style={styles.empty}>{t('sellerApp.noSales')}</Text>}
      />
    </Screen>
  );
}

const createStyles = (colors, type) => StyleSheet.create({
  list: { padding: 16, paddingBottom: 24 },
  card: { marginBottom: 12, gap: 6 },
  buyer: { ...type.small, fontSize: 13 },
  empty: { ...type.small, fontSize: 14, textAlign: 'center', marginTop: 40 },
});
