import React from 'react';
import { View, ScrollView, StyleSheet } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, gradients } from '../theme';

export default function Screen({ children, scroll = false, padded = true, safeTop = false, style, contentContainerStyle, refreshControl }) {
  const insets = useSafeAreaInsets();
  const pad = [padded && styles.padded, safeTop && { paddingTop: insets.top + 12 }];

  return (
    <View style={[styles.root, style]}>
      <LinearGradient colors={gradients.background} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      {/* Stand-ins for the web's radial glows. */}
      <View pointerEvents="none" style={[styles.glow, styles.glowBlue]} />
      <View pointerEvents="none" style={[styles.glow, styles.glowPink]} />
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

const styles = StyleSheet.create({
  root: { flex: 1 },
  fill: { flex: 1 },
  padded: { padding: 16 },
  glow: { position: 'absolute', borderRadius: 999 },
  glowBlue: { width: 320, height: 320, top: -60, left: -120, backgroundColor: colors.glowBlue },
  glowPink: { width: 360, height: 360, bottom: -140, right: -140, backgroundColor: colors.glowPink },
});
