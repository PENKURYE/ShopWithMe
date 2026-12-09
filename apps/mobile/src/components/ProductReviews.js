import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet, Alert } from 'react-native';
import { REVIEW_MAX, reviewDraftError, starText } from '@shopwithme/shared';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { usePreferences, useThemedStyles } from '../context/PreferencesContext';
import GlassCard from './GlassCard';
import Button from './Button';
import TextField from './TextField';
import Notice from './Notice';

const STARS = [1, 2, 3, 4, 5];
const GOLD = '#e0a526';
const draftFrom = (review) => ({ rating: review?.rating || 0, comment: review?.comment || '' });

// Rating summary and reviews of one product, as on web. Buyers who received it write theirs here.
// The shop owner hides reviews on web. onLayout lets the screen scroll here when opened from Orders.
export default function ProductReviews({ product, onLayout }) {
  const { user } = useAuth();
  const { type, t } = usePreferences();
  const styles = useThemedStyles(createStyles);
  const [list, setList] = useState(null);
  const [listError, setListError] = useState('');
  const [mine, setMine] = useState(null);
  const [draft, setDraft] = useState(draftFrom(null));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [loadingMore, setLoadingMore] = useState(false);
  const errorText = (err, key) => err?.response?.data?.error || t(key);

  async function loadList(page = 1) {
    try {
      const { data } = await api.productReviews(product.id, page);
      setList((current) => (page > 1 && current ? { ...data, reviews: [...current.reviews, ...data.reviews] } : data));
      setListError('');
    } catch (err) {
      setListError(errorText(err, 'reviews.loadError'));
    }
  }

  async function loadMine() {
    if (!user) return setMine(null);
    try {
      const { data } = await api.myReview(product.id);
      setMine(data);
      setDraft(draftFrom(data.review));
    } catch {
      setMine(null);
    }
  }

  useEffect(() => { loadList(); loadMine(); }, [product.id, user?.id]);

  async function run(request) {
    setBusy(true);
    setError('');
    try {
      await request();
      await Promise.all([loadList(), loadMine()]);
    } catch (err) {
      setError(errorText(err, 'reviews.saveError'));
    } finally {
      setBusy(false);
    }
  }

  function confirmDelete() {
    Alert.alert(t('reviews.delete'), t('reviews.deleteConfirm', { title: product.title }), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('reviews.delete'), style: 'destructive', onPress: () => run(() => api.deleteReview(product.id)) },
    ]);
  }

  const summary = list?.summary;
  return (
    // onLayout only once the buyer's part has loaded, so the screen scrolls to the finished card, not a half-loaded one.
    <View onLayout={mine || !user ? onLayout : undefined}>
    <GlassCard style={styles.card} padding={20}>
      <Text style={type.cardTitle} accessibilityRole="header">{t('reviews.title')}</Text>
      <Notice text={listError} />
      {summary && (summary.count ? (
        <>
          <Text style={styles.summary}><Text style={styles.gold}>{starText(summary.average)}</Text> {t('reviews.summary', { average: summary.average, count: summary.count })}</Text>
          <Text style={type.small}>{[...STARS].reverse().map((stars) => t('reviews.starCount', { stars, count: summary.stars[stars] })).join(' · ')}</Text>
        </>
      ) : <Text style={type.small}>{t('reviews.none')}</Text>)}

      {mine && (mine.canReview || mine.review) && (
        <View style={styles.form}>
          <Text style={type.label}>{t(mine.review ? 'reviews.edit' : 'reviews.write')}</Text>
          {mine.review?.hidden && <Text style={styles.hidden}>{t('reviews.hiddenNote')}</Text>}
          <Text style={type.small}>{t('reviews.ratingLabel')}</Text>
          <View style={styles.picker}>
            {STARS.map((stars) => (
              <Pressable key={stars} onPress={() => setDraft((current) => ({ ...current, rating: stars }))} style={styles.star}
                accessibilityRole="button" accessibilityLabel={t('reviews.stars', { count: stars })} accessibilityState={{ selected: draft.rating === stars }}>
                <Text style={[styles.starText, draft.rating >= stars && styles.gold]}>★</Text>
              </Pressable>
            ))}
          </View>
          <TextField label={t('reviews.commentLabel')} value={draft.comment} multiline maxLength={REVIEW_MAX}
            hint={`${draft.comment.length}/${REVIEW_MAX}`} onChangeText={(comment) => setDraft((current) => ({ ...current, comment }))} />
          <Notice text={error} />
          <View style={styles.actions}>
            {mine.review && !mine.review.hidden && <Button title={t('reviews.delete')} variant="danger" onPress={confirmDelete} disabled={busy} />}
            <Button title={t('reviews.save')} onPress={() => run(() => api.saveReview(product.id, draft))} loading={busy} disabled={Boolean(reviewDraftError(draft))} />
          </View>
        </View>
      )}

      {list?.reviews.map((review) => (
        <View key={review.id} style={styles.review}>
          <Text style={styles.gold} accessibilityLabel={t('reviews.stars', { count: review.rating })}>{starText(review.rating)}</Text>
          <Text style={type.small}>
            {[review.name || t('reviews.buyer'), t('reviews.verified'), new Date(review.createdAt).toLocaleDateString(), review.edited && t('reviews.edited')].filter(Boolean).join(' · ')}
          </Text>
          {!!review.comment && <Text style={type.body} selectable>{review.comment}</Text>}
        </View>
      ))}
      {list && list.reviews.length < list.total && (
        <Button title={t('reviews.showMore')} variant="quiet" disabled={loadingMore}
          onPress={() => { setLoadingMore(true); loadList(list.page + 1).finally(() => setLoadingMore(false)); }} />
      )}
    </GlassCard>
    </View>
  );
}

const createStyles = (colors, type) => StyleSheet.create({
  card: { marginBottom: 24, gap: 10 },
  summary: { ...type.body, fontWeight: '700', color: colors.ink },
  gold: { color: GOLD },
  form: { gap: 8, paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.inputBorder },
  hidden: { ...type.small, color: colors.error, fontWeight: '700' },
  picker: { flexDirection: 'row', gap: 4 },
  star: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  starText: { fontSize: 28, color: colors.inputBorder },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, flexWrap: 'wrap' },
  review: { gap: 4, paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.inputBorder },
});
