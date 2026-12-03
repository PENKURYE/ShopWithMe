import React from 'react';
import { View, ScrollView, StyleSheet } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Defs, RadialGradient, Stop, Ellipse } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, gradients } from '../theme';

export default function Screen({ children, scroll = false, padded = true, safeTop = false, style, contentContainerStyle, refreshControl }) {
  const insets = useSafeAreaInsets();
  const pad = [padded && styles.padded, safeTop && { paddingTop: insets.top + 12 }];

  return (
    <View style={[styles.root, style]}>
      <LinearGradient colors={gradients.background} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      <Glows />
      {scroll ? (
        <ScrollView
          style={styles.fill}
          contentContainerStyle={[pad, contentContainerStyle]}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
          refreshControl={refreshControl}
        >
          {children}
        </ScrollView>
      ) : (
        <View style={[styles.fill, pad, contentContainerStyle]}>{children}</View>
      )}
    </View>
  );
}

// The web body's three radial glows (globals.css body background), as soft-edged SVG ellipses.
const GLOWS = [
  { id: 'glowA', cx: '17%', cy: '30%', rx: '55%', ry: '28%', color: colors.glowBlue },
  { id: 'glowB', cx: '83%', cy: '40%', rx: '58%', ry: '30%', color: colors.glowBlueSoft },
  { id: 'glowC', cx: '50%', cy: '95%', rx: '65%', ry: '26%', color: colors.glowPink },
];

function Glows() {
  return (
    <Svg pointerEvents="none" style={StyleSheet.absoluteFill} width="100%" height="100%">
      <Defs>
        {GLOWS.map((glow) => (
          <RadialGradient key={glow.id} id={glow.id}>
            <Stop offset="0" stopColor={glow.color} />
            <Stop offset="0.7" stopColor={glow.color} stopOpacity="0" />
          </RadialGradient>
        ))}
      </Defs>
      {GLOWS.map((glow) => (
        <Ellipse key={glow.id} cx={glow.cx} cy={glow.cy} rx={glow.rx} ry={glow.ry} fill={`url(#${glow.id})`} />
      ))}
    </Svg>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  fill: { flex: 1 },
  padded: { padding: 16 },
});
