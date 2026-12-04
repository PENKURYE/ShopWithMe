// Marketplace filter, sort and view rules shared by apps/web and apps/mobile. CommonJS so node --test can require it.
const CATEGORY_OPTIONS = [
  { value: 'all', label: 'All' },
  { value: 'Electronics', label: 'Electronics' },
  { value: 'Fashion', label: 'Fashion' },
  { value: 'Home & Living', label: 'Home & Living' },
];

const PRICE_OPTIONS = [
  { value: 'any', label: 'Any price', min: 0, max: Infinity },
  { value: 'under-25', label: 'Under $25', min: 0, max: 25 },
  { value: '25-100', label: '$25 – $100', min: 25, max: 100 },
  { value: '100-500', label: '$100 – $500', min: 100, max: 500 },
  { value: 'over-500', label: '$500 & up', min: 500, max: Infinity },
  { value: 'custom', label: 'Custom' },
];

const SORT_OPTIONS = [
  { value: 'newest', label: 'Newest' },
  { value: 'price-low', label: 'Price: Low to High' },
  { value: 'price-high', label: 'Price: High to Low' },
];

// The custom slider tops out at this value, which means "no upper limit" ($500+), same as web.
const PRICE_SLIDER_MAX = 500;
const PRICE_SLIDER_STEP = 5;

const DEFAULT_FILTERS = { category: 'all', price: 'any', min: 0, max: PRICE_SLIDER_MAX };

function formatBudget(value) {
  return value >= PRICE_SLIDER_MAX ? `$${PRICE_SLIDER_MAX}+` : `$${value}`;
}

function inPriceRange(price, { price: range, min, max }) {
  // Custom bounds are inclusive.
  if (range === 'custom') return price >= min && (max >= PRICE_SLIDER_MAX || price <= max);
  const preset = PRICE_OPTIONS.find((option) => option.value === range) || PRICE_OPTIONS[0];
  // Preset lower bound inclusive, upper exclusive, so $25 lands in exactly one bucket.
  return price >= preset.min && price < preset.max;
}

function filterProducts(products, filters) {
  return products.filter((product) => (
    (filters.category === 'all' || product.category?.name === filters.category)
    && inPriceRange(Number(product.price), filters)
  ));
}

function sortProducts(products, sort) {
  if (sort === 'price-low') return [...products].sort((a, b) => Number(a.price) - Number(b.price));
  if (sort === 'price-high') return [...products].sort((a, b) => Number(b.price) - Number(a.price));
  return [...products].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

const VIEW_MODES = ['grid', 'featured', 'list'];

// Featured view: the first product is the hero, the next two sit beside it, the rest follow.
function splitFeatured(products) {
  return { hero: products[0] || null, side: products.slice(1, 3), rest: products.slice(3) };
}

function activeFilterCount(filters) {
  return (filters.category !== 'all' ? 1 : 0) + (filters.price !== 'any' ? 1 : 0);
}

module.exports = {
  CATEGORY_OPTIONS,
  PRICE_OPTIONS,
  SORT_OPTIONS,
  DEFAULT_FILTERS,
  PRICE_SLIDER_MAX,
  PRICE_SLIDER_STEP,
  formatBudget,
  filterProducts,
  sortProducts,
  activeFilterCount,
  VIEW_MODES,
  splitFeatured,
};
