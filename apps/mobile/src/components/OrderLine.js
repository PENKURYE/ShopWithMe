import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { hasRefundRequest, itemRefund, trackingHost } from '@shopwithme/shared';
import Button from './Button';
import StatusPill from './StatusPill';
import { usePreferences, useThemedStyles } from '../context/PreferencesContext';

// One item of an order, for buyers and sellers. Pass onCancel only when the item can be cancelled, onReview only for
// buyers (shown once the item is delivered),
// and unpaid while the order waits for payment: its own status says so already.
export default function OrderLine({ item, onCancel, onReview, disabled, unpaid }) {
  const { type, t } = usePreferences();
  const styles = useThemedStyles(createStyles);
  const title = item.product?.title || t('orders.product');
  const refund = itemRefund(item);
  const tracking = [item.courier, item.trackingNumber].filter(Boolean).join(' · ');
  const host = trackingHost(item.trackingUrl);
  return (
    <View style={styles.line}>
      <View style={styles.row}>
        <Text style={[type.body, styles.title]}>{title} × {item.quantity}</Text>
        <Text style={styles.price}>${(Number(item.unitPrice) * item.quantity).toFixed(2)}</Text>
      </View>
      {!!tracking && <Text style={type.small} selectable>{tracking}</Text>}
      {!!host && (
        <Text style={styles.link} accessibilityRole="link" onPress={() => WebBrowser.openBrowserAsync(item.trackingUrl).catch(() => {})}>
          {t('delivery.trackOn', { host })}
        </Text>
      )}
      {refund && <Text style={type.small}>{t(refund.done ? 'pay.refunded' : 'pay.refundOnWay', { amount: refund.amount })}</Text>}
      {!refund && hasRefundRequest(item) && <Text style={type.small}>{t('delivery.refundRequested')}</Text>}
      {!unpaid && (
        <View style={styles.row}>
          <StatusPill status={item.status} />
          {onCancel && (
            <Button title={t('delivery.cancelItem')} accessibilityLabel={`${t('delivery.cancelItem')}: ${title}`} variant="danger" onPress={onCancel} disabled={disabled} style={styles.cancel} />
          )}
          {onReview && item.status === 'DELIVERED' && (
            <Button title={t('reviews.write')} accessibilityLabel={`${t('reviews.write')}: ${title}`} variant="quiet" onPress={onReview} style={styles.cancel} />
          )}
        </View>
      )}
    </View>
  );
}

const createStyles = (colors, type) => StyleSheet.create({
  line: { gap: 6, paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.inputBorder },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  title: { flex: 1 },
  price: { ...type.body, fontWeight: '700', color: colors.ink },
  cancel: { minHeight: 36 },
  link: { ...type.small, color: colors.blue, fontWeight: '700', paddingVertical: 4 },
});
