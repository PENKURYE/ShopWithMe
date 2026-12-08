// The only place that creates and sends refunds. The payment company has no protection against a refund sent twice, so
// one refund at a time is sent per payment, and a lost answer is settled by comparing totals, never by sending again.
const prisma = require('../config/prisma');
const { getProvider } = require('./provider');
const { audit, notify } = require('../utils/moduleEvents');

const REFUND_DAYS = 30; // the payment company's limit, counted from the payment
const DAY = 24 * 60 * 60_000;

// `key` names the reason (cancel:<itemId>, request:<requestId> or extra:<paymentId>), so the database refuses a second
// refund for the same one.
function createRefund(tx, { key, payment, orderItemId, refundRequestId, amountMinor, initiatedById }) {
  return tx.refundTransaction.create({
    data: {
      idempotencyKey: key,
      paymentId: payment.id,
      provider: payment.provider,
      currency: payment.currency,
      orderItemId,
      refundRequestId,
      amountMinor,
      initiatedById,
    },
  });
}

// For an item of a paid order.
async function refundItem(tx, item, details) {
  // Money that arrived twice is refunded whole, without an item. The other payment paid for the order.
  const payment = await tx.payment.findFirst({
    where: { orderId: item.orderId, status: 'PAID', refunds: { none: { orderItemId: null } } },
  });
  if (!payment) throw new Error(`Order ${item.orderId} has no payment to refund`);
  return createRefund(tx, { ...details, payment, orderItemId: item.id });
}

// Changes the refund matching `where`, and tells the buyer when the money is on its way back. Returns false if it
// changed meanwhile.
async function finishRefund(tx, where, data, actorId) {
  const { count } = await tx.refundTransaction.updateMany({ where, data });
  if (!count) return false;
  if (data.status === 'PENDING') return true;
  await audit(tx, actorId, 'REFUND', where.id, 'STATUS_CHANGED', where.status, data.status, data.failureReason);
  if (data.status === 'FAILED') return true;

  const refund = await tx.refundTransaction.findUnique({
    where: { id: where.id },
    include: { payment: { include: { order: true } }, orderItem: { include: { product: true } } },
  });
  const { refundRequestId, payment: { order } } = refund;
  if (refundRequestId) {
    await tx.refundRequest.updateMany({ where: { id: refundRequestId, status: 'REFUND_PROCESSING' }, data: { status: 'REFUNDED', refundedAt: new Date() } });
    await audit(tx, actorId, 'REFUND_REQUEST', refundRequestId, 'STATUS_CHANGED', 'REFUND_PROCESSING', 'REFUNDED');
  }
  await notify(
    tx, order.buyerId, 'REFUND_SENT', 'Your money was sent back',
    `$${(refund.amountMinor / 100).toFixed(2)} was sent back for ${refund.orderItem?.product.title || 'an extra payment'}.`,
    refundRequestId ? 'refundRequest' : 'order', refundRequestId || order.id,
  );
  return true;
}

// Only while this try is the one being sent, so a late answer can't change a newer try.
const finishTry = ({ id, sentAt }, data) => prisma.$transaction((tx) => finishRefund(tx, { id, status: 'SENDING', sentAt }, data));
const CONFIRMED = () => ({ status: 'CONFIRMED', confirmedAt: new Date() });
const AGAIN = { status: 'PENDING', sentAt: null };
const failed = (failureReason) => ({ status: 'FAILED', failureReason });
const mismatch = ({ company, ours }) => failed(`The payment company refunded ${company} cents in total, our record says ${ours}`);

// What the company has refunded for this payment, and what we know of.
async function compare(refund) {
  const { status, refundedMinor } = await getProvider(refund.provider).check(refund.payment);
  if (status !== 'PAID') throw new Error(`The payment company says this paid payment is ${status}`);
  const known = await prisma.refundTransaction.findMany({ where: { paymentId: refund.paymentId, status: 'CONFIRMED' } });
  return { company: refundedMinor, ours: known.reduce((sum, row) => sum + row.amountMinor, 0) };
}

// PENDING -> SENDING, unless another refund for the payment is being sent.
async function startTry(id) {
  const { paymentId } = await prisma.refundTransaction.findUnique({ where: { id } });
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Payment" WHERE id = ${paymentId} FOR NO KEY UPDATE`;
    if (await tx.refundTransaction.count({ where: { paymentId, status: 'SENDING' } })) return null;
    const { count } = await tx.refundTransaction.updateMany({ where: { id, status: 'PENDING' }, data: { status: 'SENDING', sentAt: new Date() } });
    return count ? tx.refundTransaction.findUnique({ where: { id }, include: { payment: true } }) : null;
  });
}

// Does nothing if the refund isn't waiting or the payment is busy; the timer comes back to it.
// Throws when there is no clear answer. Then the refund stays SENDING if the money may have been sent.
async function sendRefund(id) {
  const refund = await startTry(id);
  if (!refund) return;
  if (Date.now() - refund.payment.paidAt > REFUND_DAYS * DAY) {
    await finishTry(refund, failed(`The payment is more than ${REFUND_DAYS} days old`));
    return;
  }
  let totals;
  try {
    totals = await compare(refund);
  } catch (error) {
    await finishTry(refund, AGAIN); // nothing was sent
    throw error;
  }
  if (totals.company !== totals.ours) {
    await finishTry(refund, mismatch(totals));
    return;
  }
  const { result, reason } = await getProvider(refund.provider).refund(refund.payment, refund.amountMinor);
  const outcome = { DONE: CONFIRMED(), BUSY: AGAIN, REFUSED: failed(reason) }[result];
  if (!outcome) throw new Error(`Unknown refund result ${result}`);
  await finishTry(refund, outcome);
}

// For a refund whose answer was lost. Call it only when the try can't be running any more.
async function resolveSending(id) {
  const refund = await prisma.refundTransaction.findUnique({ where: { id }, include: { payment: true } });
  if (refund.status !== 'SENDING') return;
  const totals = await compare(refund);
  if (totals.company === totals.ours + refund.amountMinor) await finishTry(refund, CONFIRMED());
  else await finishTry(refund, totals.company === totals.ours ? AGAIN : mismatch(totals));
}

// Call it after the transaction that created the refunds. Nobody waits for it, and the timer repeats what fails.
async function sendSoon(refunds) {
  for (const { id } of refunds) {
    try {
      await sendRefund(id);
    } catch (error) {
      console.error(`Refund ${id} is not finished and will be checked again: ${error.message}`);
    }
  }
}

module.exports = { createRefund, refundItem, finishRefund, sendRefund, resolveSending, sendSoon };
