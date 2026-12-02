import React, { useCallback, useState } from 'react';
import {
  View, Text, TouchableOpacity, TextInput, StyleSheet, Alert, ScrollView, KeyboardAvoidingView, Platform,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';

const emptyAddress = { label: 'Home', line1: '', line2: '', city: '', state: '', country: '', zip: '' };
const addressFields = [
  { name: 'label', label: 'Label (Home, Work…)', max: 160 },
  { name: 'line1', label: 'Street address', max: 160, required: true },
  { name: 'line2', label: 'Apartment, suite (optional)', max: 160 },
  { name: 'city', label: 'City', max: 160, required: true },
  { name: 'state', label: 'State / province (optional)', max: 160 },
  { name: 'country', label: 'Country', max: 160, required: true },
  { name: 'zip', label: 'Postal code', max: 160, required: true },
];
// Same limits as backend/src/utils/storeValidation.js; phone format is checked by the server only.
const storeSections = [
  { title: 'Store details', fields: [
    { name: 'storeName', label: 'Store name', max: 120, required: true },
    { name: 'description', label: 'Description (optional)', max: 3000, multiline: true },
  ] },
  { title: 'Contact', fields: [
    { name: 'contactEmail', label: 'Contact email', max: 254, keyboardType: 'email-address' },
    { name: 'contactPhone', label: 'Contact phone (optional)', max: 50, keyboardType: 'phone-pad' },
  ] },
  { title: 'Store address', fields: [
    { name: 'addressLine1', label: 'Address line 1', max: 200, required: true },
    { name: 'addressLine2', label: 'Address line 2 (optional)', max: 200 },
    { name: 'city', label: 'City', max: 100, required: true },
    { name: 'state', label: 'State / province (optional)', max: 100 },
    { name: 'country', label: 'Country', max: 100, required: true },
    { name: 'postalCode', label: 'Postal code (optional)', max: 30 },
  ] },
];

function Field({ field, value, error, onChange }) {
  return (
    <View style={styles.field}>
      <TextInput
        style={[styles.input, field.multiline && styles.multiline, !!error && styles.inputError]}
        placeholder={field.required ? `${field.label} *` : field.label}
        accessibilityLabel={field.label}
        value={value}
        onChangeText={onChange}
        maxLength={field.max}
        multiline={field.multiline}
        keyboardType={field.keyboardType}
        autoCapitalize={field.keyboardType === 'email-address' ? 'none' : 'sentences'}
      />
      {!!error && <Text style={styles.fieldError} accessibilityRole="alert">{error}</Text>}
    </View>
  );
}

// Client-side required check; the server repeats it and returns { error, field } for everything else.
function firstMissing(fields, values) {
  const missing = fields.find((field) => field.required && !String(values[field.name] || '').trim());
  return missing ? { [missing.name]: `${missing.label} is required` } : null;
}

function AddressBook() {
  const [addresses, setAddresses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState('');
  const [editingId, setEditingId] = useState(null); // null = closed, 'new' = adding, otherwise the address id
  const [values, setValues] = useState(emptyAddress);
  const [fieldErrors, setFieldErrors] = useState({});
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setListError('');
    try {
      const { data } = await api.listAddresses();
      setAddresses(data.addresses);
    } catch (error) {
      setListError(error?.response?.data?.error || 'Could not load your addresses.');
    } finally {
      setLoading(false);
    }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  function openForm(address) {
    setEditingId(address ? address.id : 'new');
    setValues(address ? Object.fromEntries(Object.keys(emptyAddress).map((key) => [key, address[key] || ''])) : emptyAddress);
    setFieldErrors({});
  }

  async function save() {
    const missing = firstMissing(addressFields, values);
    if (missing) return setFieldErrors(missing);
    setBusy(true);
    setFieldErrors({});
    try {
      if (editingId === 'new') await api.createAddress(values);
      else await api.updateAddress(editingId, values);
      setEditingId(null);
      await load();
    } catch (error) {
      const data = error?.response?.data;
      if (data?.field) setFieldErrors({ [data.field]: data.error });
      else Alert.alert('Could not save the address', data?.error || 'Please try again');
    } finally {
      setBusy(false);
    }
  }

  async function run(action, fallback) {
    setBusy(true);
    try {
      await action();
      await load();
    } catch (error) {
      Alert.alert(fallback, error?.response?.data?.error || 'Please try again');
    } finally {
      setBusy(false);
    }
  }

  function remove(address) {
    Alert.alert('Remove address?', `${address.label}: ${address.line1}\nPast orders keep their delivery address.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => run(() => api.archiveAddress(address.id), 'Could not remove the address') },
    ]);
  }

  return (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Addresses</Text>
        {editingId === null && (
          <TouchableOpacity onPress={() => openForm(null)} disabled={busy} accessibilityRole="button">
            <Text style={styles.link}>Add address</Text>
          </TouchableOpacity>
        )}
      </View>
      {!!listError && <Text style={styles.fieldError} accessibilityRole="alert">{listError}</Text>}
      {loading ? <Text style={styles.muted}>Loading addresses…</Text> : !addresses.length && editingId === null && (
        <Text style={styles.muted}>You have no saved addresses yet.</Text>
      )}
      {addresses.map((address) => (
        <View key={address.id} style={styles.card}>
          <View style={styles.cardTitleRow}>
            <Text style={styles.cardTitle}>{address.label}</Text>
            {address.isDefault && <Text style={styles.badge}>Default</Text>}
          </View>
          <Text>{[address.line1, address.line2].filter(Boolean).join(', ')}</Text>
          <Text>{[address.city, address.state, address.zip].filter(Boolean).join(', ')}</Text>
          <Text>{address.country}</Text>
          <View style={styles.actions}>
            <TouchableOpacity onPress={() => openForm(address)} disabled={busy} accessibilityRole="button"><Text style={styles.link}>Edit</Text></TouchableOpacity>
            {!address.isDefault && (
              <TouchableOpacity onPress={() => run(() => api.setDefaultAddress(address.id), 'Could not change the default')} disabled={busy} accessibilityRole="button">
                <Text style={styles.link}>Set default</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity onPress={() => remove(address)} disabled={busy} accessibilityRole="button"><Text style={styles.danger}>Remove</Text></TouchableOpacity>
          </View>
        </View>
      ))}
      {editingId !== null && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>{editingId === 'new' ? 'Add an address' : 'Edit address'}</Text>
          {addressFields.map((field) => (
            <Field key={field.name} field={field} value={values[field.name]} error={fieldErrors[field.name]}
              onChange={(value) => setValues((current) => ({ ...current, [field.name]: value }))} />
          ))}
          <View style={styles.actions}>
            <TouchableOpacity onPress={() => setEditingId(null)} disabled={busy} accessibilityRole="button"><Text style={styles.link}>Cancel</Text></TouchableOpacity>
            <TouchableOpacity style={styles.smallButton} onPress={save} disabled={busy} accessibilityRole="button">
              <Text style={styles.buttonText}>{busy ? 'Saving…' : 'Save address'}</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}
    </View>
  );
}

function StoreSetupForm({ user, onCreated, onCancel }) {
  const allFields = storeSections.flatMap((section) => section.fields);
  const [values, setValues] = useState(() => Object.fromEntries(allFields.map((field) => [field.name, field.name === 'contactEmail' ? user?.email || '' : ''])));
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  async function submit() {
    const missing = firstMissing(allFields, values);
    if (missing) return setFieldErrors(missing);
    setSubmitting(true);
    setFieldErrors({});
    try {
      const { data } = await api.becomeSeller(values);
      await onCreated(data.token);
    } catch (error) {
      const data = error?.response?.data;
      if (data?.field) setFieldErrors({ [data.field]: data.error });
      else Alert.alert('Could not create seller profile', data?.error || 'Please try again');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>Start selling on ShopWithMe</Text>
      {storeSections.map((section) => (
        <View key={section.title}>
          <Text style={styles.groupTitle}>{section.title}</Text>
          {section.fields.map((field) => (
            <Field key={field.name} field={field} value={values[field.name]} error={fieldErrors[field.name]}
              onChange={(value) => setValues((current) => ({ ...current, [field.name]: value }))} />
          ))}
        </View>
      ))}
      <TouchableOpacity style={styles.button} onPress={submit} disabled={submitting} accessibilityRole="button">
        <Text style={styles.buttonText}>{submitting ? 'Creating…' : 'Become a Seller'}</Text>
      </TouchableOpacity>
      <TouchableOpacity style={styles.cancel} onPress={onCancel} disabled={submitting} accessibilityRole="button">
        <Text style={styles.link}>Cancel</Text>
      </TouchableOpacity>
    </View>
  );
}

export default function ProfileScreen() {
  const { user, mode, setMode, logout, refreshAfterBecomingSeller } = useAuth();
  const [showStoreSetup, setShowStoreSetup] = useState(false);

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <View style={styles.accountCard}>
          <View style={styles.avatar}><Text style={styles.avatarText}>{user?.fullName?.charAt(0)?.toUpperCase() || 'U'}</Text></View>
          <View style={styles.flex}>
            <Text style={styles.name}>{user?.fullName}</Text>
            <Text style={styles.email}>{user?.email}</Text>
          </View>
          {user?.isSeller ? (
            <TouchableOpacity style={styles.smallButton} accessibilityRole="button" onPress={() => setMode(mode === 'seller' ? 'buyer' : 'seller')}>
              <Text style={styles.buttonText}>{mode === 'seller' ? 'Switch to Buyer' : 'Seller Center'}</Text>
            </TouchableOpacity>
          ) : !showStoreSetup && (
            <TouchableOpacity style={styles.smallButton} accessibilityRole="button" onPress={() => setShowStoreSetup(true)}>
              <Text style={styles.buttonText}>Become a Seller</Text>
            </TouchableOpacity>
          )}
        </View>

        {!user?.isSeller && showStoreSetup && (
          <StoreSetupForm user={user} onCreated={refreshAfterBecomingSeller} onCancel={() => setShowStoreSetup(false)} />
        )}
        <AddressBook />

        <TouchableOpacity style={styles.logout} accessibilityRole="button" onPress={() => Alert.alert('Log out', 'Log out of ShopWithMe?', [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Log out', style: 'destructive', onPress: logout },
        ])}>
          <Text style={styles.logoutText}>Log out</Text>
        </TouchableOpacity>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  container: { flexGrow: 1, padding: 24 },
  accountCard: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderColor: '#e4e7ec', borderRadius: 14, padding: 14, marginBottom: 24 },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#eef0fb', alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#3555d1', fontWeight: '700', fontSize: 17 },
  name: { fontSize: 16, fontWeight: '700' },
  email: { color: '#888', fontSize: 12, marginTop: 2 },
  section: { marginBottom: 24 },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  sectionTitle: { fontSize: 16, fontWeight: '700', marginBottom: 8 },
  groupTitle: { fontWeight: '600', color: '#475467', marginTop: 8, marginBottom: 8 },
  muted: { color: '#888', marginBottom: 8 },
  card: { borderWidth: 1, borderColor: '#e4e7ec', borderRadius: 10, padding: 12, marginBottom: 10, gap: 2 },
  cardTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardTitle: { fontWeight: '700', marginBottom: 4 },
  badge: { fontSize: 12, color: '#067647', backgroundColor: '#ecfdf3', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10, overflow: 'hidden' },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 16, marginTop: 8 },
  link: { color: '#3555d1', fontWeight: '600' },
  danger: { color: '#c33', fontWeight: '600' },
  field: { marginBottom: 10 },
  input: { borderWidth: 1, borderColor: '#ddd', borderRadius: 8, padding: 12 },
  multiline: { minHeight: 80, textAlignVertical: 'top' },
  inputError: { borderColor: '#b42318' },
  fieldError: { color: '#b42318', marginTop: 4 },
  button: { backgroundColor: '#111', padding: 14, borderRadius: 8, alignItems: 'center', marginTop: 4 },
  smallButton: { backgroundColor: '#111', paddingVertical: 10, paddingHorizontal: 16, borderRadius: 8 },
  buttonText: { color: '#fff', fontWeight: '600' },
  cancel: { alignItems: 'center', padding: 12 },
  // Matches web: small grey button on the right.
  logout: { marginTop: 'auto', alignSelf: 'flex-end', backgroundColor: '#f2f4f7', paddingVertical: 10, paddingHorizontal: 16, borderRadius: 8 },
  logoutText: { color: '#111', fontWeight: '600' },
});
