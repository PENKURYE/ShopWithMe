import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import Button from './Button';
import { api } from '../services/api';
import { usePreferences, useThemedStyles } from '../context/PreferencesContext';

// Same limits as backend/src/middleware/supportUpload.js (PDF is web-only: no document picker on mobile).
const ACCEPTED = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_FILES = 5;
const MAX_SIZE = 5 * 1024 * 1024;

// Upload picked photos to a support ticket; resolves to an error message or ''.
export async function uploadPhotos(ticketId, photos) {
  if (!photos.length) return '';
  const formData = new FormData();
  photos.forEach((photo) => formData.append('files', photo));
  try {
    await api.uploadSupportAttachments(ticketId, formData);
    return '';
  } catch (error) {
    return error?.response?.data?.error || 'please try again in the conversation.';
  }
}

export default function PhotoPicker({ photos, onChange, onError, disabled }) {
  const { type } = usePreferences();
  const styles = useThemedStyles(createStyles);
  async function pick() {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsMultipleSelection: true,
        selectionLimit: Math.max(1, MAX_FILES - photos.length),
        quality: 0.8,
      });
      if (result.canceled) return;
      const selected = (result.assets || []).slice(0, MAX_FILES - photos.length);
      const valid = selected.filter((asset) => ACCEPTED.includes(asset.mimeType) && (asset.fileSize == null || asset.fileSize <= MAX_SIZE));
      onError(valid.length === selected.length ? '' : 'Photos must be JPG, PNG or WebP, up to 5 MB each.');
      onChange([...photos, ...valid.map((asset) => ({
        uri: asset.uri,
        name: asset.fileName || `photo-${Date.now()}.${asset.mimeType.split('/')[1]}`,
        type: asset.mimeType,
      }))]);
    } catch (error) {
      onError(error.message || 'Could not open your photo library.');
    }
  }

  return (
    <View style={styles.row}>
      <Button title={photos.length ? 'Add more photos' : 'Add photos'} icon="image" variant="quiet" onPress={pick} disabled={disabled || photos.length >= MAX_FILES} style={styles.button} />
      {photos.length > 0 && (
        <>
          <Text style={type.small}>{photos.length} photo(s)</Text>
          <Button title="Clear" variant="quiet" onPress={() => onChange([])} disabled={disabled} style={styles.button} />
        </>
      )}
    </View>
  );
}

const createStyles = (colors, type) => StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10, marginBottom: 12 },
  button: { minHeight: 36 },
});
