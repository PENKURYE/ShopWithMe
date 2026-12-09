// ABA PayWay, against a small local server that answers as PayWay's documents (read 2026-12-09) describe.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const http = require('node:http');
const { setEnv, ordered, idle, serve } = require('./helpers');

const KEY = 'api-key';
const DAY = 24 * 60 * 60_000;
const rsa = crypto.generateKeyPairSync('rsa', { modulusLength: 1024 }); // 117 bytes fit in one block, as in PayWay's sample
const sign = (text) => crypto.createHmac('sha512', KEY).update(text).digest('base64');
const newPayment = (extra) => ({ tranId: 'a1b2c3d4e5f6a7b8c9d0', method: 'KHQR', amountMinor: 1010, createdAt: new Date(), ...extra });

// answer: what PayWay replies, as an object, as text, or as a function of the request.
async function payway(t, answer) {
  const s = { answer, requests: [] };
  const server = http.createServer(async (req, res) => {
    let text = '';
    for await (const part of req) text += part;
    s.requests.push({ url: req.url, type: req.headers['content-type'], body: JSON.parse(text) });
    const reply = typeof s.answer === 'function' ? s.answer(req) : s.answer;
    if (reply === null) return; // never answers
    res.setHeader('Connection', 'close');
    res.end(typeof reply === 'string' ? reply : JSON.stringify(reply));
  });
  await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  t.after(() => { server.closeAllConnections(); server.close(); });
  setEnv(t, {
    PAYWAY_URL: `http://127.0.0.1:${server.address().port}/`, PAYWAY_MERCHANT_ID: 'shop', PAYWAY_API_KEY: KEY,
    PAYWAY_REFUND_KEY: rsa.publicKey.export({ type: 'spki', format: 'pem' }), API_PUBLIC_URL: undefined,
  });
  return Object.assign(s, { company: require('../src/payments/provider').getProvider('payway') });
}

const details = (data) => ({
  data: { payment_status_code: 0, total_amount: 10.1, original_amount: 10.1, refund_amount: 0, discount_amount: 0, payment_amount: 10.1, payment_currency: 'USD', apv: '753786', payment_status: 'APPROVED', transaction_date: '2026-12-09 13:55:25', ...data },
  status: { code: '00', message: 'Success!', tran_id: '1' },
});
const status = (code, message = 'x') => ({ status: { code, message } });

test('PayWay needs all its settings', (t) => {
  const { getProvider } = require('../src/payments/provider');
  setEnv(t, { PAYMENTS: 'payway', PAYWAY_URL: 'https://x.test', PAYWAY_MERCHANT_ID: 'shop', PAYWAY_API_KEY: '', PAYWAY_REFUND_KEY: undefined });
  assert.throws(() => getProvider(), /PAYWAY_API_KEY, PAYWAY_REFUND_KEY/);
  setEnv(t, { PAYWAY_API_KEY: KEY, PAYWAY_REFUND_KEY: 'not a key' });
  assert.throws(() => getProvider(), /PAYWAY_REFUND_KEY/);
  setEnv(t, { PAYWAY_REFUND_KEY: rsa.publicKey.export({ type: 'spki', format: 'pem' }).replace(/\n/g, '\\n') }); // one line
  assert.equal(getProvider().name, 'payway');
});

test('the purchase form is signed in the order PayWay asks for', async (t) => {
  const { company } = await payway(t);
  setEnv(t, { API_PUBLIC_URL: 'https://api.shop.test/' });
  const { action, fields, buttons } = company.form(newPayment(), { returnUrl: 'https://shop.test/payment?order=1', cancelUrl: 'https://shop.test/cancel', minutes: 30 });
  assert.equal(action, `${process.env.PAYWAY_URL}api/payment-gateway/v1/payments/purchase`);
  assert.equal(buttons, undefined);
  const { hash, req_time: time, ...rest } = fields;
  const message = Buffer.from('https://api.shop.test/api/payments/payway').toString('base64');
  assert.deepEqual(rest, {
    merchant_id: 'shop', tran_id: 'a1b2c3d4e5f6a7b8c9d0', amount: '10.10', type: 'purchase', payment_option: 'abapay_khqr', return_url: message,
    cancel_url: 'https://shop.test/cancel', continue_success_url: 'https://shop.test/payment?order=1', currency: 'USD', lifetime: '30', view_type: 'hosted_view',
  });
  assert.match(time, /^20\d{12}$/);
  assert.ok(Math.abs(Date.parse(time.replace(/(....)(..)(..)(..)(..)(..)/, '$1-$2-$3T$4:$5:$6Z')) - Date.now()) < 5000, 'UTC');
  assert.equal(hash, sign(`${time}shopa1b2c3d4e5f6a7b8c9d010.10purchaseabapay_khqr${message}https://shop.test/cancelhttps://shop.test/payment?order=1USD30`));
});

test('cards, a short time left, and no public address', async (t) => {
  const { company } = await payway(t);
  const { fields } = company.form(newPayment({ method: 'CARD' }), { returnUrl: 'x', cancelUrl: 'y', minutes: 1 });
  assert.deepEqual([fields.payment_option, fields.lifetime, 'return_url' in fields], ['cards', '3', false]);
});

test('each PayWay status', async (t) => {
  const s = await payway(t);
  for (const [theirs, ours] of Object.entries({ APPROVED: 'PAID', REFUNDED: 'PAID', PENDING: 'OPEN', DECLINED: 'DECLINED', CANCELLED: 'CLOSED' })) {
    s.answer = details({ payment_status: theirs, refund_amount: theirs === 'REFUNDED' ? 1.5 : 0 });
    assert.deepEqual(await s.company.check(newPayment()), { status: ours, amountMinor: 1010, refundedMinor: theirs === 'REFUNDED' ? 150 : 0, approvalCode: '753786' }, theirs);
  }
  const [{ url, type, body }] = s.requests;
  assert.deepEqual([url, type], ['/api/payment-gateway/v1/payments/check-transaction-2', 'application/json']);
  assert.deepEqual(body, { req_time: body.req_time, merchant_id: 'shop', tran_id: 'a1b2c3d4e5f6a7b8c9d0', hash: sign(`${body.req_time}shopa1b2c3d4e5f6a7b8c9d0`) });
  for (const code of [6, '6']) {
    s.answer = status(code, 'Transaction not found');
    assert.equal((await s.company.check(newPayment())).status, 'NOT_FOUND');
  }
});

test('a discount is not the right amount, and riel counts as the dollar price', async (t) => {
  const s = await payway(t, details({ discount_amount: 1, total_amount: 9.1, payment_amount: 9.1 }));
  assert.equal((await s.company.check(newPayment())).amountMinor, 910);
  s.answer = details({ payment_currency: 'KHR', payment_amount: 41410 });
  assert.equal((await s.company.check(newPayment())).amountMinor, 1010);
  s.answer = details({ payment_currency: 'KHR', payment_amount: 37310, discount_amount: 1, total_amount: 9.1 });
  assert.equal((await s.company.check(newPayment())).amountMinor, 910);
});

test('a payment older than 7 days is asked for another way', async (t) => {
  const s = await payway(t, details());
  assert.equal((await s.company.check(newPayment({ createdAt: new Date(Date.now() - 7 * DAY) }))).status, 'PAID');
  assert.equal(s.requests[0].url, '/api/payment-gateway/v1/payments/transaction-detail');
});

test('anything unclear is no answer', async (t) => {
  const s = await payway(t);
  const unclear = [
    '<html>Forbidden</html>', '', 'null', '[]', {}, status('5', 'Wrong hash'), status('11'), status(429), status('6', 'Wrong domain'), status('00'),
    details({ payment_status: 'PRE-AUTH' }), details({ payment_status: 'SOMETHING' }), details({ payment_amount: null }), details({ payment_amount: 10.101 }), details({ refund_amount: 'x' }),
  ];
  for (const answer of unclear) {
    s.answer = answer;
    await assert.rejects(s.company.check(newPayment()), /PayWay/, JSON.stringify(answer));
  }
  for (const answer of ['<html>', status('1', 'Wrong hash'), status('26'), status('5', 'Wrong domain')]) {
    s.answer = answer;
    await assert.rejects(s.company.close(newPayment()), /PayWay/);
  }
  for (const answer of ['<html>', status('99'), status('PTL999'), status(undefined)]) {
    s.answer = answer;
    await assert.rejects(s.company.refund(newPayment(), 100), /PayWay/);
  }
});

test('an error never repeats what PayWay said about the payer', async (t) => {
  const s = await payway(t);
  for (const answer of ['SOK DARA', { ...details({ payment_status: 'X', first_name: 'SOK DARA' }) }, status('SOK DARA', 'SOK DARA')]) {
    s.answer = answer;
    await assert.rejects(s.company.check(newPayment()), (error) => !/SOK/.test(`${error.stack}${error.cause}`));
  }
});

test('PayWay gets 15 seconds to answer', async (t) => {
  const s = await payway(t, null);
  const real = AbortSignal.timeout;
  let asked;
  t.mock.method(AbortSignal, 'timeout', (ms) => { asked = ms; return real.call(AbortSignal, 50); });
  await assert.rejects(s.company.check(newPayment()), /PayWay/);
  assert.equal(asked, 15_000);
});

test('closing, also when PayWay never saw the payment', async (t) => {
  const s = await payway(t);
  for (const answer of [status('00'), status('5', 'Transaction not found')]) {
    s.answer = answer;
    await s.company.close(newPayment());
  }
  assert.equal(s.requests[0].url, '/api/payment-gateway/v1/payments/close-transaction');
});

test('a refund is encrypted in blocks and signed', async (t) => {
  const s = await payway(t, { grand_total: 10.1, total_refunded: 4.35, currency: 'USD', transaction_status: 'REFUNDED', status: { code: '00', message: 'Success!' } });
  setEnv(t, { PAYWAY_MERCHANT_ID: 'm'.repeat(80) }); // needs two blocks
  assert.deepEqual(await s.company.refund(newPayment(), 435), { result: 'DONE' });
  const [{ url, body }] = s.requests;
  assert.equal(url, '/api/merchant-portal/merchant-access/online-transaction/refund');
  assert.deepEqual(Object.keys(body), ['request_time', 'merchant_id', 'merchant_auth', 'hash']);
  assert.equal(body.hash, sign(body.request_time + body.merchant_id + body.merchant_auth));
  const bytes = Buffer.from(body.merchant_auth, 'base64');
  assert.equal(bytes.length, 2 * 128);
  // Node can't undo PKCS#1 v1.5 everywhere, so take the padding off by hand: 00 02 ... 00 <text>
  const text = [0, 128].map((at) => {
    const block = crypto.privateDecrypt({ key: rsa.privateKey, padding: crypto.constants.RSA_NO_PADDING }, bytes.subarray(at, at + 128));
    assert.deepEqual([...block.subarray(0, 2)], [0, 2]);
    return block.subarray(block.indexOf(0, 2) + 1).toString();
  }).join('');
  assert.deepEqual(JSON.parse(text), { mc_id: 'm'.repeat(80), tran_id: 'a1b2c3d4e5f6a7b8c9d0', refund_amount: 4.35 });
});

test('a refund that is busy or refused', async (t) => {
  const s = await payway(t, status('PTL168'));
  assert.deepEqual(await s.company.refund(newPayment(), 100), { result: 'BUSY' });
  s.answer = status('PTL181', 'anything');
  assert.deepEqual(await s.company.refund(newPayment(), 100), { result: 'REFUSED', reason: 'The PayWay balance is too low (PTL181)' });
  for (const code of ['02', '04', '05', '06', '36', '37', '57', '58', '62', '63', '169', '186', '187']) {
    s.answer = status(`PTL${code}`);
    assert.equal((await s.company.refund(newPayment(), 100)).result, 'REFUSED');
  }
});

// --- PayWay's message ---

const message = (extra) => ({
  tran_id: 'a1b2c3d4e5f6a7b8c9d0', apv: '544415', status: '0', original_amount: 0.01, payment_amount: 0.01, discount_amount: 0, first_name: 'SOK', last_name: 'DARA / សុខ',
  payer_account: '003471222', bank_name: null, extra: { url: 'a/b', name: 'សុខ' }, ...extra,
});
// As PHP does it: values in the order of their names; empty for null; arrays as PHP's JSON.
const signature = (body) => sign([
  body.apv, body.bank_name ?? '', body.discount_amount, '{"url":"a\\/b","name":"\\u179f\\u17bb\\u1781"}', body.first_name, body.last_name, body.original_amount,
  body.payer_account, body.payment_amount, body.status, body.tran_id,
].join(''));

async function listening(t) {
  const s = await ordered(t);
  Object.assign(s.payment, { provider: 'payway', tranId: 'a1b2c3d4e5f6a7b8c9d0' });
  const company = await payway(t, details({ payment_amount: s.payment.amountMinor / 100 }));
  const request = await serve(t, s.db);
  const log = [];
  for (const name of ['log', 'error', 'warn']) t.mock.method(console, name, (...parts) => log.push(parts.map((part) => require('node:util').inspect(part)).join(' ')));
  const send = (body, header = signature(body)) => request(null, 'POST', '/api/payments/payway', body, header ? { 'X-PayWay-HMAC-SHA512': header } : {});
  return { s, company, request, send, log };
}

test("a signed message only makes us ask PayWay", async (t) => {
  const { s, company, send, log } = await listening(t);
  const body = message();
  assert.equal((await send(body)).status, 200);
  for (let i = 0; i < 100 && s.payment.status === 'OPEN'; i += 1) await new Promise((resolve) => { setTimeout(resolve, 10); });
  assert.deepEqual([s.order.status, s.payment.status, s.payment.approvalCode], ['PAID', 'PAID', '753786'], 'the answer, not the message');
  assert.equal(company.requests.length, 1);
  assert.doesNotMatch(JSON.stringify(s.db.store) + log.join(), /SOK|DARA|003471222/);
});

test('a message when PayWay says the payment is still open changes nothing', async (t) => {
  const { s, company, send } = await listening(t);
  company.answer = details({ payment_status: 'PENDING' });
  assert.equal((await send(message())).status, 200);
  for (let i = 0; i < 100 && !company.requests.length; i += 1) await new Promise((resolve) => { setTimeout(resolve, 10); });
  await idle();
  assert.deepEqual([s.order.status, s.payment.status], ['PENDING', 'OPEN']);
});

test('a wrong, missing or copied signature is refused, and an unknown number is not found', async (t) => {
  const { s, company, send } = await listening(t);
  const right = signature(message());
  assert.equal((await send(message(), 'wrong')).status, 401);
  assert.equal((await send(message(), '')).status, 401);
  assert.equal((await send(message({ payment_amount: 100 }), right)).status, 401);
  assert.equal((await send([], right)).status, 401);
  assert.equal((await send(undefined, right)).status, 401);
  const unknown = message({ tran_id: 'unknown' });
  assert.equal((await send(unknown)).status, 404);
  s.payment.provider = 'test';
  assert.equal((await send(message())).status, 404);
  await idle();
  assert.equal(company.requests.length, 0);
  assert.equal(s.payment.status, 'OPEN');
});

test('a broken message does not reach the log', async (t) => {
  const { request, log } = await listening(t);
  const broken = new Blob(['{"first_name":"SOK DARA",']);
  assert.equal((await request(null, 'POST', '/api/payments/payway', broken, { 'Content-Type': 'application/json' })).status, 400);
  assert.doesNotMatch(log.join(), /SOK/);
});

test('without a PayWay key no message is accepted', async (t) => {
  const { send } = await listening(t);
  setEnv(t, { PAYWAY_API_KEY: '' });
  const body = message();
  assert.equal((await send(body, crypto.createHmac('sha512', '').update('').digest('base64'))).status, 404);
});
