import React, { useCallback, useEffect, useState } from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import MarketplaceStack from './MarketplaceStack';
import ProfileStack from './ProfileStack';
import CartScreen from '../screens/CartScreen';
import OrdersScreen from '../screens/OrdersScreen';
import NotificationsScreen from '../screens/NotificationsScreen';
import { api } from '../services/api';
import { useTabOptions } from './navStyles';

const Tab = createBottomTabNavigator();
const TAB_ICONS = { Marketplace: 'marketplace', Cart: 'cart', Orders: 'orders', Notifications: 'bell', Profile: 'profile' };

export default function BuyerTabs() {
  const tabScreenOptions = useTabOptions(TAB_ICONS);
  const [unreadCount, setUnreadCount] = useState(0);
  // shortcut: badge refreshes on tab/screen change only; add polling or push if users need live counts.
  const refreshUnread = useCallback(() => {
    api.myNotifications().then(({ data }) => setUnreadCount(data.unreadCount)).catch(() => {});
  }, []);
  useEffect(refreshUnread, [refreshUnread]);

  return (
    <Tab.Navigator screenOptions={tabScreenOptions} screenListeners={{ state: refreshUnread }}>
      <Tab.Screen name="Marketplace" component={MarketplaceStack} options={{ headerShown: false }} />
      <Tab.Screen name="Cart" component={CartScreen} />
      <Tab.Screen name="Orders" component={OrdersScreen} />
      <Tab.Screen
        name="Notifications"
        component={NotificationsScreen}
        options={{
          tabBarBadge: unreadCount > 0 ? unreadCount : undefined,
          tabBarAccessibilityLabel: `Notifications, ${unreadCount} unread`,
        }}
      />
      <Tab.Screen name="Profile" component={ProfileStack} options={{ headerShown: false }} />
    </Tab.Navigator>
  );
}
