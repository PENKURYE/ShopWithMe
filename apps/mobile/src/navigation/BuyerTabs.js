import React, { useCallback, useEffect, useState } from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import MarketplaceStack from './MarketplaceStack';
import ProfileStack from './ProfileStack';
import CartScreen from '../screens/CartScreen';
import OrdersScreen from '../screens/OrdersScreen';
import NotificationsScreen from '../screens/NotificationsScreen';
import { api } from '../services/api';
import { useTabOptions } from './navStyles';
import { usePreferences } from '../context/PreferencesContext';

const Tab = createBottomTabNavigator();
const TAB_ICONS = { Marketplace: 'marketplace', Cart: 'cart', Orders: 'orders', Notifications: 'bell', Profile: 'profile' };

export default function BuyerTabs() {
  const tabScreenOptions = useTabOptions(TAB_ICONS);
  const { t } = usePreferences();
  const [unreadCount, setUnreadCount] = useState(0);
  // shortcut: badge refreshes on tab/screen change only; add polling or push if users need live counts.
  const refreshUnread = useCallback(() => {
    api.myNotifications().then(({ data }) => setUnreadCount(data.unreadCount)).catch(() => {});
  }, []);
  useEffect(refreshUnread, [refreshUnread]);

  return (
    <Tab.Navigator screenOptions={tabScreenOptions} screenListeners={{ state: refreshUnread }}>
      <Tab.Screen name="Marketplace" component={MarketplaceStack} options={{ headerShown: false, title: t('nav.marketplace') }} />
      <Tab.Screen name="Cart" component={CartScreen} options={{ title: t('nav.cart') }} />
      <Tab.Screen name="Orders" component={OrdersScreen} options={{ title: t('nav.orders') }} />
      <Tab.Screen
        name="Notifications"
        component={NotificationsScreen}
        options={{
          title: t('nav.notifications'),
          tabBarBadge: unreadCount > 0 ? unreadCount : undefined,
          tabBarAccessibilityLabel: t('nav.notificationsUnread', { count: unreadCount }),
        }}
      />
      <Tab.Screen name="Profile" component={ProfileStack} options={{ headerShown: false, title: t('nav.profile') }} />
    </Tab.Navigator>
  );
}
