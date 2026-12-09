const test = require('node:test');
const assert = require('node:assert/strict');
const { transitionsFor, groupSales, sellerActions, canCancel, hasRefundRequest, activeTotal, formatAddress, trackingHost, historyLines } = require('@shopwithme/shared');
const server = require('../../../backend/src/utils/orderStatus');
const en = require('@shopwithme/shared/src/i18n/en');
const km = require('@shopwithme/shared/src/i18n/km');

const item = (status, extra = {}) => ({ status, quantity: 1, unitPrice: '10.00', refundReservedQuantity: 0, order: { payBy: null }, ...extra });
const charged = { order: { payBy: '2026-12-11T00:00:00Z' } }; // orders from v1.6 on
const withStatus = (...statuses) => statuses.map((status) => item(status));

test('the apps and the server use the same status rules', () => {
  for (const order of [{ payBy: null }, charged.order]) assert.deepEqual(transitionsFor(order), server.transitionsFor(order));
  assert.notDeepEqual(transitionsFor({ payBy: null }), transitionsFor(charged.order));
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
  // Only the server marks a charged order paid.
  assert.deepEqual(sellerActions([item('PENDING', charged)]), []);
  assert.deepEqual(sellerActions([item('PAID', charged)]), ['SHIPPED']);
  // Held by a refund: Ship is offered only if another item can ship.
  assert.deepEqual(sellerActions([item('PENDING', { shippingHeld: true })]), ['PAID']);
  assert.deepEqual(sellerActions([item('PAID', { shippingHeld: true }), item('PAID')]), ['SHIPPED']);
});

test('canCancel follows the rules and is blocked by a refund', () => {
  const old = { payBy: null };
  assert.equal(canCancel(item('PENDING'), 'buyer', old), true);
  assert.equal(canCancel(item('PAID'), 'buyer', old), false);
  assert.equal(canCancel(item('SHIPPED'), 'seller', old), true);
  assert.equal(canCancel(item('DELIVERED'), 'seller', old), false);
  // An unpaid order is cancelled as a whole. A paid item can be cancelled until it ships.
  assert.equal(canCancel(item('PENDING'), 'buyer', charged.order), false);
  assert.equal(canCancel(item('PAID'), 'buyer', charged.order), true);
  assert.equal(canCancel(item('SHIPPED'), 'buyer', charged.order), false);
  for (const actor of ['buyer', 'seller']) assert.equal(canCancel(item('PENDING', { refundReservedQuantity: 1 }), actor, old), false);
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
  assert.equal(keys.length, 21); // v1.7 added delivery.trackingLink and delivery.trackOn
  assert.deepEqual(keys.filter((key) => !km[key]), []);
});

test('trackingHost only trusts plain https links', () => {
  assert.equal(trackingHost('https://www.jtexpress.com.kh/track?no=1'), 'jtexpress.com.kh');
  assert.equal(trackingHost('HTTPS://VET.com.kh'), 'VET.com.kh');
  for (const bad of [null, '', 'http://a.com', 'javascript:alert(1)', 'https://aba.com.kh@evil.example', 'https://\u0430ba.com.kh/x', 'https://aba.com.kh\u2215evil.example', 'https:/aba.com.kh', 'https://evil.com\\@aba.com.kh', 'https://.', 'https://aba.com.kh\\.evil.example', 'https://a.com/x y']) assert.equal(trackingHost(bad), null, bad);
});

test('the server saves exactly the tracking links the apps show', () => {
  for (const url of ['https://www.jtexpress.com.kh/track?no=1', 'https://a.com', 'https://a.com:8080/x#y', 'http://a.com', 'javascript:alert(1)', 'https://aba.com.kh@evil.example', 'https://\u0430ba.com.kh/x', 'https://aba.com.kh\u2215evil.example', 'https:/aba.com.kh', 'https://evil.com\\@aba.com.kh', 'https://.', 'https://aba.com.kh\\.evil.example', 'https://a.com/x y']) {
    assert.equal(!server.parseShipment({ trackingUrl: url }).error, Boolean(trackingHost(url)), url);
  }
});

test('historyLines names the items and who cancelled', () => {
  const order = {
    items: [{ id: 'a', product: { title: 'Shirt' } }, { id: 'b', product: { title: 'Hat' } }],
    history: [
      { at: '2026-12-12T09:00:00.000Z', event: 'PLACED', by: 'you', itemIds: [] },
      { at: '2026-12-12T09:04:00.000Z', event: 'SHIPPED', by: 'seller', itemIds: ['a', 'b'] },
      { at: '2026-12-12T09:06:00.000Z', event: 'CANCELLED', by: 'seller', itemIds: ['a'] },
    ],
  };
  assert.deepEqual(historyLines(order).map(({ key, titles }) => [key, titles]), [
    ['history.PLACED', []], ['history.SHIPPED', ['Shirt', 'Hat']], ['history.CANCELLED.seller', ['Shirt']],
  ]);
  assert.deepEqual(historyLines({ items: [] }), []);
});
