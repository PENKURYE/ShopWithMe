// Appearance rule shared by apps/web and apps/mobile. CommonJS so node --test can require it.
const THEME_MODES = ['system', 'light', 'dark'];

// 'light' / 'dark' override the device; 'system' (or anything unknown) follows it.
function resolveTheme(mode, deviceIsDark) {
  if (mode === 'light' || mode === 'dark') return mode;
  return deviceIsDark ? 'dark' : 'light';
}

module.exports = { THEME_MODES, resolveTheme };
