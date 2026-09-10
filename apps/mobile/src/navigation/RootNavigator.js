import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useAuth } from '../context/AuthContext';
import LoginScreen from '../screens/LoginScreen';
import RegisterScreen from '../screens/RegisterScreen';
import BuyerTabs from './BuyerTabs';
import SellerTabs from './SellerTabs';

const Stack = createNativeStackNavigator();

export default function RootNavigator() {
  const { user, mode, loading } = useAuth();

  if (loading) return null; // could render a splash screen here

  return (
    <NavigationContainer>
      {!user ? (
        <Stack.Navigator>
          <Stack.Screen name="Login" component={LoginScreen} options={{ title: 'Log in' }} />
          <Stack.Screen name="Register" component={RegisterScreen} options={{ title: 'Create account' }} />
        </Stack.Navigator>
      ) : mode === 'seller' && user.isSeller ? (
        <SellerTabs />
      ) : (
        <BuyerTabs />
      )}
    </NavigationContainer>
  );
}
