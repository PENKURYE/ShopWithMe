const crypto = require('crypto');
const prisma = require('../config/prisma');
const { getProvider } = require('../payments/provider');
const { isFromPayway } = require('../payments/payway');
const {
  MINUTE, METHODS, CLIENTS, startPayment, settle, closeUnpaid, paymentState,
} = require('../payments/payments');

const ASK_EVERY = 3000; // milliseconds
const apiOrigin = (req) => (process.env.API_PUBLIC_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');

// Returns { method, client }, or { error, field }.
function parsePaymentChoice({ method, client = 'web' } = {}) {
  if (!METHODS.includes(method)) return { error: 'Choose how you want to pay', field: 'method' };
  if (!CLIENTS.includes(client)) return { error: 'Invalid client', field: 'client' };
  return { method, client };
}

const findOrder = (req) => prisma.order.findFirst({
  where: { id: req.params.id, buyerId: req.user.id, payBy: { not: null } },
  include: { payments: true },
});
const notFound = (res) => res.status(404).json({ error: 'Order not found' });

// Runs work that needs the payment company. Its errors have no status, and mean we don't know.
async function withCompany(res, work) {
  try {
    return await work();
  } catch (error) {
    if (error.status || /^Prisma/.test(error.name || '')) throw error;
    console.error('No answer from the payment company:', error.message);
    res.status(503).json({ error: "We couldn't reach the payment company. Please try again." });
    return null;
  }
}

// Buyer: try again, or change the method.
async function payOrder(req, res) {
  const choice = parsePaymentChoice(req.body);
  if (choice.error) return res.status(400).json(choice);
  if (!getProvider()) return res.status(503).json({ error: 'Payments are not available right now.' });
  const order = await findOrder(req);
  if (!order) return notFound(res);
  const result = await withCompany(res, () => startPayment(order, choice));
  if (result) res.json(result.paid ? { status: 'PAID' } : { payUrl: apiOrigin(req) + result.payUrl });
}

// Buyer: the result, while they wait. Asks the payment company if a payment is still open.
async function paymentStatus(req, res) {
  let order = await findOrder(req);
  if (!order) return notFound(res);
  const open = order.payments.find((payment) => payment.status === 'OPEN');
  if (open) {
    const mayAsk = await prisma.payment.updateMany({
      where: { id: open.id, status: 'OPEN', OR: [{ checkedAt: null }, { checkedAt: { lt: new Date(Date.now() - ASK_EVERY) } }] },
      data: { checkedAt: new Date() },
    });
    if (mayAsk.count) {
      await settle(open.id).catch((error) => console.error('Could not check a payment:', error.message));
      order = await findOrder(req);
    }
  }
  res.json({ status: paymentState(order), payBy: order.payBy, paidAt: order.paidAt });
}

// Buyer: cancel an order that isn't paid.
async function cancelOrder(req, res) {
  const order = await findOrder(req);
  if (!order) return notFound(res);
  const result = await withCompany(res, () => closeUnpaid(order.id, req.user.id));
  if (!result) return;
  const status = paymentState(await findOrder(req));
  if (status === 'PROBLEM') return res.status(409).json({ error: 'We received a different amount for this order. We are solving it.' });
  res.json({ status });
}

const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (character) => ENTITIES[character]);

// A small page with its own security header: only its own script and style, and forms only to `formAction`.
function sendPage(res, status, { formAction = "'none'", head = '', body, script = '' }) {
  const nonce = crypto.randomBytes(16).toString('base64');
  res.status(status).type('html')
    .set('Content-Security-Policy', `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; form-action ${formAction}; base-uri 'none'; frame-ancestors 'none'`)
    .set('Cache-Control', 'no-store')
    .set('Referrer-Policy', 'strict-origin') // the address holds the payment's secret code
    .send(`<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>ShopWithMe payment</title>${head}
<style nonce="${nonce}">:root{color-scheme:light dark}body{font:18px/1.6 system-ui,sans-serif;max-width:26rem;margin:15vh auto;padding:0 1rem;text-align:center}button{font:inherit;min-width:8rem;min-height:3rem;margin:.5rem}</style></head>
<body>${body}${script && `<script nonce="${nonce}">${script}</script>`}</body></html>`);
}

const returnUrl = (req, payment) => (payment.client === 'mobile'
  ? `${apiOrigin(req)}/api/payments/return`
  : `${(process.env.CLIENT_URL || 'http://localhost:3000').replace(/\/$/, '')}/payment?order=${encodeURIComponent(payment.orderId)}`);

const findByCode = (code) => prisma.payment.findUnique({ where: { code }, include: { order: true } });
const closedPage = (res) => sendPage(res, 410, {
  body: '<h1>This payment is closed</h1><p>Go back to your orders to try again.</p><p lang="km">ការទូទាត់នេះបានបិទហើយ។ សូមត្រឡប់ទៅការបញ្ជាទិញរបស់អ្នក ដើម្បីព្យាយាមម្ដងទៀត។</p>',
});

// The page that opens the payment company. Its address holds a random code, so it needs no login.
async function paymentPage(req, res) {
  const payment = await findByCode(req.params.code);
  if (!payment) return sendPage(res, 404, { body: '<h1>Payment not found</h1><p lang="km">រកមិនឃើញការទូទាត់ទេ។</p>' });
  const { order } = payment;
  if (order.status !== 'PENDING' || order.payBy <= new Date()) return closedPage(res);
  // Saved before the form is sent, so the timer knows this payment may have reached the company.
  const opened = await prisma.payment.updateMany({ where: { id: payment.id, status: 'OPEN' }, data: { openedAt: payment.openedAt || new Date() } });
  if (!opened.count) return closedPage(res);

  const back = returnUrl(req, payment);
  const { action, fields, buttons } = getProvider(payment.provider).form({ ...payment, code: req.params.code }, {
    returnUrl: back, cancelUrl: back, minutes: Math.ceil((order.payBy - Date.now()) / MINUTE),
  });
  const inputs = Object.entries(fields).map(([name, value]) => `<input type="hidden" name="${escapeHtml(name)}" value="${escapeHtml(value)}">`).join('');
  // Only the pretend company has buttons. A real company's form sends itself.
  const choices = buttons?.map(([value, label]) => `<button name="result" value="${escapeHtml(value)}">${escapeHtml(label)}</button>`).join('');
  const intro = buttons
    ? `<h1>Pretend payment</h1><p>$${(payment.amountMinor / 100).toFixed(2)}, ${escapeHtml(payment.method)}. No money moves.</p>`
    : '<p>Opening the payment page…</p><p lang="km">កំពុងបើកទំព័រទូទាត់…</p>';
  sendPage(res, 200, {
    formAction: action.startsWith('/') ? "'self'" : new URL(action).origin,
    body: `${intro}<form id="pay" method="post" action="${escapeHtml(action)}">${inputs}${choices || '<noscript><button>Continue</button></noscript>'}</form>`,
    script: buttons ? '' : "document.getElementById('pay').submit()",
  });
}

// Where the payment company sends someone who paid in the mobile app.
function returnPage(req, res) {
  sendPage(res, 200, { body: '<h1>You can return to the app</h1><p lang="km">អ្នកអាចត្រឡប់ទៅកម្មវិធីវិញបាន។</p>' });
}

// PayWay tells us that a payment changed. The message only makes us ask PayWay; nothing in it is saved or logged.
async function paywayMessage(req, res) {
  if (!process.env.PAYWAY_API_KEY) return res.status(404).json({ error: 'Route not found' });
  const message = req.body || {};
  if (!isFromPayway(message, req.get('X-PayWay-HMAC-SHA512'))) return res.status(401).json({ error: 'Invalid signature' });
  const payment = await prisma.payment.findFirst({ where: { tranId: String(message.tran_id), provider: 'payway' } });
  if (!payment) return res.status(404).json({ error: 'Payment not found' });
  // PayWay doesn't wait for the result, and the timer repeats what fails.
  settle(payment.id).catch((error) => console.error('Could not check a payment:', error.message));
  res.json({ received: true });
}

// --- Test mode only ---

function testOnly(req, res, next) {
  if (process.env.PAYMENTS !== 'test' || process.env.NODE_ENV === 'production') return res.status(404).json({ error: 'Route not found' });
  next();
}

// The Pay and Fail buttons of the pretend payment page.
async function testPay(req, res) {
  if (!['pay', 'fail'].includes(req.body.result)) return res.status(400).json({ error: 'Choose pay or fail' });
  const payment = await findByCode(req.params.code);
  if (!payment) return res.status(404).json({ error: 'Payment not found' });
  getProvider('test').act(payment, req.body.result);
  const back = escapeHtml(returnUrl(req, payment));
  // A page, not a redirect: browsers apply form-action to redirects too.
  sendPage(res, 200, { head: `<meta http-equiv="refresh" content="0;url=${back}">`, body: `<p><a href="${back}">Continue</a></p>` });
}

// For the scenarios: makes the pretend company fail on purpose.
function testControl(req, res) {
  const { unreachable = false, nextRefund = null } = req.body;
  res.json(getProvider('test').control({ unreachable, nextRefund }));
}

module.exports = {
  apiOrigin, parsePaymentChoice, payOrder, paymentStatus, cancelOrder, paymentPage, returnPage, paywayMessage, testOnly, testPay, testControl,
};
