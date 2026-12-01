import React, { useCallback, useState } from 'react';
import { View, Text, ScrollView, TextInput, TouchableOpacity, StyleSheet } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { api } from '../services/api';
import { checkoutWithConfirmation } from '../services/checkout';

const emptyAddress = {
  label: 'Home',
  line1: '',
  line2: '',
  city: '',
  state: '',
  country: '',
  zip: '',
};

export default function CartScreen() {
  const [items, setItems] = useState([]);
  const [savedAddresses, setSavedAddresses] = useState([]);
  const [shippingAddress, setShippingAddress] = useState(emptyAddress);
  const [selectedAddressId, setSelectedAddressId] = useState('');
  const [loading, setLoading] = useState(true);
  const [addressesLoading, setAddressesLoading] = useState(true);
  const [checkingOut, setCheckingOut] = useState(false);
  const [error, setError] = useState('');
  const [addressError, setAddressError] = useState('');
  const [success, setSuccess] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    setAddressError('');
    try {
      const { data } = await api.getCart();
      setItems(data.items);
    } catch (requestError) {
      setError(requestError?.response?.data?.error || requestError.message || 'Could not load your cart.');
    } finally {
      setLoading(false);
    }

    setAddressesLoading(true);
    try {
      const { data } = await api.listAddresses();
      setSavedAddresses(data.addresses);
      // Preselect the default address (or the first one); "Enter a new address" stays available.
      const preferred = data.addresses.find((address) => address.isDefault) || data.addresses[0];
      // The tab stays mounted, so drop a selection that was archived elsewhere.
      setSelectedAddressId((current) => (data.addresses.some((address) => address.id === current) ? current : preferred?.id || ''));
    } catch (requestError) {
      setSavedAddresses([]);
      setSelectedAddressId('');
      setAddressError(requestError?.response?.data?.error || requestError.message || 'Could not load saved addresses.');
    } finally {
      setAddressesLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const total = items.reduce((sum, i) => sum + Number(i.product.price) * i.quantity, 0);

  async function removeItem(id) {
    setError('');
    try {
      await api.removeCartItem(id);
      setItems((current) => current.filter((item) => item.id !== id));
    } catch (requestError) {
      setError(requestError?.response?.data?.error || requestError.message || 'Could not remove this item.');
    }
  }

  async function checkout() {
    setCheckingOut(true);
    setError('');
    setSuccess('');
    try {
      const checkoutData = selectedAddressId
        ? { addressId: selectedAddressId }
        : { shippingAddress };
      const order = await checkoutWithConfirmation(api, checkoutData);
      setItems([]);
      setSuccess(`Order ${order.id.slice(0, 8).toUpperCase()} was placed successfully.`);
    } catch (requestError) {
      setError(requestError?.response?.data?.error || requestError.message || 'Checkout failed. Please try again.');
    } finally {
      setCheckingOut(false);
    }
  }

  function updateAddress(field, value) {
    setShippingAddress((current) => ({ ...current, [field]: value }));
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {loading ? <Text style={styles.message}>Loading your cart…</Text> : items.length ? items.map((item) => (
        <View style={styles.row} key={item.id}>
          <Text style={{ flex: 1 }}>{item.product.title} × {item.quantity}</Text>
          <Text style={styles.price}>${(Number(item.product.price) * item.quantity).toFixed(2)}</Text>
          <TouchableOpacity onPress={() => removeItem(item.id)} accessibilityRole="button">
            <Text style={styles.remove}>Remove</Text>
          </TouchableOpacity>
        </View>
      )) : <Text style={styles.empty}>Your cart is empty.</Text>}
      {!!items.length && (
        <View style={styles.addressForm}>
          <Text style={styles.heading}>Delivery address</Text>
          {addressesLoading && <Text accessibilityRole="status">Loading saved addresses…</Text>}
          {!!addressError && <Text style={styles.error} accessibilityRole="alert">{addressError}</Text>}
          {!!savedAddresses.length && (
            <View style={styles.savedAddresses}>
              <Text style={styles.sectionLabel}>Choose a delivery address</Text>
              {savedAddresses.map((address) => (
                <TouchableOpacity
                  key={address.id}
                  style={styles.addressOption}
                  onPress={() => setSelectedAddressId(address.id)}
                  accessibilityRole="radio"
                  accessibilityLabel={`${address.label}, ${[address.line1, address.line2, address.city, address.state, address.zip, address.country].filter(Boolean).join(', ')}`}
                  accessibilityState={{ checked: selectedAddressId === address.id }}
                >
                  <View style={styles.radio}>
                    {selectedAddressId === address.id && <View style={styles.radioSelected} />}
                  </View>
                  <View style={styles.addressDetails}>
                    <Text style={styles.addressLabel}>{address.label}</Text>
                    <Text>{[address.line1, address.line2].filter(Boolean).join(', ')}</Text>
                    <Text>{[address.city, address.state, address.zip].filter(Boolean).join(', ')}</Text>
                    <Text>{address.country}</Text>
                  </View>
                </TouchableOpacity>
              ))}
              <TouchableOpacity
                style={styles.addressOption}
                onPress={() => setSelectedAddressId('')}
                accessibilityRole="radio"
                accessibilityLabel="Enter a new address"
                accessibilityState={{ checked: !selectedAddressId }}
              >
                <View style={styles.radio}>
                  {!selectedAddressId && <View style={styles.radioSelected} />}
                </View>
                <Text style={styles.addressLabel}>Enter a new address</Text>
              </TouchableOpacity>
            </View>
          )}
          {!selectedAddressId && (
            <>
              <TextInput style={styles.input} placeholder="Address label (Home)" accessibilityLabel="Address label" value={shippingAddress.label} onChangeText={(value) => updateAddress('label', value)} maxLength={160} />
              <TextInput style={styles.input} placeholder="Street address" accessibilityLabel="Street address" value={shippingAddress.line1} onChangeText={(value) => updateAddress('line1', value)} maxLength={160} />
              <TextInput style={styles.input} placeholder="Apartment, suite (optional)" accessibilityLabel="Apartment or suite" value={shippingAddress.line2} onChangeText={(value) => updateAddress('line2', value)} maxLength={160} />
              <TextInput style={styles.input} placeholder="City" accessibilityLabel="City" value={shippingAddress.city} onChangeText={(value) => updateAddress('city', value)} maxLength={160} />
              <TextInput style={styles.input} placeholder="State / province (optional)" accessibilityLabel="State or province" value={shippingAddress.state} onChangeText={(value) => updateAddress('state', value)} maxLength={160} />
              <TextInput style={styles.input} placeholder="Country" accessibilityLabel="Country" value={shippingAddress.country} onChangeText={(value) => updateAddress('country', value)} maxLength={160} />
              <TextInput style={styles.input} placeholder="Postal code" accessibilityLabel="Postal code" value={shippingAddress.zip} onChangeText={(value) => updateAddress('zip', value)} maxLength={160} />
              <Text style={styles.note}>This address will be saved to your account for future orders.</Text>
            </>
          )}
        </View>
      )}
      {!!error && <Text style={styles.error} accessibilityRole="alert">{error}</Text>}
      {!!success && <Text style={styles.success} accessibilityRole="status">{success}</Text>}
      {!!items.length && (
        <View style={styles.footer}>
        <Text style={styles.total}>Total: ${total.toFixed(2)}</Text>
        <TouchableOpacity style={styles.button} onPress={checkout} disabled={checkingOut || loading}>
          <Text style={styles.buttonText}>{checkingOut ? 'Placing order…' : 'Place order'}</Text>
        </TouchableOpacity>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 16, paddingBottom: 32 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderColor: '#eee', gap: 10 },
  price: { fontWeight: '600' },
  remove: { color: '#c33' },
  empty: { textAlign: 'center', marginTop: 40, color: '#999' },
  message: { textAlign: 'center', marginTop: 32, color: '#666' },
  addressForm: { marginTop: 20 },
  heading: { fontSize: 16, fontWeight: '700', marginBottom: 12 },
  sectionLabel: { fontSize: 13, fontWeight: '600', marginBottom: 8, color: '#475467' },
  savedAddresses: { gap: 8, marginBottom: 12 },
  addressOption: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, padding: 12, borderWidth: 1, borderColor: '#d8dce5', borderRadius: 10, backgroundColor: '#fff' },
  radio: { width: 20, height: 20, marginTop: 2, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: '#627eea', borderRadius: 10 },
  radioSelected: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#627eea' },
  addressDetails: { flex: 1, gap: 3 },
  addressLabel: { fontWeight: '700', color: '#283352' },
  input: { borderWidth: 1, borderColor: '#ddd', borderRadius: 8, padding: 12, marginBottom: 10 },
  note: { color: '#666', fontSize: 12, marginBottom: 8 },
  error: { color: '#b42318', marginVertical: 10 },
  success: { color: '#067647', marginVertical: 10 },
  footer: { borderTopWidth: 1, borderColor: '#eee', paddingTop: 12 },
  total: { fontSize: 16, fontWeight: '700', marginBottom: 10 },
  button: { backgroundColor: '#111', padding: 14, borderRadius: 8, alignItems: 'center' },
  buttonText: { color: '#fff', fontWeight: '600' },
});
