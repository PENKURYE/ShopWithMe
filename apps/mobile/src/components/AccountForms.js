import React, { useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { passwordProblem } from '@shopwithme/shared';
import { useAuth } from '../context/AuthContext';
import TextField from './TextField';
import Button from './Button';
import Notice from './Notice';
import { usePreferences, useThemedStyles } from '../context/PreferencesContext';

const FORMS = {
  profile: {
    titleKey: 'profile.edit', savedKey: 'profile.saved', errorKey: 'profile.saveError',
    fields: [
      { name: 'fullName', labelKey: 'auth.fullName', input: { maxLength: 100, autoComplete: 'name' } },
      { name: 'phone', labelKey: 'profile.phone', input: { maxLength: 20, keyboardType: 'phone-pad', autoComplete: 'tel' } },
    ],
  },
  password: {
    titleKey: 'profile.changePassword', savedKey: 'profile.passwordSaved', errorKey: 'profile.passwordError', noteKey: 'profile.otherDevices',
    fields: [
      { name: 'currentPassword', labelKey: 'profile.currentPassword', input: { secureTextEntry: true, textContentType: 'password', autoComplete: 'current-password' } },
      { name: 'password', labelKey: 'auth.newPassword', hintKey: 'auth.passwordRule', input: { secureTextEntry: true, textContentType: 'newPassword', autoComplete: 'new-password' } },
    ],
  },
};

// The Edit profile and Change password buttons, and the form each one opens.
export default function AccountForms() {
  const { user, updateProfile, changePassword } = useAuth();
  const { t } = usePreferences();
  const styles = useThemedStyles(createStyles);
  const [open, setOpen] = useState(null); // 'profile' | 'password'
  const [values, setValues] = useState({});
  const [errors, setErrors] = useState({}); // by field name, or `form`
  const [savedKey, setSavedKey] = useState('');
  const [busy, setBusy] = useState(false);
  const form = FORMS[open];

  function openForm(name) {
    setOpen(name);
    setValues(name === 'profile' ? { fullName: user.fullName, phone: user.phone || '' } : { currentPassword: '', password: '' });
    setErrors({});
    setSavedKey('');
  }

  async function save() {
    const problem = open === 'password' && passwordProblem(values.password);
    if (problem) return setErrors({ password: t(problem) });
    setBusy(true);
    setErrors({});
    try {
      await (open === 'profile' ? updateProfile : changePassword)(values);
      setSavedKey(form.savedKey);
      setOpen(null);
    } catch (error) {
      const data = error?.response?.data;
      setErrors({ [data?.field || 'form']: data?.error || t(form.errorKey) });
    } finally {
      setBusy(false);
    }
  }

  if (!form) {
    return (
      <View>
        <Notice text={savedKey && t(savedKey)} tone="success" />
        <View style={styles.actions}>
          {Object.entries(FORMS).map(([name, { titleKey }]) => (
            <Button key={name} title={t(titleKey)} variant="quiet" onPress={() => openForm(name)} style={styles.action} />
          ))}
        </View>
      </View>
    );
  }

  return (
    <View>
      <Text style={styles.title} accessibilityRole="header">{t(form.titleKey)}</Text>
      {form.fields.map((field) => (
        <TextField
          key={field.name}
          label={t(field.labelKey)}
          hint={field.hintKey && t(field.hintKey)}
          error={errors[field.name]}
          value={values[field.name]}
          onChangeText={(value) => setValues((current) => ({ ...current, [field.name]: value }))}
          {...field.input}
        />
      ))}
      {form.noteKey ? <Text style={styles.note}>{t(form.noteKey)}</Text> : null}
      <Notice text={errors.form} />
      <View style={styles.actions}>
        <Button title={t('common.cancel')} variant="quiet" onPress={() => setOpen(null)} disabled={busy} style={styles.action} />
        <Button title={t('common.save')} onPress={save} loading={busy} style={styles.action} />
      </View>
    </View>
  );
}

const createStyles = (colors, type) => StyleSheet.create({
  title: { ...type.cardTitle, marginBottom: 12 },
  note: { ...type.small, marginBottom: 12 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  action: { flexGrow: 1 },
});
