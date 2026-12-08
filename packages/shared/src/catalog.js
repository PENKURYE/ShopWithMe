// Loads the marketplace for apps/web and apps/mobile. The server searches, filters and sorts.
const { PRICE_OPTIONS, PRICE_SLIDER_MAX } = require('./marketplace');

const PAGE_SIZE = 20; // the server's default

// `sort` is '' until the buyer chooses one: best match with a search, newest without.
function sortOptions(q) {
  return [...(q ? ['best'] : []), 'newest', 'price-low', 'price-high'];
}

function activeSort(sort, q) {
  const options = sortOptions(q);
  return options.includes(sort) ? sort : options[0];
}

function priceLimits({ price, min, max }) {
  // Custom bounds are inclusive; presets exclude the upper one, so $25 lands in exactly one range.
  if (price === 'custom') return { minPrice: min || undefined, maxPrice: max >= PRICE_SLIDER_MAX ? undefined : max };
  const preset = PRICE_OPTIONS.find((option) => option.value === price) || PRICE_OPTIONS[0];
  return { minPrice: preset.min || undefined, belowPrice: preset.max === Infinity ? undefined : preset.max };
}

// Search, filters, sort and page -> values for api.listProducts, without the defaults.
function catalogParams({ q = '', filters, sort = '', page = 1 }) {
  const search = q.trim();
  const params = {
    q: search || undefined,
    category: filters.category === 'all' ? undefined : filters.category,
    ...priceLimits(filters),
    sort: sort && activeSort(sort, search) !== sortOptions(search)[0] ? sort : undefined,
    page: page > 1 ? page : undefined,
  };
  return Object.fromEntries(Object.entries(params).filter(([, value]) => value !== undefined));
}

async function countProducts(api, { q, filters }) {
  const { data } = await api.listProducts({ ...catalogParams({ q, filters }), pageSize: 1 });
  return data.total;
}

// Calls onChange with the new state after every step. A reply to anything but the latest load is ignored.
function createCatalog(api, onChange) {
  let state = {
    items: [], total: 0, hasMore: false, loading: true, error: null, loadingMore: false, moreError: null,
    categories: [], categoriesTotal: 0,
  };
  let run = 0;
  let page = 1;
  let request;

  function set(changes) {
    state = { ...state, ...changes };
    onChange(state);
  }

  async function loadCategories(current) {
    const { q, filters } = request;
    try {
      const { data } = await api.listCategories(catalogParams({ q, filters: { ...filters, category: 'all' } }));
      if (current === run) set({ categories: data.categories, categoriesTotal: data.total });
    } catch {
      // The products show their own error; without new counts the old ones stay.
    }
  }

  async function loadFirstPage() {
    run += 1;
    const current = run;
    set({ loading: true, error: null, loadingMore: false, moreError: null });
    loadCategories(current);
    try {
      const { data } = await api.listProducts(catalogParams(request));
      if (current !== run) return;
      page = 1;
      set({ items: data.items, total: data.total, hasMore: PAGE_SIZE < data.total, loading: false });
    } catch (error) {
      if (current === run) set({ items: [], total: 0, hasMore: false, loading: false, error });
    }
  }

  return {
    // request: { q, filters, sort }
    load(next) {
      request = next;
      state = { ...state, items: [], total: 0, hasMore: false };
      return loadFirstPage();
    },
    // The same request again, keeping the products on screen until the new ones arrive.
    refresh: loadFirstPage,
    async loadMore() {
      if (state.loading || state.loadingMore || !state.hasMore) return;
      const current = run;
      const next = page + 1;
      set({ loadingMore: true, moreError: null });
      try {
        const { data } = await api.listProducts(catalogParams({ ...request, page: next }));
        if (current !== run) return;
        page = next;
        // A product added meanwhile pushes others onto the next page, where they come again.
        const shown = new Set(state.items.map((item) => item.id));
        set({
          items: [...state.items, ...data.items.filter((item) => !shown.has(item.id))],
          total: data.total,
          hasMore: data.items.length > 0 && next * PAGE_SIZE < data.total,
          loadingMore: false,
        });
      } catch (error) {
        if (current === run) set({ loadingMore: false, moreError: error });
      }
    },
  };
}

module.exports = { sortOptions, activeSort, catalogParams, countProducts, createCatalog };
