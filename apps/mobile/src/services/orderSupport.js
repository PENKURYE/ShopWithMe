// Order support rules shared by the mobile screens; mirror apps/web/pages/{refunds,notifications}.js.
// CommonJS so node --test can require it.
const { awaitingPayment } = require('@shopwithme/shared');

const ACTIVE_REFUND_STATUSES = ['SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'AWAITING_RETURN', 'RETURN_RECEIVED', 'REFUND_PROCESSING', 'REFUNDED'];

function formatStatus(status) {
  return String(status || '').replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase());
}

// Items that can still be refunded, each with `order` and `available` (quantity not held by an active refund).
function refundableItems(orders, refunds) {
  return orders
    .filter((order) => order.status !== 'CANCELLED' && !awaitingPayment(order))
    .flatMap((order) => order.items.filter((item) => item.status !== 'CANCELLED').map((item) => {
      const reserved = refunds
        .filter((refund) => refund.orderItemId === item.id && ACTIVE_REFUND_STATUSES.includes(refund.status))
        .reduce((sum, refund) => sum + refund.quantity, 0);
      return { ...item, order, available: item.quantity - reserved };
    }))
    .filter((item) => item.available > 0);
}

// Buyer and seller mode have different tabs, so an alert only opens a screen that exists in the current mode (else null).
// Refund, warranty and support targets live in the Profile tab's stack (buyer or seller screens by mode); initial: false keeps Profile underneath for Back.
function notificationTarget(notification, mode = 'buyer') {
  const inProfile = (screen, params) => ({ screen: 'Profile', params: { screen, ...(params && { params }), initial: false } });
  if (mode === 'seller') {
    if (notification.resourceType === 'sale') return { screen: 'Sales' };
    if (notification.resourceType === 'supportTicket') return inProfile('SellerSupportTicket', { ticketId: notification.resourceId });
    if (notification.resourceType === 'refundRequest') return inProfile('SellerRefunds');
    if (notification.resourceType === 'warrantyClaim') return inProfile('SellerWarranties');
    return null;
  }
  if (notification.resourceType === 'order') return { screen: 'Orders' };
  if (notification.resourceType === 'supportTicket') return inProfile('SupportTicket', { ticketId: notification.resourceId });
  if (notification.resourceType === 'refundRequest') return inProfile('Refunds');
  if (notification.resourceType === 'warrantyClaim') return inProfile('Warranties');
  return null;
}

// fallback: shown when the seller has no store or full name (callers pass it translated).
function sellerName(seller, fallback = 'Seller') {
  return seller?.sellerProfile?.storeName || seller?.fullName || fallback;
}

// Sellers buy too: their own purchase tickets belong in the buyer conversation, where they can't change status.
function ticketScreenFor(ticket, userId) {
  return ticket.buyerId === userId ? 'SupportTicket' : 'SellerSupportTicket';
}

module.exports = { formatStatus, refundableItems, notificationTarget, sellerName, ticketScreenFor };
