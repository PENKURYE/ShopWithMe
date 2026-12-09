import React, { useCallback, useState } from 'react';
import {
  View, Text, StyleSheet, Alert, Pressable,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import AccountForms from '../components/AccountForms';
import Screen from '../components/Screen';
import GlassCard from '../components/GlassCard';
import Button from '../components/Button';
import TextField from '../components/TextField';
import Chips from '../components/Chips';
import { radii } from '../theme';
import { LOCALES } from '@shopwithme/shared';
import { usePreferences, useThemedStyles } from '../context/PreferencesContext';

const emptyAddress = { label: 'Home', line1: '', line2: '', city: '', state: '', country: '', zip: '', phone: '' };
const addressFields = [
  { name: 'label', labelKey: 'address.labelHint', max: 160 },
  { name: 'phone', labelKey: 'address.phone', max: 20, required: true, keyboardType: 'phone-pad' },
  { name: 'line1', labelKey: 'address.line1', max: 160, required: true },
  { name: 'line2', labelKey: 'address.line2Placeholder', max: 160 },
  { name: 'city', labelKey: 'address.city', max: 160, required: true },
  { name: 'state', labelKey: 'address.statePlaceholder', max: 160 },
  { name: 'country', labelKey: 'address.country', max: 160, required: true },
  { name: 'zip', labelKey: 'address.zip', max: 160, required: true },
];
// Same limits as backend/src/utils/storeValidation.js; phone format is checked by the server only.
const storeSections = [
  { titleKey: 'store.details', fields: [
    { name: 'storeName', labelKey: 'store.name', max: 120, required: true },
    { name: 'description', labelKey: 'store.descriptionOptional', max: 3000, multiline: true },
  ] },
  { titleKey: 'store.contact', fields: [
    { name: 'contactEmail', labelKey: 'store.contactEmail', max: 254, keyboardType: 'email-address' },
    { name: 'contactPhone', labelKey: 'store.contactPhoneOptional', max: 50, keyboardType: 'phone-pad' },
  ] },
  { titleKey: 'store.address', fields: [
    { name: 'addressLine1', labelKey: 'store.addressLine1', max: 200, required: true },
    { name: 'addressLine2', labelKey: 'store.addressLine2Optional', max: 200 },
    { name: 'city', labelKey: 'address.city', max: 100, required: true },
    { name: 'state', labelKey: 'address.statePlaceholder', max: 100 },
    { name: 'country', labelKey: 'address.country', max: 100, required: true },
    { name: 'postalCode', labelKey: 'address.zipOptional', max: 30 },
  ] },
];

function Field({ field, value, error, onChange }) {
  const styles = useThemedStyles(createStyles);
  const { t } = usePreferences();
  const label = t(field.labelKey);
  return (
    <TextField
      inputStyle={!!error && styles.inputError}
      error={error}
      placeholder={field.required ? `${label} *` : label}
      accessibilityLabel={label}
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
function firstMissing(fields, values, t) {
  const missing = fields.find((field) => field.required && !String(values[field.name] || '').trim());
  return missing ? { [missing.name]: t('common.required', { label: t(missing.labelKey) }) } : null;
}

function AddressBook() {
  const styles = useThemedStyles(createStyles);
  const { t } = usePreferences();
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
      setListError(error?.response?.data?.error || t('profile.addressesLoadError'));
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
    const missing = firstMissing(addressFields, values, t);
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
      else Alert.alert(t('profile.addressSaveErrorTitle'), data?.error || t('auth.tryAgain'));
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
      Alert.alert(fallback, error?.response?.data?.error || t('auth.tryAgain'));
    } finally {
      setBusy(false);
    }
  }

  function remove(address) {
    Alert.alert(t('profile.removeAddressTitle'), t('profile.removeAddressBody', { label: address.label, line1: address.line1 }), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('cart.remove'), style: 'destructive', onPress: () => run(() => api.archiveAddress(address.id), t('profile.addressRemoveErrorTitle')) },
    ]);
  }

  return (
    <>
      {/* Saved addresses */}
      <GlassCard style={styles.section} padding={16}>
        <Text style={styles.sectionTitle}>{t('profile.addresses')}</Text>
        <Text style={styles.sectionHint}>{t('profile.addressesHint')}</Text>
        {!!listError && <View style={styles.errorBox}><Text style={styles.errorText} accessibilityRole="alert">{listError}</Text></View>}
        {loading ? <Text style={styles.muted}>{t('profile.loadingAddresses')}</Text> : !addresses.length && (
          <Text style={styles.muted}>{t('profile.noAddresses')}</Text>
        )}
        {addresses.map((address) => (
          <View key={address.id} style={[styles.addressCard, editingId === address.id && styles.addressCardEditing]}>
            <View style={styles.cardTitleRow}>
              <Text style={styles.cardTitle}>{address.label}</Text>
              {address.isDefault && <Text style={styles.badge}>{t('profile.default')}</Text>}
            </View>
            <Text style={styles.addressLine}>{[address.line1, address.line2, address.city, address.state, address.zip, address.country].filter(Boolean).join(', ')}</Text>
            {!!address.phone && <Text style={styles.addressLine}>{address.phone}</Text>}
            <View style={styles.actions}>
              <Button title={t('common.edit')} variant="quiet" onPress={() => openForm(address)} disabled={busy} style={styles.smallAction} />
              {!address.isDefault && (
                <Button title={t('profile.setDefault')} variant="quiet" onPress={() => run(() => api.setDefaultAddress(address.id), t('profile.addressDefaultErrorTitle'))} disabled={busy} style={styles.smallAction} />
              )}
              <Button title={t('cart.remove')} icon="trash" variant="danger" onPress={() => remove(address)} disabled={busy} style={styles.smallAction} />
            </View>
          </View>
        ))}
        {editingId === null && !loading && (
          <Button title={t('profile.addAddress')} icon="plus" onPress={() => openForm(null)} disabled={busy} style={styles.addButton} />
        )}
      </GlassCard>

      {/* Add / edit address, in its own section below */}
      {editingId !== null && (
        <GlassCard style={styles.section} padding={16}>
          <Text style={styles.sectionTitle}>{t(editingId === 'new' ? 'profile.addAnAddress' : 'profile.editAddress')}</Text>
          {addressFields.map((field) => (
            <Field key={field.name} field={field} value={values[field.name]} error={fieldErrors[field.name]}
              onChange={(value) => setValues((current) => ({ ...current, [field.name]: value }))} />
          ))}
          <View style={styles.actions}>
            <Button title={t('common.cancel')} variant="quiet" onPress={() => setEditingId(null)} disabled={busy} style={styles.smallAction} />
            <Button title={t('profile.saveAddress')} onPress={save} loading={busy} style={styles.smallAction} />
          </View>
        </GlassCard>
      )}
    </>
  );
}

function StoreSetupForm({ user, onCreated, onCancel }) {
  const styles = useThemedStyles(createStyles);
  const { t } = usePreferences();
  const allFields = storeSections.flatMap((section) => section.fields);
  const [values, setValues] = useState(() => Object.fromEntries(allFields.map((field) => [field.name, field.name === 'contactEmail' ? user?.email || '' : ''])));
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  async function submit() {
    const missing = firstMissing(allFields, values, t);
    if (missing) return setFieldErrors(missing);
    setSubmitting(true);
    setFieldErrors({});
    try {
      const { data } = await api.becomeSeller(values);
      await onCreated(data.token);
    } catch (error) {
      const data = error?.response?.data;
      if (data?.field) setFieldErrors({ [data.field]: data.error });
      else Alert.alert(t('store.createErrorTitle'), data?.error || t('auth.tryAgain'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <GlassCard style={styles.section} padding={18}>
      <Text style={styles.sectionTitle}>{t('store.startSelling')}</Text>
      {storeSections.map((section) => (
        <View key={section.titleKey}>
          <Text style={styles.groupTitle}>{t(section.titleKey)}</Text>
          {section.fields.map((field) => (
            <Field key={field.name} field={field} value={values[field.name]} error={fieldErrors[field.name]}
              onChange={(value) => setValues((current) => ({ ...current, [field.name]: value }))} />
          ))}
        </View>
      ))}
      <Button title={t('profile.becomeSeller')} onPress={submit} loading={submitting} style={styles.submit} />
      <Button title={t('common.cancel')} variant="quiet" onPress={onCancel} disabled={submitting} style={styles.cancel} />
    </GlassCard>
  );
}

const supportPages = [
  { screen: 'Refunds', titleKey: 'nav.refunds', hintKey: 'profile.refundsHint' },
  { screen: 'Warranties', titleKey: 'nav.warranties', hintKey: 'profile.warrantiesHint' },
  { screen: 'Support', titleKey: 'nav.support', hintKey: 'profile.supportHint' },
];

const sellerCarePages = [
  { screen: 'SellerSupport', titleKey: 'seller.nav.support', hintKey: 'profile.sellerSupportHint' },
  { screen: 'SellerRefunds', titleKey: 'seller.nav.refunds', hintKey: 'profile.sellerRefundsHint' },
  { screen: 'SellerWarranties', titleKey: 'seller.nav.warranties', hintKey: 'profile.sellerWarrantiesHint' },
];

function OrderSupport({ navigation, pages = supportPages, titleKey = 'profile.orderSupport' }) {
  const { type, t } = usePreferences();
  const styles = useThemedStyles(createStyles);
  return (
    <GlassCard style={styles.section} padding={16}>
      <Text style={styles.sectionTitle}>{t(titleKey)}</Text>
      {pages.map((page, index) => (
        <Pressable
          key={page.screen}
          onPress={() => navigation.navigate(page.screen)}
          accessibilityRole="button"
          accessibilityLabel={t(page.titleKey)}
          accessibilityHint={t(page.hintKey)}
          style={({ pressed }) => [styles.supportRow, index > 0 && styles.supportRowBorder, pressed && styles.pressed]}
        >
          <View style={styles.flex}>
            <Text style={type.cardTitle}>{t(page.titleKey)}</Text>
            <Text style={type.small}>{t(page.hintKey)}</Text>
          </View>
          <Text style={styles.chevron} aria-hidden>›</Text>
        </Pressable>
      ))}
    </GlassCard>
  );
}

function Preferences() {
  const { type, themeMode, setThemeMode, locale, setLocale, t } = usePreferences();
  const styles = useThemedStyles(createStyles);
  const appearanceOptions = [
    { value: 'system', label: t('profile.appearance.device') },
    { value: 'light', label: t('profile.appearance.light') },
    { value: 'dark', label: t('profile.appearance.dark') },
  ];
  // Language names stay in their own script so people can always find theirs.
  const languageOptions = LOCALES.map(({ code, label }) => ({ value: code, label }));
  return (
    <GlassCard style={styles.section} padding={16}>
      <Text style={styles.sectionTitle}>{t('profile.preferences')}</Text>
      <Text style={[type.small, styles.preferencesHint]}>{t('profile.preferences.hintPhone')}</Text>
      <Chips label={t('profile.appearance')} options={appearanceOptions} value={themeMode} onChange={setThemeMode} />
      <Chips label={t('profile.language')} options={languageOptions} value={locale} onChange={setLocale} />
    </GlassCard>
  );
}

export default function ProfileScreen({ navigation }) {
  const styles = useThemedStyles(createStyles);
  const { t } = usePreferences();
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
            {!!user?.phone && <Text style={styles.email}>{user.phone}</Text>}
          </View>
        </View>
        {user?.isSeller ? (
          <Button title={t(mode === 'seller' ? 'nav.switchToBuyer' : 'nav.sellerCenter')} icon="switch" variant="quiet" onPress={() => setMode(mode === 'seller' ? 'buyer' : 'seller')} style={styles.accountAction} />
        ) : !showStoreSetup && (
          <Button title={t('profile.becomeSeller')} onPress={() => setShowStoreSetup(true)} style={styles.accountAction} />
        )}
        <AccountForms />
      </GlassCard>

      {!user?.isSeller && showStoreSetup && (
        <StoreSetupForm user={user} onCreated={refreshAfterBecomingSeller} onCancel={() => setShowStoreSetup(false)} />
      )}
      {/* Both modes use ProfileStack; seller mode shows the seller screens instead. Mirrors RootNavigator's SellerTabs check. */}
      {mode === 'seller' && user?.isSeller
        ? <OrderSupport navigation={navigation} pages={sellerCarePages} titleKey="profile.customerCare" />
        : <OrderSupport navigation={navigation} />}
      <AddressBook />
      <Preferences />

      <Button title={t('profile.logout')} icon="logout" variant="danger" style={styles.logout} onPress={() => Alert.alert(t('profile.logout'), t('profile.logoutConfirm'), [
        { text: t('common.cancel'), style: 'cancel' },
        { text: t('profile.logout'), style: 'destructive', onPress: logout },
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
