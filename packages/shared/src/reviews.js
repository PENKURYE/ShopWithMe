// Review helpers for the apps. The server's parseReview (backend/src/controllers/reviewController.js) has the same rules;
// apps/mobile/test/reviews.test.js checks they agree.
const REVIEW_MAX = 1000;

// '★★★★☆' for 4; a fraction rounds to the nearest whole star.
function starText(rating) {
  const full = Math.max(0, Math.min(5, Math.round(Number(rating) || 0)));
  return '★'.repeat(full) + '☆'.repeat(5 - full);
}

// The first field the server would refuse, so Save can wait: 'rating', 'comment' or null.
function reviewDraftError({ rating, comment } = {}) {
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return 'rating';
  if (comment !== null && comment !== undefined && typeof comment !== 'string') return 'comment';
  return (comment || '').trim().length > REVIEW_MAX ? 'comment' : null;
}

module.exports = { REVIEW_MAX, starText, reviewDraftError };
