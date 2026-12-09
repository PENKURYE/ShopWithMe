const test = require('node:test');
const assert = require('node:assert/strict');
const { formatStatus, refundableItems, notificationTarget } = require('../src/services/orderSupport');

const order = (id, items, status = 'PAID') => ({ id, status, items });
const item = (id, quantity, status = 'PAID') => ({ id, quantity, status, unitPrice: '10.00' });
const refund = (orderItemId, quantity, status) => ({ orderItemId, quantity, status });

test('formatStatus matches the web labels', () => {
  assert.equal(formatStatus('UNDER_REVIEW'), 'Under Review');
  assert.equal(formatStatus('REFUNDED'), 'Refunded');
});

test('refundableItems subtracts active refunds and ignores closed ones', () => {
  const orders = [order('o1', [item('a', 3)])];
  const [a] = refundableItems(orders, [refund('a', 1, 'SUBMITTED'), refund('a', 1, 'CANCELLED'), refund('a', 1, 'REJECTED')]);
  assert.equal(a.available, 2);
  assert.equal(a.order.id, 'o1');
});

test('refundableItems drops cancelled items, cancelled orders and fully refunded items', () => {
  const orders = [
    order('o1', [item('a', 1, 'CANCELLED'), item('b', 2)]),
    order('o2', [item('c', 1)], 'CANCELLED'),
  ];
  assert.deepEqual(refundableItems(orders, [refund('b', 2, 'REFUNDED')]), []);
  assert.deepEqual(refundableItems(orders, []).map((entry) => entry.id), ['b']);
});

test('notificationTarget opens the matching screen inside the Profile tab, above Profile', () => {
  assert.deepEqual(notificationTarget({ resourceType: 'supportTicket', resourceId: 't1' }), { screen: 'Profile', params: { screen: 'SupportTicket', params: { ticketId: 't1' }, initial: false } });
  assert.deepEqual(notificationTarget({ resourceType: 'refundRequest', resourceId: 'r1' }), { screen: 'Profile', params: { screen: 'Refunds', initial: false } });
  assert.deepEqual(notificationTarget({ resourceType: 'warrantyClaim', resourceId: 'w1' }), { screen: 'Profile', params: { screen: 'Warranties', initial: false } });
  assert.equal(notificationTarget({ resourceType: 'other' }), null);
});

test('notificationTarget opens only screens that exist in the current mode', () => {
  assert.deepEqual(notificationTarget({ resourceType: 'order' }), { screen: 'Orders' });
  assert.deepEqual(notificationTarget({ resourceType: 'sale' }, 'seller'), { screen: 'Sales' });
  assert.equal(notificationTarget({ resourceType: 'sale' }, 'buyer'), null);
});

test('notificationTarget opens the seller screens in seller mode', () => {
  const inProfile = (screen, params) => ({ screen: 'Profile', params: { screen, ...(params && { params }), initial: false } });
  assert.deepEqual(notificationTarget({ resourceType: 'supportTicket', resourceId: 't1' }, 'seller'), inProfile('SellerSupportTicket', { ticketId: 't1' }));
  assert.deepEqual(notificationTarget({ resourceType: 'refundRequest', resourceId: 'r1' }, 'seller'), inProfile('SellerRefunds'));
  assert.deepEqual(notificationTarget({ resourceType: 'warrantyClaim', resourceId: 'w1' }, 'seller'), inProfile('SellerWarranties'));
  assert.equal(notificationTarget({ resourceType: 'order' }, 'seller'), null);
});

test('a seller opening their own purchase ticket gets the buyer conversation', () => {
  const { ticketScreenFor } = require('../src/services/orderSupport');
  assert.equal(ticketScreenFor({ buyerId: 'me', sellerId: 'shop' }, 'me'), 'SupportTicket');
  assert.equal(ticketScreenFor({ buyerId: 'customer', sellerId: 'me' }, 'me'), 'SellerSupportTicket');
});
