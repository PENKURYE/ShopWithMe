const test = require('node:test');
const assert = require('node:assert/strict');
const { quantityError, maxQuantity } = require('../src/services/quantity');

const tracked = { trackInventory: true, stock: 3 };
const untracked = { trackInventory: false, stock: 0 };

test('quantityError matches the web product page rules', () => {
  assert.equal(quantityError(1, tracked), null);
  assert.equal(quantityError(3, tracked), null);
  assert.equal(quantityError(4, tracked), 'Only 3 available.');
  assert.equal(quantityError(0, tracked), 'Choose a quantity of at least 1.');
  assert.equal(quantityError(1.5, tracked), 'Choose a quantity of at least 1.');
  assert.equal(quantityError(50, untracked), null);
});

test('maxQuantity caps tracked stock and leaves untracked products open', () => {
  assert.equal(maxQuantity(tracked), 3);
  assert.equal(maxQuantity({ trackInventory: true, stock: 0 }), 0);
  assert.equal(maxQuantity(untracked), Infinity);
  assert.equal(maxQuantity(undefined), Infinity);
});

test('quantityError speaks Khmer when asked', () => {
  const { translate } = require('@shopwithme/shared');
  assert.equal(quantityError(0, tracked, 'km'), translate('km', 'quantity.min'));
  assert.equal(quantityError(4, tracked, 'km'), translate('km', 'quantity.max', { count: 3 }));
  assert.notEqual(quantityError(0, tracked, 'km'), quantityError(0, tracked));
});
