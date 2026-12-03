import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import SellerDashboardScreen from '../screens/SellerDashboardScreen';
import AddProductScreen from '../screens/AddProductScreen';
import SalesScreen from '../screens/SalesScreen';
import ProfileScreen from '../screens/ProfileScreen';
import { tabOptions } from './navStyles';

const Tab = createBottomTabNavigator();
const TAB_OPTIONS = tabOptions({ Dashboard: 'dashboard', 'Add Product': 'product', Sales: 'sales', Profile: 'profile' });

export default function SellerTabs() {
  return (
    <Tab.Navigator screenOptions={TAB_OPTIONS}>
      <Tab.Screen name="Dashboard" component={SellerDashboardScreen} />
      <Tab.Screen name="Add Product" component={AddProductScreen} />
      <Tab.Screen name="Sales" component={SalesScreen} />
      <Tab.Screen name="Profile" component={ProfileScreen} />
    </Tab.Navigator>
  );
}
