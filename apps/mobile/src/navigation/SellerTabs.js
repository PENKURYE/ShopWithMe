import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import SellerDashboardScreen from '../screens/SellerDashboardScreen';
import AddProductScreen from '../screens/AddProductScreen';
import SalesScreen from '../screens/SalesScreen';
import ProfileScreen from '../screens/ProfileScreen';
import { useTabOptions } from './navStyles';
import { usePreferences } from '../context/PreferencesContext';

const Tab = createBottomTabNavigator();
const TAB_ICONS = { Dashboard: 'dashboard', 'Add Product': 'product', Sales: 'sales', Profile: 'profile' };

export default function SellerTabs() {
  const tabScreenOptions = useTabOptions(TAB_ICONS);
  const { t } = usePreferences();
  return (
    <Tab.Navigator screenOptions={tabScreenOptions}>
      <Tab.Screen name="Dashboard" component={SellerDashboardScreen} options={{ title: t('nav.dashboard') }} />
      <Tab.Screen name="Add Product" component={AddProductScreen} options={{ title: t('nav.addProduct') }} />
      <Tab.Screen name="Sales" component={SalesScreen} options={{ title: t('nav.sales') }} />
      <Tab.Screen name="Profile" component={ProfileScreen} options={{ title: t('nav.profile') }} />
    </Tab.Navigator>
  );
}
