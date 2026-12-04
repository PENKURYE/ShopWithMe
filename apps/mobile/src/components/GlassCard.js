import React from 'react';
import { View, StyleSheet } from 'react-native';
import { radii, shadow } from '../theme';
import { useThemedStyles } from '../context/PreferencesContext';

export default function GlassCard({ children, style, padding = 16 }) {
  const styles = useThemedStyles(createStyles);
  return <View style={[styles.card, { padding }, style]}>{children}</View>;
}

const createStyles = (colors, type) => StyleSheet.create({
  card: {
    borderWidth: 1,
    borderColor: colors.glassBorder,
    borderRadius: radii.card,
    backgroundColor: colors.glassFill,
    ...shadow,
  },
});
