import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import MarketplaceStack from './MarketplaceStack';
import OrdersStack from './OrdersStack';
import ProfileStack from './ProfileStack';
import CartScreen from '../screens/CartScreen';
import NotificationsScreen from '../screens/NotificationsScreen';
import { useUnreadCount } from './useUnreadCount';
import { useTabOptions } from './navStyles';
import { usePreferences } from '../context/PreferencesContext';

const Tab = createBottomTabNavigator();
const TAB_ICONS = { Marketplace: 'marketplace', Cart: 'cart', Orders: 'orders', Notifications: 'bell', Profile: 'profile' };

export default function BuyerTabs() {
  const tabScreenOptions = useTabOptions(TAB_ICONS);
  const { t } = usePreferences();
  const { unreadCount, refreshUnread } = useUnreadCount();

  return (
    <Tab.Navigator screenOptions={tabScreenOptions} screenListeners={{ state: refreshUnread }}>
      <Tab.Screen name="Marketplace" component={MarketplaceStack} options={{ headerShown: false, title: t('nav.marketplace') }} />
      <Tab.Screen name="Cart" component={CartScreen} options={{ title: t('nav.cart') }} />
      <Tab.Screen name="Orders" component={OrdersStack} options={{ headerShown: false, popToTopOnBlur: true, title: t('nav.orders') }} />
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
