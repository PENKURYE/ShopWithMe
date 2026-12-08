const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const crypto = require('node:crypto');

// Load a src module with Prisma replaced (same approach as current-findings.test.js).
function load(t, targetFile, db) {
  const prismaPath = require.resolve(path.resolve(__dirname, '../src/config/prisma.js'));
  const target = require.resolve(path.resolve(__dirname, '../src', targetFile));
  const saved = [prismaPath, target].map((file) => [file, require.cache[file]]);
  require.cache[prismaPath] = { id: prismaPath, filename: prismaPath, loaded: true, exports: db };
  delete require.cache[target];
  t.after(() => saved.forEach(([file, original]) => {
    delete require.cache[file];
    if (original) require.cache[file] = original;
  }));
  return require(target);
}

function setEnv(t, values) {
  for (const [key, value] of Object.entries(values)) {
    const before = process.env[key];
    if (value === undefined) delete process.env[key]; else process.env[key] = value;
    t.after(() => { if (before === undefined) delete process.env[key]; else process.env[key] = before; });
  }
}

async function call(handler, req) {
  const res = {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
  await handler({ params: {}, body: {}, ...req }, res);
  return res;
}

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
