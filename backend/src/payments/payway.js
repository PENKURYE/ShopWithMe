// ABA PayWay. Written from https://developer.payway.com.kh, read on 2026-12-09. See provider.js for the four actions.
// Its replies can hold the payer's name, phone and account, so errors here never repeat them.
const crypto = require('crypto');
const { toMinor } = require('../utils/money');

const TIMEOUT = 15_000;
const CHECK_DAYS = 7; // "check" knows nothing older
const DAY = 24 * 60 * 60_000;
const MIN_LIFETIME = 3; // minutes
const PAYMENTS = 'api/payment-gateway/v1/payments/';

const METHODS = { CARD: 'cards', KHQR: 'abapay_khqr' };
const STATUSES = { APPROVED: 'PAID', REFUNDED: 'PAID', PENDING: 'OPEN', DECLINED: 'DECLINED', CANCELLED: 'CLOSED' };
// PayWay's own list of reasons why it sent no refund. The owner sees them.
const REFUSALS = {
  PTL02: 'PayWay did not accept our signature',
  PTL04: 'PayWay misses something in our request',
  PTL05: 'PayWay did not accept the form of our request',
  PTL06: 'PayWay did not accept the time of our request',
  PTL36: 'PayWay does not know this payment',
  PTL37: 'More than was paid',
  PTL57: 'PayWay can not refund this payment',
  PTL58: 'The refund failed at PayWay',
  PTL62: 'PayWay did not accept our merchant details',
  PTL63: 'PayWay has no refund key for this shop',
  PTL169: 'The bank account at PayWay is closed',
  PTL181: 'The PayWay balance is too low',
  PTL186: 'PayWay did not accept the amount',
  PTL187: 'The amount is below the minimum of PayWay',
};

const refundKey = () => process.env.PAYWAY_REFUND_KEY.replace(/\\n/g, '\n');

// Throws when the settings can't work, so a mistake shows when the server starts and not at the first refund.
function checkSettings() {
  const missing = ['PAYWAY_URL', 'PAYWAY_MERCHANT_ID', 'PAYWAY_API_KEY', 'PAYWAY_REFUND_KEY'].filter((name) => !process.env[name]);
  if (missing.length) throw new Error(`PayWay needs these settings in .env: ${missing.join(', ')}`);
  try {
    crypto.createPublicKey(refundKey());
  } catch {
    throw new Error('PAYWAY_REFUND_KEY is not a readable public key');
  }
}

const address = (path) => `${process.env.PAYWAY_URL.replace(/\/$/, '')}/${path}`;
const sign = (text) => crypto.createHmac('sha512', process.env.PAYWAY_API_KEY).update(text).digest('base64');
const utcNow = () => new Date().toISOString().replace(/\D/g, '').slice(0, 14); // YYYYMMDDHHmmss

// Returns PayWay's reply and its code. Throws when there is no readable one.
async function post(path, body) {
  let reply;
  try {
    const res = await fetch(address(path), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT),
    });
    reply = JSON.parse(await res.text());
  } catch (error) {
    throw new Error(`No readable answer from PayWay (${error.cause?.code || error.name})`);
  }
  return { reply, code: String(reply?.status?.code), notFound: /not found/i.test(reply?.status?.message) };
}

const unclear = (code) => new Error(`Unclear answer from PayWay (code ${/^\w{1,8}$/.test(code) ? code : 'unknown'})`);

function ask(action, payment) {
  const time = utcNow();
  const merchant = process.env.PAYWAY_MERCHANT_ID;
  return post(PAYMENTS + action, { req_time: time, merchant_id: merchant, tran_id: payment.tranId, hash: sign(time + merchant + payment.tranId) });
}

function form(payment, { returnUrl, cancelUrl, minutes }) {
  const messages = process.env.API_PUBLIC_URL; // without it PayWay can't reach us, and we only ask
  // Everything up to the hash is signed, in exactly this order. PayWay skips the fields we leave out.
  const signed = {
    req_time: utcNow(),
    merchant_id: process.env.PAYWAY_MERCHANT_ID,
    tran_id: payment.tranId,
    amount: (payment.amountMinor / 100).toFixed(2),
    type: 'purchase',
    payment_option: METHODS[payment.method],
    ...(messages && { return_url: Buffer.from(`${messages.replace(/\/$/, '')}/api/payments/payway`).toString('base64') }),
    cancel_url: cancelUrl,
    continue_success_url: returnUrl,
    currency: 'USD',
    lifetime: String(Math.max(minutes, MIN_LIFETIME)),
  };
  return { action: address(`${PAYMENTS}purchase`), fields: { ...signed, hash: sign(Object.values(signed).join('')), view_type: 'hosted_view' } };
}

async function check(payment) {
  const old = Date.now() - payment.createdAt >= CHECK_DAYS * DAY;
  const { reply, code, notFound } = await ask(old ? 'transaction-detail' : 'check-transaction-2', payment);
  // Code 6 also means "wrong domain", which says nothing about the payment.
  if (code === '6' && notFound) return { status: 'NOT_FOUND', amountMinor: 0, refundedMinor: 0, approvalCode: null };
  const data = reply?.data;
  const status = STATUSES[data?.payment_status];
  if (code !== '00' || !status) throw unclear(code);
  // What was really paid, so a discount doesn't count as the full price. Someone can pay a dollar price in riel; then
  // only the total is in dollars.
  const amountMinor = toMinor(data.payment_currency === 'USD' ? data.payment_amount : data.total_amount);
  const refundedMinor = toMinor(data.refund_amount);
  if (status === 'PAID' && (amountMinor === null || refundedMinor === null)) throw unclear(code);
  return { status, amountMinor, refundedMinor, approvalCode: data.apv ? String(data.apv) : null };
}

async function close(payment) {
  const { code, notFound } = await ask('close-transaction', payment);
  if (code !== '00' && !(code === '5' && notFound)) throw unclear(code);
}

// PayWay's key takes 117 bytes at a time.
function encrypt(text) {
  const key = { key: refundKey(), padding: crypto.constants.RSA_PKCS1_PADDING };
  const bytes = Buffer.from(text);
  const blocks = [];
  for (let at = 0; at < bytes.length; at += 117) blocks.push(crypto.publicEncrypt(key, bytes.subarray(at, at + 117)));
  return Buffer.concat(blocks).toString('base64');
}

async function refund(payment, amountMinor) {
  const time = utcNow();
  const merchant = process.env.PAYWAY_MERCHANT_ID;
  const auth = encrypt(JSON.stringify({ mc_id: merchant, tran_id: payment.tranId, refund_amount: amountMinor / 100 }));
  const { code } = await post('api/merchant-portal/merchant-access/online-transaction/refund', {
    request_time: time, merchant_id: merchant, merchant_auth: auth, hash: sign(time + merchant + auth),
  });
  if (code === '00') return { result: 'DONE' };
  if (code === 'PTL168') return { result: 'BUSY' };
  if (Object.hasOwn(REFUSALS, code)) return { result: 'REFUSED', reason: `${REFUSALS[code]} (${code})` };
  throw unclear(code);
}

// PayWay signs its messages in PHP, so values become text as PHP does it.
const phpText = (value) => {
  if (value === null || value === false) return '';
  if (value === true) return '1';
  if (typeof value !== 'object') return String(value);
  return JSON.stringify(value).replace(/\//g, '\\/').replace(/[^\x00-\x7f]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
};

// Whether PayWay sent this message. The documents don't name the key, so this expects the API key.
function isFromPayway(message, signature) {
  const expected = Buffer.from(sign(Object.keys(message).sort().map((name) => phpText(message[name])).join('')));
  const received = Buffer.from(signature || '');
  return expected.length === received.length && crypto.timingSafeEqual(expected, received);
}

module.exports = { name: 'payway', checkSettings, form, check, close, refund, isFromPayway };
