import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { useColorScheme } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import * as SystemUI from 'expo-system-ui';
import { getLocales } from 'expo-localization';
import {
  THEME_MODES, VIEW_MODES, LOCALES, resolveTheme, translate, pickLocale, categoryLabelKey,
} from '@shopwithme/shared';
import { palettes, gradientSets, typeSets } from '../theme';

const THEME_KEY = 'swm_theme';
const VIEW_KEY = 'swm_view';
const LOCALE_KEY = 'swm_locale';

// Phone languages as BCP-47 tags (e.g. km-KH); empty if the module can't read them.
function deviceLanguages() {
  try {
    return getLocales().map((locale) => locale.languageTag);
  } catch {
    return [];
  }
}

// Khmer stacks vowels above and below the line; give every text style room so nothing is clipped.
function withKhmerLineHeight(type) {
  return Object.fromEntries(Object.entries(type).map(([name, style]) => [name, { ...style, lineHeight: Math.round(style.fontSize * 1.6) }]));
}

const PreferencesContext = createContext(null);

function save(key, value) {
  SecureStore.setItemAsync(key, value).catch(() => {}); // The choice still applies for this session.
}

export function PreferencesProvider({ children }) {
  const deviceScheme = useColorScheme(); // updates live when the phone switches light/dark
  const [themeMode, setThemeModeState] = useState('system');
  const [viewMode, setViewModeState] = useState('grid');
  const [locale, setLocaleState] = useState(() => pickLocale(null, deviceLanguages()));

  useEffect(() => {
    Promise.all([SecureStore.getItemAsync(THEME_KEY), SecureStore.getItemAsync(VIEW_KEY), SecureStore.getItemAsync(LOCALE_KEY)])
      .then(([savedTheme, savedView, savedLocale]) => {
        if (THEME_MODES.includes(savedTheme)) setThemeModeState(savedTheme);
        if (VIEW_MODES.includes(savedView)) setViewModeState(savedView);
        if (LOCALES.some((l) => l.code === savedLocale)) setLocaleState(savedLocale);
      })
      .catch(() => {}); // Unreadable storage: keep the defaults.
  }, []);

  const theme = resolveTheme(themeMode, deviceScheme === 'dark');
  const colors = palettes[theme];
  const gradients = gradientSets[theme];
  const type = useMemo(() => (locale === 'km' ? withKhmerLineHeight(typeSets[theme]) : typeSets[theme]), [theme, locale]);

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
    locale,
    setLocale(code) {
      setLocaleState(code);
      save(LOCALE_KEY, code);
    },
    t: (key, vars) => translate(locale, key, vars),
    // Built-in categories are translated; seller-made ones show their name as written.
    categoryLabel: (name) => (categoryLabelKey(name) ? translate(locale, categoryLabelKey(name)) : name),
    // Known statuses are translated; unknown ones are title-cased (AWAITING_RETURN → Awaiting Return).
    statusLabel: (status) => {
      const text = translate(locale, `status.${status}`);
      if (text !== `status.${status}`) return text;
      return String(status).replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase());
    },
  }), [themeMode, theme, colors, gradients, type, viewMode, locale]);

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
