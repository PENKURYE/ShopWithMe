import React, { useMemo, useState } from 'react';
import { View, Image, StyleSheet } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SvgXml } from 'react-native-svg';
import Icon from './Icon';
import { API_URL } from '../services/api';
import { resolveImageUri, svgXmlFromDataUri } from '../services/apiConfig';
import { usePreferences, useThemedStyles } from '../context/PreferencesContext';

// Web .product-image: pale gradient area; image-icon placeholder when there's no image or it fails to load.
export default function ProductImage({ uri, height, style }) {
  const { colors, gradients } = usePreferences();
  const styles = useThemedStyles(createStyles);
  const [failed, setFailed] = useState(false);
  const resolved = useMemo(() => resolveImageUri(uri, API_URL), [uri]);
  const svgXml = useMemo(() => svgXmlFromDataUri(resolved), [resolved]);

  let content = <Icon name="image" size={42} color={colors.placeholderIcon} />;
  if (svgXml && !failed) {
    content = (
      <SvgXml xml={svgXml} width="100%" height="100%" preserveAspectRatio="xMidYMid slice" style={StyleSheet.absoluteFill} onError={() => setFailed(true)} />
    );
  } else if (resolved && !failed) {
    content = <Image source={{ uri: resolved }} style={StyleSheet.absoluteFill} resizeMode="cover" onError={() => setFailed(true)} />;
  }

  return (
    <View style={[styles.area, { height }, style]}>
      <LinearGradient colors={gradients.imageArea} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      {content}
    </View>
  );
}

const createStyles = (colors, type) => StyleSheet.create({
  area: { width: '100%', overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
});
