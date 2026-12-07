const test = require('node:test');
const assert = require('node:assert/strict');
const { ORDER_TRANSITIONS, groupSales, sellerActions, canCancel, hasRefundRequest, activeTotal, formatAddress } = require('@shopwithme/shared');
const { TRANSITIONS } = require('../../../backend/src/utils/orderStatus');
const en = require('@shopwithme/shared/src/i18n/en');
const km = require('@shopwithme/shared/src/i18n/km');

const item = (status, extra = {}) => ({ status, quantity: 1, unitPrice: '10.00', refundReservedQuantity: 0, ...extra });
const withStatus = (...statuses) => statuses.map((status) => item(status));

test('the apps and the server use the same status rules', () => {
  assert.deepEqual(ORDER_TRANSITIONS, TRANSITIONS);
});

test('groupSales uses only the seller\'s own item statuses', () => {
  const order = (id) => ({ id, status: 'PENDING', createdAt: `date-${id}`, buyer: { fullName: 'Dara' }, address: { city: 'Phnom Penh' } });
  const groups = groupSales([
    item('SHIPPED', { id: 'a', orderId: 'o2', order: order('o2') }),
    item('PAID', { id: 'b', orderId: 'o1', order: order('o1') }),
    item('CANCELLED', { id: 'c', orderId: 'o2', order: order('o2') }),
  ]);
  assert.deepEqual(groups.map((g) => [g.orderId, g.status, g.items.map((i) => i.id)]), [['o2', 'SHIPPED', ['a', 'c']], ['o1', 'PAID', ['b']]]);
  assert.equal(groups[0].createdAt, 'date-o2');
  assert.equal(groups[0].buyer.fullName, 'Dara');
  assert.equal(groups[0].address.city, 'Phnom Penh');
  assert.equal(groupSales([item('CANCELLED', { orderId: 'o3', order: order('o3') })])[0].status, 'CANCELLED');
  assert.equal(groupSales([item('DELIVERED', { orderId: 'o4', order: order('o4') }), item('PENDING', { orderId: 'o4', order: order('o4') })])[0].status, 'PENDING');
});

test('sellerActions lists only the steps some item is ready for', () => {
  assert.deepEqual(sellerActions(withStatus('PENDING')), ['PAID', 'SHIPPED']);
  assert.deepEqual(sellerActions(withStatus('SHIPPED', 'CANCELLED')), ['DELIVERED']);
  assert.deepEqual(sellerActions(withStatus('PENDING', 'SHIPPED')), ['PAID', 'SHIPPED', 'DELIVERED']);
  assert.deepEqual(sellerActions(withStatus('DELIVERED')), []);
  // Held by a refund: Ship is offered only if another item can ship.
  assert.deepEqual(sellerActions([item('PENDING', { shippingHeld: true })]), ['PAID']);
  assert.deepEqual(sellerActions([item('PAID', { shippingHeld: true }), item('PAID')]), ['SHIPPED']);
});

test('canCancel follows the rules and is blocked by a refund', () => {
  assert.equal(canCancel(item('PENDING'), 'buyer'), true);
  assert.equal(canCancel(item('PAID'), 'buyer'), false);
  assert.equal(canCancel(item('SHIPPED'), 'seller'), true);
  assert.equal(canCancel(item('DELIVERED'), 'seller'), false);
  for (const actor of ['buyer', 'seller']) assert.equal(canCancel(item('PENDING', { refundReservedQuantity: 1 }), actor), false);
});

test('an item held by a refund says so, since it cannot be cancelled', () => {
  assert.equal(hasRefundRequest(item('PENDING', { refundReservedQuantity: 1 })), true);
  assert.equal(hasRefundRequest(item('PENDING')), false);
});

test('activeTotal leaves out cancelled items', () => {
  const cancelled = item('CANCELLED', { unitPrice: '8.00' });
  assert.equal(activeTotal([item('PENDING', { unitPrice: '12.00' }), item('SHIPPED', { unitPrice: '9.00', quantity: 2 }), cancelled]), 30);
  assert.equal(activeTotal([cancelled]), 0);
});

test('formatAddress joins the filled-in parts in order', () => {
  assert.equal(formatAddress({ label: 'Mom', line1: '12 St', line2: null, city: 'PP', state: '', zip: '12207', country: 'KH', phone: '012' }), '12 St, PP, 12207, KH');
});

test('every v1.4 key has a Khmer translation', () => {
  const keys = Object.keys(en).filter((key) => key.startsWith('delivery.') || ['address.phone', 'cart.phoneNeeded'].includes(key));
  assert.equal(keys.length, 19);
  assert.deepEqual(keys.filter((key) => !km[key]), []);
});
