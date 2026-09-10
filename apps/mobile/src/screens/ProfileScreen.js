import React, { useState } from 'react';
import { View, Text, TouchableOpacity, TextInput, StyleSheet, Alert } from 'react-native';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';

export default function ProfileScreen() {
  const { user, mode, setMode, logout, refreshAfterBecomingSeller } = useAuth();
  const [storeName, setStoreName] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleBecomeSeller() {
    if (!storeName) return Alert.alert('Store name required');
    setSubmitting(true);
    try {
      const { data } = await api.becomeSeller({ storeName });
      await refreshAfterBecomingSeller(data.token);
    } catch (err) {
      Alert.alert('Could not create seller profile', err?.response?.data?.error || 'Please try again');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <View style={styles.container}>
      <Text style={styles.name}>{user?.fullName}</Text>
      <Text style={styles.email}>{user?.email}</Text>

      {user?.isSeller ? (
        <View style={styles.switchRow}>
          <Text style={styles.label}>Mode:</Text>
          <TouchableOpacity
            style={[styles.pill, mode === 'buyer' && styles.pillActive]}
            onPress={() => setMode('buyer')}
          >
            <Text style={mode === 'buyer' ? styles.pillTextActive : styles.pillText}>Buyer</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.pill, mode === 'seller' && styles.pillActive]}
            onPress={() => setMode('seller')}
          >
            <Text style={mode === 'seller' ? styles.pillTextActive : styles.pillText}>Seller</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={styles.becomeSellerBox}>
          <Text style={styles.becomeSellerTitle}>Start selling on ShopWithMe</Text>
          <TextInput
            style={styles.input}
            placeholder="Your store name"
            value={storeName}
            onChangeText={setStoreName}
          />
          <TouchableOpacity style={styles.button} onPress={handleBecomeSeller} disabled={submitting}>
            <Text style={styles.buttonText}>{submitting ? 'Creating…' : 'Become a Seller'}</Text>
          </TouchableOpacity>
        </View>
      )}

      <TouchableOpacity style={styles.logout} onPress={logout}>
        <Text style={styles.logoutText}>Log out</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 24 },
  name: { fontSize: 20, fontWeight: '700' },
  email: { color: '#888', marginBottom: 24 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 24 },
  label: { marginRight: 4, color: '#555' },
  pill: { paddingVertical: 6, paddingHorizontal: 16, borderRadius: 20, borderWidth: 1, borderColor: '#ddd' },
  pillActive: { backgroundColor: '#111', borderColor: '#111' },
  pillText: { color: '#333' },
  pillTextActive: { color: '#fff', fontWeight: '600' },
  becomeSellerBox: { marginBottom: 24 },
  becomeSellerTitle: { fontWeight: '600', marginBottom: 8 },
  input: { borderWidth: 1, borderColor: '#ddd', borderRadius: 8, padding: 12, marginBottom: 12 },
  button: { backgroundColor: '#111', padding: 14, borderRadius: 8, alignItems: 'center' },
  buttonText: { color: '#fff', fontWeight: '600' },
  logout: { marginTop: 'auto', alignItems: 'center', padding: 12 },
  logoutText: { color: '#c33' },
});
