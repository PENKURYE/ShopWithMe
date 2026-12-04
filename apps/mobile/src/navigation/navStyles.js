import React, { useMemo } from 'react';
import Icon from '../components/Icon';
import { shadow } from '../theme';
import { usePreferences } from '../context/PreferencesContext';

function headerOptionsFor(colors) {
  return {
    headerStyle: { backgroundColor: colors.tabBar },
    headerShadowVisible: false,
    headerTitleStyle: { color: colors.ink, fontSize: 17, fontWeight: '700' },
    headerTintColor: colors.blue,
  };
}

// Stack header options in the current theme.
export function useHeaderOptions() {
  const { colors } = usePreferences();
  return useMemo(() => headerOptionsFor(colors), [colors]);
}

// Shared tab options in the current theme; `icons` maps route name -> Icon name (pass a module-level constant).
export function useTabOptions(icons) {
  const { colors } = usePreferences();
  return useMemo(() => ({ route }) => ({
    ...headerOptionsFor(colors),
    tabBarActiveTintColor: colors.blue,
    tabBarInactiveTintColor: colors.iconMuted,
    tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
    tabBarStyle: { backgroundColor: colors.tabBar, borderTopColor: colors.glassBorder, ...shadow },
    tabBarIcon: ({ color, size }) => <Icon name={icons[route.name]} color={color} size={size} />,
  }), [colors, icons]);
}
