import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import MarketplaceScreen from '../screens/MarketplaceScreen';
import ProductDetailScreen from '../screens/ProductDetailScreen';
import { useHeaderOptions } from './navStyles';
import { usePreferences } from '../context/PreferencesContext';

const Stack = createNativeStackNavigator();

export default function MarketplaceStack() {
  const headerOptions = useHeaderOptions();
  const { t } = usePreferences();
  return (
    <Stack.Navigator screenOptions={headerOptions}>
      <Stack.Screen name="MarketplaceHome" component={MarketplaceScreen} options={{ title: 'ShopWithMe', headerShown: false }} />
      <Stack.Screen name="ProductDetail" component={ProductDetailScreen} options={{ title: t('nav.product') }} />
    </Stack.Navigator>
  );
}
