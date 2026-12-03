import React, { useState } from 'react';
import { View, Image, StyleSheet } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Icon from './Icon';
import { colors, gradients } from '../theme';

// Web .product-image: pale gradient area; image-icon placeholder when there's no image or it fails to load.
export default function ProductImage({ uri, height, style }) {
  const [failed, setFailed] = useState(false);
  const showImage = Boolean(uri) && !failed;

  return (
    <View style={[styles.area, { height }, style]}>
      <LinearGradient colors={gradients.imageArea} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      {showImage ? (
        <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="cover" onError={() => setFailed(true)} />
      ) : (
        <Icon name="image" size={42} color={colors.placeholderIcon} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  area: { width: '100%', overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
});
