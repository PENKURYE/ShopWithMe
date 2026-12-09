const test = require('node:test');
const assert = require('node:assert/strict');
const { starText, reviewDraftError, REVIEW_MAX } = require('@shopwithme/shared');
const server = require('../../../backend/src/controllers/reviewController');

test('starText shows whole stars out of five', () => {
  assert.equal(starText(4), '★★★★☆');
  assert.equal(starText(0), '☆☆☆☆☆');
  assert.equal(starText(4.6), '★★★★★');
  assert.equal(starText(4.3), '★★★★☆');
});

test('reviewDraftError names the first problem, or null', () => {
  assert.equal(reviewDraftError({ rating: 0, comment: '' }), 'rating');
  assert.equal(reviewDraftError({ rating: 3, comment: 'x'.repeat(REVIEW_MAX + 1) }), 'comment');
  assert.equal(reviewDraftError({ rating: 3, comment: '  ' }), null);
  assert.equal(reviewDraftError({ rating: 5, comment: 'Good' }), null);
});

test('the apps and the server agree on what a valid review is', () => {
  assert.equal(REVIEW_MAX, server.REVIEW_MAX);
  const drafts = [0, 1, 3, 5, 6, 4.5, '4', null].flatMap((rating) => ['', '  ok  ', 'x'.repeat(1000), 'x'.repeat(1001)].map((comment) => ({ rating, comment })));
  for (const draft of drafts) {
    const parsed = server.parseReview(draft);
    assert.equal(reviewDraftError(draft), parsed.field || null, JSON.stringify(draft).slice(0, 40));
  }
});
