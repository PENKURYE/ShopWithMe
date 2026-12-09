// Payment rules shared by the web and mobile apps.
const PAYMENT_METHODS = ['KHQR', 'CARD'];
const FINAL = ['PAID', 'CANCELLED', 'PROBLEM'];
const ASK_EVERY = 3000; // milliseconds; the server asks the payment company no more often than this

// Orders from before v1.6 have no payBy and were never charged.
const awaitingPayment = (order) => Boolean(order.payBy) && !order.paidAt && order.status === 'PENDING';

const minutesLeft = (order, now = Date.now()) => Math.max(0, Math.ceil((new Date(order.payBy) - now) / 60_000));

// Whole cents as dollars. What a seller is owed can be below zero after a refund.
const signedMoney = (minor) => `${minor < 0 ? '-' : ''}$${(Math.abs(minor) / 100).toFixed(2)}`;

// The money going back for an item, or null. A refund the company refused is still owed: the shop owner sends it.
function itemRefund({ refundTransactions = [] }) {
  if (!refundTransactions.length) return null;
  return {
    done: refundTransactions.every((refund) => ['CONFIRMED', 'MANUAL'].includes(refund.status)),
    amount: (refundTransactions.reduce((sum, refund) => sum + refund.amountMinor, 0) / 100).toFixed(2),
  };
}

// Calls onChange with { status, payBy, paidAt } until the result is final. Returns a function that stops it.
// status is WAITING, DECLINED, PAID, CANCELLED, PROBLEM or NOT_FOUND.
function watchPayment(api, orderId, onChange) {
  let stopped = false;
  let timer;
  async function ask() {
    try {
      const { data } = await api.paymentStatus(orderId);
      if (stopped) return;
      onChange(data);
      if (FINAL.includes(data.status)) return;
    } catch (error) {
      if (stopped) return;
      const status = error?.response?.status;
      if (status === 404) onChange({ status: 'NOT_FOUND' });
      if (status === 404 || status === 401) return;
    }
    if (!stopped) timer = setTimeout(ask, ASK_EVERY);
  }
  ask();
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}

module.exports = { PAYMENT_METHODS, awaitingPayment, itemRefund, minutesLeft, signedMoney, watchPayment };
