import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { radii } from '../theme';
import { usePreferences, useThemedStyles } from '../context/PreferencesContext';

// Single-choice chips; options are { value, label }.
export default function Chips({ label, options, value, onChange }) {
  const { type } = usePreferences();
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.field}>
      {label ? <Text style={type.label}>{label}</Text> : null}
      <View style={styles.row} accessibilityRole="radiogroup" accessibilityLabel={label}>
        {options.map((option) => {
          const selected = option.value === value;
          return (
            <Pressable
              key={option.value}
              onPress={() => onChange(option.value)}
              accessibilityRole="radio"
              accessibilityState={{ selected, checked: selected }}
              style={[styles.chip, selected && styles.selected]}
            >
              <Text style={[styles.text, selected && styles.selectedText]}>{option.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const createStyles = (colors, type) => StyleSheet.create({
  field: { gap: 7, marginBottom: 12 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 36, justifyContent: 'center', paddingHorizontal: 13, borderRadius: radii.pill, borderWidth: 1, borderColor: colors.quietBorder, backgroundColor: colors.quietFill },
  selected: { borderColor: colors.blue, backgroundColor: colors.blueSoft },
  text: { fontSize: 13, fontWeight: '600', color: colors.quietText },
  selectedText: { color: colors.blue },
});
