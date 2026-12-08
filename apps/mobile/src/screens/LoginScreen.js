import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Alert } from 'react-native';
import { useAuth } from '../context/AuthContext';
import Screen from '../components/Screen';
import GlassCard from '../components/GlassCard';
import TextField from '../components/TextField';
import Button from '../components/Button';
import Icon from '../components/Icon';
import Notice from '../components/Notice';
import { radii } from '../theme';
import { usePreferences, useThemedStyles } from '../context/PreferencesContext';

export default function LoginScreen({ navigation }) {
  const { colors, type, t } = usePreferences();
  const styles = useThemedStyles(createStyles);
  const { login, sessionEnded } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleLogin() {
    setSubmitting(true);
    try {
      await login(email, password);
    } catch (err) {
      Alert.alert(t('auth.loginFailed'), err?.response?.data?.error || t('auth.tryAgain'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Screen scroll safeTop keepBottomVisible contentContainerStyle={styles.center}>
      <GlassCard style={styles.card} padding={24}>
        <View style={styles.mark}>
          <Icon name="bag" size={39} color={colors.blue} />
        </View>
        <Text style={[type.pageTitle, styles.title]}>{t('auth.loginTitle')}</Text>
        <Text style={styles.subtitle}>{t('auth.loginSubtitleShort')}</Text>
        <Notice text={sessionEnded && t('auth.sessionEnded')} />
        <TextField
          label={t('auth.email')}
          icon="mail"
          placeholder="you@example.com"
          autoCapitalize="none"
          keyboardType="email-address"
          value={email}
          onChangeText={setEmail}
        />
        <TextField label={t('auth.password')} icon="lock" placeholder={t('auth.password')} secureTextEntry value={password} onChangeText={setPassword} />
        <TouchableOpacity onPress={() => navigation.navigate('ForgotPassword', { email })} accessibilityRole="link" style={styles.forgot}>
          <Text style={styles.linkStrong}>{t('auth.forgot')}</Text>
        </TouchableOpacity>
        <Button title={t('auth.loginTitle')} onPress={handleLogin} loading={submitting} style={styles.submit} />
        <TouchableOpacity onPress={() => navigation.navigate('Register')} accessibilityRole="link">
          <Text style={styles.link}>{t('auth.noAccount')} <Text style={styles.linkStrong}>{t('nav.signup')}</Text></Text>
        </TouchableOpacity>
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
  forgot: { alignSelf: 'flex-end', paddingVertical: 8 },
  submit: { marginTop: 4 },
  link: { textAlign: 'center', marginTop: 16, color: colors.muted, fontSize: 13 },
  linkStrong: { color: colors.blue, fontWeight: '700', fontSize: 13 },
});
