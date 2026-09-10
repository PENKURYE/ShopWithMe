import React, { useCallback, useState } from 'react';
import { View, Text, FlatList, StyleSheet } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { api } from '../services/api';

export default function SellerDashboardScreen() {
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
    <View style={styles.container}>
      <Text style={styles.storeName}>{store?.storeName}</Text>
      <Text style={styles.label}>{products.length} product(s) listed</Text>
      <FlatList
        data={products}
        keyExtractor={(p) => p.id}
        renderItem={({ item }) => (
          <View style={styles.card}>
            <Text style={styles.title}>{item.title}</Text>
            <Text>${Number(item.price).toFixed(2)} · Stock: {item.stock}</Text>
          </View>
        )}
        ListEmptyComponent={<Text style={styles.empty}>No products yet — add your first one!</Text>}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16 },
  storeName: { fontSize: 22, fontWeight: '700' },
  label: { color: '#888', marginBottom: 16 },
  card: { padding: 12, borderWidth: 1, borderColor: '#eee', borderRadius: 8, marginBottom: 10 },
  title: { fontWeight: '600' },
  empty: { textAlign: 'center', marginTop: 40, color: '#999' },
});
