import React from 'react';
import Icon from '../components/Icon';
import { colors, shadow } from '../theme';

export const headerOptions = {
  headerStyle: { backgroundColor: colors.tabBar },
  headerShadowVisible: false,
  headerTitleStyle: { color: colors.ink, fontSize: 17, fontWeight: '700' },
  headerTintColor: colors.blue,
};

// Shared tab options; `icons` maps route name -> Icon name.
export function tabOptions(icons) {
  return ({ route }) => ({
    ...headerOptions,
    tabBarActiveTintColor: colors.blue,
    tabBarInactiveTintColor: colors.iconMuted,
    tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
    tabBarStyle: { backgroundColor: colors.tabBar, borderTopColor: colors.glassBorder, ...shadow },
    tabBarIcon: ({ color, size }) => <Icon name={icons[route.name]} color={color} size={size} />,
  });
}
