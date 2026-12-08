// The only place that marks orders Paid, or cancels unpaid ones. It always asks the payment company first, outside any
// transaction, then locks the order and writes. No answer means "unknown", and unknown changes nothing.
const crypto = require('crypto');
const prisma = require('../config/prisma');
const { getProvider } = require('./provider');
const { createRefund, sendSoon } = require('./refunds');
const { audit, notify } = require('../utils/moduleEvents');
const { toMinor, commissionBps } = require('../utils/money');

const MINUTE = 60_000;
const PAY_MINUTES = 30;
const RETRY_MINUTES = 3; // the payment company accepts nothing shorter
const METHODS = ['CARD', 'KHQR'];
const CLIENTS = ['web', 'mobile'];
const FINAL = ['PAID', 'MISMATCH', 'SOLVED']; // never asked about again

const httpError = (status, message) => Object.assign(new Error(message), { status });
const lockOrder = (tx, orderId) => tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${orderId} FOR NO KEY UPDATE`;
// Orders from before v1.6 have no payBy and are never charged.
const isUnpaid = (order) => Boolean(order.payBy) && !order.paidAt && order.status === 'PENDING';
// Always change the stock of several products in the same order, so two orders can't wait for each other.
const inStockOrder = (items) => [...items].sort((a, b) => (a.productId < b.productId ? -1 : 1));

// Returns the path the buyer's browser opens. Nothing is charged until they pay there.
async function createPayment(tx, order, { method, client }) {
  const code = crypto.randomBytes(32).toString('hex');
  await tx.payment.create({
    data: {
      orderId: order.id,
      code,
      tranId: crypto.randomBytes(10).toString('hex'),
      provider: getProvider().name,
      method,
      client,
      amountMinor: toMinor(order.totalAmount),
    },
  });
  return { payUrl: `/api/payments/${code}` };
}

// What the buyer sees. Needs order.payments.
function paymentState(order) {
  if (order.paidAt) return 'PAID';
  if (order.status === 'CANCELLED') return 'CANCELLED';
  if (order.payments.some((payment) => payment.status === 'MISMATCH')) return 'PROBLEM';
  return order.payments.some((payment) => payment.status === 'OPEN') ? 'WAITING' : 'DECLINED';
}

async function markPaid(tx, order) {
  const items = await tx.orderItem.findMany({ where: { orderId: order.id, status: 'PENDING' }, include: { product: true } });
  await tx.orderItem.updateMany({
    where: { orderId: order.id, status: 'PENDING' },
    data: { status: 'PAID', commissionBps: commissionBps() },
  });
  await tx.order.update({ where: { id: order.id }, data: { status: 'PAID', paidAt: new Date() } });
  await audit(tx, null, 'ORDER', order.id, 'PAID', 'PENDING', 'PAID');
  for (const sellerId of new Set(items.map((item) => item.sellerId))) {
    const summary = items
      .filter((item) => item.sellerId === sellerId)
      .map((item) => `${item.product.title} × ${item.quantity}`)
      .join(', ');
    await notify(tx, sellerId, 'NEW_ORDER', 'New order', summary, 'sale', order.id);
  }
}

// Asks the payment company about one payment and saves the answer. Every confirmation goes through here, and the same
// answer twice changes nothing the second time. `closed`: we have just closed it, so "not found" is final too.
// Throws when there is no clear answer.
async function settle(paymentId, { closed = false } = {}) {
  const asked = await prisma.payment.findUnique({ where: { id: paymentId } });
  if (!asked || FINAL.includes(asked.status)) return;
  const answer = await getProvider(asked.provider).check(asked);

  const extra = await prisma.$transaction(async (tx) => {
    await lockOrder(tx, asked.orderId);
    const payment = await tx.payment.findUnique({ where: { id: paymentId }, include: { order: true } });
    if (FINAL.includes(payment.status)) return null;
    const save = (data) => tx.payment.update({ where: { id: paymentId }, data });

    if (answer.status === 'PAID') {
      const right = answer.amountMinor === payment.amountMinor;
      await save({ status: right ? 'PAID' : 'MISMATCH', paidAt: new Date(), approvalCode: answer.approvalCode });
      if (!right) {
        await audit(tx, null, 'PAYMENT', paymentId, 'WRONG_AMOUNT', payment.status, 'MISMATCH', `Expected ${payment.amountMinor}, received ${answer.amountMinor}`);
      } else if (isUnpaid(payment.order)) {
        await markPaid(tx, payment.order);
      } else {
        return createRefund(tx, { key: `extra:${paymentId}`, payment, amountMinor: payment.amountMinor });
      }
    } else if (payment.status === 'OPEN' && (['DECLINED', 'CLOSED'].includes(answer.status) || (closed && answer.status === 'NOT_FOUND'))) {
      // checkedAt stays empty on a closed payment until the timer's last check.
      await save({ status: 'CLOSED', checkedAt: null });
    }
    return null;
  });
  if (extra) sendSoon([extra]);
}

async function closePayment(payment) {
  try {
    await getProvider(payment.provider).close(payment);
  } catch (error) {
    // It may refuse because the payment was just paid or declined.
    await settle(payment.id);
    if ((await prisma.payment.findUnique({ where: { id: payment.id } })).status === 'OPEN') throw error;
    return;
  }
  await settle(payment.id, { closed: true });
}

// Also closes payments that were declined: the buyer may have tried again on the company's page.
async function closeOpenPayments(orderId) {
  const payments = await prisma.payment.findMany({
    where: { orderId, OR: [{ status: 'OPEN' }, { status: 'CLOSED', openedAt: { not: null }, checkedAt: null }] },
  });
  for (const payment of payments) await closePayment(payment);
}

function refuseUnlessPayable(order) {
  if (!isUnpaid(order) || order.payments.some((payment) => payment.status === 'MISMATCH')) {
    throw httpError(409, 'This order can no longer be paid.');
  }
  if (order.payBy - Date.now() < RETRY_MINUTES * MINUTE) {
    throw httpError(409, 'There is too little time left to start a new payment.');
  }
}

// A new try to pay an existing order. Closes the open payment first; if that one was paid, returns { paid: true }.
async function startPayment(order, { method, client }) {
  const find = (db) => db.order.findUnique({ where: { id: order.id }, include: { payments: true } });
  const current = await find(prisma);
  if (current.paidAt) return { paid: true };
  refuseUnlessPayable(current); // before closing a payment that can still be used
  await closeOpenPayments(order.id);

  return prisma.$transaction(async (tx) => {
    await lockOrder(tx, order.id);
    const locked = await find(tx);
    if (locked.paidAt) return { paid: true };
    refuseUnlessPayable(locked);
    if (locked.payments.some((payment) => payment.status === 'OPEN')) {
      throw httpError(409, 'Another payment for this order is open. Try again.');
    }
    return createPayment(tx, locked, { method, client });
  });
}

// Cancels an unpaid order and returns its stock, unless the money did arrive. Used when time is up and when the buyer
// cancels. Sellers never saw the order, so nobody is alerted.
async function closeUnpaid(orderId, actorId) {
  await closeOpenPayments(orderId);
  return prisma.$transaction(async (tx) => {
    await lockOrder(tx, orderId);
    const order = await tx.order.findUnique({ where: { id: orderId }, include: { payments: true } });
    if (order.paidAt) return { paid: true };
    // An open payment here is a new try, or one the company didn't close. Either may still be paid.
    if (!isUnpaid(order) || order.payments.some((payment) => ['OPEN', 'MISMATCH'].includes(payment.status))) return { paid: false };

    const items = await tx.orderItem.findMany({ where: { orderId, status: 'PENDING' }, include: { product: true } });
    await tx.orderItem.updateMany({ where: { orderId, status: 'PENDING' }, data: { status: 'CANCELLED' } });
    for (const item of inStockOrder(items)) {
      if (item.product.trackInventory) await tx.product.update({ where: { id: item.productId }, data: { stock: { increment: item.quantity } } });
    }
    await tx.order.update({ where: { id: orderId }, data: { status: 'CANCELLED' } });
    await audit(tx, actorId, 'ORDER', orderId, actorId ? 'CANCELLED_UNPAID' : 'EXPIRED', 'PENDING', 'CANCELLED');
    return { paid: false };
  });
}

module.exports = {
  PAY_MINUTES, MINUTE, METHODS, CLIENTS, createPayment, startPayment, settle, closePayment, closeUnpaid, paymentState, inStockOrder,
};
