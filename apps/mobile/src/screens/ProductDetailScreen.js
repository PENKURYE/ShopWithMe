import React, { useEffect, useState } from 'react';
import { View, Text, Image, TouchableOpacity, StyleSheet, ScrollView, Alert } from 'react-native';
import { api } from '../services/api';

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

  if (loading) return <View style={styles.container}><Text>Loading product…</Text></View>;
  if (error || !product) return <View style={styles.container}><Text>{error || 'Product is unavailable.'}</Text></View>;

  return (
    <ScrollView style={styles.container}>
      {product.images?.[0] ? (
        <Image source={{ uri: product.images[0] }} style={styles.image} />
      ) : (
        <View style={[styles.image, styles.placeholder]} />
      )}
      <Text style={styles.title}>{product.title}</Text>
      <Text style={styles.seller}>Sold by {product.seller?.sellerProfile?.storeName || product.seller?.fullName}</Text>
      <Text style={styles.price}>${Number(product.price).toFixed(2)}</Text>
      <Text style={styles.description}>{product.description}</Text>
      <Text style={styles.reviewNote}>Product reviews are not available yet.</Text>
      <TouchableOpacity style={styles.button} onPress={addToCart}>
        <Text style={styles.buttonText}>Add to Cart</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16 },
  image: { width: '100%', height: 240, borderRadius: 12, backgroundColor: '#f0f0f0' },
  placeholder: {},
  title: { fontSize: 20, fontWeight: '700', marginTop: 16 },
  seller: { color: '#888', marginTop: 4 },
  price: { fontSize: 18, fontWeight: '700', marginTop: 8 },
  description: { marginTop: 12, lineHeight: 20, color: '#333' },
  reviewNote: { marginTop: 20, color: '#777' },
  button: { backgroundColor: '#111', padding: 14, borderRadius: 8, alignItems: 'center', marginTop: 24, marginBottom: 32 },
  buttonText: { color: '#fff', fontWeight: '600' },
});
