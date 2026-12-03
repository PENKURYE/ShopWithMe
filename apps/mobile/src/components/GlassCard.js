import React from 'react';
import { View, StyleSheet } from 'react-native';
import { colors, radii, shadow } from '../theme';

export default function GlassCard({ children, style, padding = 16 }) {
  return <View style={[styles.card, { padding }, style]}>{children}</View>;
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderColor: colors.glassBorder,
    borderRadius: radii.card,
    backgroundColor: colors.glassFill,
    ...shadow,
  },
});
