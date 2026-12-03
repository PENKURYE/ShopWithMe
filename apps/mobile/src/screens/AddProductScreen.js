import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Alert, Image, KeyboardAvoidingView, Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { api } from '../services/api';
import Screen from '../components/Screen';
import GlassCard from '../components/GlassCard';
import Button from '../components/Button';
import TextField from '../components/TextField';
import Icon from '../components/Icon';
import { colors, radii, type } from '../theme';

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
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}>
      <Screen scroll contentContainerStyle={styles.container}>
        <GlassCard style={styles.panel} padding={18}>
          <Text style={styles.heading}>List a new product</Text>
          <TextField placeholder="Product title" accessibilityLabel="Product title" value={title} onChangeText={setTitle} />
          <TextField placeholder="Description" accessibilityLabel="Description" multiline value={description} onChangeText={setDescription} />
          <TextField placeholder="Price (USD)" accessibilityLabel="Price" keyboardType="decimal-pad" value={price} onChangeText={setPrice} />
          <TextField placeholder="Stock quantity" accessibilityLabel="Stock quantity" keyboardType="number-pad" value={stock} onChangeText={setStock} />
          <Text style={styles.subheading}>Product images ({images.length}/10)</Text>
          {!!images.length && (
            <View style={styles.imageGrid}>
              {images.map((image, index) => (
                <View style={styles.imageTile} key={`${image.uri}-${index}`}>
                  <Image source={{ uri: image.uri }} style={styles.image} />
                  <TouchableOpacity style={styles.removeChip} onPress={() => setImages((current) => current.filter((_, itemIndex) => itemIndex !== index))} accessibilityRole="button" accessibilityLabel="Remove image">
                    <Icon name="trash" size={14} color={colors.error} />
                  </TouchableOpacity>
                </View>
              ))}
            </View>
          )}
          {images.length < 10 && (
            <TouchableOpacity style={styles.dropArea} onPress={pickImages} accessibilityRole="button">
              <Icon name="image" size={30} color={colors.placeholderIcon} />
              <Text style={styles.dropText}>Add images</Text>
              <Text style={type.small}>JPG, PNG, WebP or GIF · up to 5 MB</Text>
            </TouchableOpacity>
          )}
          {!!error && <View style={styles.errorBox}><Text style={styles.errorText} accessibilityRole="alert">{error}</Text></View>}
          <Button title="Publish Product" onPress={handleSubmit} loading={submitting} style={styles.submit} />
        </GlassCard>
      </Screen>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  container: { paddingBottom: 32 },
  panel: { borderRadius: radii.panel },
  heading: { ...type.cardTitle, fontSize: 20, marginBottom: 16 },
  subheading: { ...type.label, marginTop: 4, marginBottom: 10 },
  imageGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 12 },
  imageTile: { position: 'relative' },
  image: { width: 84, height: 84, borderRadius: 12, backgroundColor: colors.inputFill },
  removeChip: {
    position: 'absolute', top: -6, right: -6, width: 26, height: 26, borderRadius: 13,
    alignItems: 'center', justifyContent: 'center', backgroundColor: colors.white, borderWidth: 1, borderColor: colors.errorBorder,
  },
  dropArea: {
    alignItems: 'center', gap: 6, paddingVertical: 20, marginBottom: 12,
    borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.inputBorder, borderRadius: radii.input, backgroundColor: colors.inputFill,
  },
  dropText: { color: colors.blue, fontWeight: '700', fontSize: 14 },
  errorBox: { marginBottom: 10, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.errorBorder, backgroundColor: colors.errorFill },
  errorText: { color: colors.error, fontSize: 13 },
  submit: { marginTop: 4 },
});
