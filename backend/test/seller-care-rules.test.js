const test = require('node:test');
const assert = require('node:assert/strict');
const shared = require('@shopwithme/shared');
const { load } = require('./helpers');

// The apps only offer the status changes in @shopwithme/shared, so they must equal the server's own rules.
test('the shared status tables equal the server rules', (t) => {
  const support = load(t, 'controllers/supportController.js', {});
  const refund = load(t, 'controllers/refundController.js', {});
  const warranty = load(t, 'controllers/warrantyController.js', {});
  for (const table of [support.ticketTransitions, refund.allowedTransitions, warranty.allowedClaimTransitions]) {
    assert.ok(table && Object.keys(table).length > 0, 'the controller exports its table');
  }
  assert.deepEqual(shared.TICKET_TRANSITIONS, support.ticketTransitions);
  assert.deepEqual(shared.REFUND_TRANSITIONS, refund.allowedTransitions);
  assert.deepEqual(shared.CLAIM_TRANSITIONS, warranty.allowedClaimTransitions);
});

// The apps keep an empty resolution in their drafts; the server refuses '' but accepts no resolution.
test('the server accepts the claim update the apps send', async (t) => {
  const { call } = require('./helpers');
  const db = { warrantyClaim: { findFirst: async () => null } };
  const warranty = load(t, 'controllers/warrantyController.js', db);
  const draft = { status: 'UNDER_REVIEW', resolution: '', resolutionDetails: '' };
  const req = (body) => ({ params: { id: 'c1' }, body, user: { id: 'seller' } });
  assert.equal((await call(warranty.updateClaim, req(draft))).statusCode, 400, 'a raw draft is refused');
  // 404 means it passed validation and looked the claim up.
  assert.equal((await call(warranty.updateClaim, req(shared.claimPayload(draft)))).statusCode, 404);
});
