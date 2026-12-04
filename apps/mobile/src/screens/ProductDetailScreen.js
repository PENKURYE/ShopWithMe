import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, Alert } from 'react-native';
import { api } from '../services/api';
import Screen from '../components/Screen';
import GlassCard from '../components/GlassCard';
import ProductImage from '../components/ProductImage';
import Button from '../components/Button';
import QuantityStepper from '../components/QuantityStepper';
import { maxQuantity, quantityError } from '../services/quantity';
import { radii } from '../theme';
import { usePreferences, useThemedStyles } from '../context/PreferencesContext';

export default function ProductDetailScreen({ route }) {
  const { type } = usePreferences();
  const styles = useThemedStyles(createStyles);
  const { id } = route.params;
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
      .catch((requestError) => setError(requestError?.response?.data?.error || 'Product is unavailable.'))
      .finally(() => setLoading(false));
  }, [id]);

  async function addToCart() {
    const invalid = quantityError(quantity, product);
    if (invalid) {
      Alert.alert('Could not add to cart', invalid);
      return;
    }
    setAdding(true);
    try {
      await api.addToCart({ productId: id, quantity });
      Alert.alert('Added to cart', `${quantity} ${quantity === 1 ? 'item' : 'items'} added to cart.`);
    } catch (err) {
      Alert.alert('Could not add to cart', err?.response?.data?.error || 'Please try again');
    } finally {
      setAdding(false);
    }
  }

  if (loading) return <Screen><Text style={styles.status}>Loading product…</Text></Screen>;
  if (error || !product) return <Screen><Text style={[styles.status, styles.error]}>{error || 'Product is unavailable.'}</Text></Screen>;

  return (
    <Screen scroll>
      <ProductImage uri={product.images?.[0]} height={260} style={styles.image} />
      <GlassCard style={styles.panel} padding={20}>
        {product.category?.name ? <Text style={type.category}>{product.category.name}</Text> : null}
        <Text style={[type.pageTitle, styles.title]}>{product.title}</Text>
        <Text style={styles.seller}>Sold by {product.seller?.sellerProfile?.storeName || product.seller?.fullName}</Text>
        <Text style={[type.price, styles.price]}>${Number(product.price).toFixed(2)}</Text>
        <Text style={styles.description}>{product.description}</Text>
        <Text style={styles.reviewNote}>Product reviews are not available yet.</Text>
        {maxQuantity(product) < 1 ? (
          <Button title="Out of stock" disabled style={styles.button} />
        ) : (
          <>
            <View style={styles.quantityRow}>
              <Text style={type.label}>Quantity</Text>
              <QuantityStepper value={quantity} onChange={setQuantity} max={maxQuantity(product)} disabled={adding} label={product.title} />
            </View>
            <Button title="Add to Cart" icon="cart" onPress={addToCart} loading={adding} style={styles.button} />
          </>
        )}
      </GlassCard>
    </Screen>
  );
}

const createStyles = (colors, type) => StyleSheet.create({
  image: { borderRadius: radii.card },
  panel: { marginTop: 16, marginBottom: 24, borderRadius: radii.panel },
  title: { fontSize: 22, marginTop: 4 },
  seller: { ...type.small, fontSize: 13, marginTop: 4 },
  price: { fontSize: 20, marginTop: 10 },
  description: { ...type.body, lineHeight: 21, marginTop: 12 },
  reviewNote: { ...type.small, marginTop: 16 },
  quantityRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 20 },
  button: { marginTop: 16 },
  status: { ...type.body, textAlign: 'center', marginTop: 40 },
  error: { color: colors.error },
});
