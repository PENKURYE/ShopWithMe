import React from 'react';
import Svg, { Path, Rect, Circle } from 'react-native-svg';
import { usePreferences } from '../context/PreferencesContext';


// Paths copied from apps/web (components/Layout.js icons, components/AuthField.js, pages/index.js).
const ICONS = {
  marketplace: [
    ['rect', { x: 3.5, y: 3.5, width: 7, height: 7, rx: 1.5 }],
    ['rect', { x: 13.5, y: 3.5, width: 7, height: 7, rx: 1.5 }],
    ['rect', { x: 3.5, y: 13.5, width: 7, height: 7, rx: 1.5 }],
    ['rect', { x: 13.5, y: 13.5, width: 7, height: 7, rx: 1.5 }],
  ],
  cart: [
    ['path', { d: 'M3 4h2l2.1 10.1a2 2 0 0 0 2 1.6h8.2a2 2 0 0 0 1.9-1.4L21 8H6' }],
    ['circle', { cx: 10, cy: 19, r: 1.2 }],
    ['circle', { cx: 18, cy: 19, r: 1.2 }],
  ],
  orders: [
    ['path', { d: 'm12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z' }],
    ['path', { d: 'm4.5 7.8 7.5 4.3 7.5-4.3M12 12v8.5' }],
  ],
  bell: [
    ['path', { d: 'M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9' }],
    ['path', { d: 'M10 21h4' }],
  ],
  profile: [
    ['circle', { cx: 12, cy: 8, r: 3.5 }],
    ['path', { d: 'M4.5 20a7.5 7.5 0 0 1 15 0' }],
  ],
  dashboard: [
    ['rect', { x: 3, y: 3, width: 8, height: 8, rx: 1.5 }],
    ['rect', { x: 13, y: 3, width: 8, height: 5, rx: 1.5 }],
    ['rect', { x: 13, y: 10, width: 8, height: 11, rx: 1.5 }],
    ['rect', { x: 3, y: 13, width: 8, height: 8, rx: 1.5 }],
  ],
  product: [
    ['path', { d: 'M4 7h16l-1 13H5L4 7Z' }],
    ['path', { d: 'M9 8V6a3 3 0 0 1 6 0v2' }],
  ],
  sales: [
    ['path', { d: 'M4 19V5M4 19h17' }],
    ['path', { d: 'm7 15 4-4 3 2 6-7' }],
  ],
  switch: [
    ['path', { d: 'M7 7h13l-3-3M17 17H4l3 3' }],
    ['path', { d: 'm17 4 3 3-3 3M7 14l-3 3 3 3' }],
  ],
  search: [
    ['circle', { cx: 10.8, cy: 10.8, r: 6.8 }],
    ['path', { d: 'm16 16 4.5 4.5' }],
  ],
  mail: [
    ['rect', { x: 3, y: 5, width: 18, height: 14, rx: 3 }],
    ['path', { d: 'm4 7 8 6 8-6' }],
  ],
  lock: [
    ['rect', { x: 4, y: 10, width: 16, height: 11, rx: 2.5 }],
    ['path', { d: 'M8 10V7a4 4 0 0 1 8 0v3M12 14v3' }],
  ],
  user: [
    ['circle', { cx: 12, cy: 8, r: 3.5 }],
    ['path', { d: 'M5 20a7 7 0 0 1 14 0' }],
  ],
  image: [
    ['rect', { x: 3, y: 4, width: 18, height: 16, rx: 3 }],
    ['circle', { cx: 9, cy: 10, r: 1.5 }],
    ['path', { d: 'm21 15-5-5L5 20' }],
  ],
  // No 24-grid bag mark on web (its hero bag is a 40-grid gradient); the product bag stands in.
  bag: [
    ['path', { d: 'M4 7h16l-1 13H5L4 7Z' }],
    ['path', { d: 'M9 8V6a3 3 0 0 1 6 0v2' }],
  ],
  // Same path as web components/GlassSelect.js sort icon.
  sort: [['path', { d: 'M8 4v15m0-15L5 7m3-3 3 3M16 20V5m0 15 3-3m-3 3-3-3' }]],
  // Not drawn on web; same stroke style.
  filter: [
    ['path', { d: 'M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1' }],
    ['circle', { cx: 15, cy: 6, r: 2 }],
    ['circle', { cx: 9, cy: 12, r: 2 }],
    ['circle', { cx: 17, cy: 18, r: 2 }],
  ],
  check: [['path', { d: 'm5 12 4 4L19 6' }]],
  // Same paths as web pages/index.js ViewIcon.
  featured: [
    ['rect', { x: 3, y: 4, width: 11, height: 16, rx: 2 }],
    ['rect', { x: 16.5, y: 4, width: 4.5, height: 7, rx: 1.5 }],
    ['rect', { x: 16.5, y: 13, width: 4.5, height: 7, rx: 1.5 }],
  ],
  list: [
    ['rect', { x: 3, y: 4.5, width: 5, height: 5, rx: 1.2 }],
    ['rect', { x: 3, y: 14.5, width: 5, height: 5, rx: 1.2 }],
    ['path', { d: 'M11 7h10M11 17h10' }],
  ],
  close: [['path', { d: 'M6 6l12 12M18 6 6 18' }]],
  plus: [['path', { d: 'M12 5v14M5 12h14' }]],
  minus: [['path', { d: 'M5 12h14' }]],
  trash: [['path', { d: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13' }]],
  logout: [
    ['path', { d: 'M10 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h5' }],
    ['path', { d: 'm16 16 4-4-4-4M20 12H9' }],
  ],
};

const SHAPES = { path: Path, rect: Rect, circle: Circle };

export default function Icon({ name, size = 22, color, strokeWidth = 1.8 }) {
  const { colors } = usePreferences();
  const parts = ICONS[name];
  if (!parts) return null;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color || colors.ink} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      {parts.map(([shape, props], index) => {
        const Shape = SHAPES[shape];
        return <Shape key={index} {...props} />;
      })}
    </Svg>
  );
}
