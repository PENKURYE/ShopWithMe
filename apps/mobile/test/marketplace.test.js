const test = require('node:test');
const assert = require('node:assert/strict');
const { DEFAULT_FILTERS, formatBudget, splitFeatured, activeFilterCount } = require('@shopwithme/shared');

const products = ['a', 'b', 'c', 'd'].map((id) => ({ id }));
const ids = (list) => list.map((product) => product.id);

test('budget text and active filter count', () => {
  assert.equal(formatBudget(500), '$500+');
  assert.equal(formatBudget(125), '$125');
  assert.equal(activeFilterCount(DEFAULT_FILTERS), 0);
  assert.equal(activeFilterCount({ ...DEFAULT_FILTERS, category: 'Fashion', price: 'custom' }), 2);
});

test('splitFeatured: first product is the hero, next two are side cards, the rest follow', () => {
  const shape = ({ hero, side, rest }) => ({ hero: hero && hero.id, side: ids(side), rest: ids(rest) });
  assert.deepEqual(shape(splitFeatured([])), { hero: null, side: [], rest: [] });
  assert.deepEqual(shape(splitFeatured(products.slice(0, 1))), { hero: 'a', side: [], rest: [] });
  assert.deepEqual(shape(splitFeatured(products)), { hero: 'a', side: ['b', 'c'], rest: ['d'] });
});
