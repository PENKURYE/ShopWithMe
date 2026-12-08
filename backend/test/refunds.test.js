const test = require('node:test');
const assert = require('node:assert/strict');
const { call, MINUTE, ordered, extend, idle } = require('./helpers');

const DAY = 24 * 60 * MINUTE;
const sellerA = { id: 'seller-a' };

// A paid order: 3 shirts at 19.99 and a hat from seller-a, a mug from seller-b.
async function paid(t) {
  const s = await ordered(t);
  s.company.act(s.payment, 'pay');
  await s.payments.settle(s.payment.id);
  s.db.store.notification.length = 0;
  const controller = require('../src/controllers/refundController');
  const { refund } = s.company;
  s.sent = [];
  t.mock.method(s.company, 'refund', (payment, amountMinor) => { s.sent.push(amountMinor); return refund(payment, amountMinor); });
  t.after(() => s.company.control({ unreachable: false, nextRefund: null }));
  return extend(s, {
    refunds: require('../src/payments/refunds'),
    item: (title) => s.db.store.orderItem.find((item) => item.productId === title),
    get rows() { return s.db.store.refundTransaction; },
    returned: async () => (await s.company.check(s.payment)).refundedMinor,
    told: () => s.alerts('buyer-1').filter((n) => n.type === 'REFUND_SENT'),
    cancel: (title, user = { id: 'buyer-1' }) => call(s.orders.cancelOrderItem, { user, params: { id: s.item(title).id } }),
    request: async (title, data = {}) => {
      const item = s.item(title);
      const amount = data.requestedAmountMinor ?? 1000;
      Object.assign(item, { refundReservedQuantity: 1, refundReservedAmountMinor: amount });
      return s.db.refundRequest.create({ data: { orderItemId: item.id, buyerId: 'buyer-1', sellerId: item.sellerId, quantity: 1, requestedAmountMinor: amount, ...data } });
    },
    approve: (id, body = {}) => call(controller.updateRefund, { user: sellerA, params: { id }, body: { status: 'APPROVED', ...body } }),
    process: (id, user = sellerA) => call(controller.processRefund, { user, params: { id } }),
    requestStatus: (id) => s.db.store.refundRequest.find((r) => r.id === id).status,
  });
}
// A refund that waits to be sent.
async function waiting(t, title = 'Shirt') {
  const s = await paid(t);
  s.company.control({ unreachable: true });
  await s.cancel(title);
  await idle();
  s.company.control({ unreachable: false });
  assert.equal(s.rows[0].status, 'PENDING');
  return s;
}

// --- Cancelled items ---

test('cancelling a paid or shipped item sends its full price back once', async (t) => {
  const s = await paid(t);
  assert.equal((await s.cancel('Shirt')).statusCode, 200);
  assert.equal(s.stock('Shirt'), 10);
  await idle();
  assert.equal((await s.cancel('Shirt')).statusCode, 409);

  s.item('Hat').status = 'SHIPPED';
  const bySeller = await call(s.orders.updateSaleStatus, { user: sellerA, params: { id: s.item('Hat').id }, body: { status: 'CANCELLED' } });
  assert.equal(bySeller.statusCode, 200);
  assert.deepEqual(Object.keys(bySeller.body), ['item']);
  await idle();

  assert.deepEqual(
    s.rows.map((r) => [r.idempotencyKey, r.paymentId, r.orderItemId, r.amountMinor, r.status, r.initiatedById]),
    [
      [`cancel:${s.item('Shirt').id}`, s.payment.id, s.item('Shirt').id, 5997, 'CONFIRMED', 'buyer-1'],
      [`cancel:${s.item('Hat').id}`, s.payment.id, s.item('Hat').id, 10, 'CONFIRMED', 'seller-a'],
    ],
  );
  assert.deepEqual(s.sent, [5997, 10]);
  assert.equal(await s.returned(), 6007);
  assert.equal(s.told().length, 2);
  assert.match(s.told()[0].body, /\$59\.97.*Shirt/);
});

test('a cancellation and its refund are saved together or not at all', async (t) => {
  const s = await paid(t);
  await s.db.refundTransaction.create({ data: { idempotencyKey: `cancel:${s.item('Shirt').id}`, paymentId: 'another' } });
  await assert.rejects(() => s.cancel('Shirt'));
  assert.deepEqual([s.item('Shirt').status, s.stock('Shirt'), s.rows.length], ['PAID', 7, 1]);
});

test('an item is refunded from the payment that paid the order, not from an extra one', async (t) => {
  const s = await paid(t);
  const extra = await s.db.payment.create({ data: { ...s.payment, id: 'extra', code: 'x', tranId: 'e'.repeat(20) } });
  s.db.store.payment.reverse();
  await s.db.refundTransaction.create({ data: { idempotencyKey: 'extra:extra', paymentId: extra.id, status: 'CONFIRMED' } });
  await s.cancel('Hat');
  assert.notEqual(s.rows[1].paymentId, 'extra');
  await idle();
});

test('the reply does not wait for the payment company', async (t) => {
  const s = await paid(t);
  let answer;
  t.mock.method(s.company, 'refund', () => new Promise((resolve) => { answer = resolve; }));
  assert.equal((await s.cancel('Shirt')).statusCode, 200);
  await idle();
  assert.equal(s.rows[0].status, 'SENDING');
  answer({ result: 'DONE' });
  await idle();
  assert.equal(s.rows[0].status, 'CONFIRMED');
});

test('an order from before v1.6 never creates a refund', async (t) => {
  const s = await paid(t);
  const { id } = await s.request('Hat');
  Object.assign(s.order, { payBy: null, paidAt: null });
  s.item('Mug').status = 'PENDING';
  assert.equal((await s.cancel('Mug')).statusCode, 200);
  assert.equal((await s.approve(id)).body.refund.status, 'APPROVED');
  const res = await s.process(id);
  assert.equal(res.statusCode, 409);
  assert.match(res.body.error, /not paid in the app/);
  assert.equal(s.requestStatus(id), 'APPROVED');
  await idle();
  assert.equal(s.rows.length, 0);
});

// --- Refund requests ---

test('approving a request for money sends the approved amount once', async (t) => {
  const s = await paid(t);
  const { id } = await s.request('Shirt', { requestedAmountMinor: 1200 });
  const answers = await Promise.all([1, 2].map(() => s.approve(id, { approvedAmount: '8.00' })));
  assert.deepEqual(answers.map((res) => res.statusCode).sort(), [200, 409]);
  assert.equal(answers.find((res) => res.statusCode === 200).body.refund.status, 'REFUND_PROCESSING');
  await idle();
  assert.deepEqual(s.rows.map((r) => [r.idempotencyKey, r.refundRequestId, r.orderItemId, r.amountMinor, r.status]), [[`request:${id}`, id, s.item('Shirt').id, 800, 'CONFIRMED']]);
  const request = s.db.store.refundRequest[0];
  assert.deepEqual([request.status, request.approvedAmountMinor, s.item('Shirt').refundReservedAmountMinor], ['REFUNDED', 800, 800]);
  assert.ok(request.refundedAt);
  assert.deepEqual(s.told().map((n) => [n.resourceType, n.resourceId]), [['refundRequest', id]]);
  assert.equal((await s.process(id)).statusCode, 409);
});

test('a request is Refunded only after the company confirms', async (t) => {
  const s = await paid(t);
  const { id } = await s.request('Shirt');
  s.company.control({ nextRefund: 'LOST_AFTER' });
  await s.approve(id);
  await idle();
  assert.deepEqual([s.rows[0].status, s.requestStatus(id), s.told().length], ['SENDING', 'REFUND_PROCESSING', 0]);
  s.rows[0].sentAt = new Date(Date.now() - 2 * MINUTE - 1);
  await s.work();
  assert.deepEqual([s.rows[0].status, s.requestStatus(id), s.told().length], ['CONFIRMED', 'REFUNDED', 1]);
});

test('a replacement or repair sends money only when the seller asks, and once', async (t) => {
  for (const requestedResolution of ['REPLACEMENT', 'REPAIR']) {
    const s = await paid(t);
    const { id } = await s.request('Shirt', { requestedResolution });
    assert.equal((await s.process(id)).statusCode, 409, 'not approved');
    assert.equal((await s.approve(id)).body.refund.status, 'APPROVED');
    await idle();
    assert.equal(s.rows.length, 0);
    assert.equal((await s.process(id, { id: 'seller-b' })).statusCode, 404);
    const answers = await Promise.all([1, 2].map(() => s.process(id)));
    assert.deepEqual(answers.map((res) => res.statusCode).sort(), [200, 409]);
    await idle();
    assert.deepEqual(s.sent, [1000]);
    assert.equal(s.requestStatus(id), 'REFUNDED');
  }
});

// --- Sending ---

test('busy waits for the timer, and refused goes to the owner', async (t) => {
  const s = await waiting(t);
  s.company.control({ nextRefund: 'BUSY' });
  await s.refunds.sendRefund(s.rows[0].id);
  assert.deepEqual([s.rows[0].status, s.rows[0].sentAt], ['PENDING', null]);
  s.company.control({ nextRefund: 'REFUSED' });
  await s.work();
  assert.deepEqual([s.rows[0].status, s.rows[0].failureReason], ['FAILED', 'The balance is too low']);
  await s.work();
  assert.equal(s.sent.length, 2);
  assert.deepEqual([await s.returned(), s.told().length], [0, 0]);
});

test('an unreachable company sends nothing and the timer tries again', async (t) => {
  const s = await waiting(t);
  s.company.control({ unreachable: true });
  await s.work();
  assert.deepEqual([s.rows[0].status, s.sent.length], ['PENDING', 0]);
  s.company.control({ unreachable: false });
  await s.work();
  await s.work();
  assert.deepEqual([s.rows[0].status, s.sent, await s.returned()], ['CONFIRMED', [5997], 5997]);
});

test('a lost answer is never sent again before the total is compared', async (t) => {
  for (const nextRefund of ['LOST_BEFORE', 'LOST_AFTER']) {
    const s = await waiting(t);
    s.company.control({ nextRefund });
    await assert.rejects(() => s.refunds.sendRefund(s.rows[0].id));
    assert.equal(s.rows[0].status, 'SENDING');
    await s.work();
    await s.refunds.sendRefund(s.rows[0].id);
    assert.deepEqual([s.rows[0].status, s.sent.length], ['SENDING', 1], 'too early to compare');

    s.rows[0].sentAt = new Date(Date.now() - 2 * MINUTE - 1);
    s.company.control({ unreachable: true });
    await s.work();
    assert.deepEqual([s.rows[0].status, s.sent.length], ['SENDING', 1], 'unknown stays unknown');
    s.company.control({ unreachable: false });
    await s.work();
    assert.deepEqual([s.rows[0].status, s.sent.length], ['CONFIRMED', nextRefund === 'LOST_AFTER' ? 1 : 2]);
    assert.deepEqual([await s.returned(), s.told().length], [5997, 1]);
  }
});

test('a lost answer is not sent again when the company says it has no such payment', async (t) => {
  const s = await waiting(t);
  s.company.control({ nextRefund: 'LOST_AFTER' });
  await assert.rejects(() => s.refunds.sendRefund(s.rows[0].id));
  s.rows[0].sentAt = new Date(Date.now() - 3 * MINUTE);
  const { check } = s.company;
  const mock = t.mock.method(s.company, 'check', async () => ({ status: 'NOT_FOUND', amountMinor: 0, refundedMinor: 0, approvalCode: null }));
  await s.work();
  assert.deepEqual([s.rows[0].status, s.sent.length], ['SENDING', 1]);
  mock.mock.mockImplementation(check);
  await s.work();
  assert.deepEqual([s.rows[0].status, s.sent.length], ['CONFIRMED', 1]);
});

test('a crash before sending is found and sent once', async (t) => {
  const s = await waiting(t);
  Object.assign(s.rows[0], { status: 'SENDING', sentAt: new Date(Date.now() - 3 * MINUTE) });
  await s.work();
  assert.deepEqual([s.rows[0].status, s.sent], ['CONFIRMED', [5997]]);
});

test('a total that does not match our record stops the refund', async (t) => {
  const s = await waiting(t);
  await s.company.refund(s.payment, 5); // someone refunded in the company's own portal
  s.sent.length = 0;
  await s.refunds.sendRefund(s.rows[0].id);
  assert.deepEqual([s.rows[0].status, s.sent.length], ['FAILED', 0]);
  assert.ok(s.rows[0].failureReason);

  Object.assign(s.rows[0], { status: 'SENDING', sentAt: new Date(Date.now() - 3 * MINUTE), failureReason: null });
  await s.work();
  assert.deepEqual([s.rows[0].status, s.sent.length], ['FAILED', 0]);
});

test('two refunds for one payment are sent one at a time', async (t) => {
  const s = await waiting(t);
  s.company.control({ unreachable: true });
  await s.cancel('Hat');
  await idle();
  s.company.control({ unreachable: false });
  let answer;
  const { refund } = s.company;
  t.mock.method(s.company, 'refund', (...args) => new Promise((resolve) => { answer = () => resolve(refund(...args)); }));
  const both = s.rows.map((row) => s.refunds.sendRefund(row.id));
  await idle();
  assert.deepEqual(s.rows.map((r) => r.status), ['SENDING', 'PENDING']);
  answer();
  await Promise.all(both);
  const round = s.work();
  await idle();
  answer();
  await round;
  assert.deepEqual(s.rows.map((r) => r.status), ['CONFIRMED', 'CONFIRMED']);
  assert.equal(await s.returned(), 6007);
});

test('the same refund asked for twice at once is sent once', async (t) => {
  const s = await waiting(t);
  await Promise.all([1, 2].map(() => s.refunds.sendRefund(s.rows[0].id)));
  assert.deepEqual([s.sent, s.told().length], [[5997], 1]);
});

test('an answer that arrives after the try was given up changes nothing', async (t) => {
  const s = await waiting(t);
  let answer;
  t.mock.method(s.company, 'refund', () => new Promise((resolve) => { answer = resolve; }));
  const slow = s.refunds.sendRefund(s.rows[0].id);
  await idle();
  s.rows[0].sentAt = new Date(Date.now() + 5); // a later try
  answer({ result: 'DONE' });
  await slow;
  assert.deepEqual([s.rows[0].status, s.told().length], ['SENDING', 0]);
});

test('a refund more than 30 days after the payment goes to the owner without being sent', async (t) => {
  const s = await waiting(t);
  s.payment.paidAt = new Date(Date.now() - 30 * DAY - MINUTE);
  await s.work();
  assert.deepEqual([s.rows[0].status, s.sent.length], ['FAILED', 0]);
  assert.match(s.rows[0].failureReason, /30 days/);
});

// --- What people see ---

test('buyers see their refunds, and nobody sees why one failed', async (t) => {
  const s = await paid(t);
  const orders = await call(s.orders.myOrders, { user: { id: 'buyer-1' } });
  assert.equal(orders.statusCode, 200);
  const query = s.db.queries.filter((q) => q.name === 'order').at(-1);
  assert.deepEqual(query.args.include.items.include.refundTransactions, { select: { amountMinor: true, status: true } });
  const controller = require('../src/controllers/refundController');
  await call(controller.listSellerRefunds, { user: sellerA });
  const seller = s.db.queries.filter((q) => q.name === 'refundRequest').at(-1);
  assert.equal(seller.args.include.transactions.select.failureReason, undefined);
  assert.ok(seller.args.include.transactions.select.status);
});
