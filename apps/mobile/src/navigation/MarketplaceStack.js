import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import MarketplaceScreen from '../screens/MarketplaceScreen';
import ProductDetailScreen from '../screens/ProductDetailScreen';
import { useHeaderOptions } from './navStyles';

const Stack = createNativeStackNavigator();

export default function MarketplaceStack() {
  const headerOptions = useHeaderOptions();
  return (
    <Stack.Navigator screenOptions={headerOptions}>
      <Stack.Screen name="MarketplaceHome" component={MarketplaceScreen} options={{ title: 'ShopWithMe', headerShown: false }} />
      <Stack.Screen name="ProductDetail" component={ProductDetailScreen} options={{ title: 'Product' }} />
    </Stack.Navigator>
  );
}
