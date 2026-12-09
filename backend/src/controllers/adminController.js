// The owner's Payments page. Every route needs requireAdmin.
const prisma = require('../config/prisma');
const { sellerEarnings, allEarnings } = require('../payments/earnings');
const { closeUnpaid } = require('../payments/payments');
const { finishRefund, sendSoon } = require('../payments/refunds');
const { audit, notify } = require('../utils/moduleEvents');
const { presentDetails, sendKhqr } = require('./payoutController');

const DAY = 24 * 60 * 60_000;
const httpError = (status, message) => Object.assign(new Error(message), { status });

function parseReference({ reference }) {
  const value = typeof reference === 'string' ? reference.trim() : '';
  if (!value || value.length > 100) throw httpError(400, "Enter the bank's reference, at most 100 characters");
  return value;
}

async function getPayments(req, res) {
  const ready = [...await allEarnings(prisma)].filter(([, earnings]) => earnings.readyMinor > 0);
  const sellers = await prisma.user.findMany({
    where: { id: { in: ready.map(([sellerId]) => sellerId) } },
    select: { id: true, fullName: true, email: true, sellerProfile: { select: { storeName: true } }, payoutDetails: true },
  });
  const toPay = ready.map(([sellerId, { readyMinor, paidOutMinor, items }]) => {
    const seller = sellers.find((row) => row.id === sellerId);
    return {
      sellerId, readyMinor, paidOutMinor, items: Object.fromEntries(items.filter((item) => item.state === 'READY').map((item) => [item.id, item.owedMinor])),
      storeName: seller.sellerProfile?.storeName || seller.fullName, email: seller.email,
      details: presentDetails(seller.payoutDetails),
    };
  });

  const order = { select: { buyer: { select: { fullName: true, email: true } } } };
  const refunds = await prisma.refundTransaction.findMany({
    // A refund that has waited a day is stuck, for example because the company's answers are unclear.
    where: { OR: [{ status: 'FAILED' }, { status: { in: ['PENDING', 'SENDING'] }, createdAt: { lt: new Date(Date.now() - DAY) } }] },
    include: { payment: { include: { order } }, orderItem: { include: { product: { select: { title: true } } } } },
    orderBy: { createdAt: 'asc' },
  });
  const payments = await prisma.payment.findMany({ where: { status: 'MISMATCH' }, include: { order }, orderBy: { createdAt: 'asc' } });
  const notes = await prisma.auditEvent.findMany({ where: { action: 'WRONG_AMOUNT', entityId: { in: payments.map((payment) => payment.id) } } });
  res.json({
    toPay,
    attention: {
      refunds: refunds.map(({ id, status, amountMinor, failureReason, createdAt, payment, orderItem }) => ({
        id, status, amountMinor, failureReason, createdAt, orderId: payment.orderId, tranId: payment.tranId, title: orderItem?.product.title ?? null, buyer: payment.order.buyer,
      })),
      payments: payments.map(({ id, amountMinor, orderId, tranId, approvalCode, paidAt, order: { buyer } }) => ({
        id, amountMinor, orderId, tranId, approvalCode, paidAt, buyer, details: notes.find((note) => note.entityId === id)?.details ?? null,
      })),
    },
  });
}

// Records money the owner has already sent with their banking app, so it takes `items` and `paidOutMinor` as the page
// showed them. What became ready or was refunded since then is for the next payout.
// shortcut: about 2,000 items fit in one request; raise the limit of express.json if a seller ever has more.
async function createPayout(req, res) {
  const { sellerId, items, paidOutMinor } = req.body;
  const entries = Object.entries(items || {});
  const amountMinor = entries.reduce((total, [, owedMinor]) => total + owedMinor, 0);
  if (typeof sellerId !== 'string' || !entries.every(([, owedMinor]) => Number.isSafeInteger(owedMinor)) || amountMinor < 1 || amountMinor > 2_147_483_647) {
    return res.status(400).json({ error: 'Choose a seller and an amount above zero' });
  }
  const reference = parseReference(req.body);
  const payout = await prisma.$transaction(async (tx) => {
    // The same payout sent twice waits here, and then finds that the first one was recorded.
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${sellerId} FOR NO KEY UPDATE`;
    if (!await tx.payoutDetails.findUnique({ where: { sellerId } })) throw httpError(409, 'This seller has no payout details');
    const current = await sellerEarnings(tx, sellerId);
    if (current.paidOutMinor !== paidOutMinor) throw httpError(409, 'A payout to this seller was already recorded after you opened this page.');
    const ids = entries.map(([id]) => id);
    const theirs = await tx.orderItem.count({ where: { id: { in: ids }, sellerId, order: { payBy: { not: null }, paidAt: { not: null } } } });
    if (theirs !== ids.length) throw httpError(409, 'These are not items of this seller. Reload the page.');
    const created = await tx.payout.create({ data: { sellerId, amountMinor, reference, createdById: req.user.id } });
    await tx.payoutItem.createMany({
      data: entries.map(([orderItemId, owedMinor]) => ({ payoutId: created.id, orderItemId, amountMinor: owedMinor })),
    });
    await audit(tx, req.user.id, 'PAYOUT', created.id, 'RECORDED', null, null, `${amountMinor} cents to ${sellerId}`);
    await notify(tx, sellerId, 'PAYOUT_SENT', 'You were paid', `$${(amountMinor / 100).toFixed(2)} was sent to your account. Reference: ${reference}`, 'earnings', created.id);
    return created;
  });
  return res.status(201).json({ payout });
}

const getSellerKhqr = (req, res) => sendKhqr(res, req.params.id);

const notFailed = () => httpError(409, 'This refund is not waiting for you any more. Reload the page.');

async function retryRefund(req, res) {
  const { id } = req.params;
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.refundTransaction.updateMany({ where: { id, status: 'FAILED' }, data: { status: 'PENDING', failureReason: null, sentAt: null } });
    if (!count) throw notFailed();
    await audit(tx, req.user.id, 'REFUND', id, 'RETRIED', 'FAILED', 'PENDING');
  });
  sendSoon([{ id }]);
  res.json({ status: 'PENDING' });
}

// The owner sent the money another way.
async function finishRefundByHand(req, res) {
  const { id } = req.params;
  const reference = parseReference(req.body);
  await prisma.$transaction(async (tx) => {
    const data = { status: 'MANUAL', providerReference: reference, confirmedAt: new Date() };
    if (!await finishRefund(tx, { id, status: 'FAILED' }, data, req.user.id)) throw notFailed();
  });
  res.json({ status: 'MANUAL' });
}

// The owner returned a wrong amount with the payment company's help. The order is cancelled and its stock returns.
async function solvePayment(req, res) {
  const { id } = req.params;
  const payment = await prisma.$transaction(async (tx) => {
    const { count } = await tx.payment.updateMany({ where: { id, status: 'MISMATCH' }, data: { status: 'SOLVED' } });
    if (!count) throw httpError(409, 'This payment is not waiting for you any more. Reload the page.');
    await audit(tx, req.user.id, 'PAYMENT', id, 'SOLVED', 'MISMATCH', 'SOLVED');
    return tx.payment.findUnique({ where: { id } });
  });
  // If this fails, the timer cancels the order when its time is up.
  await closeUnpaid(payment.orderId, req.user.id).catch((error) => console.error('Could not cancel a solved order yet:', error.message));
  res.json({ status: 'SOLVED' });
}

module.exports = { getPayments, createPayout, getSellerKhqr, retryRefund, finishRefundByHand, solvePayment };
