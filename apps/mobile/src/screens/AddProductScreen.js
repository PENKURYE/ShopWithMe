import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Alert, Image } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { api } from '../services/api';
import Screen from '../components/Screen';
import GlassCard from '../components/GlassCard';
import Button from '../components/Button';
import Chips from '../components/Chips';
import Notice from '../components/Notice';
import TextField from '../components/TextField';
import Icon from '../components/Icon';
import { radii } from '../theme';
import { usePreferences, useThemedStyles } from '../context/PreferencesContext';

const acceptedImageTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const maxImageSize = 5 * 1024 * 1024;

export default function AddProductScreen({ navigation }) {
  const { colors, type, t, categoryLabel } = usePreferences();
  const styles = useThemedStyles(createStyles);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [stock, setStock] = useState('');
  const [categories, setCategories] = useState([]);
  const [categoriesError, setCategoriesError] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [images, setImages] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  async function loadCategories() {
    setCategoriesError('');
    try {
      const { data } = await api.listSellerCategories();
      setCategories(data.categories);
    } catch (requestError) {
      setCategoriesError(requestError?.response?.data?.error || t('sellerProducts.categoriesError'));
    }
  }
  useEffect(() => { loadCategories(); }, []);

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
        setError(t('productForm.badImages'));
      } else {
        setError('');
      }
      setImages((current) => [...current, ...valid.map((asset) => ({
        uri: asset.uri,
        name: asset.fileName || `product-${Date.now()}.${asset.mimeType.split('/')[1]}`,
        type: asset.mimeType,
      }))].slice(0, 10));
    } catch (requestError) {
      setError(requestError.message || t('sellerApp.imageLibraryError'));
    }
  }

  async function handleSubmit() {
    if (!title || !description || !price) {
      setError(t('sellerApp.requiredFields'));
      return;
    }
    if (!categoryId) {
      setError(t('productForm.categoryRequired'));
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
        categoryId,
      });
      Alert.alert(t('sellerApp.listed'));
      setTitle(''); setDescription(''); setPrice(''); setStock('');
      setImages([]);
      setCategoryId('');
      navigation.navigate('Dashboard');
    } catch (err) {
      setError(err?.response?.data?.error || err.message || t('sellerApp.createError'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Screen scroll contentContainerStyle={styles.container}>
      <GlassCard style={styles.panel} padding={18}>
        <Text style={styles.heading}>{t('sellerApp.listNew')}</Text>
        <TextField placeholder={t('sellerApp.productTitle')} accessibilityLabel={t('sellerApp.productTitle')} value={title} onChangeText={setTitle} />
        <TextField placeholder={t('common.description')} accessibilityLabel={t('common.description')} multiline value={description} onChangeText={setDescription} />
        <TextField placeholder={t('sellerApp.price')} accessibilityLabel={t('sellerApp.priceLabel')} keyboardType="decimal-pad" value={price} onChangeText={setPrice} />
        <TextField placeholder={t('productForm.stock')} accessibilityLabel={t('productForm.stock')} keyboardType="number-pad" value={stock} onChangeText={setStock} />
        {categoriesError ? (
          <>
            <Notice text={categoriesError} />
            <Button title={t('common.tryAgain')} variant="quiet" onPress={loadCategories} style={styles.retry} />
          </>
        ) : (
          <Chips
            label={t('productForm.category')}
            options={categories.map((category) => ({ value: category.id, label: categoryLabel(category.name) }))}
            value={categoryId}
            onChange={setCategoryId}
          />
        )}
        <Text style={styles.subheading}>Product images ({images.length}/10)</Text>
        {!!images.length && (
          <View style={styles.imageGrid}>
            {images.map((image, index) => (
              <View style={styles.imageTile} key={`${image.uri}-${index}`}>
                <Image source={{ uri: image.uri }} style={styles.image} />
                <TouchableOpacity style={styles.removeChip} hitSlop={10} onPress={() => setImages((current) => current.filter((_, itemIndex) => itemIndex !== index))} accessibilityRole="button" accessibilityLabel={t('sellerApp.removeImage')}>
                  <Icon name="trash" size={14} color={colors.error} />
                </TouchableOpacity>
              </View>
            ))}
          </View>
        )}
        {images.length < 10 && (
          <TouchableOpacity style={styles.dropArea} onPress={pickImages} accessibilityRole="button">
            <Icon name="image" size={30} color={colors.placeholderIcon} />
            <Text style={styles.dropText}>{t('productForm.addImages')}</Text>
            <Text style={type.small}>{t('sellerApp.formats')}</Text>
          </TouchableOpacity>
        )}
        {!!error && <View style={styles.errorBox}><Text style={styles.errorText} accessibilityRole="alert">{error}</Text></View>}
        <Button title={t('sellerApp.publish')} onPress={handleSubmit} loading={submitting} style={styles.submit} />
      </GlassCard>
    </Screen>
  );
}

const createStyles = (colors, type) => StyleSheet.create({
  container: { paddingBottom: 32 },
  panel: { borderRadius: radii.panel },
  heading: { ...type.cardTitle, fontSize: 20, marginBottom: 16 },
  subheading: { ...type.label, marginTop: 4, marginBottom: 10 },
  imageGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 12 },
  imageTile: { position: 'relative' },
  image: { width: 84, height: 84, borderRadius: 12, backgroundColor: colors.inputFill },
  removeChip: {
    position: 'absolute', top: -6, right: -6, width: 26, height: 26, borderRadius: 13,
    alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.errorBorder,
  },
  dropArea: {
    alignItems: 'center', gap: 6, paddingVertical: 20, marginBottom: 12,
    borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.inputBorder, borderRadius: radii.input, backgroundColor: colors.inputFill,
  },
  dropText: { color: colors.blue, fontWeight: '700', fontSize: 14 },
  errorBox: { marginBottom: 10, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.errorBorder, backgroundColor: colors.errorFill },
  errorText: { color: colors.error, fontSize: 13 },
  retry: { alignSelf: 'flex-start', marginBottom: 12 },
  submit: { marginTop: 4 },
});
