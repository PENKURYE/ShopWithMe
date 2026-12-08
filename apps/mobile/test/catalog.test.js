const test = require('node:test');
const assert = require('node:assert/strict');
const { DEFAULT_FILTERS, catalogParams, activeSort, sortOptions, createCatalog, countProducts, createApiClient } = require('@shopwithme/shared');
const en = require('@shopwithme/shared/src/i18n/en');
const km = require('@shopwithme/shared/src/i18n/km');

const filters = (changes) => ({ ...DEFAULT_FILTERS, ...changes });
const tick = () => new Promise((resolve) => { setImmediate(resolve); });

test('each price range becomes the right limits', () => {
  const limits = (changes) => catalogParams({ filters: filters(changes) });
  assert.deepEqual(limits({ price: 'under-25' }), { belowPrice: 25 });
  assert.deepEqual(limits({ price: '25-100' }), { minPrice: 25, belowPrice: 100 });
  assert.deepEqual(limits({ price: 'over-500' }), { minPrice: 500 });
  assert.deepEqual(limits({ price: 'custom', min: 25, max: 100 }), { minPrice: 25, maxPrice: 100 });
  assert.deepEqual(limits({ price: 'custom', min: 25, max: 500 }), { minPrice: 25 }); // 500 means $500+
});

test('defaults send nothing, and the rest is passed on', () => {
  assert.deepEqual(catalogParams({ q: ' ', filters: DEFAULT_FILTERS, sort: '', page: 1 }), {});
  assert.deepEqual(catalogParams({ q: ' phone ', filters: filters({ category: 'Toys' }), sort: 'price-low', page: 3 }), {
    q: 'phone', category: 'Toys', sort: 'price-low', page: 3,
  });
});

test('best match is offered and used only with a search', () => {
  assert.deepEqual([activeSort('', ''), activeSort('', 'phone'), activeSort('best', ''), activeSort('newest', 'phone'), activeSort('price-low', '')],
    ['newest', 'best', 'newest', 'newest', 'price-low']);
  assert.deepEqual(sortOptions(''), ['newest', 'price-low', 'price-high']);
  assert.deepEqual(sortOptions('phone'), ['best', 'newest', 'price-low', 'price-high']);
  // Choosing best match without a search, or keeping it after clearing one, never reaches the server.
  assert.deepEqual(catalogParams({ q: '', filters: DEFAULT_FILTERS, sort: 'best' }), {});
});

// An API whose replies are released by the test, in any order.
function fakeApi() {
  const products = [];
  const categories = [];
  const call = (list) => (params) => new Promise((resolve, reject) => { list.push({ params, reply: (data) => resolve({ data }), fail: reject }); });
  return { products, categories, listProducts: call(products), listCategories: call(categories) };
}
const items = (from, to) => Array.from({ length: to - from + 1 }, (_, index) => ({ id: `p${from + index}` }));
const ids = (list) => list.map((item) => item.id);
function open(api) {
  const seen = {};
  const catalog = createCatalog(api, (state) => { seen.state = state; });
  return { catalog, seen };
}
const request = (changes = {}) => ({ q: '', filters: DEFAULT_FILTERS, sort: '', ...changes });

test('an older reply never replaces a newer one', async () => {
  const api = fakeApi();
  const { catalog, seen } = open(api);
  catalog.load(request({ q: 'old' }));
  catalog.load(request({ q: 'new' }));
  api.products[1].reply({ items: items(1, 2), total: 2 });
  api.categories[1].reply({ categories: [{ name: 'New', count: 2 }], total: 2 });
  await tick();
  api.products[0].reply({ items: items(8, 9), total: 2 });
  api.categories[0].reply({ categories: [{ name: 'Old', count: 2 }], total: 2 });
  await tick();
  assert.deepEqual(ids(seen.state.items), ['p1', 'p2']);
  assert.equal(seen.state.categories[0].name, 'New');
  assert.equal(seen.state.loading, false);
});

test('a filter change cancels a running load more, and old products are not shown under new filters', async () => {
  const api = fakeApi();
  const { catalog, seen } = open(api);
  catalog.load(request());
  api.products[0].reply({ items: items(1, 20), total: 45 });
  await tick();
  catalog.loadMore();
  assert.equal(seen.state.loadingMore, true);
  catalog.load(request({ filters: filters({ category: 'Toys' }) }));
  assert.deepEqual(seen.state.items, []);
  assert.equal(seen.state.loadingMore, false);
  api.products[1].reply({ items: items(21, 40), total: 45 });
  api.products[2].reply({ items: items(50, 51), total: 2 });
  await tick();
  assert.deepEqual(ids(seen.state.items), ['p50', 'p51']);
});

test('load more adds pages one at a time, shows a repeated product once, and stops at the end', async () => {
  const api = fakeApi();
  const { catalog, seen } = open(api);
  catalog.load(request({ q: 'phone' }));
  catalog.loadMore(); // ignored while the first page loads
  api.products[0].reply({ items: items(1, 20), total: 41 });
  await tick();
  assert.equal(seen.state.hasMore, true);
  catalog.loadMore();
  catalog.loadMore();
  assert.equal(api.products.length, 2);
  assert.deepEqual(api.products[1].params, { q: 'phone', page: 2 });
  api.products[1].reply({ items: items(20, 39), total: 41 });
  await tick();
  assert.deepEqual(ids(seen.state.items), ids(items(1, 39)));
  catalog.loadMore();
  api.products[2].reply({ items: items(40, 41), total: 41 });
  await tick();
  assert.equal(seen.state.items.length, 41);
  assert.equal(seen.state.hasMore, false);
  catalog.loadMore();
  assert.equal(api.products.length, 3);
});

test('a failed load more keeps the products and can be tried again', async () => {
  const api = fakeApi();
  const { catalog, seen } = open(api);
  catalog.load(request());
  api.products[0].reply({ items: items(1, 20), total: 25 });
  await tick();
  catalog.loadMore();
  api.products[1].fail(new Error('offline'));
  await tick();
  assert.equal(seen.state.items.length, 20);
  assert.equal(seen.state.moreError.message, 'offline');
  catalog.loadMore();
  assert.equal(seen.state.moreError, null);
  assert.equal(api.products[2].params.page, 2);
  api.products[2].reply({ items: items(21, 25), total: 25 });
  await tick();
  assert.equal(seen.state.items.length, 25);
});

test('a failed first load shows the error, a refresh keeps the products meanwhile, and failed counts do no harm', async () => {
  const api = fakeApi();
  const { catalog, seen } = open(api);
  catalog.load(request());
  api.products[0].fail(new Error('offline'));
  api.categories[0].fail(new Error('offline'));
  await tick();
  assert.equal(seen.state.error.message, 'offline');
  assert.deepEqual([seen.state.loading, seen.state.categories], [false, []]);
  catalog.load(request());
  api.products[1].reply({ items: items(1, 3), total: 3 });
  await tick();
  const refreshed = catalog.refresh();
  assert.equal(seen.state.items.length, 3);
  api.products[2].reply({ items: items(0, 3), total: 4 });
  await refreshed;
  assert.equal(seen.state.items.length, 4);
});

test('counts follow the search and price but not the chosen category', () => {
  const api = fakeApi();
  open(api).catalog.load(request({ q: 'phone', sort: 'price-low', filters: filters({ category: 'Toys', price: 'under-25' }) }));
  assert.deepEqual(api.categories[0].params, { q: 'phone', belowPrice: 25 });
});

test('countProducts asks for the number only', async () => {
  const api = fakeApi();
  const counted = countProducts(api, { q: 'phone', filters: filters({ category: 'Toys' }) });
  assert.deepEqual(api.products[0].params, { q: 'phone', category: 'Toys', pageSize: 1 });
  api.products[0].reply({ items: [], total: 12 });
  assert.equal(await counted, 12);
});

test('listCategories uses the public route', async () => {
  const api = createApiClient({ baseURL: 'http://example.invalid/api' });
  let seen;
  api.raw.defaults.adapter = async (config) => { seen = config; return { data: {}, status: 200, headers: {}, config }; };
  await api.listCategories({ q: 'a' });
  assert.deepEqual([seen.url, seen.params], ['/products/categories', { q: 'a' }]);
});

test('every v1.4.5 key has a Khmer translation', () => {
  const keys = ['sort.best', 'sortShort.best', 'marketplace.showing', 'marketplace.loadMore', 'marketplace.loadingMore',
    'marketplace.loadMoreError', 'marketplace.clearFilters', 'productForm.categoryRequired'];
  assert.deepEqual(keys.filter((key) => !en[key] || !km[key]), []);
  for (const dictionary of [en, km]) assert.match(dictionary['marketplace.showing'], /\{shown\}.*\{total\}|\{total\}.*\{shown\}/);
});
