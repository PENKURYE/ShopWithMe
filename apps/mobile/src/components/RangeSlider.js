import React, { useRef, useState } from 'react';
import { View, PanResponder, StyleSheet } from 'react-native';
import { useThemedStyles } from '../context/PreferencesContext';

const THUMB = 26;
const HEIGHT = 36;

function clamp(value, low, high) {
  return Math.min(high, Math.max(low, value));
}

// Two-handle slider over 0..limit. Handles are clamped against each other so min never passes max.
export default function RangeSlider({ min, max, limit, step, onChange, formatValue = String, labels = ['Minimum', 'Maximum'] }) {
  const styles = useThemedStyles(createStyles);
  const [width, setWidth] = useState(0);
  // Responders are created once, so they read the latest props through this ref.
  const latest = useRef(null);
  latest.current = { min, max, limit, step, width, onChange };

  function setHandle(which, value) {
    const current = latest.current;
    const snapped = Math.round(value / current.step) * current.step;
    if (which === 'min') current.onChange({ min: clamp(snapped, 0, current.max), max: current.max });
    else current.onChange({ min: current.min, max: clamp(snapped, current.min, current.limit) });
  }

  function createResponder(which) {
    let start = 0;
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      // Keep the drag even if the sheet or a parent scroll view asks for it.
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => { start = latest.current[which]; },
      onPanResponderMove: (_, gesture) => {
        const { limit: span, width: trackWidth } = latest.current;
        setHandle(which, start + (gesture.dx / Math.max(1, trackWidth - THUMB)) * span);
      },
    });
  }

  const [minResponder] = useState(() => createResponder('min'));
  const [maxResponder] = useState(() => createResponder('max'));

  const usable = Math.max(0, width - THUMB);
  const position = (value) => (value / limit) * usable;

  function renderThumb(which, value, responder, zIndex) {
    return (
      <View
        {...responder.panHandlers}
        style={[styles.thumb, { left: position(value), zIndex }]}
        hitSlop={12}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={which === 'min' ? labels[0] : labels[1]}
        accessibilityValue={{ min: 0, max: limit, now: value, text: formatValue(value) }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(event) => setHandle(which, value + (event.nativeEvent.actionName === 'increment' ? step : -step))}
      />
    );
  }

  return (
    <View style={styles.root} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      <View style={styles.track} />
      <View style={[styles.fill, { left: position(min) + THUMB / 2, width: position(max) - position(min) }]} />
      {/* When handles overlap near the top end, keep min on top so it can still be dragged left. */}
      {renderThumb('min', min, minResponder, min > limit / 2 ? 3 : 2)}
      {renderThumb('max', max, maxResponder, 2)}
    </View>
  );
}

const createStyles = (colors, type) => StyleSheet.create({
  root: { height: HEIGHT, justifyContent: 'center' },
  track: { position: 'absolute', left: THUMB / 2, right: THUMB / 2, height: 6, borderRadius: 3, backgroundColor: 'rgba(100,117,163,0.16)' },
  fill: { position: 'absolute', height: 6, borderRadius: 3, backgroundColor: colors.blue },
  thumb: {
    position: 'absolute',
    top: (HEIGHT - THUMB) / 2,
    width: THUMB,
    height: THUMB,
    borderRadius: THUMB / 2,
    borderWidth: 5,
    borderColor: colors.blue,
    backgroundColor: colors.white,
    shadowColor: colors.shadow,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.18,
    shadowRadius: 4,
    elevation: 3,
  },
});
