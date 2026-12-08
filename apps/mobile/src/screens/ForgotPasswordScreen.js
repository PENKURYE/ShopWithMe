import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { passwordProblem } from '@shopwithme/shared';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import Screen from '../components/Screen';
import GlassCard from '../components/GlassCard';
import TextField from '../components/TextField';
import Button from '../components/Button';
import Icon from '../components/Icon';
import Notice from '../components/Notice';
import { radii } from '../theme';
import { usePreferences, useThemedStyles } from '../context/PreferencesContext';

export default function ForgotPasswordScreen({ route }) {
  const { colors, type, t } = usePreferences();
  const styles = useThemedStyles(createStyles);
  const { resetPassword } = useAuth();
  const [email, setEmail] = useState(route.params?.email || '');
  const [codeSent, setCodeSent] = useState(false);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState({}); // { email, code, password, form }
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0); // seconds until another code can be sent

  useEffect(() => {
    if (!wait) return undefined;
    const timer = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  async function run(action) {
    setBusy(true);
    setErrors({});
    try {
      await action();
    } catch (err) {
      const data = err?.response?.data;
      setErrors({ [data?.field || 'form']: data?.error || t('auth.resetFailed') });
    } finally {
      setBusy(false);
    }
  }

  function sendCode() {
    if (!email.trim()) return setErrors({ email: t('common.required', { label: t('auth.email') }) });
    return run(async () => {
      await api.forgotPassword(email);
      setCode('');
      setCodeSent(true);
      setWait(60);
    });
  }

  function save() {
    const problem = passwordProblem(password);
    if (problem) return setErrors({ password: t(problem) });
    // Logging in replaces this screen with the shop.
    return run(() => resetPassword({ email, code, password }));
  }

  function changeEmail() {
    setCodeSent(false);
    setCode('');
    setErrors({});
    setWait(0);
  }

  return (
    <Screen scroll contentContainerStyle={styles.center}>
      <GlassCard style={styles.card} padding={24}>
        <View style={styles.mark}>
          <Icon name="bag" size={39} color={colors.blue} />
        </View>
        <Text style={[type.pageTitle, styles.title]}>{t('auth.resetTitle')}</Text>
        <Text style={styles.subtitle} accessibilityLiveRegion="polite">{t(codeSent ? 'auth.codeSent' : 'auth.resetSubtitle')}</Text>
        <Notice text={errors.form} />
        {codeSent ? (
          <>
            <TextField
              key="code"
              label={t('auth.code')}
              icon="lock"
              keyboardType="number-pad"
              textContentType="oneTimeCode"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChangeText={setCode}
              error={errors.code}
              autoFocus
            />
            <TextField
              key="password"
              label={t('auth.newPassword')}
              icon="lock"
              secureTextEntry
              textContentType="newPassword"
              autoComplete="new-password"
              value={password}
              onChangeText={setPassword}
              hint={t('auth.passwordRule')}
              error={errors.password}
            />
            <Button title={t('auth.saveAndLogin')} onPress={save} loading={busy} style={styles.submit} />
            <Button title={wait ? t('auth.resendIn', { seconds: wait }) : t('auth.resend')} variant="quiet" onPress={sendCode} disabled={busy || wait > 0} style={styles.secondary} />
            <Button title={t('auth.otherEmail')} variant="quiet" onPress={changeEmail} disabled={busy} style={styles.secondary} />
          </>
        ) : (
          <>
            <TextField
              key="email"
              label={t('auth.email')}
              icon="mail"
              placeholder="you@example.com"
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
              value={email}
              onChangeText={setEmail}
              error={errors.email}
            />
            <Button title={t('auth.sendCode')} onPress={sendCode} loading={busy} style={styles.submit} />
          </>
        )}
      </GlassCard>
    </Screen>
  );
}

const createStyles = (colors, type) => StyleSheet.create({
  center: { flexGrow: 1, justifyContent: 'center' },
  card: { borderRadius: radii.panel },
  mark: { alignItems: 'center', marginBottom: 6 },
  title: { textAlign: 'center' },
  subtitle: { ...type.small, fontSize: 14, textAlign: 'center', marginTop: 8, marginBottom: 18 },
  submit: { marginTop: 4 },
  secondary: { marginTop: 10 },
});
