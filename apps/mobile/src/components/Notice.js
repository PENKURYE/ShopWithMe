import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { usePreferences, useThemedStyles } from '../context/PreferencesContext';

// Error or success message box; renders nothing without text.
export default function Notice({ text, tone = 'error' }) {
  const { colors } = usePreferences();
  const styles = useThemedStyles(createStyles);
  if (!text) return null;
  const success = tone === 'success';
  return (
    <View style={[styles.box, success ? styles.success : styles.error]}>
      <Text style={{ color: success ? colors.success : colors.error, fontSize: 13 }} accessibilityRole={success ? undefined : 'alert'} accessibilityLiveRegion="polite">{text}</Text>
    </View>
  );
}

const createStyles = (colors, type) => StyleSheet.create({
  box: { marginBottom: 12, padding: 12, borderRadius: 12, borderWidth: 1 },
  error: { borderColor: colors.errorBorder, backgroundColor: colors.errorFill },
  success: { borderColor: colors.successBorder, backgroundColor: colors.successFill },
});
