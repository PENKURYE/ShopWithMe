const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const bcrypt = require('bcryptjs');
const nodemailer = require('nodemailer');
const { fakeDb, setEnv, serve, idle } = require('./helpers');

const PRIVATE = path.resolve(__dirname, '../private-uploads');
const PASSWORD = 'right-password';
const passwordHash = bcrypt.hashSync(PASSWORD, 4);
const PNG = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), Buffer.from('first')]);
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from('second')]);
const person = (id, isSeller) => ({ id, email: `${id}@example.com`, fullName: id, isSeller, isAdmin: false, tokenVersion: 0, passwordHash });

// --- Payout details ---

async function shop(t) {
  const db = fakeDb({
    user: [person('seller-a', true), person('seller-b', true), person('buyer-1', false)],
    sellerProfile: [{ userId: 'seller-a' }, { userId: 'seller-b' }],
  });
  const request = await serve(t, db);
  const emails = [];
  setEnv(t, { SMTP_URL: 'smtp://mail.invalid', MAIL_FROM: 'ShopWithMe <no-reply@example.com>' });
  t.mock.method(nodemailer, 'createTransport', () => ({ sendMail: async (message) => { emails.push(message); } }));
  const before = new Set(fs.existsSync(PRIVATE) ? fs.readdirSync(PRIVATE) : []);
  const files = () => (fs.existsSync(PRIVATE) ? fs.readdirSync(PRIVATE) : []).filter((name) => !before.has(name));
  t.after(() => files().forEach((name) => fs.unlinkSync(path.join(PRIVATE, name))));
  const [a, b, buyer] = db.store.user;
  const url = '/api/sellers/payout-details';
  return {
    db, request, emails, files, a, b, buyer, url,
    get details() { return db.store.payoutDetails[0]; },
    save: (values = {}, picture, type = 'image/png', user = a) => {
      const form = new FormData();
      const all = { method: 'KHQR', accountName: 'SOK DARA', currentPassword: PASSWORD, ...values };
      for (const [name, value] of Object.entries(all)) if (value !== undefined) form.append(name, value);
      if (picture) form.append('khqr', new Blob([picture], { type }), 'my qr.png');
      return request(user, 'PUT', url, form);
    },
  };
}

test('a seller saves a KHQR picture, sees it, and is told', async (t) => {
  const s = await shop(t);
  assert.deepEqual((await s.request(s.a, 'GET', s.url)).body, { details: null });
  assert.equal((await s.request(s.a, 'GET', `${s.url}/khqr`)).status, 404);

  const saved = await s.save({ accountName: '  SOK DARA ' }, PNG);
  assert.equal(saved.status, 200);
  const { updatedAt, ...shown } = saved.body.details;
  assert.deepEqual(shown, { method: 'KHQR', accountName: 'SOK DARA', bankName: null, accountNumber: null, hasKhqr: true });
  assert.deepEqual((await s.request(s.a, 'GET', s.url)).body.details.hasKhqr, true);
  assert.match(s.details.khqrKey, /^[0-9a-f-]{36}\.png$/);

  const picture = await s.request(s.a, 'GET', `${s.url}/khqr`);
  assert.equal(picture.status, 200);
  assert.ok(picture.bytes.equals(PNG));
  assert.equal(picture.headers.get('content-type'), 'image/png');
  assert.equal(picture.headers.get('x-content-type-options'), 'nosniff');
  assert.match(picture.headers.get('cache-control'), /no-store/);

  await idle();
  assert.deepEqual(s.db.store.notification.map((n) => [n.recipientId, n.type]), [['seller-a', 'PAYOUT_DETAILS_CHANGED']]);
  assert.deepEqual(s.emails.map((m) => m.to.address), ['seller-a@example.com']);
  assert.doesNotMatch(s.emails[0].text, /SOK DARA/);
  assert.equal(s.db.store.auditEvent.length, 1);
});

test('without email, the change is still saved and the alert is in the app', async (t) => {
  const s = await shop(t);
  setEnv(t, { SMTP_URL: undefined });
  assert.equal((await s.save({}, PNG)).status, 200);
  await idle();
  assert.deepEqual([s.emails.length, s.db.store.notification.length], [0, 1]);
});

test('a wrong password changes nothing and is limited like changing a password', async (t) => {
  const s = await shop(t);
  for (const currentPassword of ['wrong', '', undefined]) {
    const res = await s.save({ currentPassword }, PNG);
    assert.deepEqual([res.status, res.body.field], [400, 'currentPassword']);
  }
  // Guesses on either route count together.
  for (let i = 0; i < 7; i += 1) assert.equal((await s.request(s.a, 'PUT', '/api/auth/password', { currentPassword: 'wrong', password: 'new-password' })).status, 400);
  assert.equal((await s.save({}, PNG)).status, 429);
  assert.deepEqual([s.details, s.files().length, s.db.store.notification.length], [undefined, 0, 0]);
  assert.equal((await s.save({}, PNG, 'image/png', s.b)).status, 200, 'another seller is not limited');
});

test('a KHQR needs a picture the first time only, and a new one replaces the old file', async (t) => {
  const s = await shop(t);
  const missing = await s.save();
  assert.deepEqual([missing.status, missing.body.field], [400, 'khqr']);
  assert.equal((await s.save({}, PNG)).status, 200);
  const first = s.details.khqrKey;
  assert.equal((await s.save({ accountName: 'NEW NAME' })).status, 200);
  assert.deepEqual([s.details.khqrKey, s.details.accountName], [first, 'NEW NAME']);

  assert.equal((await s.save({}, JPG, 'image/jpeg')).status, 200);
  assert.deepEqual(s.files(), [s.details.khqrKey]);
  assert.notEqual(s.details.khqrKey, first);
  assert.ok((await s.request(s.a, 'GET', `${s.url}/khqr`)).bytes.equals(JPG));
});

test('when saving fails, the old picture stays and the new one is removed', async (t) => {
  const s = await shop(t);
  await s.save({}, PNG);
  const first = s.details.khqrKey;
  t.mock.method(s.db.payoutDetails, 'upsert', async () => { throw new Error('database down'); });
  assert.equal((await s.save({}, JPG, 'image/jpeg')).status, 500);
  assert.deepEqual([s.files(), s.details.khqrKey], [[first], first]);
});

test('two pictures at once leave one file', async (t) => {
  const s = await shop(t);
  await s.save({}, PNG);
  const codes = await Promise.all([s.save({}, PNG), s.save({}, JPG, 'image/jpeg')]);
  assert.deepEqual(codes.map((res) => res.status), [200, 200]);
  assert.deepEqual(s.files(), [s.details.khqrKey]);
});

test('only a real JPEG, PNG or WebP picture of at most 5 MB is accepted', async (t) => {
  const s = await shop(t);
  for (const [bytes, type, status] of [
    [Buffer.from('<svg onload=alert(1)>'), 'image/png', 400],
    [PNG, 'image/jpeg', 400],
    [Buffer.from('GIF89a'), 'image/gif', 400],
    [Buffer.from('%PDF-'), 'application/pdf', 400],
    [Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024)]), 'image/png', 413],
  ]) assert.equal((await s.save({}, bytes, type)).status, status, type);
  assert.deepEqual([s.details, s.files().length], [undefined, 0]);
});

test('every method needs an account name, and the bank method both bank fields', async (t) => {
  const s = await shop(t);
  const bank = { method: 'BANK', bankName: ' ABA ', accountNumber: ' 000 123 456 ' };
  for (const [values, field] of [
    [{ method: 'CASH' }, 'method'],
    [{ ...bank, accountName: ' ' }, 'accountName'],
    [{ ...bank, accountName: 'x'.repeat(101) }, 'accountName'],
    [{ ...bank, bankName: '' }, 'bankName'],
    [{ ...bank, accountNumber: undefined }, 'accountNumber'],
    [{ ...bank, accountNumber: '1'.repeat(51) }, 'accountNumber'],
  ]) {
    const res = await s.save(values);
    assert.deepEqual([res.status, res.body.field], [400, field]);
  }
  assert.equal((await s.save(bank)).status, 200);
  assert.deepEqual([s.details.method, s.details.bankName, s.details.accountNumber], ['BANK', 'ABA', '000 123 456']);
});

test('nobody else gets the details or the picture', async (t) => {
  const s = await shop(t);
  await s.save({}, PNG);
  assert.deepEqual((await s.request(s.b, 'GET', s.url)).body, { details: null });
  assert.equal((await s.request(s.b, 'GET', `${s.url}/khqr`)).status, 404);
  for (const url of [s.url, `${s.url}/khqr`]) {
    assert.equal((await s.request(s.buyer, 'GET', url)).status, 403);
    assert.equal((await s.request(null, 'GET', url)).status, 401);
  }
  assert.equal((await s.save({}, PNG, 'image/png', s.buyer)).status, 403);
  for (const folder of ['uploads', 'private-uploads']) {
    assert.equal((await s.request(null, 'GET', `/${folder}/${s.details.khqrKey}`)).status, 404);
  }
});

// --- Earnings ---

const DAY = 24 * 60 * 60_000;
const now = new Date('2026-12-20T12:00:00Z');
const ago = (ms) => new Date(now - ms);

// An order item of seller-a at 10.10 × 2, delivered 8 days ago.
const line = (id, extra = {}) => ({
  id, orderId: 'new', sellerId: 'seller-a', productId: 'Shirt', quantity: 2, unitPrice: '10.10', status: 'DELIVERED', deliveredAt: ago(8 * DAY), refundRequests: [], ...extra,
});
const refundOf = (orderItemId, amountMinor, status = 'CONFIRMED') => ({ id: `${orderItemId}-${status}`, orderItemId, amountMinor, status, idempotencyKey: `${orderItemId}-${status}` });

function earningsDb(items, seed = {}) {
  return fakeDb({
    user: [person('seller-a', true), person('seller-b', true), person('buyer-1', false), { ...person('owner', false), isAdmin: true }],
    sellerProfile: [{ userId: 'seller-a', storeName: 'Store A' }, { userId: 'seller-b', storeName: 'Store B' }],
    product: [{ id: 'Shirt', title: 'Shirt' }],
    order: [
      { id: 'new', buyerId: 'buyer-1', status: 'PAID', payBy: ago(20 * DAY), paidAt: ago(20 * DAY) },
      { id: 'old', buyerId: 'buyer-1', status: 'DELIVERED' },
      { id: 'unpaid', buyerId: 'buyer-1', payBy: ago(-DAY) },
    ],
    orderItem: items,
    ...seed,
  });
}
async function earnings(items, seed) {
  const { sellerEarnings } = require('../src/payments/earnings');
  const { items: rows, ...totals } = await sellerEarnings(earningsDb(items, seed), 'seller-a', now);
  return { totals, rows };
}

test('an item earns its price without refunds and commission', async () => {
  for (const [commissionBps, refunds, earned] of [
    [0, [], 2020], [500, [], 1919], // 5% of 20.20 is 1.01
    [500, [1010], 959], // 5% of 10.10 is 0.505, rounded up
    [500, [2020], 0],
  ]) {
    const { totals } = await earnings([line('a', { commissionBps })], { refundTransaction: refunds.map((amount) => refundOf('a', amount)) });
    assert.deepEqual(totals, { waitingMinor: 0, readyMinor: earned, paidOutMinor: 0 });
  }
});

test('every refund counts from the moment it is created', async () => {
  for (const status of ['PENDING', 'SENDING', 'CONFIRMED', 'FAILED', 'MANUAL']) {
    const { totals, rows } = await earnings([line('a')], { refundTransaction: [refundOf('a', 1010, status)] });
    assert.equal(totals.readyMinor, 1010, status);
    assert.deepEqual([rows[0].lineMinor, rows[0].refundedMinor, rows[0].commissionMinor, rows[0].owedMinor], [2020, 1010, 0, 1010]);
    assert.equal(rows[0].commissionBps, undefined);
  }
});

test('an item is ready 7 days after delivery, without an undecided refund request', async () => {
  const items = [
    line('early', { deliveredAt: ago(7 * DAY - 60 * 60_000) }),
    line('shipped', { deliveredAt: null, status: 'SHIPPED' }),
    line('asked', { refundRequests: [{ status: 'SUBMITTED' }] }),
    line('cancelled', { status: 'CANCELLED', deliveredAt: null }),
    line('decided', { refundRequests: [{ status: 'REJECTED' }, { status: 'APPROVED' }] }),
    line('exactly', { deliveredAt: ago(7 * DAY) }),
  ];
  const { totals, rows } = await earnings(items, { refundTransaction: [refundOf('cancelled', 2020)] });
  assert.deepEqual(totals, { waitingMinor: 3 * 2020, readyMinor: 2 * 2020, paidOutMinor: 0 });
  assert.deepEqual(rows.map((row) => [row.id, row.state]), [['early', 'WAITING'], ['shipped', 'WAITING'], ['asked', 'WAITING'], ['decided', 'READY'], ['exactly', 'READY']]);
});

test('orders from before v1.6, unpaid orders and other sellers earn nothing', async () => {
  const { totals, rows } = await earnings([line('a', { orderId: 'old' }), line('b', { orderId: 'unpaid' }), line('c', { sellerId: 'seller-b' })]);
  assert.deepEqual([totals, rows], [{ waitingMinor: 0, readyMinor: 0, paidOutMinor: 0 }, []]);
});

test('a refund after the payout is taken from the next one', async () => {
  const paid = { payoutItem: [{ payoutId: 'p', orderItemId: 'a', amountMinor: 2020 }] };
  const settled = await earnings([line('a')], paid);
  assert.deepEqual([settled.totals, settled.rows[0].state], [{ waitingMinor: 0, readyMinor: 0, paidOutMinor: 2020 }, 'PAID_OUT']);

  // Also while that item has another refund request.
  const refunded = { ...paid, refundTransaction: [refundOf('a', 1010)] };
  const asked = line('a', { refundRequests: [{ status: 'SUBMITTED' }] });
  assert.deepEqual((await earnings([asked], refunded)).totals, { waitingMinor: 0, readyMinor: -1010, paidOutMinor: 2020 });
  assert.equal((await earnings([asked, line('b')], refunded)).totals.readyMinor, 1010);
});

// --- The owner ---

async function office(t, items, seed = {}) {
  setEnv(t, { PAYMENTS: 'test', NODE_ENV: undefined });
  t.mock.timers.enable({ apis: ['Date'], now });
  const db = earningsDb(items, { payoutDetails: [{ sellerId: 'seller-a', method: 'BANK', accountName: 'SOK DARA', bankName: 'ABA', accountNumber: '000 123', updatedAt: ago(DAY) }], ...seed });
  const request = await serve(t, db);
  const [a, b, buyer, owner] = db.store.user;
  return {
    db, request, a, b, buyer, owner,
    get: async () => (await request(owner, 'GET', '/api/admin/payments')).body,
    // Records what the page shows. `shown` is a page opened earlier.
    async pay(body = {}, shown) {
      const { sellerId, items, paidOutMinor } = (shown || (await this.get()).toPay).find((row) => row.sellerId === 'seller-a') || { sellerId: 'seller-a', items: { a: 1 }, paidOutMinor: 0 };
      return request(owner, 'POST', '/api/admin/payouts', { sellerId, items, paidOutMinor, reference: ' FT123 ', ...body });
    },
  };
}

test('only the owner can use the admin routes, checked on every request', async (t) => {
  const s = await office(t, [line('a')]);
  const routes = [['GET', '/payments'], ['POST', '/payouts'], ['GET', '/sellers/seller-a/khqr'], ['POST', '/refunds/x/retry'], ['POST', '/refunds/x/done'], ['POST', '/payments/x/done']];
  for (const [method, url] of routes) {
    for (const [user, status] of [[null, 401], [s.buyer, 403], [s.a, 403]]) {
      assert.equal((await s.request(user, method, `/api/admin${url}`, method === 'POST' ? {} : undefined)).status, status, url);
    }
  }
  assert.equal((await s.request(s.owner, 'GET', '/api/admin/payments')).status, 200);
  s.db.store.user[3].isAdmin = false;
  assert.equal((await s.request(s.owner, 'GET', '/api/admin/payments')).status, 403, 'the same login, after the right was taken away');
});

test('nobody can make themselves the owner', async (t) => {
  const s = await office(t, []);
  await s.request(null, 'POST', '/api/auth/register', { email: 'new@example.com', password: 'long-enough', fullName: 'New', isAdmin: true });
  await s.request(s.buyer, 'PUT', '/api/auth/me', { fullName: 'Buyer', isAdmin: true });
  await s.request(s.buyer, 'POST', '/api/sellers/become', { storeName: 'X', addressLine1: '1', city: 'PP', country: 'KH', isAdmin: true });
  await s.request(s.a, 'PUT', '/api/sellers/me', { storeName: 'X', addressLine1: '1', city: 'PP', country: 'KH', isAdmin: true, user: { update: { isAdmin: true } } });
  assert.equal(s.db.store.user.length, 5);
  assert.deepEqual(s.db.store.user.filter((user) => user.isAdmin).map((user) => user.id), ['owner']);
});

test('the owner sees who to pay, and records it once', async (t) => {
  const s = await office(t, [line('a'), line('b', { deliveredAt: ago(DAY) }), line('c', { sellerId: 'seller-b' })]);
  const { toPay } = await s.get();
  assert.deepEqual(toPay.map((row) => [row.sellerId, row.storeName, row.readyMinor, row.details?.accountNumber]), [['seller-a', 'Store A', 2020, '000 123'], ['seller-b', 'Store B', 2020, undefined]]);
  assert.equal(toPay[0].details.khqrKey, undefined);

  const answers = await Promise.all([s.pay({}, toPay), s.pay({}, toPay)]);
  assert.deepEqual(answers.map((res) => res.status).sort(), [201, 409]);
  assert.deepEqual(s.db.store.payout.map((p) => [p.sellerId, p.amountMinor, p.reference, p.createdById]), [['seller-a', 2020, 'FT123', 'owner']]);
  assert.deepEqual(s.db.store.payoutItem.map((i) => [i.payoutId, i.orderItemId, i.amountMinor]), [[s.db.store.payout[0].id, 'a', 2020]]);
  assert.deepEqual(s.db.store.notification.map((n) => [n.recipientId, n.type]), [['seller-a', 'PAYOUT_SENT']]);
  assert.deepEqual(s.db.store.auditEvent.map((e) => [e.actorId, e.entityType]), [['owner', 'PAYOUT']]);
  assert.deepEqual((await s.get()).toPay.map((row) => row.sellerId), ['seller-b']);

  const mine = (await s.request(s.a, 'GET', '/api/sellers/earnings')).body;
  assert.deepEqual([mine.waitingMinor, mine.readyMinor, mine.paidOutMinor], [2020, 0, 2020]);
  assert.deepEqual(mine.payouts.map((p) => [p.amountMinor, p.reference]), [[2020, 'FT123']]);
  assert.equal(mine.payouts[0].createdById, undefined);
  assert.equal((await s.request(s.buyer, 'GET', '/api/sellers/earnings')).status, 403);
});

test('a payout takes an earlier refund into account', async (t) => {
  const s = await office(t, [line('a'), line('b')], {
    payoutItem: [{ payoutId: 'p', orderItemId: 'a', amountMinor: 2020 }], refundTransaction: [refundOf('a', 1010)],
  });
  assert.equal((await s.pay()).body.payout.amountMinor, 1010);
  assert.deepEqual(s.db.store.payoutItem.slice(1).map((i) => [i.orderItemId, i.amountMinor]), [['a', -1010], ['b', 2020]]);
});

test('money that was sent can be recorded, whatever became ready or was refunded meanwhile', async (t) => {
  const s = await office(t, [line('a'), line('b', { deliveredAt: ago(DAY) })]);
  const { toPay } = await s.get();
  Object.assign(s.db.store.orderItem[1], { deliveredAt: ago(8 * DAY) });
  s.db.store.refundTransaction.push(refundOf('a', 1010));
  assert.equal((await s.pay({}, toPay)).body.payout.amountMinor, 2020);
  const [next] = (await s.get()).toPay;
  assert.deepEqual([next.readyMinor, next.items, next.paidOutMinor], [1010, { a: -1010, b: 2020 }, 2020]);
  assert.equal((await s.pay({}, toPay)).status, 409, 'the same page again');
});

test('a payout needs an amount above zero, a reference and payout details', async (t) => {
  const s = await office(t, [line('a'), line('c', { sellerId: 'seller-b' })], {});
  for (const body of [{ reference: ' ' }, { reference: 'x'.repeat(101) }, { items: { a: '2020' } }, { items: {} }, { items: null }, { items: 5 }, { items: { a: 0 } }, { items: { a: -5 } }, { items: { a: 20.2 } }, { items: { a: 2 ** 31 } }, { sellerId: 5 }]) {
    assert.equal((await s.pay(body)).status, 400, JSON.stringify(body));
  }
  assert.equal((await s.pay({ sellerId: 'seller-b' })).status, 409, 'no payout details');
  assert.equal((await s.pay({ sellerId: 'nobody' })).status, 409);
  for (const items of [{ a: 2020, c: 2020 }, { nothing: 5 }]) assert.equal((await s.pay({ items })).status, 409, 'not their items');
  assert.equal(s.db.store.payout.length, 0);
});

const payment = (id, extra) => ({ id, orderId: 'new', tranId: `${id}${Date.now()}`.slice(0, 20), code: id, provider: 'test', status: 'PAID', amountMinor: 4040, paidAt: ago(DAY), ...extra });
const failedRefund = { ...refundOf('a', 1010, 'FAILED'), id: 'r1', paymentId: 'pay-1', provider: 'test', failureReason: 'The balance is too low', refundRequestId: 'request-1' };
const attention = (t) => office(t, [line('a')], {
  payment: [payment('pay-1'), payment('pay-2', { orderId: 'unpaid', status: 'MISMATCH' })],
  refundTransaction: [failedRefund],
  refundRequest: [{ id: 'request-1', orderItemId: 'a', buyerId: 'buyer-1', sellerId: 'seller-a', status: 'REFUND_PROCESSING' }],
  auditEvent: [{ id: 'e1', entityType: 'PAYMENT', entityId: 'pay-2', action: 'WRONG_AMOUNT', details: 'Expected 4040, received 4000' }],
});

test('failed refunds and wrong amounts wait for the owner', async (t) => {
  const s = await attention(t);
  const found = (await s.get()).attention;
  assert.deepEqual(found.refunds.map((r) => [r.id, r.orderId, r.title, r.amountMinor, r.failureReason, r.buyer.email]), [['r1', 'new', 'Shirt', 1010, 'The balance is too low', 'buyer-1@example.com']]);
  assert.deepEqual(found.payments.map((p) => [p.id, p.orderId, p.amountMinor, p.details, p.code]), [['pay-2', 'unpaid', 4040, 'Expected 4040, received 4000', undefined]]);
});

test('a refund without an answer for a day is shown, and can not be sent by hand', async (t) => {
  const s = await attention(t);
  for (const status of ['PENDING', 'SENDING']) {
    Object.assign(s.db.store.refundTransaction[0], { status, createdAt: ago(DAY - 1) });
    assert.deepEqual((await s.get()).attention.refunds, []);
    s.db.store.refundTransaction[0].createdAt = ago(DAY + 1);
    assert.deepEqual((await s.get()).attention.refunds.map((r) => [r.id, r.status]), [['r1', status]]);
    assert.equal((await s.request(s.owner, 'POST', '/api/admin/refunds/r1/done', { reference: 'x' })).status, 409);
  }
  for (const status of ['CONFIRMED', 'MANUAL']) {
    s.db.store.refundTransaction[0].status = status;
    assert.deepEqual((await s.get()).attention.refunds, []);
  }
});

test('a solved wrong amount cancels the order and returns its stock once', async (t) => {
  const s = await attention(t);
  s.db.store.orderItem.push(line('u', { orderId: 'unpaid', status: 'PENDING', deliveredAt: null }));
  Object.assign(s.db.store.product[0], { trackInventory: true, stock: 3 });
  const solve = (id = 'pay-2') => s.request(s.owner, 'POST', `/api/admin/payments/${id}/done`);
  assert.equal((await solve('pay-1')).status, 409, 'a right payment');
  assert.deepEqual((await Promise.all([solve(), solve()])).map((res) => res.status).sort(), [200, 409]);
  const order = s.db.store.order.find((row) => row.id === 'unpaid');
  assert.deepEqual([s.db.store.payment[1].status, order.status, s.db.store.product[0].stock], ['SOLVED', 'CANCELLED', 5]);
  assert.equal(s.db.store.auditEvent.filter((e) => e.actorId === 'owner' && e.entityId === 'pay-2').length, 1);
  assert.deepEqual((await s.get()).attention.payments, []);
  // The company still says it was paid.
  require('../src/payments/testProvider').act(s.db.store.payment[1], 'pay');
  await require('../src/payments/payments').settle('pay-2');
  assert.deepEqual([s.db.store.payment[1].status, s.db.store.refundTransaction.length], ['SOLVED', 1]);
});

test('retry works only for a failed refund', async (t) => {
  const s = await attention(t);
  const company = require('../src/payments/testProvider');
  company.act(s.db.store.payment[0], 'pay');
  const retry = () => s.request(s.owner, 'POST', '/api/admin/refunds/r1/retry');
  for (const status of ['PENDING', 'SENDING', 'CONFIRMED', 'MANUAL']) {
    s.db.store.refundTransaction[0].status = status;
    assert.equal((await retry()).status, 409, status);
  }
  assert.equal((await s.request(s.owner, 'POST', '/api/admin/refunds/nothing/retry')).status, 409);
  s.db.store.refundTransaction[0].status = 'FAILED';
  assert.deepEqual((await Promise.all([retry(), retry()])).map((res) => res.status).sort(), [200, 409]);
  await idle();
  assert.deepEqual([s.db.store.refundTransaction[0].status, s.db.store.refundTransaction[0].failureReason, s.db.store.refundRequest[0].status], ['CONFIRMED', null, 'REFUNDED']);
  assert.equal(s.db.store.auditEvent.filter((e) => e.actorId === 'owner' && e.entityId === 'r1').length, 1);
});

test('done needs a reference, works only for a failed refund, and marks the request refunded', async (t) => {
  const s = await attention(t);
  const done = (reference) => s.request(s.owner, 'POST', '/api/admin/refunds/r1/done', { reference });
  for (const reference of [undefined, ' ', 'x'.repeat(101)]) assert.equal((await done(reference)).status, 400);
  assert.equal((await done(' FT9 ')).status, 200);
  const [refund] = s.db.store.refundTransaction;
  assert.deepEqual([refund.status, refund.providerReference, s.db.store.refundRequest[0].status], ['MANUAL', 'FT9', 'REFUNDED']);
  assert.ok(refund.confirmedAt);
  assert.deepEqual(s.db.store.notification.map((n) => [n.recipientId, n.type]), [['buyer-1', 'REFUND_SENT']]);
  assert.ok(s.db.store.auditEvent.some((e) => e.actorId === 'owner' && e.entityId === 'r1' && e.toStatus === 'MANUAL'));
  assert.equal((await done('FT9')).status, 409);
  assert.deepEqual((await s.get()).attention.refunds, []);
});

test('the owner sees a seller\'s KHQR', async (t) => {
  const s = await shop(t);
  s.db.store.user.push({ ...person('owner', false), isAdmin: true });
  await s.save({}, PNG);
  const owner = s.db.store.user.at(-1);
  assert.ok((await s.request(owner, 'GET', '/api/admin/sellers/seller-a/khqr')).bytes.equals(PNG));
  assert.equal((await s.request(owner, 'GET', '/api/admin/sellers/seller-b/khqr')).status, 404);
});
