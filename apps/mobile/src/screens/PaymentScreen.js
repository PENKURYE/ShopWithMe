import React, { useCallback, useEffect, useState } from 'react';
import { Alert, AppState, Platform, Text, View, StyleSheet } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import * as WebBrowser from 'expo-web-browser';
import { minutesLeft, watchPayment } from '@shopwithme/shared';
import { api } from '../services/api';
import Screen from '../components/Screen';
import GlassCard from '../components/GlassCard';
import Button from '../components/Button';
import Notice from '../components/Notice';
import PaymentMethod from '../components/PaymentMethod';
import { usePreferences, useThemedStyles } from '../context/PreferencesContext';

const TEXT = { WAITING: 'waiting', DECLINED: 'declined', PAID: 'paid', CANCELLED: 'cancelled', PROBLEM: 'problem' };

// Same rules as apps/web/pages/payment.js. Checkout also passes payUrl, which opens at once.
// Only the server knows whether an order is paid; closing the browser proves nothing.
export default function PaymentScreen({ route, navigation }) {
  const { orderId, payUrl } = route.params;
  const { type, t } = usePreferences();
  const styles = useThemedStyles(createStyles);
  const [payment, setPayment] = useState(null); // { status, payBy }
  const [method, setMethod] = useState('KHQR');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [returns, setReturns] = useState(0); // each return to the app asks again at once
  const status = payment?.status;

  useFocusEffect(useCallback(() => watchPayment(api, orderId, setPayment), [orderId, returns]));

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') setReturns((count) => count + 1);
    });
    return () => subscription.remove();
  }, []);

  // Android can't close the browser; its last page says "You can return to the app".
  useEffect(() => {
    if (Platform.OS === 'ios' && ['PAID', 'CANCELLED', 'PROBLEM'].includes(status)) {
      WebBrowser.dismissBrowser()?.catch(() => {}); // it was not open
    }
  }, [status]);

  async function run(request) {
    setBusy(true);
    setError('');
    try {
      await request();
    } catch (requestError) {
      setError(requestError?.response?.data?.error || t('pay.error'));
    } finally {
      setBusy(false);
    }
  }

  // On iPhone this ends when the browser closes; on Android as soon as it opens.
  async function openPayment(url) {
    await WebBrowser.openBrowserAsync(url);
    setReturns((count) => count + 1);
  }

  useEffect(() => {
    if (payUrl) run(() => openPayment(payUrl));
  }, [payUrl]);

  const pay = () => run(async () => {
    const { data } = await api.payOrder(orderId, { method, client: 'mobile' });
    if (data.payUrl) await openPayment(data.payUrl);
    else setPayment((current) => ({ ...current, status: data.status }));
  });

  const cancel = () => run(async () => {
    const { data } = await api.cancelOrder(orderId);
    setPayment((current) => ({ ...current, status: data.status }));
  });

  function confirmCancel() {
    Alert.alert(t('pay.cancelOrder'), t('pay.cancelConfirm'), [
      { text: t('pay.keepOrder'), style: 'cancel' },
      { text: t('pay.cancelOrder'), style: 'destructive', onPress: cancel },
    ]);
  }

  const unpaid = status === 'WAITING' || status === 'DECLINED';
  const left = unpaid ? minutesLeft(payment) : 0;
  const title = !status ? 'pay.checking' : status === 'NOT_FOUND' ? 'pay.notFound' : `pay.${TEXT[status]}`;

  return (
    <Screen scroll>
      <GlassCard padding={16}>
        <View style={styles.content}>
          <Text style={type.small}>{t('pay.order', { id: orderId.slice(0, 8).toUpperCase() })}</Text>
          <View accessibilityLiveRegion="polite" style={styles.result}>
            <Text style={styles.title} accessibilityRole="header">{t(title)}</Text>
            {!!TEXT[status] && <Text style={type.body}>{t(`${title}Hint`)}</Text>}
          </View>
          {unpaid && <Text style={type.label}>{left ? t('pay.timeLeft', { count: left }) : t('pay.timeUp')}</Text>}
          {unpaid && left > 0 && (
            <>
              <PaymentMethod value={method} onChange={setMethod} disabled={busy} />
              <Button title={t(status === 'DECLINED' ? 'common.tryAgain' : 'pay.payNow')} onPress={pay} loading={busy} />
              <Button title={t('pay.cancelOrder')} variant="danger" onPress={confirmCancel} disabled={busy} />
            </>
          )}
          <Notice text={error} />
          {!!status && <Button title={t('pay.viewOrders')} variant={unpaid ? 'quiet' : 'primary'} onPress={() => navigation.popToTop()} />}
        </View>
      </GlassCard>
    </Screen>
  );
}

const createStyles = (colors, type) => StyleSheet.create({
  content: { gap: 12 },
  result: { gap: 6 },
  title: { ...type.cardTitle, fontSize: 20 },
});
