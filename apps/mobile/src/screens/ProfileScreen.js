import React, { useCallback, useState } from 'react';
import {
  View, Text, StyleSheet, Alert, Pressable,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import Screen from '../components/Screen';
import GlassCard from '../components/GlassCard';
import Button from '../components/Button';
import TextField from '../components/TextField';
import Chips from '../components/Chips';
import { radii } from '../theme';
import { usePreferences, useThemedStyles } from '../context/PreferencesContext';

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
  const styles = useThemedStyles(createStyles);
  return (
    <TextField
      inputStyle={!!error && styles.inputError}
      error={error}
      placeholder={field.required ? `${field.label} *` : field.label}
      accessibilityLabel={field.label}
      value={value}
      onChangeText={onChange}
      maxLength={field.max}
      multiline={field.multiline}
      keyboardType={field.keyboardType}
      autoCapitalize={field.keyboardType === 'email-address' ? 'none' : 'sentences'}
    />
  );
}

// Client-side required check; the server repeats it and returns { error, field } for everything else.
function firstMissing(fields, values) {
  const missing = fields.find((field) => field.required && !String(values[field.name] || '').trim());
  return missing ? { [missing.name]: `${missing.label} is required` } : null;
}

function AddressBook() {
  const styles = useThemedStyles(createStyles);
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
    <>
      {/* Saved addresses */}
      <GlassCard style={styles.section} padding={16}>
        <Text style={styles.sectionTitle}>Saved addresses</Text>
        <Text style={styles.sectionHint}>Delivery addresses you can pick at checkout.</Text>
        {!!listError && <View style={styles.errorBox}><Text style={styles.errorText} accessibilityRole="alert">{listError}</Text></View>}
        {loading ? <Text style={styles.muted}>Loading addresses…</Text> : !addresses.length && (
          <Text style={styles.muted}>You have no saved addresses yet.</Text>
        )}
        {addresses.map((address) => (
          <View key={address.id} style={[styles.addressCard, editingId === address.id && styles.addressCardEditing]}>
            <View style={styles.cardTitleRow}>
              <Text style={styles.cardTitle}>{address.label}</Text>
              {address.isDefault && <Text style={styles.badge}>Default</Text>}
            </View>
            <Text style={styles.addressLine}>{[address.line1, address.line2, address.city, address.state, address.zip, address.country].filter(Boolean).join(', ')}</Text>
            <View style={styles.actions}>
              <Button title="Edit" variant="quiet" onPress={() => openForm(address)} disabled={busy} style={styles.smallAction} />
              {!address.isDefault && (
                <Button title="Set default" variant="quiet" onPress={() => run(() => api.setDefaultAddress(address.id), 'Could not change the default')} disabled={busy} style={styles.smallAction} />
              )}
              <Button title="Remove" icon="trash" variant="danger" onPress={() => remove(address)} disabled={busy} style={styles.smallAction} />
            </View>
          </View>
        ))}
        {editingId === null && !loading && (
          <Button title="Add address" icon="plus" onPress={() => openForm(null)} disabled={busy} style={styles.addButton} />
        )}
      </GlassCard>

      {/* Add / edit address, in its own section below */}
      {editingId !== null && (
        <GlassCard style={styles.section} padding={16}>
          <Text style={styles.sectionTitle}>{editingId === 'new' ? 'Add an address' : 'Edit address'}</Text>
          {addressFields.map((field) => (
            <Field key={field.name} field={field} value={values[field.name]} error={fieldErrors[field.name]}
              onChange={(value) => setValues((current) => ({ ...current, [field.name]: value }))} />
          ))}
          <View style={styles.actions}>
            <Button title="Cancel" variant="quiet" onPress={() => setEditingId(null)} disabled={busy} style={styles.smallAction} />
            <Button title="Save address" onPress={save} loading={busy} style={styles.smallAction} />
          </View>
        </GlassCard>
      )}
    </>
  );
}

function StoreSetupForm({ user, onCreated, onCancel }) {
  const styles = useThemedStyles(createStyles);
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
    <GlassCard style={styles.section} padding={18}>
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
      <Button title="Become a Seller" onPress={submit} loading={submitting} style={styles.submit} />
      <Button title="Cancel" variant="quiet" onPress={onCancel} disabled={submitting} style={styles.cancel} />
    </GlassCard>
  );
}

const supportPages = [
  { screen: 'Refunds', hint: 'Request a refund and follow its progress' },
  { screen: 'Warranties', hint: 'Coverage and warranty claims' },
  { screen: 'Support', hint: 'Conversations with sellers' },];

function OrderSupport({ navigation }) {
  const { type } = usePreferences();
  const styles = useThemedStyles(createStyles);
  return (
    <GlassCard style={styles.section} padding={16}>
      <Text style={styles.sectionTitle}>Order support</Text>
      {supportPages.map((page, index) => (
        <Pressable
          key={page.screen}
          onPress={() => navigation.navigate(page.screen)}
          accessibilityRole="button"
          accessibilityLabel={page.screen}
          accessibilityHint={page.hint}
          style={({ pressed }) => [styles.supportRow, index > 0 && styles.supportRowBorder, pressed && styles.pressed]}
        >
          <View style={styles.flex}>
            <Text style={type.cardTitle}>{page.screen}</Text>
            <Text style={type.small}>{page.hint}</Text>
          </View>
          <Text style={styles.chevron} aria-hidden>›</Text>
        </Pressable>
      ))}
    </GlassCard>
  );
}

const appearanceOptions = [
  { value: 'system', label: 'Device' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

function Preferences() {
  const { type } = usePreferences();
  const styles = useThemedStyles(createStyles);
  const { themeMode, setThemeMode } = usePreferences();
  return (
    <GlassCard style={styles.section} padding={16}>
      <Text style={styles.sectionTitle}>Preferences</Text>
      <Text style={[type.small, styles.preferencesHint]}>Saved on this phone.</Text>
      <Chips label="Appearance" options={appearanceOptions} value={themeMode} onChange={setThemeMode} />
    </GlassCard>
  );
}

export default function ProfileScreen({ navigation }) {
  const styles = useThemedStyles(createStyles);
  const { user, mode, setMode, logout, refreshAfterBecomingSeller } = useAuth();
  const [showStoreSetup, setShowStoreSetup] = useState(false);

  return (
    <Screen scroll contentContainerStyle={styles.container}>
      <GlassCard style={styles.accountCard} padding={16}>
        <View style={styles.accountRow}>
          <View style={styles.avatar}><Text style={styles.avatarText}>{user?.fullName?.charAt(0)?.toUpperCase() || 'U'}</Text></View>
          <View style={styles.flex}>
            <Text style={styles.name} numberOfLines={1}>{user?.fullName}</Text>
            <Text style={styles.email} numberOfLines={1}>{user?.email}</Text>
          </View>
        </View>
        {user?.isSeller ? (
          <Button title={mode === 'seller' ? 'Switch to Buyer' : 'Seller Center'} icon="switch" variant="quiet" onPress={() => setMode(mode === 'seller' ? 'buyer' : 'seller')} style={styles.accountAction} />
        ) : !showStoreSetup && (
          <Button title="Become a Seller" onPress={() => setShowStoreSetup(true)} style={styles.accountAction} />
        )}
      </GlassCard>

      {!user?.isSeller && showStoreSetup && (
        <StoreSetupForm user={user} onCreated={refreshAfterBecomingSeller} onCancel={() => setShowStoreSetup(false)} />
      )}
      {/* Support screens live in the buyer Profile stack only; mirrors RootNavigator's SellerTabs check. */}
      {!(mode === 'seller' && user?.isSeller) && <OrderSupport navigation={navigation} />}
      <AddressBook />
      <Preferences />

      <Button title="Log out" icon="logout" variant="danger" style={styles.logout} onPress={() => Alert.alert('Log out', 'Log out of ShopWithMe?', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Log out', style: 'destructive', onPress: logout },
      ])} />
    </Screen>
  );
}

const createStyles = (colors, type) => StyleSheet.create({
  flex: { flex: 1 },
  container: { flexGrow: 1, paddingBottom: 32 },
  accountCard: { marginBottom: 24, gap: 14, borderRadius: radii.panel },
  accountRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  accountAction: { alignSelf: 'stretch' },
  avatar: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.blueSoft, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: colors.blue, fontWeight: '700', fontSize: 18 },
  name: { ...type.cardTitle, fontSize: 17 },
  email: { ...type.small, marginTop: 2 },
  section: { marginBottom: 24 },
  sectionTitle: { ...type.cardTitle, fontSize: 18, marginBottom: 4 },
  preferencesHint: { marginBottom: 12 },
  sectionHint: { ...type.small, fontSize: 13, marginBottom: 12 },
  supportRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 10 },
  supportRowBorder: { borderTopWidth: 1, borderTopColor: colors.inputBorder },
  pressed: { opacity: 0.6 },
  chevron: { fontSize: 24, color: colors.iconMuted },
  addressCard: {
    marginBottom: 10,
    padding: 14,
    gap: 2,
    borderWidth: 1,
    borderColor: colors.inputBorder,
    borderRadius: radii.input,
    backgroundColor: colors.inputFill,
  },
  addressCardEditing: { borderColor: colors.blue, backgroundColor: colors.blueSoft },
  addressLine: { ...type.body, color: colors.muted },
  addButton: { marginTop: 4 },
  groupTitle: { ...type.label, marginTop: 8, marginBottom: 8 },
  muted: { ...type.small, fontSize: 14, marginBottom: 8 },
  cardTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardTitle: { ...type.cardTitle, marginBottom: 4, flexShrink: 1 },
  badge: { fontSize: 11, fontWeight: '700', color: colors.success, backgroundColor: colors.successFill, paddingHorizontal: 9, paddingVertical: 3, borderRadius: radii.pill, overflow: 'hidden' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 10 },
  smallAction: { minHeight: 36 },
  inputError: { borderColor: colors.error },
  errorBox: { marginBottom: 10, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.errorBorder, backgroundColor: colors.errorFill },
  errorText: { color: colors.error, fontSize: 13 },
  submit: { marginTop: 4 },
  cancel: { marginTop: 10 },
  // Matches web: small button on the right, pushed to the bottom.
  logout: { marginTop: 'auto', alignSelf: 'flex-end' },
});
