import React, { useEffect, useState } from 'react';
import { Text, StyleSheet, Alert } from 'react-native';
import { api } from '../services/api';
import Screen from '../components/Screen';
import GlassCard from '../components/GlassCard';
import ProductImage from '../components/ProductImage';
import Button from '../components/Button';
import { colors, radii, type } from '../theme';

export default function ProductDetailScreen({ route }) {
  const { id } = route.params;
  const [product, setProduct] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    setLoading(true);
    setError('');
    api.getProduct(id)
      .then(({ data }) => setProduct(data.product))
      .catch((requestError) => setError(requestError?.response?.data?.error || 'Product is unavailable.'))
      .finally(() => setLoading(false));
  }, [id]);

  async function addToCart() {
    try {
      await api.addToCart({ productId: id, quantity: 1 });
      Alert.alert('Added to cart');
    } catch (err) {
      Alert.alert('Could not add to cart', err?.response?.data?.error || 'Please try again');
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
        <Button title="Add to Cart" icon="cart" onPress={addToCart} style={styles.button} />
      </GlassCard>
    </Screen>
  );
}

const styles = StyleSheet.create({
  image: { borderRadius: radii.card },
  panel: { marginTop: 16, marginBottom: 24, borderRadius: radii.panel },
  title: { fontSize: 22, marginTop: 4 },
  seller: { ...type.small, fontSize: 13, marginTop: 4 },
  price: { fontSize: 20, marginTop: 10 },
  description: { ...type.body, lineHeight: 21, marginTop: 12 },
  reviewNote: { ...type.small, marginTop: 16 },
  button: { marginTop: 20 },
  status: { ...type.body, textAlign: 'center', marginTop: 40 },
  error: { color: colors.error },
});
