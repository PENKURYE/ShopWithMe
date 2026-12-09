// Repeats unfinished payment work, so a missed message or a restart never loses a payment.
const prisma = require('../config/prisma');
const { MINUTE, settle, closePayment, closeUnpaid } = require('./payments');
const { sendRefund, resolveSending } = require('./refunds');
const { removeOldLimits } = require('../utils/limitStore');

const LOST_MINUTES = 2; // longer than a try can take, so its answer is lost

// One failure doesn't stop the rest; the next round tries it again.
async function each(rows, work) {
  for (const row of rows) {
    try {
      await work(row);
    } catch (error) {
      console.error(`Payment work for ${row.id} failed and will be tried again: ${error.message}`);
    }
  }
}

async function round() {
  const now = Date.now();

  // Time is up.
  await each(await prisma.order.findMany({
    where: { status: 'PENDING', paidAt: null, payBy: { lt: new Date(now) }, payments: { none: { status: 'MISMATCH' } } },
    select: { id: true },
  }), (order) => closeUnpaid(order.id));

  // The buyer may have paid and closed the app.
  await each(await prisma.payment.findMany({
    where: { status: 'OPEN', openedAt: { not: null }, order: { status: 'PENDING', payBy: { gte: new Date(now) } } },
  }), (payment) => settle(payment.id));

  // Still open although the order was paid another way or cancelled.
  await each(await prisma.payment.findMany({
    where: { status: 'OPEN', order: { status: { not: 'PENDING' } } },
  }), closePayment);

  // A form sent at the moment we closed its payment could still have been paid. Look once more an hour later.
  await each(await prisma.payment.findMany({
    where: { status: 'CLOSED', openedAt: { not: null }, checkedAt: null, order: { payBy: { lt: new Date(now - 60 * MINUTE) } } },
  }), async (payment) => {
    await settle(payment.id);
    await prisma.payment.update({ where: { id: payment.id }, data: { checkedAt: new Date() } });
  });

  // Refunds without an answer, then the ones that wait.
  await each(await prisma.refundTransaction.findMany({
    where: { status: 'SENDING', sentAt: { lt: new Date(now - LOST_MINUTES * MINUTE) } },
  }), (refund) => resolveSending(refund.id));
  await each(await prisma.refundTransaction.findMany({
    where: { status: 'PENDING' }, orderBy: { createdAt: 'asc' },
  }), (refund) => sendRefund(refund.id));
}

let running = null;
// One round. Rounds never overlap: a call during a round waits for that round.
function runPaymentWork() {
  running ??= round().finally(() => { running = null; });
  return running;
}

function startPaymentTimer() {
  return setInterval(() => {
    runPaymentWork().catch((error) => console.error('Payment work failed:', error.message));
    // Counts of tries whose time is up; kept apart so neither job stops the other.
    removeOldLimits(prisma).catch((error) => console.error('Could not remove old limit counts:', error.message));
  }, MINUTE);
}

module.exports = { runPaymentWork, startPaymentTimer };
