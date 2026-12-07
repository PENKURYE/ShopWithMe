import React, { useCallback, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { api } from '../services/api';
import { checkoutWithConfirmation } from '../services/checkout';
import Screen from '../components/Screen';
import GlassCard from '../components/GlassCard';
import Button from '../components/Button';
import TextField from '../components/TextField';
import QuantityStepper from '../components/QuantityStepper';
import { maxQuantity } from '../services/quantity';
import { radii } from '../theme';
import { usePreferences, useThemedStyles } from '../context/PreferencesContext';

const emptyAddress = {
  label: 'Home',
  line1: '',
  line2: '',
  city: '',
  state: '',
  country: '',
  zip: '',
  phone: '',
};

export default function CartScreen() {
  const { type, t } = usePreferences();
  const styles = useThemedStyles(createStyles);
  const [items, setItems] = useState([]);
  const [savedAddresses, setSavedAddresses] = useState([]);
  const [shippingAddress, setShippingAddress] = useState(emptyAddress);
  const [selectedAddressId, setSelectedAddressId] = useState('');
  const [missingPhone, setMissingPhone] = useState(''); // for saved addresses from before phones were required
  const [loading, setLoading] = useState(true);
  const [addressesLoading, setAddressesLoading] = useState(true);
  const [checkingOut, setCheckingOut] = useState(false);
  const [error, setError] = useState('');
  const [addressError, setAddressError] = useState('');
  const [success, setSuccess] = useState('');
  const [updatingItems, setUpdatingItems] = useState({});

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    setAddressError('');
    try {
      const { data } = await api.getCart();
      setItems(data.items);
    } catch (requestError) {
      setError(requestError?.response?.data?.error || requestError.message || t('cart.loadErrorShort'));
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
      setAddressError(requestError?.response?.data?.error || requestError.message || t('cart.addressesError'));
    } finally {
      setAddressesLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const selectedAddress = savedAddresses.find((address) => address.id === selectedAddressId);
  const needsPhone = Boolean(selectedAddress && !selectedAddress.phone);
  const total = items.reduce((sum, i) => sum + Number(i.product.price) * i.quantity, 0);

  const isUpdatingCart = Object.values(updatingItems).some(Boolean);

  // Same flow as apps/web/pages/cart.js updateQuantity; the backend rejects quantities above stock.
  async function updateQuantity(item, quantity) {
    if (!Number.isInteger(quantity) || quantity < 1) return;
    setError('');
    setUpdatingItems((current) => ({ ...current, [item.id]: true }));
    try {
      await api.updateCartItem(item.id, { quantity });
      setItems((current) => current.map((cartItem) => (
        cartItem.id === item.id ? { ...cartItem, quantity } : cartItem
      )));
    } catch (requestError) {
      setError(requestError?.response?.data?.error || requestError.message || t('cart.updateError'));
    } finally {
      setUpdatingItems((current) => ({ ...current, [item.id]: false }));
    }
  }

  async function removeItem(id) {
    setError('');
    try {
      await api.removeCartItem(id);
      setItems((current) => current.filter((item) => item.id !== id));
    } catch (requestError) {
      setError(requestError?.response?.data?.error || requestError.message || t('cart.removeThisError'));
    }
  }

  async function checkout() {
    setCheckingOut(true);
    setError('');
    setSuccess('');
    try {
      const checkoutData = selectedAddressId
        ? { addressId: selectedAddressId, ...(needsPhone && { phone: missingPhone }) }
        : { shippingAddress };
      const order = await checkoutWithConfirmation(api, checkoutData);
      setItems([]);
      setSuccess(t('cart.orderPlaced', { id: order.id.slice(0, 8).toUpperCase() }));
    } catch (requestError) {
      setError(requestError?.response?.data?.error || requestError.message || t('cart.checkoutError'));
    } finally {
      setCheckingOut(false);
    }
  }

  function chooseAddress(id) {
    setSelectedAddressId(id);
    setMissingPhone('');
  }

  function updateAddress(field, value) {
    setShippingAddress((current) => ({ ...current, [field]: value }));
  }

  return (
    <Screen scroll contentContainerStyle={styles.content}>
      {loading ? <Text style={styles.message}>{t('cart.loading')}</Text> : items.length ? items.map((item) => (
        <GlassCard style={styles.itemCard} key={item.id} padding={14}>
          <View style={styles.itemRow}>
            <View style={styles.itemCopy}>
              <Text style={type.cardTitle} numberOfLines={2}>{item.product.title}</Text>
              <Text style={type.small}>{t('cart.each', { price: Number(item.product.price).toFixed(2) })}</Text>
            </View>
            <Text style={type.price}>${(Number(item.product.price) * item.quantity).toFixed(2)}</Text>
          </View>
          <View style={styles.itemActions}>
            <QuantityStepper
              value={item.quantity}
              onChange={(quantity) => updateQuantity(item, quantity)}
              max={maxQuantity(item.product)}
              disabled={Boolean(updatingItems[item.id]) || checkingOut}
              label={item.product.title}
            />
            <Button title={t('cart.remove')} icon="trash" variant="quiet" onPress={() => removeItem(item.id)} disabled={Boolean(updatingItems[item.id])} style={styles.removeButton} />
          </View>
        </GlassCard>
      )) : <Text style={styles.empty}>{t('cart.empty')}</Text>}
      {!!items.length && (
        <GlassCard style={styles.section} padding={16}>
          <Text style={styles.heading}>{t('cart.deliveryAddressTitle')}</Text>
          {addressesLoading && <Text style={type.small} accessibilityRole="status">{t('cart.loadingAddresses')}</Text>}
          {!!addressError && <View style={styles.errorBox}><Text style={styles.errorText} accessibilityRole="alert">{addressError}</Text></View>}
          {!!savedAddresses.length && (
            <View style={styles.savedAddresses}>
              <Text style={type.label}>{t('cart.chooseAddress')}</Text>
              {savedAddresses.map((address) => {
                const checked = selectedAddressId === address.id;
                return (
                  <TouchableOpacity
                    key={address.id}
                    style={[styles.addressOption, checked && styles.addressOptionSelected]}
                    onPress={() => chooseAddress(address.id)}
                    accessibilityRole="radio"
                    accessibilityLabel={`${address.label}, ${[address.line1, address.line2, address.city, address.state, address.zip, address.country].filter(Boolean).join(', ')}`}
                    accessibilityState={{ checked }}
                  >
                    <View style={styles.radio}>
                      {checked && <View style={styles.radioSelected} />}
                    </View>
                    <View style={styles.addressDetails}>
                      <Text style={styles.addressLabel}>{address.label}</Text>
                      <Text style={type.body}>{[address.line1, address.line2, address.city, address.state, address.zip, address.country].filter(Boolean).join(', ')}</Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
              <TouchableOpacity
                style={[styles.addressOption, !selectedAddressId && styles.addressOptionSelected]}
                onPress={() => chooseAddress('')}
                accessibilityRole="radio"
                accessibilityLabel={t('cart.newAddress')}
                accessibilityState={{ checked: !selectedAddressId }}
              >
                <View style={styles.radio}>
                  {!selectedAddressId && <View style={styles.radioSelected} />}
                </View>
                <Text style={styles.addressLabel}>{t('cart.newAddress')}</Text>
              </TouchableOpacity>
            </View>
          )}
          {needsPhone && (
            <View style={styles.newAddress}>
              <Text style={type.small}>{t('cart.phoneNeeded')}</Text>
              <TextField placeholder={t('address.phone')} accessibilityLabel={t('address.phone')} value={missingPhone} onChangeText={setMissingPhone} keyboardType="phone-pad" autoComplete="tel" maxLength={20} />
            </View>
          )}
          {!selectedAddressId && (
            <View style={styles.newAddress}>
              <TextField placeholder={t('address.labelPlaceholder')} accessibilityLabel={t('address.label')} value={shippingAddress.label} onChangeText={(value) => updateAddress('label', value)} maxLength={160} />
              <TextField placeholder={t('address.phone')} accessibilityLabel={t('address.phone')} value={shippingAddress.phone} onChangeText={(value) => updateAddress('phone', value)} keyboardType="phone-pad" autoComplete="tel" maxLength={20} />
              <TextField placeholder={t('address.line1')} accessibilityLabel={t('address.line1')} value={shippingAddress.line1} onChangeText={(value) => updateAddress('line1', value)} maxLength={160} />
              <TextField placeholder={t('address.line2Placeholder')} accessibilityLabel={t('address.line2Label')} value={shippingAddress.line2} onChangeText={(value) => updateAddress('line2', value)} maxLength={160} />
              <TextField placeholder={t('address.city')} accessibilityLabel={t('address.city')} value={shippingAddress.city} onChangeText={(value) => updateAddress('city', value)} maxLength={160} />
              <TextField placeholder={t('address.zip')} accessibilityLabel={t('address.zip')} value={shippingAddress.zip} onChangeText={(value) => updateAddress('zip', value)} maxLength={160} />
              <TextField placeholder={t('address.statePlaceholder')} accessibilityLabel={t('address.stateLabel')} value={shippingAddress.state} onChangeText={(value) => updateAddress('state', value)} maxLength={160} />
              <TextField placeholder={t('address.country')} accessibilityLabel={t('address.country')} value={shippingAddress.country} onChangeText={(value) => updateAddress('country', value)} maxLength={160} />
              <Text style={type.small}>{t('cart.saveAddressNote')}</Text>
            </View>
          )}
        </GlassCard>
      )}
      {!!error && <View style={styles.errorBox}><Text style={styles.errorText} accessibilityRole="alert">{error}</Text></View>}
      {!!success && <View style={styles.successBox}><Text style={styles.successText} accessibilityRole="status">{success}</Text></View>}
      {!!items.length && (
        <GlassCard style={styles.section} padding={16}>
          <Text style={styles.total}>{t('cart.totalAmount', { amount: total.toFixed(2) })}</Text>
          <Button title={isUpdatingCart ? t('cart.updating') : t('cart.placeOrder')} onPress={checkout} loading={checkingOut} disabled={loading || isUpdatingCart} />
        </GlassCard>
      )}
    </Screen>
  );
}

const createStyles = (colors, type) => StyleSheet.create({
  content: { paddingBottom: 32 },
  itemCard: { marginBottom: 12 },
  itemRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  itemCopy: { flex: 1, gap: 4 },
  itemActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginTop: 12 },
  removeButton: { minHeight: 36 },
  empty: { ...type.small, fontSize: 14, textAlign: 'center', marginTop: 40 },
  message: { ...type.small, fontSize: 14, textAlign: 'center', marginTop: 32 },
  section: { marginTop: 8, marginBottom: 12, borderRadius: radii.panel },
  heading: { ...type.cardTitle, fontSize: 17, marginBottom: 12 },
  savedAddresses: { gap: 8, marginBottom: 12 },
  addressOption: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.inputBorder,
    borderRadius: radii.input,
    backgroundColor: colors.inputFill,
  },
  addressOptionSelected: { borderColor: colors.blue, backgroundColor: colors.blueSoft },
  radio: { width: 20, height: 20, marginTop: 2, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: colors.blue, borderRadius: 10 },
  radioSelected: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.blue },
  addressDetails: { flex: 1, gap: 3 },
  addressLabel: { fontWeight: '700', color: colors.label },
  newAddress: { marginTop: 4 },
  errorBox: { marginVertical: 10, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.errorBorder, backgroundColor: colors.errorFill },
  errorText: { color: colors.error, fontSize: 13 },
  successBox: { marginVertical: 10, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.successBorder, backgroundColor: colors.successFill },
  successText: { color: colors.success, fontSize: 13, fontWeight: '600' },
  total: { ...type.price, fontSize: 18, marginBottom: 12 },
});
