import React, { useMemo } from 'react';
import { NavigationContainer, DefaultTheme, DarkTheme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useAuth } from '../context/AuthContext';
import LoginScreen from '../screens/LoginScreen';
import RegisterScreen from '../screens/RegisterScreen';
import ForgotPasswordScreen from '../screens/ForgotPasswordScreen';
import BuyerTabs from './BuyerTabs';
import StartupSkeleton from '../components/StartupSkeleton';
import SellerTabs from './SellerTabs';
import { useHeaderOptions } from './navStyles';
import { usePreferences } from '../context/PreferencesContext';

const Stack = createNativeStackNavigator();

export default function RootNavigator() {
  const { user, mode, loading } = useAuth();
  const { theme, colors, t } = usePreferences();
  const headerOptions = useHeaderOptions();
  const navTheme = useMemo(() => {
    const base = theme === 'dark' ? DarkTheme : DefaultTheme;
    return { ...base, colors: { ...base.colors, background: 'transparent', primary: colors.blue, text: colors.ink } };
  }, [theme, colors]);

  if (loading) return <StartupSkeleton />;

  return (
    <NavigationContainer theme={navTheme}>
      {!user ? (
        <Stack.Navigator screenOptions={headerOptions}>
          <Stack.Screen name="Login" component={LoginScreen} options={{ title: t('nav.login'), headerShown: false }} />
          <Stack.Screen name="Register" component={RegisterScreen} options={{ title: '' }} />
          <Stack.Screen name="ForgotPassword" component={ForgotPasswordScreen} options={{ title: '' }} />
        </Stack.Navigator>
      ) : mode === 'seller' && user.isSeller ? (
        <SellerTabs />
      ) : (
        <BuyerTabs />
      )}
    </NavigationContainer>
  );
}
