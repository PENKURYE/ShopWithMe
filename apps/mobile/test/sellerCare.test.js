const test = require('node:test');
const assert = require('node:assert/strict');
const {
  TICKET_TRANSITIONS, REFUND_TRANSITIONS, CLAIM_TRANSITIONS,
  nextStatuses, canSendRefund, refundDraft, canSaveRefund, canSaveClaim,
} = require('@shopwithme/shared');

test('nextStatuses follows each table and knows no unknown status', () => {
  assert.deepEqual(nextStatuses(TICKET_TRANSITIONS, 'RESOLVED'), ['OPEN', 'CLOSED']);
  assert.deepEqual(nextStatuses(TICKET_TRANSITIONS, 'CLOSED'), []);
  assert.deepEqual(nextStatuses(REFUND_TRANSITIONS, 'APPROVED'), []);
  assert.deepEqual(nextStatuses(CLAIM_TRANSITIONS, 'REPAIR_IN_PROGRESS'), ['RESOLVED']);
  assert.deepEqual(nextStatuses(CLAIM_TRANSITIONS, 'nope'), []);
  assert.deepEqual(nextStatuses(CLAIM_TRANSITIONS, 'constructor'), [], 'statuses come from the server, not the object prototype');
});

test('canSendRefund only for an approved refund paid in the app', () => {
  const refund = (status, payBy) => ({ status, orderItem: { order: { payBy } } });
  assert.equal(canSendRefund(refund('APPROVED', '2026-12-09T10:00:00Z')), true);
  assert.equal(canSendRefund(refund('APPROVED', null)), false, 'order from before v1.6');
  assert.equal(canSendRefund(refund('REFUND_PROCESSING', '2026-12-09T10:00:00Z')), false);
});

test('refundDraft prefills the approved amount, else the requested one', () => {
  assert.equal(refundDraft({ requestedAmountMinor: 1250, approvedAmountMinor: null }).approvedAmount, '12.50');
  assert.equal(refundDraft({ requestedAmountMinor: 1250, approvedAmountMinor: 900 }).approvedAmount, '9.00');
  assert.equal(refundDraft({ requestedAmountMinor: 1250 }).status, '');
});

test('canSaveRefund needs an action, and a reason to reject', () => {
  assert.equal(canSaveRefund({ status: '' }), false);
  assert.equal(canSaveRefund({ status: 'APPROVED' }), true);
  assert.equal(canSaveRefund({ status: 'REJECTED', rejectionReason: '   ' }), false);
  assert.equal(canSaveRefund({ status: 'REJECTED', rejectionReason: 'x'.repeat(2001) }), false);
  assert.equal(canSaveRefund({ status: 'REJECTED', rejectionReason: 'Used item' }), true);
});

test('canSaveClaim needs a resolution to resolve', () => {
  assert.equal(canSaveClaim({ status: 'RESOLVED', resolution: '' }), false);
  assert.equal(canSaveClaim({ status: 'RESOLVED', resolution: 'REPAIR' }), true);
  assert.equal(canSaveClaim({ status: 'UNDER_REVIEW', resolution: '' }), true);
});

test('claimPayload leaves out an empty resolution, which the server refuses', () => {
  const { claimPayload } = require('@shopwithme/shared');
  assert.deepEqual(claimPayload({ status: 'UNDER_REVIEW', resolution: '', resolutionDetails: '' }), { status: 'UNDER_REVIEW', resolution: undefined, resolutionDetails: '' });
  assert.equal(claimPayload({ status: 'RESOLVED', resolution: 'REPAIR', resolutionDetails: 'Fixed' }).resolution, 'REPAIR');
});

test('approvalSendsMoney when approving a refund-type request paid in the app', () => {
  const { approvalSendsMoney } = require('@shopwithme/shared');
  const refund = (requestedResolution, payBy) => ({ requestedResolution, orderItem: { order: { payBy } } });
  const paid = '2026-12-09T10:00:00Z';
  assert.equal(approvalSendsMoney(refund('REFUND', paid), { status: 'APPROVED' }), true);
  assert.equal(approvalSendsMoney(refund('REFUND', paid), { status: 'AWAITING_RETURN' }), false);
  assert.equal(approvalSendsMoney(refund('REPAIR', paid), { status: 'APPROVED' }), false);
  assert.equal(approvalSendsMoney(refund('REFUND', null), { status: 'APPROVED' }), false, 'order from before v1.6');
});
