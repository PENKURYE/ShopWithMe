// Order rules for the apps. The server enforces its own copy (backend/src/utils/orderStatus.js);
// apps/mobile/test/orders.test.js checks that the two match.
const ORDER_TRANSITIONS = {
  seller: {
    PENDING: ['PAID', 'SHIPPED', 'CANCELLED'],
    PAID: ['SHIPPED', 'CANCELLED'],
    SHIPPED: ['DELIVERED', 'CANCELLED'],
    DELIVERED: [],
    CANCELLED: [],
  },
  buyer: { PENDING: ['CANCELLED'], PAID: [], SHIPPED: [], DELIVERED: [], CANCELLED: [] },
};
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
    ORDER_TRANSITIONS.seller[item.status]?.includes(next) && !(next === 'SHIPPED' && item.shippingHeld)
  )));
}

// An open or approved refund holds the item, so it can't be cancelled.
function hasRefundRequest(item) {
  return item.refundReservedQuantity > 0;
}

function canCancel(item, actor) {
  return !hasRefundRequest(item) && Boolean(ORDER_TRANSITIONS[actor][item.status]?.includes('CANCELLED'));
}

function activeTotal(items) {
  return items.reduce((sum, item) => (item.status === 'CANCELLED' ? sum : sum + Number(item.unitPrice) * item.quantity), 0);
}

function formatAddress(address) {
  return ['line1', 'line2', 'city', 'state', 'zip', 'country'].map((field) => address[field]).filter(Boolean).join(', ');
}

module.exports = { ORDER_TRANSITIONS, groupSales, sellerActions, canCancel, hasRefundRequest, activeTotal, formatAddress };
