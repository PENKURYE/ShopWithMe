import React from 'react';
import { Pressable, Text, View, ActivityIndicator, StyleSheet } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Icon from './Icon';
import { radii } from '../theme';
import { usePreferences, useThemedStyles } from '../context/PreferencesContext';

export default function Button({ title, onPress, variant = 'primary', icon, disabled, loading, style, accessibilityLabel }) {
  const { colors, gradients } = usePreferences();
  const styles = useThemedStyles(createStyles);
  const inactive = Boolean(disabled || loading);
  const textColor = { quiet: colors.quietText, danger: colors.error }[variant] || colors.white;

  const content = (
    <View style={styles.inner}>
      {loading ? (
        <ActivityIndicator color={textColor} />
      ) : (
        <>
          {icon ? <Icon name={icon} size={16} color={textColor} /> : null}
          <Text style={[styles.text, { color: textColor }]}>{title}</Text>
        </>
      )}
    </View>
  );

  return (
    <Pressable
      onPress={inactive ? undefined : onPress}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || title}
      accessibilityState={{ disabled: inactive, busy: Boolean(loading) }}
      style={({ pressed }) => [styles.base, styles[variant], inactive && styles.inactive, pressed && !inactive && styles.pressed, style]}
    >
      {variant === 'primary' ? (
        <LinearGradient colors={gradients.primary} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.gradient}>
          {content}
        </LinearGradient>
      ) : (
        content
      )}
    </Pressable>
  );
}

const createStyles = (colors, type) => StyleSheet.create({
  base: { minHeight: 43, borderRadius: radii.pill, overflow: 'hidden', justifyContent: 'center' },
  gradient: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 18 },
  inner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, paddingVertical: 11 },
  text: { fontSize: 13, fontWeight: '700' },
  primary: {},
  quiet: { paddingHorizontal: 15, borderWidth: 1, borderColor: colors.quietBorder, backgroundColor: colors.quietFill },
  danger: { paddingHorizontal: 15, borderWidth: 1, borderColor: colors.errorBorder, backgroundColor: colors.errorFill },
  inactive: { opacity: 0.58 },
  pressed: { opacity: 0.85 },
});
