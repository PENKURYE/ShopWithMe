import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import ProfileScreen from '../screens/ProfileScreen';
import RefundsScreen from '../screens/RefundsScreen';
import WarrantiesScreen from '../screens/WarrantiesScreen';
import SupportScreen from '../screens/SupportScreen';
import SupportTicketScreen from '../screens/SupportTicketScreen';
import SellerSupportScreen from '../screens/SellerSupportScreen';
import SellerSupportTicketScreen from '../screens/SellerSupportTicketScreen';
import SellerRefundsScreen from '../screens/SellerRefundsScreen';
import SellerWarrantiesScreen from '../screens/SellerWarrantiesScreen';
import { useHeaderOptions } from './navStyles';
import { usePreferences } from '../context/PreferencesContext';

const Stack = createNativeStackNavigator();

export default function ProfileStack() {
  const headerOptions = useHeaderOptions();
  const { t } = usePreferences();
  return (
    <Stack.Navigator screenOptions={headerOptions}>
      <Stack.Screen name="ProfileHome" component={ProfileScreen} options={{ title: t('nav.profile') }} />
      <Stack.Screen name="Refunds" component={RefundsScreen} options={{ title: t('nav.refunds') }} />
      <Stack.Screen name="Warranties" component={WarrantiesScreen} options={{ title: t('nav.warranties') }} />
      <Stack.Screen name="Support" component={SupportScreen} options={{ title: t('nav.support') }} />
      <Stack.Screen name="SupportTicket" component={SupportTicketScreen} options={{ title: t('nav.conversation') }} />
      <Stack.Screen name="SellerSupport" component={SellerSupportScreen} options={{ title: t('seller.nav.support') }} />
      <Stack.Screen name="SellerSupportTicket" component={SellerSupportTicketScreen} options={{ title: t('nav.conversation') }} />
      <Stack.Screen name="SellerRefunds" component={SellerRefundsScreen} options={{ title: t('sellerRefunds.title') }} />
      <Stack.Screen name="SellerWarranties" component={SellerWarrantiesScreen} options={{ title: t('sellerWarranties.title') }} />
    </Stack.Navigator>
  );
}
