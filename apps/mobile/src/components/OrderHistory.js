import React, { useState } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { historyLines } from '@shopwithme/shared';
import { usePreferences, useThemedStyles } from '../context/PreferencesContext';

// Closed by default; oldest event first. Same rows as web's OrderHistory.
export default function OrderHistory({ order }) {
  const { type, t } = usePreferences();
  const styles = useThemedStyles(createStyles);
  const [expanded, setExpanded] = useState(false);
  const lines = historyLines(order);
  if (!lines.length) return null;
  return (
    <View style={styles.box}>
      <Pressable onPress={() => setExpanded((open) => !open)} accessibilityRole="button" accessibilityState={{ expanded }} style={styles.header} hitSlop={8}>
        <Text style={styles.title}>{expanded ? '▾' : '▸'} {t('history.title')}</Text>
      </Pressable>
      {expanded && lines.map((line, index) => (
        <View key={index} style={styles.row}>
          <Text style={[type.body, styles.label]}>{t(line.key)}{line.titles.length > 0 && `: ${line.titles.join(', ')}`}</Text>
          <Text style={type.small}>{new Date(line.at).toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</Text>
        </View>
      ))}
    </View>
  );
}

const createStyles = (colors, type) => StyleSheet.create({
  box: { borderTopWidth: 1, borderTopColor: colors.inputBorder, paddingTop: 8, gap: 6 },
  header: { minHeight: 36, justifyContent: 'center' },
  title: { ...type.label, color: colors.ink },
  row: { gap: 2, paddingLeft: 14 },
  label: { flexShrink: 1 },
});
