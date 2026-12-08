import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { radii } from '../theme';
import { usePreferences, useThemedStyles } from '../context/PreferencesContext';

export default function RadioOption({ label, detail, checked, onPress, disabled }) {
  const { type } = usePreferences();
  const styles = useThemedStyles(createStyles);
  return (
    <TouchableOpacity
      style={[styles.option, checked && styles.selected]}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="radio"
      accessibilityLabel={[label, detail].filter(Boolean).join(', ')}
      accessibilityState={{ checked, disabled: Boolean(disabled) }}
    >
      <View style={styles.radio}>{checked && <View style={styles.dot} />}</View>
      <View style={styles.copy}>
        <Text style={styles.label}>{label}</Text>
        {!!detail && <Text style={type.body}>{detail}</Text>}
      </View>
    </TouchableOpacity>
  );
}

const createStyles = (colors, type) => StyleSheet.create({
  option: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.inputBorder,
    borderRadius: radii.input,
    backgroundColor: colors.inputFill,
  },
  selected: { borderColor: colors.blue, backgroundColor: colors.blueSoft },
  radio: { width: 20, height: 20, marginTop: 2, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: colors.blue, borderRadius: 10 },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.blue },
  copy: { flex: 1, gap: 3 },
  label: { fontWeight: '700', color: colors.label },
});
