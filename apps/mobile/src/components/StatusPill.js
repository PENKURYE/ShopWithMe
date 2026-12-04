import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { radii, statusTone } from '../theme';
import { usePreferences, useThemedStyles } from '../context/PreferencesContext';

export default function StatusPill({ status }) {
  const styles = useThemedStyles(createStyles);
  const { statusLabel } = usePreferences();
  const tone = statusTone(status);
  return (
    <View style={[styles.pill, { backgroundColor: tone.backgroundColor }]}>
      <Text style={[styles.text, { color: tone.color }]}>{statusLabel(status || 'UNKNOWN')}</Text>
    </View>
  );
}

const createStyles = (colors, type) => StyleSheet.create({
  pill: { alignSelf: 'flex-start', minHeight: 24, justifyContent: 'center', paddingHorizontal: 10, paddingVertical: 4, borderRadius: radii.pill },
  // Uppercase styles English labels; Khmer has no letter case, so it is unaffected.
  text: { fontSize: 10, fontWeight: '800', letterSpacing: 0.45, textTransform: 'uppercase' },
});
