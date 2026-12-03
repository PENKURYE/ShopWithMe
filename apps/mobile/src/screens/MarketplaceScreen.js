import React, { useEffect, useState, useCallback } from 'react';
import { View, Text, FlatList, TouchableOpacity, TextInput, StyleSheet, RefreshControl } from 'react-native';
import { api } from '../services/api';
import Screen from '../components/Screen';
import GlassCard from '../components/GlassCard';
import ProductImage from '../components/ProductImage';
import Icon from '../components/Icon';
import { colors, radii, shadow, type } from '../theme';

export default function MarketplaceScreen({ navigation }) {
  const [products, setProducts] = useState([]);
  const [query, setQuery] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async (q = '') => {
    setError('');
    try {
      const { data } = await api.listProducts({ q });
      setProducts(data.items);
    } catch (requestError) {
      setError(requestError?.response?.data?.error || requestError.message || 'Could not load products.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function onRefresh() {
    setRefreshing(true);
    try {
      await load(query);
    } finally {
      setRefreshing(false);
    }
  }

  const header = (
    <View style={styles.header}>
      <Icon name="bag" size={30} color={colors.blue} />
      <Text style={[type.pageTitle, styles.heading]}>Marketplace</Text>
      <Text style={styles.subtitle}>Discover amazing products at great prices</Text>
      <View style={styles.search}>
        <Icon name="search" size={18} color={colors.iconMuted} />
        <TextInput
          style={styles.searchInput}
          placeholder="Search products…"
          placeholderTextColor={colors.iconMuted}
          value={query}
          onChangeText={setQuery}
          onSubmitEditing={() => load(query)}
          returnKeyType="search"
        />
      </View>
    </View>
  );

  return (
    <Screen safeTop padded={false}>
      <FlatList
        data={products}
        keyExtractor={(item) => item.id}
        numColumns={2}
        contentContainerStyle={styles.list}
        ListHeaderComponent={header}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        renderItem={({ item }) => (
          <TouchableOpacity style={styles.cell} onPress={() => navigation.navigate('ProductDetail', { id: item.id })} accessibilityRole="button">
            <GlassCard padding={0}>
              <View style={styles.clip}>
                <ProductImage uri={item.images?.[0]} height={150} />
                <View style={styles.copy}>
                  {item.category?.name ? <Text style={type.category} numberOfLines={1}>{item.category.name}</Text> : null}
                  <Text style={type.cardTitle} numberOfLines={2}>{item.title}</Text>
                  <Text style={type.small} numberOfLines={1}>{item.seller?.sellerProfile?.storeName || item.seller?.fullName}</Text>
                  <Text style={[type.price, styles.price]}>${Number(item.price).toFixed(2)}</Text>
                </View>
              </View>
            </GlassCard>
          </TouchableOpacity>
        )}
        ListEmptyComponent={
          error ? (
            <View style={styles.errorBox}><Text style={styles.errorText}>{error}</Text></View>
          ) : (
            <Text style={styles.empty}>{loading ? 'Loading products…' : 'No products yet.'}</Text>
          )
        }
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  // Cells pad 6 each side (instead of row gap) so a lone last card matches the others.
  list: { paddingHorizontal: 10, paddingBottom: 24 },
  header: { alignItems: 'center', marginBottom: 18, marginHorizontal: 6 },
  heading: { marginTop: 6 },
  subtitle: { ...type.small, fontSize: 14, marginTop: 4, textAlign: 'center' },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    alignSelf: 'stretch',
    marginTop: 16,
    paddingHorizontal: 16,
    minHeight: 48,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    backgroundColor: colors.glassFill,
    ...shadow,
  },
  searchInput: { flex: 1, color: colors.ink, fontSize: 14, paddingVertical: 10 },
  cell: { width: '50%', paddingHorizontal: 6, marginBottom: 12 },
  clip: { overflow: 'hidden', borderRadius: radii.card },
  copy: { padding: 12, gap: 3 },
  price: { marginTop: 6 },
  empty: { ...type.small, fontSize: 14, textAlign: 'center', marginTop: 40 },
  errorBox: { marginTop: 24, marginHorizontal: 6, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.errorBorder, backgroundColor: colors.errorFill },
  errorText: { color: colors.error, fontSize: 13, textAlign: 'center' },
});
