import React, { useState } from 'react';
import { View, Text, StyleSheet, Alert, KeyboardAvoidingView, Platform } from 'react-native';
import { useAuth } from '../context/AuthContext';
import Screen from '../components/Screen';
import GlassCard from '../components/GlassCard';
import TextField from '../components/TextField';
import Button from '../components/Button';
import Icon from '../components/Icon';
import { colors, radii, type } from '../theme';

export default function RegisterScreen() {
  const { register } = useAuth();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleRegister() {
    setSubmitting(true);
    try {
      await register({ fullName, email, password });
    } catch (err) {
      Alert.alert('Registration failed', err?.response?.data?.error || 'Please try again');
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
          <Text style={[type.pageTitle, styles.title]}>Create account</Text>
          <Text style={styles.subtitle}>Buy and sell with one account</Text>
          <TextField label="Full name" icon="user" placeholder="Full name" value={fullName} onChangeText={setFullName} />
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
          <Button title="Create account" onPress={handleRegister} loading={submitting} style={styles.submit} />
          <Text style={styles.hint}>
            One account works for both buying and selling — you can turn on Seller mode anytime from your Profile.
          </Text>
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
  hint: { ...type.small, textAlign: 'center', marginTop: 16, lineHeight: 18 },
});
