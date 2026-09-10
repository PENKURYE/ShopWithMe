import React, { useCallback, useState } from 'react';
import { View, Text, FlatList, StyleSheet } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { api } from '../services/api';

export default function SalesScreen() {
  const [items, setItems] = useState([]);

  useFocusEffect(
    useCallback(() => {
      api.mySales().then(({ data }) => setItems(data.items));
    }, [])
  );

  return (
    <View style={styles.container}>
      <FlatList
        data={items}
        keyExtractor={(i) => i.id}
        renderItem={({ item }) => (
          <View style={styles.card}>
            <Text style={styles.title}>{item.product.title} × {item.quantity}</Text>
            <Text style={styles.buyer}>Buyer: {item.order.buyer.fullName}</Text>
            <Text style={styles.status}>{item.order.status}</Text>
          </View>
        )}
        ListEmptyComponent={<Text style={styles.empty}>No sales yet.</Text>}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16 },
  card: { padding: 12, borderWidth: 1, borderColor: '#eee', borderRadius: 8, marginBottom: 10 },
  title: { fontWeight: '600' },
  buyer: { color: '#666', marginTop: 2 },
  status: { marginTop: 4, fontWeight: '600', color: '#111' },
  empty: { textAlign: 'center', marginTop: 40, color: '#999' },
});
