import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, Alert, Image, ScrollView } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { api } from '../services/api';

const acceptedImageTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const maxImageSize = 5 * 1024 * 1024;

export default function AddProductScreen({ navigation }) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [stock, setStock] = useState('');
  const [images, setImages] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  async function pickImages() {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsMultipleSelection: true,
        selectionLimit: Math.max(1, 10 - images.length),
        quality: 1,
      });
      if (result.canceled) return;
      const selected = (result.assets || []).slice(0, 10 - images.length);
      const valid = selected.filter((asset) => acceptedImageTypes.includes(asset.mimeType)
        && (asset.fileSize == null || asset.fileSize <= maxImageSize));
      if (valid.length !== selected.length) {
        setError('Images must be JPG, PNG, WebP or GIF files no larger than 5 MB each.');
      } else {
        setError('');
      }
      setImages((current) => [...current, ...valid.map((asset) => ({
        uri: asset.uri,
        name: asset.fileName || `product-${Date.now()}.${asset.mimeType.split('/')[1]}`,
        type: asset.mimeType,
      }))].slice(0, 10));
    } catch (requestError) {
      setError(requestError.message || 'Could not open your image library.');
    }
  }

  async function handleSubmit() {
    if (!title || !description || !price) {
      setError('Title, description and price are required.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      let imageUrls = [];
      if (images.length) {
        const formData = new FormData();
        images.forEach((image) => formData.append('images', image));
        const { data } = await api.uploadProductImages(formData);
        imageUrls = data.images;
      }
      await api.createProduct({
        title,
        description,
        price: Number(price),
        stock: Number(stock) || 0,
        images: imageUrls,
      });
      Alert.alert('Product listed!');
      setTitle(''); setDescription(''); setPrice(''); setStock('');
      setImages([]);
      navigation.navigate('Dashboard');
    } catch (err) {
      setError(err?.response?.data?.error || err.message || 'Could not create product. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.heading}>List a new product</Text>
      <TextInput style={styles.input} placeholder="Product title" value={title} onChangeText={setTitle} />
      <TextInput
        style={[styles.input, styles.textArea]}
        placeholder="Description"
        multiline
        value={description}
        onChangeText={setDescription}
      />
      <TextInput style={styles.input} placeholder="Price (USD)" keyboardType="decimal-pad" value={price} onChangeText={setPrice} />
      <TextInput style={styles.input} placeholder="Stock quantity" keyboardType="number-pad" value={stock} onChangeText={setStock} />
      <Text style={styles.heading}>Product images ({images.length}/10)</Text>
      <View style={styles.imageGrid}>
        {images.map((image, index) => (
          <View style={styles.imageTile} key={`${image.uri}-${index}`}>
            <Image source={{ uri: image.uri }} style={styles.image} />
            <TouchableOpacity onPress={() => setImages((current) => current.filter((_, itemIndex) => itemIndex !== index))} accessibilityRole="button">
              <Text style={styles.remove}>Remove</Text>
            </TouchableOpacity>
          </View>
        ))}
      </View>
      {images.length < 10 && <TouchableOpacity style={styles.secondaryButton} onPress={pickImages}><Text>Add images</Text></TouchableOpacity>}
      {!!error && <Text style={styles.error} accessibilityRole="alert">{error}</Text>}
      <TouchableOpacity style={styles.button} onPress={handleSubmit} disabled={submitting}>
        <Text style={styles.buttonText}>{submitting ? 'Publishing…' : 'Publish Product'}</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16 },
  heading: { fontSize: 18, fontWeight: '700', marginBottom: 16 },
  input: { borderWidth: 1, borderColor: '#ddd', borderRadius: 8, padding: 12, marginBottom: 12 },
  textArea: { height: 100, textAlignVertical: 'top' },
  button: { backgroundColor: '#111', padding: 14, borderRadius: 8, alignItems: 'center', marginTop: 8 },
  buttonText: { color: '#fff', fontWeight: '600' },
  imageGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 10 },
  imageTile: { alignItems: 'center' },
  image: { width: 84, height: 84, borderRadius: 8, backgroundColor: '#eee' },
  remove: { color: '#c33', marginTop: 4 },
  secondaryButton: { padding: 12, borderWidth: 1, borderColor: '#ddd', borderRadius: 8, alignItems: 'center', marginBottom: 12 },
  error: { color: '#b42318', marginBottom: 8 },
});
