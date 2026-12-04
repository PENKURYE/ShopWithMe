import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { useColorScheme } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import * as SystemUI from 'expo-system-ui';
import { THEME_MODES, VIEW_MODES, resolveTheme } from '@shopwithme/shared';
import { palettes, gradientSets, typeSets } from '../theme';

const THEME_KEY = 'swm_theme';
const VIEW_KEY = 'swm_view';

const PreferencesContext = createContext(null);

function save(key, value) {
  SecureStore.setItemAsync(key, value).catch(() => {}); // The choice still applies for this session.
}

export function PreferencesProvider({ children }) {
  const deviceScheme = useColorScheme(); // updates live when the phone switches light/dark
  const [themeMode, setThemeModeState] = useState('system');
  const [viewMode, setViewModeState] = useState('grid');

  useEffect(() => {
    Promise.all([SecureStore.getItemAsync(THEME_KEY), SecureStore.getItemAsync(VIEW_KEY)])
      .then(([savedTheme, savedView]) => {
        if (THEME_MODES.includes(savedTheme)) setThemeModeState(savedTheme);
        if (VIEW_MODES.includes(savedView)) setViewModeState(savedView);
      })
      .catch(() => {}); // Unreadable storage: keep the defaults.
  }, []);

  const theme = resolveTheme(themeMode, deviceScheme === 'dark');
  const colors = palettes[theme];
  const gradients = gradientSets[theme];
  const type = typeSets[theme];

  // Root view colour behind screens, so screen transitions don't flash the other theme.
  useEffect(() => {
    SystemUI.setBackgroundColorAsync(gradients.background[0]).catch(() => {});
  }, [gradients]);

  const value = useMemo(() => ({
    themeMode,
    theme,
    colors,
    gradients,
    type,
    setThemeMode(mode) {
      setThemeModeState(mode);
      save(THEME_KEY, mode);
    },
    viewMode,
    setViewMode(mode) {
      setViewModeState(mode);
      save(VIEW_KEY, mode);
    },
  }), [themeMode, theme, colors, gradients, type, viewMode]);

  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}

export function usePreferences() {
  const value = useContext(PreferencesContext);
  if (!value) throw new Error('usePreferences must be used inside PreferencesProvider');
  return value;
}

// Builds a component's StyleSheet from the live palette; rebuilt only when the theme changes.
// Usage: const createStyles = (colors, type) => StyleSheet.create({...}); const styles = useThemedStyles(createStyles);
export function useThemedStyles(createStyles) {
  const { colors, type } = usePreferences();
  return useMemo(() => createStyles(colors, type), [createStyles, colors, type]);
}
