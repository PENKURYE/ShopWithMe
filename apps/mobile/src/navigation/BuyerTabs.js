import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import MarketplaceStack from './MarketplaceStack';
import CartScreen from '../screens/CartScreen';
import OrdersScreen from '../screens/OrdersScreen';
import ProfileStack from './ProfileStack';
import { tabOptions } from './navStyles';

const Tab = createBottomTabNavigator();
const TAB_OPTIONS = tabOptions({ Marketplace: 'marketplace', Cart: 'cart', Orders: 'orders', Profile: 'profile' });

export default function BuyerTabs() {
  return (
    <Tab.Navigator screenOptions={TAB_OPTIONS}>
      <Tab.Screen name="Marketplace" component={MarketplaceStack} options={{ headerShown: false }} />
      <Tab.Screen name="Cart" component={CartScreen} />
      <Tab.Screen name="Orders" component={OrdersScreen} />
      <Tab.Screen name="Profile" component={ProfileStack} options={{ headerShown: false }} />
    </Tab.Navigator>
  );
}
