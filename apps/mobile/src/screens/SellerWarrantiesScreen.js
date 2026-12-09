import React, { useCallback, useRef, useState } from 'react';
import { View, Text, Pressable, StyleSheet, RefreshControl } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { CLAIM_RESOLUTIONS, CLAIM_TRANSITIONS, canSaveClaim, claimPayload, nextStatuses } from '@shopwithme/shared';
import { api } from '../services/api';
import Screen from '../components/Screen';
import GlassCard from '../components/GlassCard';
import Button from '../components/Button';
import TextField from '../components/TextField';
import Chips from '../components/Chips';
import StatusPill from '../components/StatusPill';
import Notice from '../components/Notice';
import { usePreferences, useThemedStyles } from '../context/PreferencesContext';

const shortId = (id) => id.slice(0, 8).toUpperCase();
const claimDraft = (claim) => ({ status: claim.status, resolution: claim.resolution || '', resolutionDetails: claim.resolutionDetails || '' });

// Warranty claims for the seller; mirrors the claims half of apps/web/pages/seller/warranties.js.
export default function SellerWarrantiesScreen({ navigation }) {
  const { type, t, statusLabel } = usePreferences();
  const styles = useThemedStyles(createStyles);
  const [claims, setClaims] = useState([]);
  const [drafts, setDrafts] = useState({});
  const [openTerms, setOpenTerms] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [savingId, setSavingId] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const busy = useRef(false);

  const load = useCallback(async () => {
    try {
      const { data } = await api.sellerWarrantyClaims();
      setClaims(data.claims);
      setDrafts(Object.fromEntries(data.claims.map((claim) => [claim.id, claimDraft(claim)])));
    } catch (requestError) {
      setError(requestError?.response?.data?.error || t('sellerWarranties.loadError'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function refresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  function updateDraft(id, field, value) {
    setDrafts((current) => ({ ...current, [id]: { ...current[id], [field]: value } }));
  }

  async function saveClaim(claim) {
    if (busy.current) return;
    busy.current = true;
    setSavingId(claim.id);
    setError('');
    setSuccess('');
    try {
      await api.updateWarrantyClaim(claim.id, claimPayload(drafts[claim.id]));
      await load();
      setSuccess(t('sellerWarranties.claimUpdated'));
    } catch (requestError) {
      setError(requestError?.response?.data?.error || t('sellerWarranties.claimError'));
    } finally {
      busy.current = false;
      setSavingId('');
    }
  }

  if (loading) return <Screen><Text style={styles.muted}>{t('warranties.loading')}</Text></Screen>;

  const resolutionOptions = CLAIM_RESOLUTIONS.map((value) => ({ value, label: t(`claim.resolution.${value}`) }));

  return (
    <Screen scroll contentContainerStyle={styles.container} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}>
      <Notice text={error} />
      <Notice text={success} tone="success" />
      <Text style={styles.sectionTitle}>{t('sellerWarranties.claims')}</Text>
      <Text style={styles.hint}>{t('sellerWarranties.claimsHint')}</Text>
      {claims.length === 0 && <Text style={styles.hint}>{t('sellerWarranties.noClaims')} · {t('sellerWarranties.noClaimsHint')}</Text>}
      {claims.map((claim) => {
        const draft = drafts[claim.id] || claimDraft(claim);
        const next = nextStatuses(CLAIM_TRANSITIONS, claim.status);
        const saving = savingId === claim.id;
        const termsOpen = openTerms === claim.id;
        const { entitlement } = claim;
        return (
          <GlassCard key={claim.id} style={styles.card} padding={16}>
            <View style={styles.rowBetween}>
              <Text style={[type.category, styles.flex]}>{t('sellerWarranties.claimNumber', { id: shortId(claim.id) })}</Text>
              <StatusPill status={claim.status} />
            </View>
            <Text style={type.cardTitle}>{entitlement.product.title}</Text>
            <Text style={type.small}>{t('sellerWarranties.claimMeta', { buyer: claim.buyer.fullName, id: shortId(entitlement.orderItem.order.id) })}</Text>
            <Text style={[type.body, styles.problem]}>{claim.problem}</Text>

            <Pressable onPress={() => setOpenTerms(termsOpen ? '' : claim.id)} accessibilityRole="button" accessibilityState={{ expanded: termsOpen }}>
              <Text style={styles.toggle}>{termsOpen ? '▾' : '▸'} {t('sellerWarranties.termsAtPurchase')}</Text>
            </Pressable>
            {termsOpen && (
              <View style={styles.terms}>
                <Text style={type.small}><Text style={type.label}>{t('warranties.coverage')}</Text> {entitlement.coverage}</Text>
                {!!entitlement.exclusions && <Text style={type.small}><Text style={type.label}>{t('warranties.exclusions')}</Text> {entitlement.exclusions}</Text>}
              </View>
            )}

            {next.length > 0 && (
              <View style={styles.controls}>
                <Chips label={t('seller.col.statusFilter')} options={[claim.status, ...next].map((status) => ({ value: status, label: statusLabel(status) }))} value={draft.status} onChange={(value) => updateDraft(claim.id, 'status', value)} />
                <Chips label={t('sellerWarranties.resolution')} options={resolutionOptions} value={draft.resolution} onChange={(value) => updateDraft(claim.id, 'resolution', value)} />
                <TextField label={t('sellerWarranties.resolutionDetails')} multiline maxLength={3000} value={draft.resolutionDetails} onChangeText={(value) => updateDraft(claim.id, 'resolutionDetails', value)} />
                {/* The server refuses a "change" to the same status, so a new status must be picked. */}
                <Button title={t('sellerWarranties.updateClaim')} onPress={() => saveClaim(claim)} loading={saving} disabled={saving || draft.status === claim.status || !canSaveClaim(draft)} />
              </View>
            )}
            {!!claim.supportTicketId && (
              <Button title={t('support.openConversation')} variant="quiet" onPress={() => navigation.navigate('SellerSupportTicket', { ticketId: claim.supportTicketId })} disabled={saving} style={styles.conversation} />
            )}
          </GlassCard>
        );
      })}
    </Screen>
  );
}

const createStyles = (colors, type) => StyleSheet.create({
  flex: { flex: 1 },
  container: { paddingBottom: 32 },
  muted: { ...type.small, fontSize: 14 },
  sectionTitle: { ...type.cardTitle, fontSize: 18, marginBottom: 4 },
  hint: { ...type.small, fontSize: 13, marginBottom: 12 },
  card: { marginBottom: 16, gap: 3 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  problem: { marginVertical: 6 },
  toggle: { ...type.small, color: colors.blue, paddingVertical: 6 },
  terms: { gap: 4, marginBottom: 6 },
  controls: { marginTop: 10 },
  conversation: { alignSelf: 'flex-start', marginTop: 10 },
});
