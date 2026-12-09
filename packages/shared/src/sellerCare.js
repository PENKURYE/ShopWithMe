// Seller rules for support tickets, refund requests and warranty claims, shared by web and mobile.
// The transition tables copy the server's; backend/test/seller-care-rules.test.js fails if they drift.
const TICKET_STATUSES = ['OPEN', 'IN_PROGRESS', 'WAITING_FOR_BUYER', 'RESOLVED', 'CLOSED'];
const TICKET_PRIORITIES = ['LOW', 'NORMAL', 'HIGH', 'URGENT'];
const CLAIM_RESOLUTIONS = ['REPAIR', 'REPLACEMENT', 'REFUND'];

const TICKET_TRANSITIONS = {
  OPEN: ['IN_PROGRESS', 'WAITING_FOR_BUYER', 'RESOLVED', 'CLOSED'],
  IN_PROGRESS: ['OPEN', 'WAITING_FOR_BUYER', 'RESOLVED', 'CLOSED'],
  WAITING_FOR_BUYER: ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'],
  RESOLVED: ['OPEN', 'CLOSED'],
  CLOSED: [],
};

const REFUND_TRANSITIONS = {
  SUBMITTED: ['UNDER_REVIEW', 'APPROVED', 'REJECTED', 'AWAITING_RETURN'],
  UNDER_REVIEW: ['APPROVED', 'REJECTED', 'AWAITING_RETURN'],
  AWAITING_RETURN: ['RETURN_RECEIVED', 'REJECTED'],
  RETURN_RECEIVED: ['APPROVED', 'REJECTED'],
};

const CLAIM_TRANSITIONS = {
  SUBMITTED: ['UNDER_REVIEW', 'APPROVED', 'REJECTED', 'AWAITING_PRODUCT_RETURN'],
  UNDER_REVIEW: ['APPROVED', 'REJECTED', 'AWAITING_PRODUCT_RETURN'],
  APPROVED: ['AWAITING_PRODUCT_RETURN', 'REPAIR_IN_PROGRESS', 'REPLACEMENT_PROCESSING', 'RESOLVED'],
  AWAITING_PRODUCT_RETURN: ['REPAIR_IN_PROGRESS', 'REPLACEMENT_PROCESSING', 'REJECTED'],
  REPAIR_IN_PROGRESS: ['RESOLVED'],
  REPLACEMENT_PROCESSING: ['RESOLVED'],
};

const nextStatuses = (table, status) => (Object.prototype.hasOwnProperty.call(table, status) ? table[status] : []);

// Orders from before v1.6 have no payBy and were never charged, so there is nothing to send back in the app.
const canSendRefund = (refund) => refund.status === 'APPROVED' && Boolean(refund.orderItem?.order?.payBy);

function refundDraft(refund) {
  return {
    status: '',
    approvedAmount: ((refund.approvedAmountMinor ?? refund.requestedAmountMinor) / 100).toFixed(2),
    rejectionReason: refund.rejectionReason || '',
    returnTrackingNumber: refund.returnTrackingNumber || '',
  };
}

function canSaveRefund(draft) {
  if (!draft.status) return false;
  if (draft.status !== 'REJECTED') return true;
  const reason = (draft.rejectionReason || '').trim();
  return reason.length > 0 && reason.length <= 2000;
}

const canSaveClaim = (draft) => !(draft.status === 'RESOLVED' && !draft.resolution);

// The server accepts no resolution, but refuses an empty one.
const claimPayload = (draft) => ({ ...draft, resolution: draft.resolution || undefined });

// Approving a refund-type request paid in the app sends the money at once, so callers confirm first.
const approvalSendsMoney = (refund, draft) => draft.status === 'APPROVED'
  && refund.requestedResolution === 'REFUND' && Boolean(refund.orderItem?.order?.payBy);

module.exports = {
  TICKET_STATUSES, TICKET_PRIORITIES, CLAIM_RESOLUTIONS,
  TICKET_TRANSITIONS, REFUND_TRANSITIONS, CLAIM_TRANSITIONS,
  nextStatuses, canSendRefund, refundDraft, canSaveRefund, canSaveClaim, claimPayload, approvalSendsMoney,
};
