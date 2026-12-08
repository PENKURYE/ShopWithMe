import React from 'react';
import { View, Text } from 'react-native';
import { PAYMENT_METHODS } from '@shopwithme/shared';
import RadioOption from './RadioOption';
import { usePreferences } from '../context/PreferencesContext';

export default function PaymentMethod({ value, onChange, disabled }) {
  const { type, t } = usePreferences();
  return (
    <View style={{ gap: 8, marginBottom: 12 }} accessibilityRole="radiogroup">
      <Text style={type.label}>{t('pay.method')}</Text>
      {PAYMENT_METHODS.map((method) => (
        <RadioOption key={method} label={t(`pay.${method}`)} detail={t(`pay.${method}Hint`)} checked={value === method} onPress={() => onChange(method)} disabled={disabled} />
      ))}
    </View>
  );
}
