import React from 'react';
import { View, Text, TextInput, StyleSheet } from 'react-native';
import Icon from './Icon';
import { radii } from '../theme';
import { usePreferences, useThemedStyles } from '../context/PreferencesContext';

export default function TextField({ label, icon, hint, error, style, inputStyle, ...textInputProps }) {
  const { colors, type } = usePreferences();
  const styles = useThemedStyles(createStyles);
  return (
    <View style={[styles.field, style]}>
      {label ? <Text style={type.label}>{label}</Text> : null}
      <View style={styles.wrap}>
        {icon ? (
          <View style={styles.icon} pointerEvents="none">
            <Icon name={icon} size={18} color={colors.iconMuted} />
          </View>
        ) : null}
        <TextInput
          placeholderTextColor={colors.iconMuted}
          accessibilityLabel={label}
          accessibilityHint={hint}
          {...textInputProps}
          style={[styles.input, icon && styles.withIcon, textInputProps.multiline && styles.multiline, inputStyle]}
        />
      </View>
      {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : hint ? <Text style={type.small}>{hint}</Text> : null}
    </View>
  );
}

const createStyles = (colors, type) => StyleSheet.create({
  field: { gap: 7, marginBottom: 12 },
  wrap: { justifyContent: 'center' },
  icon: { position: 'absolute', left: 15, zIndex: 1 },
  input: {
    minHeight: 46,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: colors.inputBorder,
    borderRadius: radii.input,
    backgroundColor: colors.inputFill,
    color: colors.ink,
    fontSize: 14,
  },
  withIcon: { paddingLeft: 44 },
  multiline: { minHeight: 96, paddingTop: 12, textAlignVertical: 'top' },
  error: { color: colors.error, fontSize: 13 },
});
