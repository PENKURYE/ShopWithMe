import React, { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, Alert } from 'react-native';
import { api } from '../services/api';
import Screen from '../components/Screen';
import GlassCard from '../components/GlassCard';
import ProductImage from '../components/ProductImage';
import Button from '../components/Button';
import QuantityStepper from '../components/QuantityStepper';
import ProductReviews from '../components/ProductReviews';
import { maxQuantity, quantityError } from '../services/quantity';
import { radii } from '../theme';
import { usePreferences, useThemedStyles } from '../context/PreferencesContext';

export default function ProductDetailScreen({ route }) {
  const { type, t, locale, categoryLabel } = usePreferences();
  const styles = useThemedStyles(createStyles);
  const { id, review } = route.params;
  const scrollRef = useRef(null);
  const scrolled = useRef(false); // once: later layout changes (typing, Show more) must not pull the view back
  const [product, setProduct] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    setLoading(true);
    setError('');
    api.getProduct(id)
      .then(({ data }) => setProduct(data.product))
      .catch((requestError) => setError(requestError?.response?.data?.error || t('product.unavailable')))
      .finally(() => setLoading(false));
  }, [id]);

  async function addToCart() {
    const invalid = quantityError(quantity, product, locale);
    if (invalid) {
      Alert.alert(t('product.addFailed'), invalid);
      return;
    }
    setAdding(true);
    try {
      await api.addToCart({ productId: id, quantity });
      Alert.alert(t('product.addedTitle'), t('product.added', { count: quantity }));
    } catch (err) {
      Alert.alert(t('product.addFailed'), err?.response?.data?.error || t('auth.tryAgain'));
    } finally {
      setAdding(false);
    }
  }

  if (loading) return <Screen><Text style={styles.status}>{t('product.loading')}</Text></Screen>;
  if (error || !product) return <Screen><Text style={[styles.status, styles.error]}>{error || t('product.unavailable')}</Text></Screen>;

  return (
    <Screen scroll scrollRef={scrollRef}>
      <ProductImage uri={product.images?.[0]} height={260} style={styles.image} />
      <GlassCard style={styles.panel} padding={20}>
        {product.category?.name ? <Text style={type.category}>{categoryLabel(product.category.name)}</Text> : null}
        <Text style={[type.pageTitle, styles.title]}>{product.title}</Text>
        <Text style={styles.seller}>{t('product.soldBy', { name: product.seller?.sellerProfile?.storeName || product.seller?.fullName })}</Text>
        <Text style={[type.price, styles.price]}>${Number(product.price).toFixed(2)}</Text>
        <Text style={styles.description}>{product.description}</Text>
        {maxQuantity(product) < 1 ? (
          <Button title={t('product.outOfStockShort')} disabled style={styles.button} />
        ) : (
          <>
            <View style={styles.quantityRow}>
              <Text style={type.label}>{t('product.quantity')}</Text>
              <QuantityStepper value={quantity} onChange={setQuantity} max={maxQuantity(product)} disabled={adding} label={product.title} />
            </View>
            <Button title={t('product.addToCart')} icon="cart" onPress={addToCart} loading={adding} style={styles.button} />
          </>
        )}
      </GlassCard>
      {/* From Orders' Write a review: scroll down to the reviews once they are laid out. */}
      <ProductReviews product={product} onLayout={review ? (event) => {
        if (scrolled.current) return;
        scrolled.current = true;
        scrollRef.current?.scrollTo({ y: event.nativeEvent.layout.y, animated: true });
      } : undefined} />
    </Screen>
  );
}

const createStyles = (colors, type) => StyleSheet.create({
  image: { borderRadius: radii.card },
  panel: { marginTop: 16, marginBottom: 16, borderRadius: radii.panel },
  title: { fontSize: 22, marginTop: 4 },
  seller: { ...type.small, fontSize: 13, marginTop: 4 },
  price: { fontSize: 20, marginTop: 10 },
  description: { ...type.body, lineHeight: 21, marginTop: 12 },
  quantityRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 20 },
  button: { marginTop: 16 },
  status: { ...type.body, textAlign: 'center', marginTop: 40 },
  error: { color: colors.error },
});
