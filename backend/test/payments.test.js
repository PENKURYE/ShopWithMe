const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { load, call, fakeDb, product, setEnv } = require('./helpers');

// --- Money ---

test('cents are exact', () => {
  const { toMinor } = require('../src/utils/money');
  assert.equal(toMinor('0.1') + toMinor('0.2'), 30);
  assert.equal(toMinor('19.99') * 3, 5997);
  assert.equal(toMinor(600), 60000);
  assert.equal(toMinor('12.50'), 1250);
  for (const bad of ['1.005', '1e3', '-1', '', ' ', null, undefined, NaN, {}]) assert.equal(toMinor(bad), null);
});

test('commission rounds half up', () => {
  const { commissionMinor } = require('../src/utils/money');
  assert.equal(commissionMinor(1010, 500), 51); // 50.5
  assert.equal(commissionMinor(1009, 500), 50); // 50.45
  assert.equal(commissionMinor(1010, 0), 0);
  assert.equal(commissionMinor(2147483647, 10000), 2147483647);
});

// --- Choosing the payment company ---

test('payments are off without the setting', (t) => {
  const { getProvider } = require('../src/payments/provider');
  for (const PAYMENTS of [undefined, '']) {
    setEnv(t, { PAYMENTS });
    assert.equal(getProvider(), null);
  }
});

test('test payments are refused in production, and so is an unknown setting', (t) => {
  const { getProvider } = require('../src/payments/provider');
  setEnv(t, { PAYMENTS: 'test', NODE_ENV: undefined });
  assert.equal(getProvider().name, 'test');
  setEnv(t, { NODE_ENV: 'production' });
  assert.throws(getProvider, /production/);
  setEnv(t, { PAYMENTS: 'tset', NODE_ENV: undefined });
  assert.throws(getProvider, /PAYMENTS/);
});

// --- The pretend payment company ---

const newPayment = (amountMinor = 4500) => ({ code: crypto.randomBytes(32).toString('hex'), tranId: crypto.randomBytes(10).toString('hex'), amountMinor });
const company = () => require('../src/payments/testProvider');

test('the pretend company pays, declines and closes', async () => {
  const pays = newPayment();
  assert.equal((await company().check(pays)).status, 'NOT_FOUND');
  company().form(pays);
  assert.equal((await company().check(pays)).status, 'OPEN');
  company().act(pays, 'pay');
  const paid = await company().check(pays);
  assert.deepEqual([paid.status, paid.amountMinor, paid.refundedMinor], ['PAID', 4500, 0]);
  assert.ok(paid.approvalCode);
  company().act(pays, 'fail');
  await company().close(pays);
  assert.equal((await company().check(pays)).status, 'PAID', 'money that arrived stays');

  const declined = newPayment();
  company().act(declined, 'fail');
  assert.equal((await company().check(declined)).status, 'DECLINED');

  const closed = newPayment();
  company().form(closed);
  await company().close(closed);
  company().act(closed, 'pay');
  assert.equal((await company().check(closed)).status, 'CLOSED');

  // Closing a payment whose form was never sent does nothing, so it can still be paid late.
  const late = newPayment();
  await company().close(late);
  company().act(late, 'pay');
  assert.equal((await company().check(late)).status, 'PAID');
});

test('the pretend company refunds at most what was paid', async () => {
  const payment = newPayment(1000);
  await assert.rejects(() => company().refund(payment, 100), 'nothing was paid');
  company().act(payment, 'pay');
  assert.deepEqual(await company().refund(payment, 600), { result: 'DONE' });
  const refused = await company().refund(payment, 401);
  assert.equal(refused.result, 'REFUSED');
  assert.ok(refused.reason);
  assert.deepEqual(await company().refund(payment, 400), { result: 'DONE' });
  const after = await company().check(payment);
  assert.deepEqual([after.status, after.refundedMinor], ['PAID', 1000]);
});

test('the pretend company can be unreachable, or lose one refund answer', async (t) => {
  t.after(() => company().control({ unreachable: false, nextRefund: null }));
  const payment = newPayment(1000);
  company().act(payment, 'pay');

  company().control({ unreachable: true });
  for (const action of ['check', 'close', 'refund']) await assert.rejects(() => company()[action](payment, 100));
  company().control({ unreachable: false });
  assert.equal((await company().check(payment)).refundedMinor, 0);

  company().control({ nextRefund: 'LOST_AFTER' });
  await assert.rejects(() => company().refund(payment, 100));
  assert.equal((await company().check(payment)).refundedMinor, 100, 'the refund was done');

  company().control({ nextRefund: 'LOST_BEFORE' });
  await assert.rejects(() => company().refund(payment, 100));
  assert.equal((await company().check(payment)).refundedMinor, 100, 'the refund was not done');

  company().control({ nextRefund: 'BUSY' });
  assert.equal((await company().refund(payment, 100)).result, 'BUSY');
  company().control({ nextRefund: 'REFUSED' });
  assert.equal((await company().refund(payment, 100)).result, 'REFUSED');
  assert.equal((await company().refund(payment, 100)).result, 'DONE', 'only one answer is affected');
});

// --- Prices ---

test('a price needs at most two decimals', async (t) => {
  const existing = {
    id: 'p', sellerId: 's', title: 'Lamp', description: 'A lamp', price: '1.005', stock: 1, images: '[]',
    lowStockThreshold: 5, trackInventory: true, categoryId: 'c', status: 'PUBLISHED',
  };
  const saved = [];
  const save = async ({ data }) => { saved.push(data); return { ...existing, ...data }; };
  const { createProduct, updateProduct } = load(t, 'controllers/productController.js', {
    product: { findUnique: async () => existing, create: save, update: save },
  });
  const user = { id: 's' };
  const body = { title: 'Lamp', description: 'A lamp', stock: 1, categoryId: 'c' };
  for (const price of [1.005, '1.005', '1e1']) {
    assert.equal((await call(createProduct, { user, body: { ...body, price } })).statusCode, 400);
  }
  assert.equal((await call(updateProduct, { user, params: { id: 'p' }, body: { price: 2.345 } })).statusCode, 400);
  assert.equal(saved.length, 0);

  assert.equal((await call(createProduct, { user, body: { ...body, price: 1.05 } })).statusCode, 201);
  assert.equal((await call(updateProduct, { user, params: { id: 'p' }, body: { price: 2.34 } })).statusCode, 200);
  // A price from before this rule doesn't block other changes, also when the form sends it back unchanged.
  assert.equal((await call(updateProduct, { user, params: { id: 'p' }, body: { stock: 9 } })).statusCode, 200);
  assert.equal((await call(updateProduct, { user, params: { id: 'p' }, body: { stock: 9, price: 1.005 } })).statusCode, 200);
});

test('the commission setting is a percentage', (t) => {
  const { commissionBps } = require('../src/utils/money');
  for (const [value, bps] of [[undefined, 0], ['', 0], ['0', 0], ['5', 500], ['2.5', 250], ['100', 10000]]) {
    setEnv(t, { COMMISSION_PERCENT: value });
    assert.equal(commissionBps(), bps);
  }
  for (const value of ['-1', '101', 'five', '2.555']) {
    setEnv(t, { COMMISSION_PERCENT: value });
    assert.throws(commissionBps, /COMMISSION_PERCENT/);
  }
});

// --- Checkout ---

const buyer = { user: { id: 'buyer-1' } };
const MINUTE = 60_000;
const pay = { addressId: 'address-1', method: 'KHQR', client: 'web' };

function shop(t, seed = {}) {
  setEnv(t, { PAYMENTS: 'test', NODE_ENV: undefined, COMMISSION_PERCENT: '5', CLIENT_URL: 'http://shop.test', API_PUBLIC_URL: undefined });
  const db = fakeDb({
    user: [{ id: 'buyer-1' }, { id: 'buyer-2' }],
    address: [{ id: 'address-1', userId: 'buyer-1', archivedAt: null, phone: '012 345 678' }],
    product: [product('Shirt', 'seller-a', { price: '19.99' }), product('Hat', 'seller-a', { price: '0.10' }), product('Mug', 'seller-b', { price: '0.20' })],
    cartItem: [['Shirt', 3], ['Hat', 1], ['Mug', 1]].map(([productId, quantity]) => ({ id: productId, userId: 'buyer-1', productId, quantity })),
    ...seed,
  });
  const orders = load(t, 'controllers/orderController.js', db);
  const api = {
    db, orders,
    payments: require('../src/payments/payments'),
    pages: require('../src/controllers/paymentController'),
    work: require('../src/payments/timer').runPaymentWork,
    company: require('../src/payments/testProvider'),
    checkout: (body = {}) => call(orders.checkout, { ...buyer, body: { ...pay, ...body } }),
    stock: (id) => db.store.product.find((p) => p.id === id).stock,
    alerts: (recipientId) => db.store.notification.filter((n) => n.recipientId === recipientId),
    // Opens the payment page, as the buyer's browser does.
    open: (payment) => call(api.pages.paymentPage, { params: { code: payment.code } }),
    by: (user, name, body = {}) => call(api.pages[name], { user, params: { id: db.store.order.at(-1).id }, body }),
  };
  t.mock.method(console, 'error', () => {});
  return api;
}
async function ordered(t, seed) {
  const s = shop(t, seed);
  assert.equal((await s.checkout()).statusCode, 201);
  return Object.assign(s, { get order() { return s.db.store.order[0]; }, get payment() { return s.db.store.payment[0]; } });
}
const items = (s) => s.db.store.orderItem.map((item) => item.status);

test('checkout without a payment company, or with a wrong method, changes nothing', async (t) => {
  const s = shop(t);
  const before = structuredClone(s.db.store);
  setEnv(t, { PAYMENTS: undefined });
  assert.equal((await s.checkout()).statusCode, 503);
  setEnv(t, { PAYMENTS: 'test' });
  for (const body of [{ method: undefined }, { method: 'CASH' }, { method: ['KHQR'] }, { client: 'tv' }]) {
    const res = await s.checkout(body);
    assert.equal(res.statusCode, 400);
  }
  assert.equal((await s.checkout({ method: 'CASH' })).body.field, 'method');
  assert.deepEqual(s.db.store, before);
});

test('checkout reserves the stock and waits for the payment', async (t) => {
  const s = shop(t);
  const before = Date.now();
  const res = await s.checkout();
  assert.equal(res.statusCode, 201);
  const [order] = s.db.store.order;
  assert.equal(order.totalAmount, '60.27'); // 3 × 19.99 + 0.10 + 0.20
  assert.equal(order.status, 'PENDING');
  assert.equal(order.paidAt, null);
  assert.ok(Math.abs(order.payBy - (before + 30 * MINUTE)) < 5000);
  assert.equal(s.stock('Shirt'), 7);
  assert.equal(s.db.store.cartItem.length, 0);
  assert.equal(s.db.store.notification.length, 0);
  const [payment] = s.db.store.payment;
  assert.deepEqual([payment.amountMinor, payment.method, payment.client, payment.status, payment.provider], [6027, 'KHQR', 'web', 'OPEN', 'test']);
  assert.match(payment.code, /^[0-9a-f]{64}$/);
  assert.match(payment.tranId, /^[0-9a-f]{20}$/);
  assert.equal(res.body.payUrl, `http://api.test/api/payments/${payment.code}`);
  assert.equal(res.body.order.id, order.id);
});

test('checkout refuses a total that cannot be charged', async (t) => {
  const s = shop(t);
  const before = structuredClone(s.db.store);
  s.db.store.product[0].price = before.product[0].price = '9999999.00';
  s.db.store.cartItem[0].quantity = before.cartItem[0].quantity = 5;
  assert.equal((await s.checkout()).statusCode, 409);
  s.db.store.product[0].price = before.product[0].price = '1.005';
  assert.equal((await s.checkout()).statusCode, 409);
  assert.deepEqual(s.db.store, before);
});

test('two checkouts at once from one cart make one order', async (t) => {
  const s = shop(t);
  const codes = (await Promise.all([s.checkout(), s.checkout()])).map((res) => res.statusCode).sort();
  assert.deepEqual(codes, [201, 400]);
  assert.equal(s.db.store.order.length, 1);
  assert.equal(s.stock('Shirt'), 7);
});

test('a buyer can have three unpaid orders', async (t) => {
  const s = shop(t, { order: [
    ...[1, 2, 3].map((n) => ({ id: `waiting-${n}`, buyerId: 'buyer-1', payBy: new Date(Date.now() + MINUTE) })),
    { id: 'old', buyerId: 'buyer-1' }, { id: 'other', buyerId: 'buyer-2', payBy: new Date() },
  ] });
  assert.equal((await s.checkout()).statusCode, 409);
  assert.equal(s.stock('Shirt'), 10);
  s.db.store.order[0].status = 'CANCELLED';
  assert.equal((await s.checkout()).statusCode, 201);
});

// --- Settling ---

test('a paid order is Paid once, and each seller is alerted once', async (t) => {
  const s = await ordered(t);
  s.company.act(s.payment, 'pay');
  await s.payments.settle(s.payment.id);
  await s.payments.settle(s.payment.id);
  assert.equal(s.payment.status, 'PAID');
  assert.ok(s.payment.approvalCode && s.payment.paidAt);
  assert.equal(s.order.status, 'PAID');
  assert.ok(s.order.paidAt);
  assert.deepEqual(items(s), ['PAID', 'PAID', 'PAID']);
  assert.deepEqual(s.db.store.orderItem.map((item) => item.commissionBps), [500, 500, 500]);
  assert.deepEqual(
    s.db.store.notification.map((n) => [n.recipientId, n.type, n.resourceType, n.resourceId, n.body]),
    [['seller-a', 'NEW_ORDER', 'sale', s.order.id, 'Shirt × 3, Hat × 1'], ['seller-b', 'NEW_ORDER', 'sale', s.order.id, 'Mug × 1']],
  );
  assert.equal(s.db.store.refundTransaction.length, 0);
});

test('a wrong amount never makes an order Paid, and the order waits for the owner', async (t) => {
  for (const amount of [6026, 6028, null]) {
    const s = await ordered(t);
    s.company.act(s.payment, 'pay', amount);
    await s.payments.settle(s.payment.id);
    assert.equal(s.payment.status, 'MISMATCH');
    assert.equal(s.order.status, 'PENDING');
    assert.equal((await s.by(buyer.user, 'paymentStatus')).body.status, 'PROBLEM');
    s.order.payBy = new Date(Date.now() - MINUTE);
    await s.work();
    assert.equal((await s.by(buyer.user, 'cancelOrder')).body.status, 'PROBLEM');
    assert.equal((await s.by(buyer.user, 'payOrder', { method: 'CARD' })).statusCode, 409);
    assert.deepEqual([s.order.status, s.stock('Shirt'), s.db.store.notification.length], ['PENDING', 7, 0]);
  }
});

test('an open, unopened or unanswered payment changes nothing', async (t) => {
  const s = await ordered(t);
  const same = async () => assert.deepEqual([s.payment.status, s.order.status, ...items(s)], ['OPEN', 'PENDING', 'PENDING', 'PENDING', 'PENDING']);
  await s.payments.settle(s.payment.id); // NOT_FOUND
  await same();
  await s.open(s.payment);
  await s.payments.settle(s.payment.id); // OPEN
  await same();
  s.company.act(s.payment, 'pay');
  s.company.control({ unreachable: true });
  await assert.rejects(() => s.payments.settle(s.payment.id));
  await same();
});

test('a declined payment is closed and can be tried again', async (t) => {
  const s = await ordered(t);
  s.company.act(s.payment, 'fail');
  assert.equal((await s.by(buyer.user, 'paymentStatus')).body.status, 'DECLINED');
  assert.equal(s.payment.status, 'CLOSED');
  const again = await s.by(buyer.user, 'payOrder', { method: 'CARD', client: 'mobile' });
  assert.equal(again.statusCode, 200);
  const second = s.db.store.payment[1];
  assert.deepEqual([second.method, second.client, second.amountMinor, second.status], ['CARD', 'mobile', 6027, 'OPEN']);
  assert.equal(again.body.payUrl, `http://api.test/api/payments/${second.code}`);
  assert.equal((await s.by(buyer.user, 'paymentStatus')).body.status, 'WAITING');
});

test('money for an order that is already paid or cancelled is refunded once, and not sent yet', async (t) => {
  for (const status of ['PAID', 'CANCELLED']) {
    const s = await ordered(t);
    if (status === 'PAID') {
      s.db.payment.create({ data: { ...s.payment, id: 'first', code: 'x', tranId: crypto.randomBytes(10).toString('hex') } });
      const first = s.db.store.payment[1];
      s.company.act(first, 'pay');
      await s.payments.settle('first');
    } else {
      await s.payments.closeUnpaid(s.order.id);
    }
    const alerts = s.db.store.notification.length;
    s.company.act(s.payment, 'pay');
    await s.payments.settle(s.payment.id);
    await s.payments.settle(s.payment.id);
    assert.equal(s.payment.status, 'PAID');
    assert.equal(s.order.status, status);
    assert.equal(s.db.store.notification.length, alerts);
    assert.deepEqual(
      s.db.store.refundTransaction.map((r) => [r.idempotencyKey, r.paymentId, r.amountMinor, r.currency, r.status]),
      [[`extra:${s.payment.id}`, s.payment.id, 6027, 'USD', 'PENDING']],
    );
    assert.equal((await s.company.check(s.payment)).refundedMinor, 0);
  }
});

// --- The buyer's routes ---

test('another buyer gets 404 from pay, payment and cancel, and so does an order from before v1.6', async (t) => {
  const s = await ordered(t);
  for (const name of ['payOrder', 'paymentStatus', 'cancelOrder']) {
    assert.equal((await s.by({ id: 'buyer-2' }, name, { method: 'KHQR' })).statusCode, 404);
  }
  s.order.payBy = null;
  for (const name of ['payOrder', 'paymentStatus', 'cancelOrder']) {
    assert.equal((await s.by(buyer.user, name, { method: 'KHQR' })).statusCode, 404);
  }
  assert.equal(s.order.status, 'PENDING');
});

test('trying again closes the old payment first', async (t) => {
  const s = await ordered(t);
  await s.open(s.payment);
  assert.equal((await s.by(buyer.user, 'payOrder', { method: 'CASH' })).statusCode, 400);
  assert.equal((await s.by(buyer.user, 'payOrder', { method: 'CARD' })).statusCode, 200);
  assert.equal((await s.company.check(s.payment)).status, 'CLOSED');
  assert.deepEqual(s.db.store.payment.map((p) => p.status), ['CLOSED', 'OPEN']);
});

test('trying again when the first payment did arrive starts no new payment', async (t) => {
  const s = await ordered(t);
  s.company.act(s.payment, 'pay');
  const res = await s.by(buyer.user, 'payOrder', { method: 'CARD' });
  assert.deepEqual([res.statusCode, res.body], [200, { status: 'PAID' }]);
  assert.equal(s.db.store.payment.length, 1);
  assert.equal(s.order.status, 'PAID');
});

test('two tries at once leave one open payment', async (t) => {
  const s = await ordered(t);
  const codes = await Promise.all([1, 2].map(() => s.by(buyer.user, 'payOrder', { method: 'CARD' })));
  assert.deepEqual(codes.map((res) => res.statusCode).sort(), [200, 409]);
  assert.equal(s.db.store.payment.filter((p) => p.status === 'OPEN').length, 1);
});

test('trying again needs 3 minutes left and a company that answers', async (t) => {
  const s = await ordered(t);
  await s.open(s.payment);
  s.order.payBy = new Date(Date.now() + 2.9 * MINUTE);
  assert.equal((await s.by(buyer.user, 'payOrder', { method: 'CARD' })).statusCode, 409);
  assert.equal((await s.company.check(s.payment)).status, 'OPEN', 'the open payment can still be paid');
  s.order.payBy = new Date(Date.now() + 10 * MINUTE);
  s.company.control({ unreachable: true });
  assert.equal((await s.by(buyer.user, 'payOrder', { method: 'CARD' })).statusCode, 503);
  assert.equal((await s.by(buyer.user, 'cancelOrder')).statusCode, 503);
  assert.equal((await s.by(buyer.user, 'paymentStatus')).body.status, 'WAITING');
  assert.deepEqual([s.payment.status, s.order.status, s.stock('Shirt')], ['OPEN', 'PENDING', 7]);
});

test('the waiting buyer asks the company at most once every 3 seconds', async (t) => {
  const s = await ordered(t);
  let asked = 0;
  const { check } = s.company;
  t.mock.method(s.company, 'check', async (payment) => { asked += 1; return check(payment); });
  await Promise.all([1, 2, 3].map(() => s.by(buyer.user, 'paymentStatus')));
  assert.equal(asked, 1);
  s.payment.checkedAt = new Date(Date.now() - 3001);
  s.company.act(s.payment, 'pay');
  const res = await s.by(buyer.user, 'paymentStatus');
  assert.equal(asked, 2);
  assert.deepEqual(res.body, { status: 'PAID', payBy: s.order.payBy, paidAt: s.order.paidAt });
});

test('cancelling an unpaid order returns the stock once and alerts nobody', async (t) => {
  const s = await ordered(t);
  await s.open(s.payment);
  for (let i = 0; i < 2; i += 1) assert.deepEqual((await s.by(buyer.user, 'cancelOrder')).body, { status: 'CANCELLED' });
  assert.deepEqual([s.order.status, ...items(s)], ['CANCELLED', 'CANCELLED', 'CANCELLED', 'CANCELLED']);
  assert.deepEqual([s.stock('Shirt'), s.stock('Hat'), s.stock('Mug')], [10, 10, 10]);
  assert.equal(s.db.store.notification.length, 0);
  assert.equal((await s.company.check(s.payment)).status, 'CLOSED');
  assert.equal((await s.by(buyer.user, 'payOrder', { method: 'CARD' })).statusCode, 409);
});

test('cancelling an order that was just paid keeps it', async (t) => {
  const s = await ordered(t);
  s.company.act(s.payment, 'pay');
  assert.deepEqual((await s.by(buyer.user, 'cancelOrder')).body, { status: 'PAID' });
  assert.deepEqual([s.order.status, s.stock('Shirt')], ['PAID', 7]);
});

// --- The timer ---

test('an unpaid order expires, and one that was paid in time does not', async (t) => {
  for (const paid of [false, true]) {
    const s = await ordered(t);
    await s.open(s.payment);
    await s.work();
    assert.equal(s.order.status, 'PENDING', 'there is still time');
    if (paid) s.company.act(s.payment, 'pay');
    s.order.payBy = new Date(Date.now() - 1);
    await Promise.all([s.work(), s.work()]);
    await s.work();
    assert.deepEqual([s.order.status, s.stock('Shirt')], paid ? ['PAID', 7] : ['CANCELLED', 10]);
  }
});

test('an unreachable company keeps the stock reserved until it answers', async (t) => {
  const s = await ordered(t);
  await s.open(s.payment);
  s.order.payBy = new Date(Date.now() - 1);
  s.company.control({ unreachable: true });
  await s.work();
  assert.deepEqual([s.order.status, s.payment.status, s.stock('Shirt')], ['PENDING', 'OPEN', 7]);
  s.company.control({ unreachable: false });
  await s.work();
  assert.deepEqual([s.order.status, s.payment.status, s.stock('Shirt')], ['CANCELLED', 'CLOSED', 10]);
});

test('the timer finds a payment when the buyer closed the app', async (t) => {
  const s = await ordered(t);
  await s.open(s.payment);
  s.company.act(s.payment, 'pay');
  await s.work();
  assert.equal(s.order.status, 'PAID');
  assert.equal(s.alerts('seller-a').length, 1);
});

test('one failure does not stop the rest of the timer', async (t) => {
  const s = await ordered(t);
  s.order.payBy = new Date(Date.now() - 1);
  s.db.store.order.unshift({ ...s.order, id: 'broken' });
  s.db.store.payment.unshift({ ...s.payment, id: 'broken', orderId: 'broken', provider: 'gone', status: 'OPEN' });
  await s.work();
  assert.deepEqual(s.db.store.order.map((o) => o.status), ['PENDING', 'CANCELLED']);
});

test('a closed payment whose form was sent late is checked once more an hour later', async (t) => {
  const s = await ordered(t);
  await s.open(s.payment);
  // The form was on its way when we closed the payment, so the company has no record of it yet.
  t.mock.method(s.company, 'close', async () => {});
  const check = t.mock.method(s.company, 'check', async () => ({ status: 'NOT_FOUND' }));
  s.order.payBy = new Date(Date.now() - 1);
  await s.work();
  assert.deepEqual([s.order.status, s.payment.status], ['CANCELLED', 'CLOSED']);
  check.mock.mockImplementation(async () => ({ status: 'PAID', amountMinor: 6027, refundedMinor: 0, approvalCode: '1' }));
  await s.work();
  assert.equal(s.db.store.refundTransaction.length, 0, 'not yet');
  s.order.payBy = new Date(Date.now() - 61 * MINUTE);
  await s.work();
  assert.deepEqual([s.payment.status, s.order.status, s.db.store.refundTransaction.length], ['PAID', 'CANCELLED', 1]);
});

test('the last check of a closed payment happens once', async (t) => {
  const s = await ordered(t);
  await s.open(s.payment);
  s.order.payBy = new Date(Date.now() - 61 * MINUTE);
  await s.work();
  await s.work();
  const check = t.mock.method(s.company, 'check');
  await s.work();
  assert.equal(check.mock.callCount(), 0);
});

// --- The payment page ---

test('the payment page works only for an open payment in time', async (t) => {
  const s = await ordered(t);
  assert.equal((await call(s.pages.paymentPage, { params: { code: 'x' } })).statusCode, 404);
  const page = await s.open(s.payment);
  assert.equal(page.statusCode, 200);
  assert.ok(s.payment.openedAt);
  assert.match(page.body, new RegExp(`action="/api/payments/test/${s.payment.code}"`));
  s.order.payBy = new Date(Date.now() - 1);
  assert.equal((await s.open(s.payment)).statusCode, 410);
  s.order.payBy = new Date(Date.now() + MINUTE);
  for (const status of ['CLOSED', 'PAID', 'MISMATCH']) {
    s.payment.status = status;
    assert.equal((await s.open(s.payment)).statusCode, 410);
  }
  s.payment.status = 'OPEN';
  s.order.status = 'CANCELLED';
  assert.equal((await s.open(s.payment)).statusCode, 410);
});

test('the payment page escapes every value and may send its form only to the company', async (t) => {
  const s = await ordered(t);
  let options;
  t.mock.method(s.company, 'form', (payment, given) => {
    options = given;
    return { action: 'https://pay.example/a?b="><script>', fields: { 'na"me': '"><script>alert(1)</script>' } };
  });
  const { body, headers } = await s.open(s.payment);
  assert.equal(body.match(/<script/g).length, 1);
  assert.match(body, /name="na&quot;me" value="&quot;&gt;&lt;script&gt;/);
  const csp = headers['content-security-policy'];
  const [, nonce] = csp.match(/script-src 'nonce-([^']+)'/);
  assert.match(body, new RegExp(`<script nonce="${nonce.replace(/[+/=]/g, '\\$&')}"`));
  assert.match(csp, /default-src 'none'/);
  assert.match(csp, /form-action https:\/\/pay\.example(;|$)/);
  assert.match(csp, /frame-ancestors 'none'/);
  assert.equal(headers['cache-control'], 'no-store');
  assert.deepEqual([options.returnUrl, options.cancelUrl], Array(2).fill(`http://shop.test/payment?order=${s.order.id}`));
  assert.ok(options.minutes >= 29 && options.minutes <= 30);
  assert.notEqual((await s.open(s.payment)).headers['content-security-policy'], csp, 'a new code each time');
  s.payment.client = 'mobile';
  await s.open(s.payment);
  assert.equal(options.returnUrl, 'http://api.test/api/payments/return');
});

test('the pretend payment page exists only in test mode', async (t) => {
  const s = await ordered(t);
  const send = (result) => call(s.pages.testPay, { params: { code: s.payment.code }, body: { result } });
  assert.equal((await send('steal')).statusCode, 400);
  const answer = await send('pay');
  assert.equal(answer.statusCode, 200);
  assert.match(answer.body, /http:\/\/shop\.test\/payment\?order=/);
  assert.equal((await s.company.check(s.payment)).status, 'PAID');
  for (const env of [{ PAYMENTS: 'test', NODE_ENV: 'production' }, { PAYMENTS: undefined, NODE_ENV: undefined }]) {
    setEnv(t, env);
    let passed = false;
    const res = await call((req, r) => s.pages.testOnly(req, r, () => { passed = true; }));
    assert.deepEqual([res.statusCode, passed], [404, false]);
  }
});
