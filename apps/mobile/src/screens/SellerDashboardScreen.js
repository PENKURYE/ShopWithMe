import React, { useCallback, useState } from 'react';
import { Text, FlatList, StyleSheet } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { api } from '../services/api';
import Screen from '../components/Screen';
import GlassCard from '../components/GlassCard';
import { radii } from '../theme';
import { usePreferences, useThemedStyles } from '../context/PreferencesContext';

export default function SellerDashboardScreen() {
  const { type, t } = usePreferences();
  const styles = useThemedStyles(createStyles);
  const [store, setStore] = useState(null);
  const [products, setProducts] = useState([]);

  useFocusEffect(
    useCallback(() => {
      api.getMyStore().then(({ data }) => {
        setStore(data.profile);
        setProducts(data.products);
      });
    }, [])
  );

  return (
    <Screen padded={false}>
      <FlatList
        data={products}
        keyExtractor={(p) => p.id}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <GlassCard style={styles.header} padding={20}>
            <Text style={type.pageTitle}>{store?.storeName}</Text>
            <Text style={styles.count}>{t('sellerApp.productsListed', { count: products.length })}</Text>
          </GlassCard>
        }
        renderItem={({ item }) => (
          <GlassCard style={styles.card} padding={14}>
            <Text style={type.cardTitle} numberOfLines={2}>{item.title}</Text>
            <Text style={styles.meta}>{t('sellerApp.priceStock', { price: Number(item.price).toFixed(2), stock: item.stock })}</Text>
          </GlassCard>
        )}
        ListEmptyComponent={<Text style={styles.empty}>{t('sellerApp.noProducts')}</Text>}
      />
    </Screen>
  );
}

const createStyles = (colors, type) => StyleSheet.create({
  list: { padding: 16, paddingBottom: 24 },
  header: { marginBottom: 16, borderRadius: radii.panel },
  count: { ...type.small, fontSize: 14, marginTop: 4 },
  card: { marginBottom: 12 },
  meta: { ...type.body, marginTop: 4 },
  empty: { ...type.small, fontSize: 14, textAlign: 'center', marginTop: 40 },
});
