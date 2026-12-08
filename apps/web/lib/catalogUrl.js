import { DEFAULT_FILTERS, PRICE_OPTIONS, PRICE_SLIDER_MAX, sortOptions } from '@shopwithme/shared';

const text = (value) => (typeof value === 'string' ? value : ''); // a repeated value arrives as an array

function customRange(query) {
  const [min, max] = [query.min, query.max].map((value) => (/^\d+$/.test(text(value)) ? Number(value) : NaN));
  return min >= 0 && min <= max && max <= PRICE_SLIDER_MAX ? { price: 'custom', min, max } : {};
}

// The marketplace address holds the search, filters and sort: { q, filters, sort }, with sort '' for the default.
export function readCatalogUrl(query) {
  const q = text(query.q).trim();
  const price = text(query.price);
  const preset = PRICE_OPTIONS.some((option) => option.value === price) ? { price } : {};
  return {
    q,
    filters: {
      ...DEFAULT_FILTERS,
      category: text(query.category) || DEFAULT_FILTERS.category,
      ...(price === 'custom' ? customRange(query) : preset),
    },
    sort: sortOptions(q).includes(query.sort) ? query.sort : '',
  };
}

export function catalogUrl({ q, filters, sort }) {
  const params = new URLSearchParams();
  if (q) params.set('q', q);
  if (filters.category !== DEFAULT_FILTERS.category) params.set('category', filters.category);
  if (filters.price !== DEFAULT_FILTERS.price) params.set('price', filters.price);
  if (filters.price === 'custom') {
    params.set('min', filters.min);
    params.set('max', filters.max);
  }
  if (sort) params.set('sort', sort);
  const search = params.toString(); // not params.size, which Safari 16 doesn't have
  return search ? `/?${search}` : '/';
}
