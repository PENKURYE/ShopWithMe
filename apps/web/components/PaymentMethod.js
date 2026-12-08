import { PAYMENT_METHODS } from '@shopwithme/shared';
import { usePreferences } from '../lib/PreferencesContext';

// KHQR or card. Must be inside a .checkout-form.
export default function PaymentMethod({ value, onChange }) {
  const { t } = usePreferences();
  return (
    <fieldset className="checkout-address-options">
      <legend>{t('pay.method')}</legend>
      {PAYMENT_METHODS.map((method) => (
        <label className="checkout-address-option" key={method}>
          <input type="radio" name="paymentMethod" value={method} checked={value === method} onChange={() => onChange(method)} />
          <span className="checkout-address-copy">
            <strong>{t(`pay.${method}`)}</strong>
            <span>{t(`pay.${method}Hint`)}</span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}
