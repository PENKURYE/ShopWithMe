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
  white: '#ffffff',
  shadow: 'rgb(61,75,125)',
};

const gradients = {
  background: ['#fffdfa', '#f8f8ff', '#fffdfa'],
  primary: ['#5686ff', '#3262f4'],
  imageArea: ['rgba(226,232,255,0.74)', 'rgba(255,245,239,0.74)'],
};

const radii = { pill: 999, button: 13, input: 14, card: 19, panel: 24 };

const shadow = {
  shadowColor: colors.shadow,
  shadowOffset: { width: 0, height: 8 },
  shadowOpacity: 0.1,
  shadowRadius: 20,
  elevation: 3,
};

const type = {
  pageTitle: { fontSize: 28, fontWeight: '700', letterSpacing: -0.8, color: colors.heading },
  cardTitle: { fontSize: 15, fontWeight: '700', color: colors.ink },
  body: { fontSize: 14, color: colors.ink },
  small: { fontSize: 12, color: colors.muted },
  label: { fontSize: 13, fontWeight: '600', color: colors.label },
  category: { fontSize: 11, fontWeight: '700', letterSpacing: 0.55, textTransform: 'uppercase', color: colors.category },
  price: { fontSize: 16, fontWeight: '700', color: colors.ink },
};

const STATUS_TONES = {
  PENDING: { color: '#986a1e', backgroundColor: 'rgba(222,164,71,0.14)' },
  PAID: { color: '#3c62bd', backgroundColor: 'rgba(73,117,231,0.12)' },
  SHIPPED: { color: '#3c62bd', backgroundColor: 'rgba(73,117,231,0.12)' },
  DELIVERED: { color: '#287c5b', backgroundColor: 'rgba(52,151,110,0.13)' },
  CANCELLED: { color: '#96384a', backgroundColor: 'rgba(176,75,91,0.1)' },
};
const NEUTRAL_TONE = { color: '#68728f', backgroundColor: 'rgba(104,114,143,0.12)' };

function statusTone(status) {
  return STATUS_TONES[String(status || '').toUpperCase()] || NEUTRAL_TONE;
}

module.exports = { colors, gradients, radii, shadow, type, statusTone };
