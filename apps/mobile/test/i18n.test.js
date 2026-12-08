const test = require('node:test');
const assert = require('node:assert/strict');
const { LOCALES, translate, pickLocale, categoryLabelKey } = require('@shopwithme/shared');
const en = require('@shopwithme/shared/src/i18n/en');
const km = require('@shopwithme/shared/src/i18n/km');

test('translate: Khmer when present, else English, else the key', () => {
  assert.equal(translate('km', 'marketplace.title'), km['marketplace.title']);
  assert.notEqual(km['marketplace.title'], en['marketplace.title']);
  assert.equal(translate('km', 'missing.everywhere'), 'missing.everywhere');
  assert.equal(translate('xx', 'marketplace.title'), en['marketplace.title']);
  // A key only English has falls back to English.
  const onlyEnglish = Object.keys(en).find((key) => !(key in km));
  if (onlyEnglish) assert.equal(translate('km', onlyEnglish), en[onlyEnglish]);
});

test('translate fills {name} blanks and picks _one / _other by count', () => {
  assert.equal(translate('en', 'marketplace.showProducts', { count: 1 }), 'Show 1 product');
  assert.equal(translate('en', 'marketplace.showProducts', { count: 8 }), 'Show 8 products');
  assert.equal(translate('en', 'marketplace.showProducts', { count: 0 }), 'Show 0 products');
  assert.match(translate('km', 'marketplace.showProducts', { count: 8 }), /8/);
});

test('pickLocale: saved choice, else Khmer phone, else English', () => {
  assert.equal(pickLocale('km', ['en-US']), 'km');
  assert.equal(pickLocale(null, ['km-KH', 'en-US']), 'km');
  assert.equal(pickLocale('xx', ['fr-FR']), 'en');
  assert.equal(pickLocale(undefined, []), 'en');
});

test('locales and category labels', () => {
  assert.deepEqual(LOCALES, [{ code: 'en', label: 'English' }, { code: 'km', label: 'ខ្មែរ' }]);
  assert.equal(categoryLabelKey('Home & Living'), 'category.home');
  assert.equal(categoryLabelKey('Something new'), null);
  assert.equal(categoryLabelKey('constructor'), null); // names can come from the page address
  for (const name of ['Beauty', 'Electronics', 'Fashion', 'Home & Living', 'Sports', 'Toys', 'Other']) {
    assert.equal(en[categoryLabelKey(name)], name);
    assert.ok(km[categoryLabelKey(name)], name);
  }
});

test('every Khmer key exists in English', () => {
  assert.deepEqual(Object.keys(km).filter((key) => !(key in en)), []);
});
