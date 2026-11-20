import React, { useEffect, useState, useCallback } from 'react';
import { View, Text, FlatList, Image, TouchableOpacity, TextInput, StyleSheet, RefreshControl } from 'react-native';
import { api } from '../services/api';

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

  return (
    <View style={styles.container}>
      <TextInput
        style={styles.search}
        placeholder="Search products…"
        value={query}
        onChangeText={setQuery}
        onSubmitEditing={() => load(query)}
        returnKeyType="search"
      />
      <FlatList
        data={products}
        keyExtractor={(item) => item.id}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        renderItem={({ item }) => (
          <TouchableOpacity style={styles.card} onPress={() => navigation.navigate('ProductDetail', { id: item.id })}>
            {item.images?.[0] ? (
              <Image source={{ uri: item.images[0] }} style={styles.image} />
            ) : (
              <View style={[styles.image, styles.placeholder]} />
            )}
            <View style={{ flex: 1 }}>
              <Text style={styles.title} numberOfLines={1}>{item.title}</Text>
              <Text style={styles.seller}>{item.seller?.sellerProfile?.storeName || item.seller?.fullName}</Text>
              <Text style={styles.price}>${Number(item.price).toFixed(2)}</Text>
            </View>
          </TouchableOpacity>
        )}
        ListEmptyComponent={<Text style={error ? styles.error : styles.empty}>{error || (loading ? 'Loading products…' : 'No products yet.')}</Text>}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 12 },
  search: { borderWidth: 1, borderColor: '#ddd', borderRadius: 8, padding: 10, marginBottom: 12 },
  card: { flexDirection: 'row', gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderColor: '#eee' },
  image: { width: 64, height: 64, borderRadius: 8, backgroundColor: '#f0f0f0' },
  placeholder: { justifyContent: 'center', alignItems: 'center' },
  title: { fontWeight: '600', fontSize: 15 },
  seller: { color: '#888', fontSize: 12, marginTop: 2 },
  price: { marginTop: 4, fontWeight: '700' },
  empty: { textAlign: 'center', marginTop: 40, color: '#999' },
  error: { textAlign: 'center', marginTop: 40, color: '#b42318' },
});
