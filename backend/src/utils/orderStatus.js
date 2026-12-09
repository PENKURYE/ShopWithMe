const { audit, notify } = require('./moduleEvents');
const { toMinor } = require('./money');
const { refundItem } = require('../payments/refunds');

// packages/shared/src/orders.js has a copy for the apps; apps/mobile/test/orders.test.js checks they match.
// An unpaid order is cancelled or paid as a whole, and only the server marks it paid.
const TRANSITIONS = {
  seller: {
    PENDING: [],
    PAID: ['SHIPPED', 'CANCELLED'],
    SHIPPED: ['DELIVERED', 'CANCELLED'],
    DELIVERED: [],
    CANCELLED: [],
  },
  buyer: { PENDING: [], PAID: ['CANCELLED'], SHIPPED: [], DELIVERED: [], CANCELLED: [] },
};
// Orders from before v1.6 have no payBy. They were never charged and keep these rules.
const OLD_TRANSITIONS = {
  seller: {
    PENDING: ['PAID', 'SHIPPED', 'CANCELLED'],
    PAID: ['SHIPPED', 'CANCELLED'],
    SHIPPED: ['DELIVERED', 'CANCELLED'],
    DELIVERED: [],
    CANCELLED: [],
  },
  buyer: { PENDING: ['CANCELLED'], PAID: [], SHIPPED: [], DELIVERED: [], CANCELLED: [] },
};
const transitionsFor = (order) => (order.payBy ? TRANSITIONS : OLD_TRANSITIONS);

// Condition for an order that isn't waiting for payment: from before v1.6, or paid. Until then sellers don't see it, and
// buyers can't ask for support, a refund or a warranty for it.
const visibleToSeller = { OR: [{ payBy: null }, { paidAt: { not: null } }] };

const refundMessage = 'This item has a refund request. Resolve the refund first.';
const orderStatusProgress = ['PENDING', 'PAID', 'SHIPPED', 'DELIVERED'];
const buyerAlerts = {
  SHIPPED: ['ORDER_SHIPPED', 'Your order has shipped'],
  DELIVERED: ['ORDER_DELIVERED', 'Your order was delivered'],
  CANCELLED: ['ORDER_ITEM_CANCELLED', 'The seller cancelled an item'],
};

// Loaded with an item for isShippingHeld: refund requests the seller hasn't decided yet.
const undecidedRefunds = {
  where: { status: { in: ['SUBMITTED', 'UNDER_REVIEW', 'AWAITING_RETURN', 'RETURN_RECEIVED'] } },
  select: { id: true },
};

// Ship skips these. Needs item.order. An approved refund for part of the quantity doesn't hold the rest. In a paid order,
// neither does one for part of the price: the buyer still paid for the item, and it can't be cancelled any more.
function isShippingHeld(item) {
  if (item.refundRequests.length > 0) return true;
  if (item.refundReservedQuantity < item.quantity) return false;
  return !item.order.payBy || item.refundReservedAmountMinor >= toMinor(item.unitPrice) * item.quantity;
}

// Buyers see "Track on <host>" and open this link, so only a plain https address whose host is ASCII letters, digits,
// dashes and dots: "user@", lookalike letters or slashes, and backslashes would let a link pose as ABA or a courier.
// packages/shared/src/orders.js (trackingHost) has a copy; apps/mobile/test/orders.test.js checks they agree.
const TRACKING_LINK = /^https:\/\/((?:[a-z0-9-]+\.)+[a-z0-9-]+)(?::\d{1,5})?(?:[/?#][^\s\\]*)?$/i;

function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

// Returns { data } with trimmed values (blank -> null), or { error, field }.
function parseShipment(body) {
  const data = {};
  for (const [field, label, max] of [['courier', 'Courier', 80], ['trackingNumber', 'Tracking number', 120]]) {
    const raw = body?.[field] ?? '';
    if (typeof raw !== 'string') return { error: `${label} must be text`, field };
    const value = raw.trim();
    if (value.length > max) return { error: `${label} must be ${max} characters or fewer`, field };
    data[field] = value || null;
  }
  const raw = body?.trackingUrl ?? '';
  if (typeof raw !== 'string') return { error: 'Tracking link must be text', field: 'trackingUrl' };
  data.trackingUrl = raw.trim() || null;
  if (data.trackingUrl) {
    if (data.trackingUrl.length > 500) return { error: 'Tracking link must be 500 characters or fewer', field: 'trackingUrl' };
    if (!TRACKING_LINK.test(data.trackingUrl)) {
      return { error: 'Tracking link must be a web address starting with https://', field: 'trackingUrl' };
    }
  }
  return { data };
}

function deriveOrderStatus(statuses) {
  const activeStatuses = statuses.filter((status) => status !== 'CANCELLED');
  if (activeStatuses.length === 0) return 'CANCELLED';
  if (activeStatuses.some((status) => !orderStatusProgress.includes(status))) {
    throw new Error('An order item has an unsupported status');
  }
  return activeStatuses.reduce((leastAdvanced, status) => (
    orderStatusProgress.indexOf(status) < orderStatusProgress.indexOf(leastAdvanced)
      ? status
      : leastAdvanced
  ));
}

// The only place order item statuses change, except that payments/payments.js marks new orders paid and cancels unpaid
// ones. Moves every item matching `where` that may go to `status`, together with its stock, refund, audit record, parent
// order status and one alert. Must run inside a transaction. Give the returned refunds to sendSoon after it.
async function changeItemStatus(tx, { orderId, where, actor, actorId, status, shipment }) {
  // Lock the order so two changes can't both derive its status from old item statuses. NO KEY: a plain FOR UPDATE
  // deadlocks with a refund request, whose support ticket references this order (scenario ORD-15).
  await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${orderId} FOR NO KEY UPDATE`;
  const candidates = await tx.orderItem.findMany({
    where: { ...where, orderId },
    include: { product: true, order: true, refundRequests: undecidedRefunds },
  });
  if (!candidates.length) throw httpError(404, 'Order not found');
  const allowed = candidates.filter((item) => transitionsFor(item.order)[actor][item.status]?.includes(status));
  if (!allowed.length) {
    throw httpError(409, `This order can't be changed to ${status.toLowerCase()} now.`);
  }
  const ready = status === 'SHIPPED' ? allowed.filter((item) => !isShippingHeld(item)) : allowed;
  if (!ready.length) throw httpError(409, refundMessage);

  const data = { status, ...(status === 'SHIPPED' ? shipment : {}), ...(status === 'DELIVERED' ? { deliveredAt: new Date() } : {}) };
  // A refund requested since the items were read must stop a shipment or cancellation.
  const refundGuard = (item) => ({ SHIPPED: { refundReservedQuantity: item.refundReservedQuantity }, CANCELLED: { refundReservedQuantity: 0 } })[status];
  const refunds = [];
  for (const item of ready) {
    const changed = await tx.orderItem.updateMany({
      where: { id: item.id, status: item.status, ...refundGuard(item) },
      data,
    });
    if (!changed.count) {
      throw httpError(409, status === 'CANCELLED' && item.refundReservedQuantity > 0
        ? refundMessage
        : 'This order changed. Check it and try again.');
    }
    if (status === 'CANCELLED' && item.product.trackInventory) {
      await tx.product.update({ where: { id: item.productId }, data: { stock: { increment: item.quantity } } });
    }
    if (status === 'CANCELLED' && item.order.payBy) {
      refunds.push(await refundItem(tx, item, { key: `cancel:${item.id}`, amountMinor: toMinor(item.unitPrice) * item.quantity, initiatedById: actorId }));
    }
    await audit(tx, actorId, 'ORDER_ITEM', item.id, 'STATUS_CHANGED', item.status, status);
  }

  const all = await tx.orderItem.findMany({ where: { orderId }, select: { status: true } });
  const order = await tx.order.update({
    where: { id: orderId },
    data: { status: deriveOrderStatus(all.map((item) => item.status)) },
  });

  const titles = ready.map((item) => item.product.title).join(', ');
  if (actor === 'buyer') {
    // Buyers cancel one item at a time, so there is one seller to tell.
    await notify(tx, ready[0].sellerId, 'SALE_ITEM_CANCELLED', 'A buyer cancelled an item', titles, 'sale', orderId);
  } else if (buyerAlerts[status]) {
    const [type, title] = buyerAlerts[status];
    const details = [
      titles,
      data.courier && `Courier: ${data.courier}`,
      data.trackingNumber && `Tracking: ${data.trackingNumber}`,
    ].filter(Boolean);
    const body = details.length > 1 ? `${details.join('. ')}.` : titles;
    await notify(tx, ready[0].order.buyerId, type, title, body, 'order', orderId);
  }

  return { items: ready.map(({ product, order: _order, refundRequests, ...item }) => ({ ...item, ...data })), order, refunds };
}

module.exports = {
  transitionsFor, visibleToSeller, undecidedRefunds, isShippingHeld, parseShipment, deriveOrderStatus, changeItemStatus,
};
