// Order rules for the apps. The server enforces its own copy (backend/src/utils/orderStatus.js);
// apps/mobile/test/orders.test.js checks that the two match.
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
const STEPS = ['PENDING', 'PAID', 'SHIPPED', 'DELIVERED'];

// Sale items (one per product) -> one entry per order. status is this seller's part of the order only.
function groupSales(items) {
  const groups = new Map();
  for (const item of items) {
    const { createdAt, buyer, address } = item.order;
    if (!groups.has(item.orderId)) groups.set(item.orderId, { orderId: item.orderId, createdAt, buyer, address, items: [] });
    groups.get(item.orderId).items.push(item);
  }
  return [...groups.values()].map((group) => ({
    ...group,
    // Least advanced item that isn't cancelled.
    status: STEPS.find((step) => group.items.some((item) => item.status === step)) || 'CANCELLED',
  }));
}

// shippingHeld comes from the server: a refund keeps the item from being shipped.
function sellerActions(items) {
  return ['PAID', 'SHIPPED', 'DELIVERED'].filter((next) => items.some((item) => (
    transitionsFor(item.order).seller[item.status]?.includes(next) && !(next === 'SHIPPED' && item.shippingHeld)
  )));
}

// An open or approved refund holds the item, so it can't be cancelled.
function hasRefundRequest(item) {
  return item.refundReservedQuantity > 0;
}

function canCancel(item, actor, order) {
  return !hasRefundRequest(item) && Boolean(transitionsFor(order)[actor][item.status]?.includes('CANCELLED'));
}

function activeTotal(items) {
  return items.reduce((sum, item) => (item.status === 'CANCELLED' ? sum : sum + Number(item.unitPrice) * item.quantity), 0);
}

function formatAddress(address) {
  return ['line1', 'line2', 'city', 'state', 'zip', 'country'].map((field) => address[field]).filter(Boolean).join(', ');
}

// Host of a seller's tracking link, for "Track on …", or null when it isn't a plain https link. A regex, because
// React Native's URL is incomplete. Same rule as the server's TRACKING_LINK (backend/src/utils/orderStatus.js): an ASCII
// host only, so "user@", lookalike letters or slashes, and backslashes can't make a link pose as ABA or a courier.
const TRACKING_LINK = /^https:\/\/((?:[a-z0-9-]+\.)+[a-z0-9-]+)(?::\d{1,5})?(?:[/?#][^\s\\]*)?$/i;
function trackingHost(url) {
  const match = typeof url === 'string' && url.match(TRACKING_LINK);
  return match ? match[1].replace(/^www\./i, '') : null;
}

// order.history from the server -> rows to show: an i18n key, the time, and the items' titles.
function historyLines(order) {
  const titles = new Map((order.items || []).map((item) => [item.id, item.product?.title]));
  return (order.history || []).map(({ at, event, by, itemIds }) => ({
    at,
    key: event === 'CANCELLED' ? `history.CANCELLED.${by}` : `history.${event}`,
    titles: itemIds.map((id) => titles.get(id)).filter(Boolean),
  }));
}

module.exports = { transitionsFor, groupSales, sellerActions, canCancel, hasRefundRequest, activeTotal, formatAddress, trackingHost, historyLines };
