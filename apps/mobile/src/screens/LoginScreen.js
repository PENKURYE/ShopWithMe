import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Alert, KeyboardAvoidingView, Platform } from 'react-native';
import { useAuth } from '../context/AuthContext';
import Screen from '../components/Screen';
import GlassCard from '../components/GlassCard';
import TextField from '../components/TextField';
import Button from '../components/Button';
import Icon from '../components/Icon';
import { colors, radii, type } from '../theme';

export default function LoginScreen({ navigation }) {
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleLogin() {
    setSubmitting(true);
    try {
      await login(email, password);
    } catch (err) {
      Alert.alert('Login failed', err?.response?.data?.error || 'Please try again');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen scroll contentContainerStyle={styles.center}>
        <GlassCard style={styles.card} padding={24}>
          <View style={styles.mark}>
            <Icon name="bag" size={39} color={colors.blue} />
          </View>
          <Text style={[type.pageTitle, styles.title]}>Log in</Text>
          <Text style={styles.subtitle}>Welcome back to ShopWithMe</Text>
          <TextField
            label="Email"
            icon="mail"
            placeholder="you@example.com"
            autoCapitalize="none"
            keyboardType="email-address"
            value={email}
            onChangeText={setEmail}
          />
          <TextField label="Password" icon="lock" placeholder="Password" secureTextEntry value={password} onChangeText={setPassword} />
          <Button title="Log in" onPress={handleLogin} loading={submitting} style={styles.submit} />
          <TouchableOpacity onPress={() => navigation.navigate('Register')} accessibilityRole="link">
            <Text style={styles.link}>Don't have an account? <Text style={styles.linkStrong}>Sign up</Text></Text>
          </TouchableOpacity>
        </GlassCard>
      </Screen>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { flexGrow: 1, justifyContent: 'center' },
  card: { borderRadius: radii.panel },
  mark: { alignItems: 'center', marginBottom: 6 },
  title: { textAlign: 'center' },
  subtitle: { ...type.small, fontSize: 14, textAlign: 'center', marginTop: 8, marginBottom: 18 },
  submit: { marginTop: 4 },
  link: { textAlign: 'center', marginTop: 16, color: colors.muted, fontSize: 13 },
  linkStrong: { color: colors.blue, fontWeight: '700' },
});
