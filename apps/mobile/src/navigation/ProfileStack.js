import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import ProfileScreen from '../screens/ProfileScreen';
import RefundsScreen from '../screens/RefundsScreen';
import WarrantiesScreen from '../screens/WarrantiesScreen';
import SupportScreen from '../screens/SupportScreen';
import SupportTicketScreen from '../screens/SupportTicketScreen';
import { useHeaderOptions } from './navStyles';

const Stack = createNativeStackNavigator();

export default function ProfileStack() {
  const headerOptions = useHeaderOptions();
  return (
    <Stack.Navigator screenOptions={headerOptions}>
      <Stack.Screen name="ProfileHome" component={ProfileScreen} options={{ title: 'Profile' }} />
      <Stack.Screen name="Refunds" component={RefundsScreen} />
      <Stack.Screen name="Warranties" component={WarrantiesScreen} />
      <Stack.Screen name="Support" component={SupportScreen} />
      <Stack.Screen name="SupportTicket" component={SupportTicketScreen} options={{ title: 'Conversation' }} />
    </Stack.Navigator>
  );
}
