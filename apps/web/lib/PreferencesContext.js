import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  THEME_MODES, VIEW_MODES, LOCALES, resolveTheme, translate, pickLocale, categoryLabelKey,
} from '@shopwithme/shared';

// Storage keys; pages/_document.js reads THEME_KEY before the page draws, so keep them in sync.
export const THEME_KEY = 'swm.theme';
export const LOCALE_KEY = 'swm.locale';
const VIEW_KEY = 'swm.view';

const DARK_QUERY = '(prefers-color-scheme: dark)';
const PreferencesContext = createContext(null);

function readStored(key, allowed) {
  try {
    const value = window.localStorage.getItem(key);
    return allowed.includes(value) ? value : null;
  } catch {
    return null; // Storage blocked (private mode): use the default.
  }
}

function writeStored(key, value) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Storage blocked: the choice still applies for this visit.
  }
}

export function PreferencesProvider({ children }) {
  const [themeMode, setThemeModeState] = useState('system');
  const [viewMode, setViewModeState] = useState('grid');
  const [deviceIsDark, setDeviceIsDark] = useState(false);
  const [locale, setLocaleState] = useState('en');

  // Saved choices load after the first render so server and browser HTML match.
  useEffect(() => {
    setThemeModeState(readStored(THEME_KEY, THEME_MODES) || 'system');
    setViewModeState(readStored(VIEW_KEY, VIEW_MODES) || 'grid');
    setLocaleState(pickLocale(readStored(LOCALE_KEY, LOCALES.map((l) => l.code)), navigator.languages || []));
    const media = window.matchMedia(DARK_QUERY);
    setDeviceIsDark(media.matches);
    // Follow the device live (e.g. OS switches to dark at sunset).
    const onChange = (event) => setDeviceIsDark(event.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  const theme = resolveTheme(themeMode, deviceIsDark);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const value = useMemo(() => ({
    themeMode,
    theme,
    setThemeMode(mode) {
      setThemeModeState(mode);
      writeStored(THEME_KEY, mode);
    },
    viewMode,
    setViewMode(mode) {
      setViewModeState(mode);
      writeStored(VIEW_KEY, mode);
    },
    locale,
    setLocale(code) {
      setLocaleState(code);
      writeStored(LOCALE_KEY, code);
    },
    t: (key, vars) => translate(locale, key, vars),
    // Built-in categories are translated; seller-made ones show their name as written.
    categoryLabel: (name) => (categoryLabelKey(name) ? translate(locale, categoryLabelKey(name)) : name),
    // Known statuses (PENDING, UNDER_REVIEW, …) are translated; unknown ones are title-cased (AWAITING_RETURN → Awaiting Return).
    statusLabel: (status) => {
      const text = translate(locale, `status.${status}`);
      if (text !== `status.${status}`) return text;
      return String(status).replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase());
    },
  }), [themeMode, theme, viewMode, locale]);

  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}

export function usePreferences() {
  const value = useContext(PreferencesContext);
  if (!value) throw new Error('usePreferences must be used inside PreferencesProvider');
  return value;
}
