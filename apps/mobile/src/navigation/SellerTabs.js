import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import SellerDashboardScreen from '../screens/SellerDashboardScreen';
import AddProductScreen from '../screens/AddProductScreen';
import SalesScreen from '../screens/SalesScreen';
import NotificationsScreen from '../screens/NotificationsScreen';
import ProfileStack from './ProfileStack';
import { useTabOptions } from './navStyles';
import { useUnreadCount } from './useUnreadCount';
import { usePreferences } from '../context/PreferencesContext';

const Tab = createBottomTabNavigator();
const TAB_ICONS = { Dashboard: 'dashboard', 'Add Product': 'product', Sales: 'sales', Notifications: 'bell', Profile: 'profile' };

export default function SellerTabs() {
  const tabScreenOptions = useTabOptions(TAB_ICONS);
  const { t } = usePreferences();
  const { unreadCount, refreshUnread } = useUnreadCount();
  return (
    <Tab.Navigator screenOptions={tabScreenOptions} screenListeners={{ state: refreshUnread }}>
      <Tab.Screen name="Dashboard" component={SellerDashboardScreen} options={{ title: t('nav.dashboard') }} />
      <Tab.Screen name="Add Product" component={AddProductScreen} options={{ title: t('nav.addProduct') }} />
      <Tab.Screen name="Sales" component={SalesScreen} options={{ title: t('nav.sales') }} />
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
