import { trackingHost } from '@shopwithme/shared';
import { usePreferences } from '../lib/PreferencesContext';

// Courier, tracking number and tracking link of one order item, when the seller gave any.
export default function OrderTracking({ item }) {
  const { t } = usePreferences();
  const text = [item.courier, item.trackingNumber].filter(Boolean).join(' · ');
  const host = trackingHost(item.trackingUrl);
  if (!text && !host) return null;
  return (
    <span className="order-tracking">
      {text}
      {host && (
        <a className="order-tracking-link" href={item.trackingUrl} target="_blank" rel="noopener noreferrer nofollow">
          {t('delivery.trackOn', { host })}
        </a>
      )}
    </span>
  );
}
