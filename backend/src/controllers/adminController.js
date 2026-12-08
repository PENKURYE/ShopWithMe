// The owner's Payments page. Every route needs requireAdmin.
const prisma = require('../config/prisma');
const { sellerEarnings, allEarnings } = require('../payments/earnings');
const { finishRefund, sendSoon } = require('../payments/refunds');
const { audit, notify } = require('../utils/moduleEvents');
const { presentDetails, sendKhqr } = require('./payoutController');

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
  const toPay = ready.map(([sellerId, { readyMinor }]) => {
    const seller = sellers.find((row) => row.id === sellerId);
    return {
      sellerId, readyMinor, storeName: seller.sellerProfile?.storeName || seller.fullName, email: seller.email,
      details: presentDetails(seller.payoutDetails),
    };
  });

  const order = { select: { buyer: { select: { fullName: true, email: true } } } };
  const refunds = await prisma.refundTransaction.findMany({
    where: { status: 'FAILED' },
    include: { payment: { include: { order } }, orderItem: { include: { product: { select: { title: true } } } } },
    orderBy: { createdAt: 'asc' },
  });
  const payments = await prisma.payment.findMany({ where: { status: 'MISMATCH' }, include: { order }, orderBy: { createdAt: 'asc' } });
  const notes = await prisma.auditEvent.findMany({ where: { action: 'WRONG_AMOUNT', entityId: { in: payments.map((payment) => payment.id) } } });
  res.json({
    toPay,
    attention: {
      refunds: refunds.map(({ id, amountMinor, failureReason, createdAt, payment, orderItem }) => ({
        id, amountMinor, failureReason, createdAt, orderId: payment.orderId, tranId: payment.tranId, title: orderItem?.product.title ?? null, buyer: payment.order.buyer,
      })),
      payments: payments.map(({ id, amountMinor, orderId, tranId, approvalCode, paidAt, order: { buyer } }) => ({
        id, amountMinor, orderId, tranId, approvalCode, paidAt, buyer, details: notes.find((note) => note.entityId === id)?.details ?? null,
      })),
    },
  });
}

// Records money the owner has already sent with their banking app.
async function createPayout(req, res) {
  const { sellerId, amountMinor } = req.body;
  if (typeof sellerId !== 'string' || !Number.isSafeInteger(amountMinor) || amountMinor < 1) {
    return res.status(400).json({ error: 'Choose a seller and an amount above zero' });
  }
  const reference = parseReference(req.body);
  const payout = await prisma.$transaction(async (tx) => {
    // The same payout sent twice waits here, and then finds nothing left to pay.
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${sellerId} FOR NO KEY UPDATE`;
    if (!await tx.payoutDetails.findUnique({ where: { sellerId } })) throw httpError(409, 'This seller has no payout details');
    const { readyMinor, items } = await sellerEarnings(tx, sellerId);
    if (readyMinor !== amountMinor) throw httpError(409, 'The amount changed. Reload the page and check it before you record the payout.');
    const created = await tx.payout.create({ data: { sellerId, amountMinor, reference, createdById: req.user.id } });
    await tx.payoutItem.createMany({
      data: items.filter((item) => item.state === 'READY').map((item) => ({ payoutId: created.id, orderItemId: item.id, amountMinor: item.owedMinor })),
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

module.exports = { getPayments, createPayout, getSellerKhqr, retryRefund, finishRefundByHand };
