import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Screen from './Screen';
import GlassCard from './GlassCard';
import Icon from './Icon';
import Skeleton, { usePulse } from './Skeleton';
import { radii } from '../theme';
import { usePreferences, useThemedStyles } from '../context/PreferencesContext';

// Shown while the app checks the saved login: the Marketplace shell with placeholders, never a blank screen.
export default function StartupSkeleton() {
  const { colors, type, t } = usePreferences();
  const styles = useThemedStyles(createStyles);
  const opacity = usePulse();
  const insets = useSafeAreaInsets();

  return (
    <View style={styles.root} accessible accessibilityLabel={t('common.loading')} accessibilityState={{ busy: true }}>
      <Screen safeTop padded={false}>
        <View style={styles.header}>
          <Icon name="bag" size={30} color={colors.blue} />
          <Text style={[type.pageTitle, styles.brand]}>ShopWithMe</Text>
          <Skeleton width={220} height={12} opacity={opacity} style={styles.subtitle} />
          <Skeleton width="100%" height={48} radius={radii.pill} opacity={opacity} style={styles.search} />
        </View>
        <View style={styles.grid}>
          {[0, 1, 2, 3].map((index) => (
            <View key={index} style={styles.cell}>
              <GlassCard padding={0}>
                <View style={styles.clip}>
                  <Skeleton width="100%" height={150} radius={0} opacity={opacity} />
                  <View style={styles.copy}>
                    <Skeleton width="40%" height={10} opacity={opacity} />
                    <Skeleton width="85%" height={14} opacity={opacity} />
                    <Skeleton width="30%" height={16} opacity={opacity} />
                  </View>
                </View>
              </GlassCard>
            </View>
          ))}
        </View>
      </Screen>
      {/* The navigator isn't mounted yet, so the tab bar is drawn by hand. */}
      <View style={[styles.tabBar, { paddingBottom: Math.max(insets.bottom, 8) }]}>
        {[0, 1, 2, 3].map((index) => (
          <View key={index} style={styles.tab}>
            <Skeleton width={24} height={24} opacity={opacity} />
            <Skeleton width={40} height={8} opacity={opacity} />
          </View>
        ))}
      </View>
    </View>
  );
}

const createStyles = (colors, type) => StyleSheet.create({
  root: { flex: 1 },
  header: { alignItems: 'center', paddingHorizontal: 16, marginBottom: 18 },
  brand: { marginTop: 6 },
  subtitle: { marginTop: 10 },
  search: { marginTop: 16 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 10 },
  cell: { width: '50%', paddingHorizontal: 6, marginBottom: 12 },
  clip: { overflow: 'hidden', borderRadius: radii.card },
  copy: { padding: 12, gap: 8 },
  tabBar: {
    flexDirection: 'row',
    paddingTop: 10,
    backgroundColor: colors.tabBar,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.glassBorder,
  },
  tab: { flex: 1, alignItems: 'center', gap: 6 },
});
