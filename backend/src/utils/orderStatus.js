const { audit, notify } = require('./moduleEvents');

// packages/shared/src/orders.js has a copy for the apps; apps/mobile/test/orders.test.js checks they match.
const TRANSITIONS = {
  seller: {
    PENDING: ['PAID', 'SHIPPED', 'CANCELLED'],
    PAID: ['SHIPPED', 'CANCELLED'],
    SHIPPED: ['DELIVERED', 'CANCELLED'],
    DELIVERED: [],
    CANCELLED: [],
  },
  buyer: { PENDING: ['CANCELLED'], PAID: [], SHIPPED: [], DELIVERED: [], CANCELLED: [] },
};
const orderStatusProgress = ['PENDING', 'PAID', 'SHIPPED', 'DELIVERED'];
const buyerAlerts = {
  SHIPPED: ['ORDER_SHIPPED', 'Your order has shipped'],
  DELIVERED: ['ORDER_DELIVERED', 'Your order was delivered'],
  CANCELLED: ['ORDER_ITEM_CANCELLED', 'The seller cancelled an item'],
};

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

// The only place order item statuses change. Moves every item matching `where` that may go to `status`,
// together with its stock, audit record, parent order status and one alert. Must run inside a transaction.
async function changeItemStatus(tx, { orderId, where, actor, actorId, status, shipment }) {
  // Lock the order so two changes can't both derive its status from old item statuses. NO KEY: a plain FOR UPDATE
  // deadlocks with a refund request, whose support ticket references this order (scenario ORD-15).
  await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${orderId} FOR NO KEY UPDATE`;
  const candidates = await tx.orderItem.findMany({
    where: { ...where, orderId },
    include: { product: true, order: { select: { buyerId: true } } },
  });
  if (!candidates.length) throw httpError(404, 'Order not found');
  const ready = candidates.filter((item) => TRANSITIONS[actor][item.status]?.includes(status));
  if (!ready.length) {
    throw httpError(409, `This order can't be changed to ${status.toLowerCase()} now.`);
  }

  const data = { status, ...(status === 'SHIPPED' ? shipment : {}) };
  for (const item of ready) {
    const changed = await tx.orderItem.updateMany({
      where: { id: item.id, status: item.status, ...(status === 'CANCELLED' ? { refundReservedQuantity: 0 } : {}) },
      data,
    });
    if (!changed.count) {
      throw httpError(409, status === 'CANCELLED' && item.refundReservedQuantity > 0
        ? 'This item has a refund request. Resolve the refund first.'
        : 'This order changed. Check it and try again.');
    }
    if (status === 'CANCELLED' && item.product.trackInventory) {
      await tx.product.update({ where: { id: item.productId }, data: { stock: { increment: item.quantity } } });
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

  return { items: ready.map(({ product, order: _order, ...item }) => ({ ...item, ...data })), order };
}

module.exports = { TRANSITIONS, parseShipment, deriveOrderStatus, changeItemStatus };
