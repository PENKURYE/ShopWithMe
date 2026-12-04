const test = require('node:test');
const assert = require('node:assert/strict');
const { DEFAULT_FILTERS, formatBudget, splitFeatured, filterProducts, sortProducts, activeFilterCount } = require('@shopwithme/shared');

const products = [
  { id: 'a', price: '0.20', category: { name: 'Electronics' }, createdAt: '2026-01-01' },
  { id: 'b', price: '25', category: { name: 'Fashion' }, createdAt: '2026-03-01' },
  { id: 'c', price: '64', category: { name: 'Home & Living' }, createdAt: '2026-02-01' },
  { id: 'd', price: '600', category: null, createdAt: '2026-04-01' },
];
const ids = (list) => list.map((product) => product.id);

test('category and preset price ranges', () => {
  assert.deepEqual(ids(filterProducts(products, DEFAULT_FILTERS)), ['a', 'b', 'c', 'd']);
  assert.deepEqual(ids(filterProducts(products, { ...DEFAULT_FILTERS, category: 'Fashion' })), ['b']);
  assert.deepEqual(ids(filterProducts(products, { ...DEFAULT_FILTERS, price: 'under-25' })), ['a']);
  assert.deepEqual(ids(filterProducts(products, { ...DEFAULT_FILTERS, price: '25-100' })), ['b', 'c']);
  assert.deepEqual(ids(filterProducts(products, { ...DEFAULT_FILTERS, price: 'over-500' })), ['d']);
});

test('custom slider range is inclusive and the top value means no upper limit', () => {
  const custom = (min, max) => ids(filterProducts(products, { ...DEFAULT_FILTERS, price: 'custom', min, max }));
  assert.deepEqual(custom(25, 64), ['b', 'c']);
  assert.deepEqual(custom(100, 500), ['d']);
  assert.deepEqual(custom(0, 500), ['a', 'b', 'c', 'd']);
  assert.deepEqual(custom(0, 495), ['a', 'b', 'c']);
  assert.equal(formatBudget(500), '$500+');
  assert.equal(formatBudget(125), '$125');
});

test('sorting and active filter count', () => {
  assert.deepEqual(ids(sortProducts(products, 'newest')), ['d', 'b', 'c', 'a']);
  assert.deepEqual(ids(sortProducts(products, 'price-low')), ['a', 'b', 'c', 'd']);
  assert.deepEqual(ids(sortProducts(products, 'price-high')), ['d', 'c', 'b', 'a']);
  assert.equal(activeFilterCount(DEFAULT_FILTERS), 0);
  assert.equal(activeFilterCount({ ...DEFAULT_FILTERS, category: 'Fashion', price: 'custom' }), 2);
});

test('splitFeatured: first product is the hero, next two are side cards, the rest follow', () => {
  const shape = ({ hero, side, rest }) => ({ hero: hero && hero.id, side: ids(side), rest: ids(rest) });
  assert.deepEqual(shape(splitFeatured([])), { hero: null, side: [], rest: [] });
  assert.deepEqual(shape(splitFeatured(products.slice(0, 1))), { hero: 'a', side: [], rest: [] });
  assert.deepEqual(shape(splitFeatured(products)), { hero: 'a', side: ['b', 'c'], rest: ['d'] });
});
