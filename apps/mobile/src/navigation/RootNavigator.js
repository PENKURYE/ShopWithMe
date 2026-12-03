import React from 'react';
import { NavigationContainer, DefaultTheme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useAuth } from '../context/AuthContext';
import LoginScreen from '../screens/LoginScreen';
import RegisterScreen from '../screens/RegisterScreen';
import BuyerTabs from './BuyerTabs';
import StartupSkeleton from '../components/StartupSkeleton';
import SellerTabs from './SellerTabs';
import { headerOptions } from './navStyles';
import { colors } from '../theme';

const NAV_THEME = { ...DefaultTheme, colors: { ...DefaultTheme.colors, background: 'transparent', primary: colors.blue, text: colors.ink } };

const Stack = createNativeStackNavigator();

export default function RootNavigator() {
  const { user, mode, loading } = useAuth();

  if (loading) return <StartupSkeleton />;

  return (
    <NavigationContainer theme={NAV_THEME}>
      {!user ? (
        <Stack.Navigator screenOptions={headerOptions}>
          <Stack.Screen name="Login" component={LoginScreen} options={{ title: 'Log in', headerShown: false }} />
          <Stack.Screen name="Register" component={RegisterScreen} options={{ title: '' }} />
        </Stack.Navigator>
      ) : mode === 'seller' && user.isSeller ? (
        <SellerTabs />
      ) : (
        <BuyerTabs />
      )}
    </NavigationContainer>
  );
}
