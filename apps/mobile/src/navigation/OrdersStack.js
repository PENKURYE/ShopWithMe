import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import OrdersScreen from '../screens/OrdersScreen';
import PaymentScreen from '../screens/PaymentScreen';
import ProductDetailScreen from '../screens/ProductDetailScreen';
import { useHeaderOptions } from './navStyles';
import { usePreferences } from '../context/PreferencesContext';

const Stack = createNativeStackNavigator();

export default function OrdersStack() {
  const headerOptions = useHeaderOptions();
  const { t } = usePreferences();
  return (
    <Stack.Navigator screenOptions={headerOptions}>
      <Stack.Screen name="OrdersHome" component={OrdersScreen} options={{ title: t('nav.orders') }} />
      <Stack.Screen name="Payment" component={PaymentScreen} options={{ title: t('nav.payment') }} />
      <Stack.Screen name="ProductDetail" component={ProductDetailScreen} options={{ title: t('nav.product') }} />
    </Stack.Navigator>
  );
}
