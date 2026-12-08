const test = require('node:test');
const assert = require('node:assert/strict');
const { DEFAULT_FILTERS } = require('@shopwithme/shared');
const { catalogUrl, readCatalogUrl } = require('../lib/catalogUrl');

const defaults = { q: '', filters: DEFAULT_FILTERS, sort: '' };
// Next.js gives repeated values as an array.
const read = (url) => {
  const query = {};
  for (const [key, value] of new URL(url, 'http://localhost').searchParams) query[key] = key in query ? [].concat(query[key], value) : value;
  return readCatalogUrl(query);
};

test('reading an address gives back what was written', () => {
  const cases = [
    defaults,
    { ...defaults, q: 'red & blue 100%' },
    { ...defaults, q: 'ទូរស័ព្ទ', sort: 'newest' },
    { ...defaults, filters: { ...DEFAULT_FILTERS, category: 'Home & Living', price: '25-100' }, sort: 'price-low' },
    { ...defaults, filters: { ...DEFAULT_FILTERS, price: 'custom', min: 25, max: 100 } },
    { ...defaults, filters: { ...DEFAULT_FILTERS, price: 'custom', min: 0, max: 500 } },
  ];
  for (const state of cases) assert.deepEqual(read(catalogUrl(state)), state, catalogUrl(state));
});

test('defaults give a plain address', () => {
  assert.equal(catalogUrl(defaults), '/');
  assert.equal(catalogUrl({ q: 'phone', filters: { ...DEFAULT_FILTERS, category: 'Electronics' }, sort: 'price-low' }), '/?q=phone&category=Electronics&sort=price-low');
});

test('works in browsers without URLSearchParams.size', (t) => {
  const size = Object.getOwnPropertyDescriptor(URLSearchParams.prototype, 'size');
  delete URLSearchParams.prototype.size;
  t.after(() => Object.defineProperty(URLSearchParams.prototype, 'size', size));
  assert.equal(catalogUrl({ ...defaults, q: 'phone' }), '/?q=phone');
  assert.equal(catalogUrl(defaults), '/');
});

test('odd values become the defaults', () => {
  for (const query of ['?q=a&q=b', '?category=a&category=b', '?price=cheap', '?price=custom', '?price=custom&min=abc&max=5',
    '?price=custom&min=100&max=25', '?price=custom&min=-5&max=25', '?price=custom&min=0&max=9999', '?price=custom&min=1.5&max=25', '?sort=toString']) {
    assert.deepEqual(read(`/${query}`), defaults, query);
  }
  assert.equal(read('/?sort=best').sort, ''); // best match needs a search
});
