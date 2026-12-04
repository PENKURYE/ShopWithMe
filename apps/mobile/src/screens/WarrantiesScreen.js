import React, { useCallback, useState } from 'react';
import { View, Text, Pressable, StyleSheet, Alert } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { api } from '../services/api';
import { formatStatus } from '../services/orderSupport';
import Screen from '../components/Screen';
import GlassCard from '../components/GlassCard';
import Button from '../components/Button';
import TextField from '../components/TextField';
import StatusPill from '../components/StatusPill';
import ProductImage from '../components/ProductImage';
import Notice from '../components/Notice';
import PhotoPicker, { uploadPhotos } from '../components/PhotoPicker';
import { radii } from '../theme';
import { usePreferences, useThemedStyles } from '../context/PreferencesContext';

const closedClaimStatuses = ['RESOLVED', 'REJECTED', 'CANCELLED'];
const date = (value) => new Date(value).toLocaleDateString();

// Same parsing as web: images may arrive as an array or a JSON string.
function firstImage(value) {
  if (Array.isArray(value)) return value[0];
  try {
    const parsed = JSON.parse(value || '[]');
    return Array.isArray(parsed) ? parsed[0] : undefined;
  } catch {
    return undefined;
  }
}

export default function WarrantiesScreen({ navigation }) {
  const { type } = usePreferences();
  const styles = useThemedStyles(createStyles);
  const [warranties, setWarranties] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [termsOpen, setTermsOpen] = useState('');
  const [claimingId, setClaimingId] = useState('');
  const [problem, setProblem] = useState('');
  const [photos, setPhotos] = useState([]);
  const [saving, setSaving] = useState(false);

  useFocusEffect(useCallback(() => {
    api.myWarranties()
      .then(({ data }) => setWarranties(data.warranties))
      .catch((requestError) => setError(requestError?.response?.data?.error || 'Could not load warranties.'))
      .finally(() => setLoading(false));
  }, []));

  function startClaim(id) {
    setClaimingId(id);
    setProblem('');
    setPhotos([]);
  }

  async function submitClaim() {
    if (!problem.trim()) return setError('Describe the issue before submitting.');
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      const { data } = await api.submitWarrantyClaim(claimingId, { problem });
      setWarranties((current) => current.map((warranty) => (
        warranty.id === claimingId ? { ...warranty, claims: [data.claim, ...(warranty.claims || [])] } : warranty
      )));
      setClaimingId('');
      setSuccess('Your warranty claim was submitted.');
      const uploadError = await uploadPhotos(data.claim.supportTicketId, photos);
      if (uploadError) setError(`Claim submitted, but photo upload failed: ${uploadError}`);
      setPhotos([]);
    } catch (requestError) {
      setError(requestError?.response?.data?.error || 'Could not submit your claim.');
    } finally {
      setSaving(false);
    }
  }

  function cancelClaim(claimId) {
    Alert.alert('Cancel this warranty claim?', '', [
      { text: 'Keep it', style: 'cancel' },
      { text: 'Cancel claim', style: 'destructive', onPress: async () => {
        setError('');
        try {
          const { data } = await api.cancelWarrantyClaim(claimId);
          setWarranties((current) => current.map((warranty) => ({
            ...warranty,
            claims: (warranty.claims || []).map((claim) => claim.id === claimId ? data.claim : claim),
          })));
        } catch (requestError) {
          setError(requestError?.response?.data?.error || 'Could not cancel this claim.');
        }
      } },
    ]);
  }

  if (loading) return <Screen><Text style={styles.muted}>Loading your warranties…</Text></Screen>;

  return (
    <Screen scroll contentContainerStyle={styles.container}>
      <Notice text={error} />
      <Notice text={success} tone="success" />
      {warranties.length === 0 ? (
        <GlassCard style={[styles.section, styles.empty]} padding={24}>
          <Text style={styles.emptyTitle}>No warranties yet</Text>
          <Text style={styles.muted}>Eligible warranty coverage will appear here after purchase.</Text>
          <Button title="Explore Marketplace" variant="quiet" onPress={() => navigation.navigate('Marketplace')} style={styles.emptyButton} />
        </GlassCard>
      ) : warranties.map((warranty) => {
        const expired = new Date(warranty.expiresAt) < new Date();
        const activeClaim = warranty.claims?.find((claim) => !closedClaimStatuses.includes(claim.status));
        return (
          <GlassCard key={warranty.id} style={styles.section} padding={16}>
            <View style={styles.product}>
              <ProductImage uri={firstImage(warranty.product?.images)} height={56} style={styles.thumb} />
              <View style={styles.flex}>
                <Text style={type.category}>{warranty.type} warranty</Text>
                <Text style={type.cardTitle}>{warranty.product?.title}</Text>
                <Text style={type.small}>Order #{warranty.orderItem?.order?.id?.slice(0, 8).toUpperCase()}</Text>
              </View>
              <StatusPill status={expired ? 'Expired' : 'Active'} />
            </View>
            <View style={styles.dates}>
              <Text style={styles.dateText}>Purchased {date(warranty.orderItem?.order?.createdAt)}</Text>
              <Text style={styles.dateText}>Starts {date(warranty.startsAt)}</Text>
              <Text style={styles.dateText}>Expires {date(warranty.expiresAt)}</Text>
              <Text style={styles.dateText}>{warranty.durationValue} {String(warranty.durationUnit).toLowerCase()}</Text>
            </View>
            <Pressable onPress={() => setTermsOpen(termsOpen === warranty.id ? '' : warranty.id)} accessibilityRole="button" accessibilityState={{ expanded: termsOpen === warranty.id }}>
              <Text style={styles.link}>{termsOpen === warranty.id ? 'Hide warranty terms' : 'View warranty terms'}</Text>
            </Pressable>
            {termsOpen === warranty.id && (
              <View style={styles.terms}>
                <Text style={type.body}><Text style={styles.bold}>Coverage: </Text>{warranty.coverage}</Text>
                {!!warranty.exclusions && <Text style={type.body}><Text style={styles.bold}>Exclusions: </Text>{warranty.exclusions}</Text>}
              </View>
            )}
            {warranty.claims?.length > 0 && (
              <View style={styles.claims}>
                <Text style={type.label}>Claim history</Text>
                {warranty.claims.map((claim) => (
                  <View key={claim.id} style={styles.claimRow}>
                    <StatusPill status={formatStatus(claim.status)} />
                    <Text style={type.small}>{date(claim.createdAt)}</Text>
                    {!!claim.supportTicketId && <Button title="Open conversation" variant="quiet" style={styles.small} onPress={() => navigation.navigate('SupportTicket', { ticketId: claim.supportTicketId })} />}
                    {claim.status === 'SUBMITTED' && <Button title="Cancel" variant="danger" style={styles.small} onPress={() => cancelClaim(claim.id)} />}
                  </View>
                ))}
              </View>
            )}
            {activeClaim && <Text style={styles.note}>You have an active claim for this warranty.</Text>}
            {!expired && !activeClaim && (claimingId === warranty.id ? (
              <View style={styles.form}>
                <TextField label="Describe the issue" multiline maxLength={5000} value={problem} onChangeText={setProblem} />
                <PhotoPicker photos={photos} onChange={setPhotos} onError={setError} disabled={saving} />
                <View style={styles.actions}>
                  <Button title="Submit claim" onPress={submitClaim} loading={saving} />
                  <Button title="Cancel" variant="quiet" onPress={() => setClaimingId('')} disabled={saving} />
                </View>
              </View>
            ) : (
              <Button title="Submit a warranty claim" onPress={() => startClaim(warranty.id)} style={styles.claimButton} />
            ))}
          </GlassCard>
        );
      })}
    </Screen>
  );
}

const createStyles = (colors, type) => StyleSheet.create({
  flex: { flex: 1 },
  container: { paddingBottom: 32 },
  section: { marginBottom: 20 },
  empty: { alignItems: 'center', minHeight: 200, justifyContent: 'center' },
  emptyTitle: { ...type.cardTitle, fontSize: 18 },
  emptyButton: { marginTop: 18, alignSelf: 'center' },
  muted: { ...type.small, fontSize: 14, marginTop: 6, textAlign: 'center' },
  product: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  thumb: { width: 56, borderRadius: radii.input },
  dates: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12, marginBottom: 10 },
  dateText: { ...type.small, paddingHorizontal: 10, paddingVertical: 5, borderRadius: radii.pill, backgroundColor: colors.inputFill, overflow: 'hidden' },
  link: { color: colors.blue, fontWeight: '600', fontSize: 13, paddingVertical: 6 },
  terms: { gap: 6, marginBottom: 8 },
  bold: { fontWeight: '700' },
  claims: { gap: 8, marginTop: 8 },
  claimRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  small: { minHeight: 36 },
  note: { ...type.small, fontSize: 13, marginTop: 10 },
  form: { marginTop: 12 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  claimButton: { marginTop: 12 },
});
