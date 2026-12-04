import React, { useCallback, useState } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { api } from '../services/api';
import { notificationTarget } from '../services/orderSupport';
import Screen from '../components/Screen';
import GlassCard from '../components/GlassCard';
import Button from '../components/Button';
import Notice from '../components/Notice';
import { radii } from '../theme';
import { usePreferences, useThemedStyles } from '../context/PreferencesContext';

export default function NotificationsScreen({ navigation }) {
  const { type } = usePreferences();
  const styles = useThemedStyles(createStyles);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const { data } = await api.myNotifications();
    setNotifications(data.notifications);
    setUnreadCount(data.unreadCount);
  }, []);

  useFocusEffect(useCallback(() => {
    load()
      .catch((requestError) => setError(requestError?.response?.data?.error || 'Could not load notifications.'))
      .finally(() => setLoading(false));
  }, [load]));

  async function markAllRead() {
    setError('');
    try {
      await api.markAllNotificationsRead();
      await load();
    } catch (requestError) {
      setError(requestError?.response?.data?.error || 'Could not mark notifications as read.');
    }
  }

  async function open(notification) {
    if (!notification.readAt) {
      try {
        await api.markNotificationRead(notification.id);
        setNotifications((current) => current.map((item) => item.id === notification.id ? { ...item, readAt: new Date().toISOString() } : item));
        setUnreadCount((current) => Math.max(0, current - 1));
      } catch (requestError) {
        setError(requestError?.response?.data?.error || 'Could not mark this notification as read.');
      }
    }
    const target = notificationTarget(notification);
    if (target) navigation.navigate(target.screen, target.params);
  }

  if (loading) return <Screen><Text style={type.small}>Loading notifications…</Text></Screen>;

  return (
    <Screen scroll contentContainerStyle={styles.container}>
      <View style={styles.header}>
        <Text style={[type.small, styles.flex]}>{unreadCount} unread notification{unreadCount === 1 ? '' : 's'}</Text>
        {unreadCount > 0 && <Button title="Mark all read" variant="quiet" onPress={markAllRead} style={styles.small} />}
      </View>
      <Notice text={error} />
      {notifications.length === 0 ? (
        <GlassCard style={styles.empty} padding={24}>
          <Text style={styles.emptyTitle}>You're all caught up</Text>
          <Text style={styles.muted}>Warranty, refund and support updates will appear here.</Text>
        </GlassCard>
      ) : (
        <GlassCard padding={8}>
          {notifications.map((notification, index) => (
            <Pressable
              key={notification.id}
              onPress={() => open(notification)}
              accessibilityRole="button"
              accessibilityLabel={`${notification.readAt ? '' : 'Unread. '}${notification.title}. ${notification.body}`}
              style={({ pressed }) => [styles.item, index > 0 && styles.itemBorder, pressed && styles.pressed]}
            >
              <View style={[styles.dot, !notification.readAt && styles.dotUnread]} />
              <View style={styles.flex}>
                <Text style={[type.cardTitle, !notification.readAt && styles.unreadTitle]}>{notification.title}</Text>
                <Text style={[type.body, styles.body]}>{notification.body}</Text>
                <Text style={type.small}>{new Date(notification.createdAt).toLocaleString()}</Text>
              </View>
            </Pressable>
          ))}
        </GlassCard>
      )}
    </Screen>
  );
}

const createStyles = (colors, type) => StyleSheet.create({
  flex: { flex: 1 },
  container: { paddingBottom: 32 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12, minHeight: 36 },
  small: { minHeight: 36 },
  empty: { alignItems: 'center', minHeight: 200, justifyContent: 'center' },
  emptyTitle: { ...type.cardTitle, fontSize: 18 },
  muted: { ...type.small, fontSize: 14, marginTop: 6, textAlign: 'center' },
  item: { flexDirection: 'row', gap: 12, padding: 12 },
  itemBorder: { borderTopWidth: 1, borderTopColor: colors.inputBorder },
  pressed: { opacity: 0.6 },
  dot: { width: 9, height: 9, marginTop: 5, borderRadius: radii.pill },
  dotUnread: { backgroundColor: colors.blue },
  unreadTitle: { color: colors.blue },
  body: { marginVertical: 3, color: colors.quietText },
});
