import React, { useEffect, useRef, useState } from 'react';
import { View, ScrollView, StyleSheet, KeyboardAvoidingView, Keyboard, Platform } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Defs, RadialGradient, Stop, Ellipse } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePreferences, useThemedStyles } from '../context/PreferencesContext';

// keepBottomVisible: for short forms whose submit button sits at the bottom (Login). The scroll area shrinks to the
// space above the keyboard and scrolls to the end, instead of only revealing the focused field.
// scrollRef: optional, for screens that scroll to a part of themselves (ProductDetail to its reviews).
export default function Screen({ children, scroll = false, padded = true, safeTop = false, style, contentContainerStyle, refreshControl, keepBottomVisible = false, scrollRef: outerScrollRef }) {
  const { gradients } = usePreferences();
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const pad = [padded && styles.padded, safeTop && { paddingTop: insets.top + 12 }];
  const ownScrollRef = useRef(null);
  const scrollRef = outerScrollRef || ownScrollRef;
  const rootRef = useRef(null);
  // KeyboardAvoidingView measures itself relative to its parent; under a navigation header it needs that header's height.
  const [windowTop, setWindowTop] = useState(0);

  useEffect(() => {
    if (!keepBottomVisible) return undefined;
    const subscription = Keyboard.addListener('keyboardDidShow', () => scrollRef.current?.scrollToEnd({ animated: true }));
    return () => subscription.remove();
  }, [keepBottomVisible]);

  const scrollView = scroll ? (
    <ScrollView
      ref={scrollRef}
      style={styles.fill}
      contentContainerStyle={[pad, contentContainerStyle]}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets={!keepBottomVisible}
      refreshControl={refreshControl}
    >
      {children}
    </ScrollView>
  ) : null;

  return (
    <View
      ref={rootRef}
      style={[styles.root, style]}
      onLayout={keepBottomVisible ? () => rootRef.current?.measureInWindow((x, y) => setWindowTop(y)) : undefined}
    >
      <LinearGradient colors={gradients.background} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      <Glows />
      {scroll && keepBottomVisible ? (
        // shortcut: iOS only; Android relies on the window resizing for the keyboard. Add behavior there if it overlaps on a device.
        <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={windowTop}>
          {scrollView}
        </KeyboardAvoidingView>
      ) : scroll ? (
        scrollView
      ) : (
        <View style={[styles.fill, pad, contentContainerStyle]}>{children}</View>
      )}
    </View>
  );
}

// The web body's three radial glows (globals.css body background), as soft-edged SVG ellipses.
function Glows() {
  const { colors } = usePreferences();
  const GLOWS = [
    { id: 'glowA', cx: '17%', cy: '30%', rx: '55%', ry: '28%', color: colors.glowBlue },
    { id: 'glowB', cx: '83%', cy: '40%', rx: '58%', ry: '30%', color: colors.glowBlueSoft },
    { id: 'glowC', cx: '50%', cy: '95%', rx: '65%', ry: '26%', color: colors.glowPink },
  ];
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

const createStyles = (colors, type) => StyleSheet.create({
  root: { flex: 1 },
  fill: { flex: 1 },
  padded: { padding: 16 },
});
