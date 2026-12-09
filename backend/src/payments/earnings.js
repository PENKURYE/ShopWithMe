// What sellers are owed. An item is owed what it earned minus what was already paid out for it, so a refund after a
// payout makes it negative and the next payout takes it back.
const { toMinor, commissionMinor } = require('../utils/money');
const { undecidedRefunds } = require('../utils/orderStatus');

const WAIT_DAYS = 7; // after delivery, so buyers can report a problem
const DAY = 24 * 60 * 60_000;
const sum = (rows, field) => rows.reduce((total, row) => total + row[field], 0);

// shortcut: reads all paid items each time; keep totals in the database when a shop has tens of thousands.
const paidItems = (db, where) => db.orderItem.findMany({
  where: { ...where, order: { payBy: { not: null }, paidAt: { not: null } } },
  select: {
    id: true, orderId: true, sellerId: true, quantity: true, unitPrice: true, commissionBps: true, deliveredAt: true,
    product: { select: { title: true } },
    refundRequests: undecidedRefunds,
    // Every status counts: the buyer is owed the money from the moment the refund exists.
    refundTransactions: { select: { amountMinor: true } },
    payoutItems: { select: { amountMinor: true } },
  },
  orderBy: { order: { paidAt: 'desc' } },
});

function earningsOf(items, now) {
  const rows = items.map((item) => {
    const lineMinor = toMinor(item.unitPrice) * item.quantity;
    const refundedMinor = sum(item.refundTransactions, 'amountMinor');
    const commission = commissionMinor(lineMinor - refundedMinor, item.commissionBps);
    const paidOutMinor = sum(item.payoutItems, 'amountMinor');
    const owedMinor = lineMinor - refundedMinor - commission - paidOutMinor;
    const waited = item.deliveredAt && now - item.deliveredAt >= WAIT_DAYS * DAY && !item.refundRequests.length;
    return {
      id: item.id, orderId: item.orderId, title: item.product.title, quantity: item.quantity,
      lineMinor, refundedMinor, commissionMinor: commission, paidOutMinor, owedMinor,
      readyAt: item.deliveredAt && new Date(+item.deliveredAt + WAIT_DAYS * DAY),
      state: !owedMinor ? 'PAID_OUT' : waited || item.payoutItems.length ? 'READY' : 'WAITING',
    };
  }).filter((row) => row.owedMinor || row.paidOutMinor); // leaves out cancelled and fully refunded items
  return {
    waitingMinor: sum(rows.filter((row) => row.state === 'WAITING'), 'owedMinor'),
    readyMinor: sum(rows.filter((row) => row.state === 'READY'), 'owedMinor'),
    paidOutMinor: sum(rows, 'paidOutMinor'),
    items: rows,
  };
}

const sellerEarnings = async (db, sellerId, now = new Date()) => earningsOf(await paidItems(db, { sellerId }), now);

// Map of seller id -> earnings, for the owner.
async function allEarnings(db, now = new Date()) {
  const bySeller = new Map();
  for (const item of await paidItems(db)) {
    if (!bySeller.has(item.sellerId)) bySeller.set(item.sellerId, []);
    bySeller.get(item.sellerId).push(item);
  }
  return new Map([...bySeller].map(([sellerId, items]) => [sellerId, earningsOf(items, now)]));
}

module.exports = { sellerEarnings, allEarnings };
