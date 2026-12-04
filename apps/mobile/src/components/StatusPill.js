import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { radii, statusTone } from '../theme';
import { useThemedStyles } from '../context/PreferencesContext';

export default function StatusPill({ status }) {
  const styles = useThemedStyles(createStyles);
  const tone = statusTone(status);
  return (
    <View style={[styles.pill, { backgroundColor: tone.backgroundColor }]}>
      <Text style={[styles.text, { color: tone.color }]}>{String(status || 'UNKNOWN').toUpperCase()}</Text>
    </View>
  );
}

const createStyles = (colors, type) => StyleSheet.create({
  pill: { alignSelf: 'flex-start', minHeight: 24, justifyContent: 'center', paddingHorizontal: 10, paddingVertical: 4, borderRadius: radii.pill },
  text: { fontSize: 10, fontWeight: '800', letterSpacing: 0.45 },
});
