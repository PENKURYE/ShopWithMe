// Design values ported from apps/web/styles/globals.css. CommonJS so node --test can require it.
const colors = {
  ink: '#111b3d',
  heading: '#111a3d',
  muted: '#68728f',
  label: '#263251',
  iconMuted: '#8791ad',
  blue: '#3e6eff',
  blueSoft: 'rgba(62,110,255,0.12)',
  category: '#526dc1',
  quietText: '#45516f',
  quietFill: 'rgba(255,255,255,0.7)',
  quietBorder: 'rgba(104,119,164,0.14)',
  error: '#a34355',
  errorFill: 'rgba(176,75,91,0.08)',
  errorBorder: 'rgba(176,75,91,0.18)',
  success: '#287c5b',
  successFill: 'rgba(52,151,110,0.1)',
  successBorder: 'rgba(52,151,110,0.2)',
  glassFill: 'rgba(255,255,255,0.66)',
  glassBorder: 'rgba(255,255,255,0.86)',
  inputFill: 'rgba(255,255,255,0.62)',
  inputBorder: 'rgba(100,117,163,0.19)',
  placeholderIcon: 'rgba(61,95,190,0.55)',
  glowBlue: 'rgba(186,200,255,0.52)',
  glowBlueSoft: 'rgba(191,204,255,0.43)',
  glowPink: 'rgba(242,222,234,0.38)',
  tabBar: 'rgba(255,255,255,0.92)',
  skeleton: 'rgba(104,114,143,0.12)',
  white: '#ffffff', // text/icons on blue fills; stays white in dark mode
  surface: '#ffffff', // solid boxes (slider thumb, value pills); navy in dark mode
  shadow: 'rgb(61,75,125)',
};

// Dark values follow apps/web's generated dark theme (scripts/dark-palette.js) so both apps look alike.
const darkColors = {
  ink: '#e6eaf7',
  heading: '#e8ecf8',
  muted: '#a3acc6',
  label: '#c9d0e4',
  iconMuted: '#8a93ad',
  blue: '#7096ff',
  blueSoft: 'rgba(112,150,255,0.16)',
  category: '#8fa6ef',
  quietText: '#c3cae0',
  quietFill: 'rgba(255,255,255,0.06)',
  quietBorder: 'rgba(255,255,255,0.1)',
  error: '#f08a9b',
  errorFill: 'rgba(240,138,155,0.12)',
  errorBorder: 'rgba(240,138,155,0.24)',
  success: '#6fd3a6',
  successFill: 'rgba(111,211,166,0.12)',
  successBorder: 'rgba(111,211,166,0.24)',
  glassFill: 'rgba(24,31,54,0.72)',
  glassBorder: 'rgba(255,255,255,0.09)',
  inputFill: 'rgba(13,18,34,0.6)',
  inputBorder: 'rgba(255,255,255,0.12)',
  placeholderIcon: 'rgba(140,165,240,0.55)',
  glowBlue: 'rgba(60,80,170,0.35)',
  glowBlueSoft: 'rgba(70,90,180,0.28)',
  glowPink: 'rgba(150,80,120,0.16)',
  tabBar: 'rgba(16,21,38,0.96)',
  skeleton: 'rgba(255,255,255,0.08)',
  white: '#ffffff',
  surface: '#1a2140',
  shadow: 'rgb(0,0,0)',
};

const gradients = {
  background: ['#fffdfa', '#f8f8ff', '#fffdfa'],
  primary: ['#5686ff', '#3262f4'],
  imageArea: ['rgba(226,232,255,0.74)', 'rgba(255,245,239,0.74)'],
};

const darkGradients = {
  background: ['#0b1020', '#0e1428', '#0b1020'],
  primary: ['#5686ff', '#3262f4'],
  imageArea: ['rgba(40,52,95,0.6)', 'rgba(62,46,64,0.5)'],
};

const palettes = { light: colors, dark: darkColors };
const gradientSets = { light: gradients, dark: darkGradients };

const radii = { pill: 999, button: 13, input: 14, card: 19, panel: 24 };

const shadow = {
  shadowColor: colors.shadow,
  shadowOffset: { width: 0, height: 8 },
  shadowOpacity: 0.1,
  shadowRadius: 20,
  elevation: 3,
};

// Text styles for a palette; screens get the live set from usePreferences().type.
function makeType(c) {
  return {
    pageTitle: { fontSize: 28, fontWeight: '700', letterSpacing: -0.8, color: c.heading },
    cardTitle: { fontSize: 15, fontWeight: '700', color: c.ink },
    body: { fontSize: 14, color: c.ink },
    small: { fontSize: 12, color: c.muted },
    label: { fontSize: 13, fontWeight: '600', color: c.label },
    category: { fontSize: 11, fontWeight: '700', letterSpacing: 0.55, textTransform: 'uppercase', color: c.category },
    price: { fontSize: 16, fontWeight: '700', color: c.ink },
  };
}

const type = makeType(colors);
const typeSets = { light: type, dark: makeType(darkColors) };

const STATUS_TONES = {
  PENDING: { color: '#986a1e', backgroundColor: 'rgba(222,164,71,0.14)' },
  AWAITING_PAYMENT: { color: '#986a1e', backgroundColor: 'rgba(222,164,71,0.14)' },
  PAID: { color: '#3c62bd', backgroundColor: 'rgba(73,117,231,0.12)' },
  SHIPPED: { color: '#3c62bd', backgroundColor: 'rgba(73,117,231,0.12)' },
  DELIVERED: { color: '#287c5b', backgroundColor: 'rgba(52,151,110,0.13)' },
  CANCELLED: { color: '#96384a', backgroundColor: 'rgba(176,75,91,0.1)' },
};
const NEUTRAL_TONE = { color: '#68728f', backgroundColor: 'rgba(104,114,143,0.12)' };

function statusTone(status) {
  return STATUS_TONES[String(status || '').toUpperCase()] || NEUTRAL_TONE;
}

module.exports = { colors, gradients, palettes, gradientSets, typeSets, radii, shadow, type, statusTone };
