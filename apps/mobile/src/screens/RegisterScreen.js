import React, { useState } from 'react';
import { View, Text, StyleSheet, Alert } from 'react-native';
import { passwordProblem } from '@shopwithme/shared';
import { useAuth } from '../context/AuthContext';
import Screen from '../components/Screen';
import GlassCard from '../components/GlassCard';
import TextField from '../components/TextField';
import Button from '../components/Button';
import Icon from '../components/Icon';
import { radii } from '../theme';
import { usePreferences, useThemedStyles } from '../context/PreferencesContext';

export default function RegisterScreen() {
  const { colors, type, t } = usePreferences();
  const styles = useThemedStyles(createStyles);
  const { register } = useAuth();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleRegister() {
    const problem = passwordProblem(password);
    setPasswordError(problem ? t(problem) : '');
    if (problem) return;
    setSubmitting(true);
    try {
      await register({ fullName, email, password });
    } catch (err) {
      const data = err?.response?.data;
      if (data?.field === 'password') setPasswordError(data.error);
      else Alert.alert(t('auth.registerFailed'), data?.error || t('auth.tryAgain'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Screen scroll keepBottomVisible contentContainerStyle={styles.center}>
      <GlassCard style={styles.card} padding={24}>
        <View style={styles.mark}>
          <Icon name="bag" size={39} color={colors.blue} />
        </View>
        <Text style={[type.pageTitle, styles.title]}>{t('auth.createAccount')}</Text>
        <Text style={styles.subtitle}>{t('auth.oneAccountShort')}</Text>
        <TextField label={t('auth.fullName')} icon="user" placeholder={t('auth.fullName')} value={fullName} onChangeText={setFullName} />
        <TextField
          label={t('auth.email')}
          icon="mail"
          placeholder="you@example.com"
          autoCapitalize="none"
          keyboardType="email-address"
          value={email}
          onChangeText={setEmail}
        />
        <TextField
          label={t('auth.password')}
          icon="lock"
          placeholder={t('auth.password')}
          secureTextEntry
          value={password}
          onChangeText={setPassword}
          hint={t('auth.passwordRule')}
          error={passwordError}
        />
        <Button title={t('auth.createAccount')} onPress={handleRegister} loading={submitting} style={styles.submit} />
        <Text style={styles.hint}>
          {t('auth.hint')}
        </Text>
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
  hint: { ...type.small, textAlign: 'center', marginTop: 16, lineHeight: 18 },
});
