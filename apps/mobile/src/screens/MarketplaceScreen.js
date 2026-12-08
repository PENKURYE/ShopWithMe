import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, FlatList, ScrollView, TouchableOpacity, TextInput, StyleSheet, RefreshControl, Modal, Pressable, ActivityIndicator } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../services/api';
import Screen from '../components/Screen';
import GlassCard from '../components/GlassCard';
import ProductImage from '../components/ProductImage';
import Icon from '../components/Icon';
import Chips from '../components/Chips';
import Button from '../components/Button';
import RangeSlider from '../components/RangeSlider';
import { radii, shadow } from '../theme';
import { usePreferences, useThemedStyles } from '../context/PreferencesContext';
import {
  PRICE_OPTIONS, DEFAULT_FILTERS, PRICE_SLIDER_MAX, PRICE_SLIDER_STEP,
  formatBudget, activeFilterCount, activeSort, catalogParams, createCatalog, sortOptions, splitFeatured,
} from '@shopwithme/shared';

const VIEW_OPTIONS = [
  { value: 'grid', icon: 'marketplace', labelKey: 'marketplace.view.grid' },
  { value: 'featured', icon: 'featured', labelKey: 'marketplace.view.featured' },
  { value: 'list', icon: 'list', labelKey: 'marketplace.view.list' },
];

function storeName(product) {
  return product.seller?.sellerProfile?.storeName || product.seller?.fullName;
}

function ViewSwitcher({ value, onChange }) {
  const { colors, t } = usePreferences();
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.viewSwitcher} accessibilityRole="radiogroup" accessibilityLabel={t('marketplace.productView')}>
      {VIEW_OPTIONS.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            onPress={() => onChange(option.value)}
            accessibilityRole="radio"
            accessibilityLabel={t(option.labelKey)}
            accessibilityState={{ selected, checked: selected }}
            hitSlop={4}
            style={[styles.viewOption, selected && styles.viewOptionSelected]}
          >
            <Icon name={option.icon} size={18} color={selected ? colors.blue : colors.quietText} />
          </Pressable>
        );
      })}
    </View>
  );
}

// Featured find: big image with the info bar laid over its bottom edge.
function HeroCard({ product, onPress }) {
  const { type, t, categoryLabel } = usePreferences();
  const styles = useThemedStyles(createStyles);
  return (
    <TouchableOpacity style={styles.heroCell} onPress={onPress} accessibilityRole="button" accessibilityLabel={t('marketplace.featuredLabel', { title: product.title })}>
      <GlassCard padding={0}>
        <View style={styles.clip}>
          <ProductImage uri={product.images?.[0]} height={260} />
          <View style={styles.heroPill}><Text style={styles.heroPillText}>{t('marketplace.featuredFind')}</Text></View>
          <View style={styles.heroInfo}>
            <View style={styles.flexText}>
              <Text style={type.cardTitle} numberOfLines={1}>{product.title}</Text>
              <Text style={type.small} numberOfLines={1}>
                {[storeName(product), product.category?.name && categoryLabel(product.category.name)].filter(Boolean).join(' · ')}
              </Text>
            </View>
            <Text style={type.price}>${Number(product.price).toFixed(2)}</Text>
          </View>
        </View>
      </GlassCard>
    </TouchableOpacity>
  );
}

// Side card (Featured) and compact row (List): image left, text right.
function RowCard({ product, compact, onPress }) {
  const { type, categoryLabel } = usePreferences();
  const styles = useThemedStyles(createStyles);
  const size = compact ? 72 : 110;
  return (
    <TouchableOpacity style={styles.rowCell} onPress={onPress} accessibilityRole="button">
      <GlassCard padding={compact ? 10 : 0}>
        <View style={[styles.row, !compact && styles.clip]}>
          <View style={[styles.rowImage, { width: size }, compact && styles.rowImageCompact]}>
            <ProductImage uri={product.images?.[0]} height={size} />
          </View>
          <View style={[styles.flexText, styles.rowCopy, compact && styles.rowCopyCompact]}>
            {product.category?.name ? <Text style={type.category} numberOfLines={1}>{categoryLabel(product.category.name)}</Text> : null}
            <Text style={type.cardTitle} numberOfLines={compact ? 1 : 2}>{product.title}</Text>
            <Text style={type.small} numberOfLines={1}>{storeName(product)}</Text>
            {compact ? null : <Text style={[type.price, styles.price]}>${Number(product.price).toFixed(2)}</Text>}
          </View>
          {compact ? <Text style={[type.price, styles.rowPrice]}>${Number(product.price).toFixed(2)}</Text> : null}
        </View>
      </GlassCard>
    </TouchableOpacity>
  );
}

function Sheet({ visible, title, onClose, children }) {
  const { colors, t } = usePreferences();
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.sheetRoot}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel={t('common.close')} />
        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 16) }]}>
          <View style={styles.sheetHandle} />
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle} accessibilityRole="header">{title}</Text>
            <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('common.close')} style={styles.sheetClose}>
              <Icon name="close" size={18} color={colors.quietText} />
            </Pressable>
          </View>
          {children}
        </View>
      </View>
    </Modal>
  );
}

function ToolbarButton({ icon, label, badge, onPress, accessibilityLabel }) {
  const { colors } = usePreferences();
  const styles = useThemedStyles(createStyles);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [styles.toolButton, badge ? styles.toolButtonActive : null, pressed && styles.pressed]}
    >
      <Icon name={icon} size={17} color={badge ? colors.blue : colors.quietText} />
      <Text style={[styles.toolText, badge ? styles.toolTextActive : null]} numberOfLines={1}>{label}</Text>
      {badge ? <View style={styles.badge}><Text style={styles.badgeText}>{badge}</Text></View> : null}
    </Pressable>
  );
}

export default function MarketplaceScreen({ navigation }) {
  const { colors, type, t, categoryLabel } = usePreferences();
  const styles = useThemedStyles(createStyles);
  const [query, setQuery] = useState('');
  // What the products on screen were asked for; `query` is the text being typed.
  const [request, setRequest] = useState({ q: '', filters: DEFAULT_FILTERS, sort: '' });
  const { q, filters } = request;
  const [catalogState, setCatalogState] = useState({ items: [], categories: [], categoriesTotal: 0, loading: true });
  const catalog = useMemo(() => createCatalog(api, setCatalogState), []);
  const { items: products, loading, error, loadingMore, moreError, categories, categoriesTotal } = catalogState;
  const [refreshing, setRefreshing] = useState(false);
  // The draft is edited in the sheet until "Show N products", with its own counts.
  const [draft, setDraft] = useState(DEFAULT_FILTERS);
  const [counts, setCounts] = useState({ categories: [], total: 0 });
  const [counting, setCounting] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);
  const { viewMode: view, setViewMode: changeView } = usePreferences();

  useEffect(() => {
    catalog.load(request);
  }, [catalog, request]);

  useEffect(() => {
    if (!filterOpen) return undefined;
    let current = true;
    setCounting(true);
    const timer = setTimeout(async () => {
      try {
        const { data } = await api.listCategories(catalogParams({
          q, filters: { category: 'all', price: draft.price, min: draft.min, max: draft.max },
        }));
        if (!current) return;
        setCounts(data);
        setCounting(false);
      } catch {
        // Only a hint: the button still works without the number.
      }
    }, 300);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [filterOpen, q, draft.price, draft.min, draft.max]);

  async function onRefresh() {
    setRefreshing(true);
    try {
      await catalog.refresh();
    } finally {
      setRefreshing(false);
    }
  }

  const draftCount = draft.category === 'all'
    ? counts.total
    : counts.categories.find(({ name }) => name === draft.category)?.count ?? 0;
  const filterCount = activeFilterCount(filters);
  const sort = activeSort(request.sort, q);
  const sortLabel = t(`sortShort.${sort}`);
  const featured = useMemo(
    () => (view === 'featured' ? splitFeatured(products) : { hero: null, side: [], rest: [] }),
    [view, products],
  );

  function openProduct(product) {
    navigation.navigate('ProductDetail', { id: product.id });
  }

  function openFilters() {
    setDraft(filters);
    setCounts({ categories, total: categoriesTotal });
    setFilterOpen(true);
  }

  function applyFilters() {
    setRequest({ ...request, filters: draft });
    setFilterOpen(false);
  }

  // A search keeps the filters. Searching the same text again loads again.
  function submitSearch() {
    setRequest({ ...request, q: query.trim() });
  }

  function chooseSort(value) {
    setRequest({ ...request, sort: value === sortOptions(q)[0] ? '' : value });
    setSortOpen(false);
  }

  const header = (
    <View style={styles.header}>
      <Icon name="bag" size={30} color={colors.blue} />
      <Text style={[type.pageTitle, styles.heading]}>{t('marketplace.title')}</Text>
      <Text style={styles.subtitle}>{t('marketplace.subtitle')}</Text>
      <View style={styles.search}>
        <Icon name="search" size={18} color={colors.iconMuted} />
        <TextInput
          style={styles.searchInput}
          placeholder={t('marketplace.searchPlaceholder')}
          placeholderTextColor={colors.iconMuted}
          value={query}
          onChangeText={setQuery}
          onSubmitEditing={submitSearch}
          returnKeyType="search"
        />
      </View>
      <View style={styles.toolbar}>
        <ToolbarButton
          icon="filter"
          label={t('marketplace.filter')}
          badge={filterCount}
          onPress={openFilters}
          accessibilityLabel={filterCount ? t('marketplace.filterActive', { count: filterCount }) : t('marketplace.filter')}
        />
        <ToolbarButton icon="sort" label={sortLabel} onPress={() => setSortOpen(true)} accessibilityLabel={t('marketplace.sortBy', { label: sortLabel })} />
        <ViewSwitcher value={view} onChange={changeView} />
      </View>
      {featured.hero ? <HeroCard product={featured.hero} onPress={() => openProduct(featured.hero)} /> : null}
    </View>
  );

  return (
    <Screen safeTop padded={false}>
      <FlatList
        // Changing numColumns on the fly isn't supported; a new key remounts the list for each view.
        key={view}
        data={view === 'featured' ? [...featured.side, ...featured.rest] : products}
        keyExtractor={(item) => item.id}
        numColumns={view === 'grid' ? 2 : 1}
        contentContainerStyle={styles.list}
        ListHeaderComponent={header}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        onEndReached={() => { if (!moreError) catalog.loadMore(); }} // after an error, only the button tries again
        onEndReachedThreshold={0.5}
        ListFooterComponent={loadingMore ? (
          <ActivityIndicator style={styles.more} color={colors.blue} accessibilityLabel={t('marketplace.loadingMore')} />
        ) : moreError ? (
          <View style={styles.more}>
            <Text style={styles.errorText} accessibilityRole="alert">{t('marketplace.loadMoreError')}</Text>
            <Button title={t('common.tryAgain')} variant="quiet" onPress={catalog.loadMore} />
          </View>
        ) : null}
        renderItem={({ item }) => (view === 'grid' ? (
          <TouchableOpacity style={styles.cell} onPress={() => openProduct(item)} accessibilityRole="button">
            <GlassCard padding={0} style={styles.card}>
              <View style={styles.clip}>
                <ProductImage uri={item.images?.[0]} height={150} />
                <View style={styles.copy}>
                  {item.category?.name ? <Text style={type.category} numberOfLines={1}>{categoryLabel(item.category.name)}</Text> : null}
                  <Text style={type.cardTitle} numberOfLines={2}>{item.title}</Text>
                  <Text style={type.small} numberOfLines={1}>{storeName(item)}</Text>
                  <Text style={[type.price, styles.price]}>${Number(item.price).toFixed(2)}</Text>
                </View>
              </View>
            </GlassCard>
          </TouchableOpacity>
        ) : (
          <RowCard product={item} compact={view === 'list'} onPress={() => openProduct(item)} />
        ))}
        // Featured with one product has an empty data list but still shows the hero, so check the full list.
        ListEmptyComponent={products.length ? null : error ? (
          <View style={styles.more}>
            <View style={styles.errorBox}>
              <Text style={styles.errorText} accessibilityRole="alert">{error.response?.data?.error || t('marketplace.loadError')}</Text>
            </View>
            <Button title={t('common.tryAgain')} variant="quiet" onPress={catalog.refresh} />
          </View>
        ) : (
          <View style={styles.more}>
            <Text style={styles.empty}>
              {t(loading ? 'marketplace.loadingProducts' : filterCount ? 'marketplace.noMatch' : q ? 'marketplace.noResults' : 'marketplace.noProducts')}
            </Text>
            {!loading && filterCount ? (
              <Button title={t('marketplace.clearFilters')} variant="quiet" onPress={() => setRequest({ ...request, filters: DEFAULT_FILTERS })} />
            ) : null}
          </View>
        )}
      />

      <Sheet visible={filterOpen} title={t('marketplace.filters')} onClose={() => setFilterOpen(false)}>
        <ScrollView style={styles.sheetBody}>
          <Chips
            label={t('marketplace.category')}
            options={[
              { value: 'all', label: `${t('category.allShort')} (${counts.total})` },
              ...counts.categories.map(({ name, count }) => ({ value: name, label: `${categoryLabel(name)} (${count})` })),
            ]}
            value={draft.category}
            onChange={(category) => setDraft((current) => ({ ...current, category }))}
          />
          <Chips
            label={t('marketplace.priceRange')}
            options={PRICE_OPTIONS.map(({ value }) => ({ value, label: t(value === 'custom' ? 'priceShort.custom' : `price.${value}`) }))}
            value={draft.price}
            onChange={(price) => setDraft((current) => ({ ...current, price }))}
          />
          {draft.price === 'custom' ? (
            <View style={styles.budget}>
              <Text style={type.label}>{t('budget.title')}</Text>
              <View style={styles.budgetValues}>
                <View style={styles.budgetValue}>
                  <Text style={styles.budgetValueLabel}>{t('budget.min')}</Text>
                  <Text style={styles.budgetValueText}>{formatBudget(draft.min)}</Text>
                </View>
                <View style={styles.budgetValue}>
                  <Text style={styles.budgetValueLabel}>{t('budget.max')}</Text>
                  <Text style={styles.budgetValueText}>{formatBudget(draft.max)}</Text>
                </View>
              </View>
              <RangeSlider
                min={draft.min}
                max={draft.max}
                limit={PRICE_SLIDER_MAX}
                step={PRICE_SLIDER_STEP}
                formatValue={formatBudget}
                labels={[t('budget.minPrice'), t('budget.maxPrice')]}
                onChange={(range) => setDraft((current) => ({ ...current, ...range }))}
              />
              {/* Five evenly spaced labels line up with 0/25/50/75/100% of the track. */}
              <View style={styles.budgetScale} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                {[0, 125, 250, 375, PRICE_SLIDER_MAX].map((value) => (
                  <Text key={value} style={styles.budgetScaleText}>{formatBudget(value)}</Text>
                ))}
              </View>
            </View>
          ) : null}
        </ScrollView>
        <View style={styles.sheetActions}>
          <Button title={t('common.reset')} variant="quiet" onPress={() => setDraft(DEFAULT_FILTERS)} />
          <Button
            style={styles.sheetPrimary}
            title={t('marketplace.showProducts', { count: counting ? '…' : draftCount })}
            onPress={applyFilters}
          />
        </View>
      </Sheet>

      <Sheet visible={sortOpen} title={t('marketplace.sortSheet')} onClose={() => setSortOpen(false)}>
        <View accessibilityRole="radiogroup">
          {sortOptions(q).map((value) => {
            const selected = value === sort;
            return (
              <Pressable
                key={value}
                onPress={() => chooseSort(value)}
                accessibilityRole="radio"
                accessibilityState={{ selected, checked: selected }}
                style={({ pressed }) => [styles.sortOption, selected && styles.sortOptionSelected, pressed && styles.pressed]}
              >
                <Text style={[styles.sortText, selected && styles.sortTextSelected]}>{t(`sortShort.${value}`)}</Text>
                {selected ? <Icon name="check" size={18} color={colors.blue} strokeWidth={2.2} /> : null}
              </Pressable>
            );
          })}
        </View>
      </Sheet>
    </Screen>
  );
}

const createStyles = (colors, type) => StyleSheet.create({
  // Cells pad 5 each side (instead of row gap) so a lone last card matches the others.
  list: { paddingHorizontal: 11, paddingBottom: 24 },
  header: { alignItems: 'center', marginBottom: 14, marginHorizontal: 5 },
  heading: { marginTop: 6 },
  subtitle: { ...type.small, fontSize: 14, marginTop: 4, textAlign: 'center' },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    alignSelf: 'stretch',
    marginTop: 16,
    paddingHorizontal: 16,
    minHeight: 48,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    backgroundColor: colors.glassFill,
    ...shadow,
  },
  searchInput: { flex: 1, color: colors.ink, fontSize: 14, paddingVertical: 10 },
  toolbar: { flexDirection: 'row', alignSelf: 'stretch', gap: 10, marginTop: 12 },
  toolButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    minHeight: 42,
    paddingHorizontal: 12,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    backgroundColor: colors.glassFill,
    ...shadow,
  },
  toolButtonActive: { borderColor: colors.blue, backgroundColor: colors.blueSoft },
  toolText: { flexShrink: 1, fontSize: 13, fontWeight: '600', color: colors.quietText },
  toolTextActive: { color: colors.blue },
  badge: { minWidth: 18, height: 18, paddingHorizontal: 5, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.blue },
  badgeText: { color: colors.white, fontSize: 11, fontWeight: '700' },
  pressed: { opacity: 0.8 },
  viewSwitcher: {
    flexDirection: 'row',
    gap: 2,
    padding: 3,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    backgroundColor: colors.glassFill,
    ...shadow,
  },
  viewOption: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  viewOptionSelected: { backgroundColor: colors.blueSoft },
  heroCell: { alignSelf: 'stretch', marginTop: 14 },
  heroPill: { position: 'absolute', top: 12, left: 12, paddingHorizontal: 11, paddingVertical: 6, borderRadius: radii.pill, backgroundColor: colors.tabBar },
  heroPillText: { ...type.category, color: colors.blue },
  heroInfo: {
    position: 'absolute',
    left: 12,
    right: 12,
    bottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: radii.input,
    backgroundColor: colors.tabBar,
  },
  flexText: { flex: 1, minWidth: 0 },
  rowCell: { paddingHorizontal: 5, marginBottom: 10 },
  row: { flexDirection: 'row', alignItems: 'center' },
  rowImage: { alignSelf: 'stretch', overflow: 'hidden' },
  rowImageCompact: { alignSelf: 'auto', borderRadius: 12 },
  rowCopy: { gap: 3, padding: 12 },
  rowCopyCompact: { paddingVertical: 0 },
  rowPrice: { marginLeft: 8 },
  // Row cells stretch to the tallest card; the card fills the cell and pins the price to the bottom.
  cell: { width: '50%', paddingHorizontal: 5, marginBottom: 10 },
  card: { flex: 1 },
  clip: { flex: 1, overflow: 'hidden', borderRadius: radii.card },
  copy: { flex: 1, padding: 12, gap: 3 },
  price: { marginTop: 'auto', paddingTop: 6 },
  empty: { ...type.small, fontSize: 14, textAlign: 'center', marginTop: 40 },
  more: { alignItems: 'center', gap: 12, paddingVertical: 16 },
  errorBox: { marginTop: 24, marginHorizontal: 6, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.errorBorder, backgroundColor: colors.errorFill },
  errorText: { color: colors.error, fontSize: 13, textAlign: 'center' },
  sheetRoot: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(20,28,50,0.38)' },
  sheet: {
    maxHeight: '90%',
    paddingHorizontal: 20,
    paddingTop: 8,
    borderTopLeftRadius: radii.panel,
    borderTopRightRadius: radii.panel,
    backgroundColor: colors.surface,
    ...shadow,
  },
  sheetBody: { flexGrow: 0 },
  sheetHandle: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: colors.skeleton, marginBottom: 8 },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
  sheetTitle: { fontSize: 18, fontWeight: '700', color: colors.heading },
  sheetClose: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.quietFill },
  budget: { gap: 10, marginBottom: 14 },
  budgetValues: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  budgetValue: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: radii.input,
    borderWidth: 1,
    borderColor: colors.inputBorder,
    backgroundColor: colors.surface,
  },
  budgetValueLabel: { fontSize: 14, color: colors.ink },
  budgetValueText: { fontSize: 15, fontWeight: '700', color: colors.ink },
  budgetScale: { flexDirection: 'row', justifyContent: 'space-between', marginTop: -4 },
  budgetScaleText: { fontSize: 11, color: colors.muted },
  sheetActions: { flexDirection: 'row', gap: 10, marginTop: 8 },
  sheetPrimary: { flex: 1 },
  sortOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 50,
    paddingHorizontal: 16,
    marginBottom: 8,
    borderRadius: radii.input,
    borderWidth: 1,
    borderColor: colors.quietBorder,
    backgroundColor: colors.quietFill,
  },
  sortOptionSelected: { borderColor: colors.blue, backgroundColor: colors.blueSoft },
  sortText: { fontSize: 14, fontWeight: '600', color: colors.quietText },
  sortTextSelected: { color: colors.blue },
});
