import React, { useCallback, useState } from 'react';
import { View, Text, FlatList, TouchableOpacity, StyleSheet, Alert } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { api } from '../services/api';

export default function CartScreen() {
  const [items, setItems] = useState([]);

  const load = useCallback(() => {
    api.getCart().then(({ data }) => setItems(data.items));
  }, []);

  useFocusEffect(load);

  const total = items.reduce((sum, i) => sum + Number(i.product.price) * i.quantity, 0);

  async function removeItem(id) {
    await api.removeCartItem(id);
    load();
  }

  async function checkout() {
    // NOTE: this demo assumes an address already exists; a real flow would
    // let the user pick/create one first.
    try {
      Alert.alert('Checkout', 'Wire this up to your address selection screen, then call api.checkout({ addressId }).');
    } catch (err) {
      Alert.alert('Checkout failed', err?.response?.data?.error || 'Please try again');
    }
  }

  return (
    <View style={styles.container}>
      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <View style={styles.row}>
            <Text style={{ flex: 1 }}>{item.product.title} × {item.quantity}</Text>
            <Text style={styles.price}>${(Number(item.product.price) * item.quantity).toFixed(2)}</Text>
            <TouchableOpacity onPress={() => removeItem(item.id)}>
              <Text style={styles.remove}>Remove</Text>
            </TouchableOpacity>
          </View>
        )}
        ListEmptyComponent={<Text style={styles.empty}>Your cart is empty.</Text>}
      />
      <View style={styles.footer}>
        <Text style={styles.total}>Total: ${total.toFixed(2)}</Text>
        <TouchableOpacity style={styles.button} onPress={checkout} disabled={items.length === 0}>
          <Text style={styles.buttonText}>Checkout</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderColor: '#eee', gap: 10 },
  price: { fontWeight: '600' },
  remove: { color: '#c33' },
  empty: { textAlign: 'center', marginTop: 40, color: '#999' },
  footer: { borderTopWidth: 1, borderColor: '#eee', paddingTop: 12 },
  total: { fontSize: 16, fontWeight: '700', marginBottom: 10 },
  button: { backgroundColor: '#111', padding: 14, borderRadius: 8, alignItems: 'center' },
  buttonText: { color: '#fff', fontWeight: '600' },
});
