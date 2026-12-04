import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import Icon from './Icon';
import { radii } from '../theme';
import { usePreferences, useThemedStyles } from '../context/PreferencesContext';

// Web .cart-quantity-control: − value +, as a pill.
export default function QuantityStepper({ value, onChange, min = 1, max = Infinity, disabled, label }) {
  const { colors, t } = usePreferences();
  const styles = useThemedStyles(createStyles);
  const canDecrease = !disabled && value > min;
  const canIncrease = !disabled && value < max;

  return (
    <View style={styles.pill} accessibilityLabel={label ? t('quantity.for', { label }) : t('quantity.label')}>
      <Pressable
        onPress={canDecrease ? () => onChange(value - 1) : undefined}
        disabled={!canDecrease}
        hitSlop={6}
        accessibilityRole="button"
        accessibilityLabel={label ? t('quantity.decreaseFor', { label }) : t('quantity.decrease')}
        style={[styles.step, !canDecrease && styles.off]}
      >
        <Icon name="minus" size={16} color={colors.ink} />
      </Pressable>
      <Text style={styles.value} accessibilityLiveRegion="polite">{value}</Text>
      <Pressable
        onPress={canIncrease ? () => onChange(value + 1) : undefined}
        disabled={!canIncrease}
        hitSlop={6}
        accessibilityRole="button"
        accessibilityLabel={label ? t('quantity.increaseFor', { label }) : t('quantity.increase')}
        style={[styles.step, !canIncrease && styles.off]}
      >
        <Icon name="plus" size={16} color={colors.ink} />
      </Pressable>
    </View>
  );
}

const createStyles = (colors, type) => StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.quietBorder,
    backgroundColor: colors.quietFill,
  },
  step: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  off: { opacity: 0.35 },
  value: { minWidth: 28, textAlign: 'center', fontSize: 14, fontWeight: '700', color: colors.ink },
});
