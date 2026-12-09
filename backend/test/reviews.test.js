const test = require('node:test');
const assert = require('node:assert/strict');
const { load, call, fakeDb, product } = require('./helpers');

// Product 'lamp' by seller-a. buyer-1's item was delivered, buyer-2's shipped, buyer-3's cancelled,
// and seller-a bought their own lamp and got it.
function reviewDb(extra = {}) {
  const orders = [['buyer-1', 'DELIVERED'], ['buyer-2', 'SHIPPED'], ['buyer-3', 'CANCELLED'], ['seller-a', 'DELIVERED']];
  return fakeDb({
    user: ['buyer-1', 'buyer-2', 'buyer-3', 'seller-a', 'stranger', 'owner'].map((id) => ({ id, fullName: `Name ${id}`, isAdmin: id === 'owner' })),
    product: [product('lamp', 'seller-a'), product('draft', 'seller-a', { status: 'DRAFT' })],
    order: orders.map(([buyerId], index) => ({ id: `order-${index}`, buyerId, payBy: new Date(), paidAt: new Date() })),
    orderItem: orders.map(([, status], index) => ({ id: `item-${index}`, orderId: `order-${index}`, productId: 'lamp', sellerId: 'seller-a', quantity: 1, unitPrice: '10.00', status })),
    ...extra,
  });
}
const controller = (t, db) => load(t, 'controllers/reviewController.js', db);
const as = (id, req = {}) => ({ user: { id }, params: { id: 'lamp' }, ...req });

test('a review needs a whole rating from 1 to 5 and at most 1,000 characters', () => {
  const { parseReview } = require('../src/controllers/reviewController');
  assert.deepEqual(parseReview({ rating: 4, comment: '  Good  ' }), { data: { rating: 4, comment: 'Good' } });
  assert.deepEqual(parseReview({ rating: 5, comment: '   ' }), { data: { rating: 5, comment: null } });
  assert.deepEqual(parseReview({ rating: 5 }), { data: { rating: 5, comment: null } });
  for (const rating of [0, 6, 4.5, '5', undefined, null]) assert.equal(parseReview({ rating }).field, 'rating', String(rating));
  assert.equal(parseReview({ rating: 3, comment: 'x'.repeat(1001) }).field, 'comment');
  assert.equal(parseReview({ rating: 3, comment: 'x'.repeat(1000) }).error, undefined);
  assert.equal(parseReview({ rating: 3, comment: 7 }).field, 'comment');
});

test('only a buyer with a delivered item, who is not the seller, may review', async (t) => {
  const db = reviewDb();
  const { saveReview, myReview } = controller(t, db);
  for (const [user, status] of [['buyer-1', 201], ['buyer-2', 403], ['buyer-3', 403], ['seller-a', 403], ['stranger', 403]]) {
    const res = await call(saveReview, as(user, { body: { rating: 4 } }));
    assert.equal(res.statusCode, status, user);
    assert.equal((await call(myReview, as(user))).body.canReview, status === 201, user);
  }
  assert.equal(db.store.review.length, 1);
  assert.equal(db.store.review[0].authorId, 'buyer-1');
});

test('saving again changes the one review, and deleting lets the buyer write a new one', async (t) => {
  const db = reviewDb();
  const { saveReview, myReview, deleteReview } = controller(t, db);
  assert.equal((await call(saveReview, as('buyer-1', { body: { rating: 4 } }))).statusCode, 201);
  assert.equal((await call(myReview, as('buyer-1'))).body.review.edited, false);
  db.store.review[0].createdAt = new Date(Date.now() - 60_000);
  const changed = await call(saveReview, as('buyer-1', { body: { rating: 2, comment: 'Broke after a week' } }));
  assert.equal(changed.statusCode, 200);
  assert.equal(db.store.review.length, 1);
  const mine = (await call(myReview, as('buyer-1'))).body.review;
  assert.deepEqual([mine.rating, mine.comment, mine.edited, mine.hidden], [2, 'Broke after a week', true, false]);

  assert.equal((await call(deleteReview, as('buyer-1'))).statusCode, 204);
  assert.equal(db.store.review.length, 0);
  assert.equal((await call(deleteReview, as('buyer-1'))).statusCode, 404);
  assert.equal((await call(saveReview, as('buyer-1', { body: { rating: 5 } }))).statusCode, 201);
});

test('a bad review is refused before anything is saved', async (t) => {
  const db = reviewDb();
  const { saveReview } = controller(t, db);
  const res = await call(saveReview, as('buyer-1', { body: { rating: 4.5 } }));
  assert.equal(res.statusCode, 400);
  assert.equal(res.body.field, 'rating');
  assert.equal(db.store.review.length, 0);
});

test('two first reviews at once make one', async (t) => {
  const db = reviewDb();
  const { saveReview } = controller(t, db);
  const send = () => call(saveReview, as('buyer-1', { body: { rating: 5 } }));
  const results = await Promise.all([send(), send()]);
  assert.deepEqual(results.map((res) => res.statusCode).sort(), [200, 201]);
  assert.equal(db.store.review.length, 1);
});

test('reviews of a product that is missing or not published are 404', async (t) => {
  const db = reviewDb();
  const { saveReview, myReview, deleteReview } = controller(t, db);
  for (const id of ['draft', 'gone']) {
    for (const handler of [saveReview, myReview, deleteReview]) {
      assert.equal((await call(handler, as('buyer-1', { params: { id }, body: { rating: 4 } }))).statusCode, 404, id);
    }
  }
});

// --- Listing, summary and hiding ---

test('the summary counts each star and rounds the average to one decimal', () => {
  const { reviewSummary } = require('../src/controllers/reviewController');
  assert.deepEqual(reviewSummary([{ rating: 5, _count: 2 }, { rating: 4, _count: 1 }]), { average: 4.7, count: 3, stars: { 1: 0, 2: 0, 3: 0, 4: 1, 5: 2 } });
  assert.deepEqual(reviewSummary([]), { average: null, count: 0, stars: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } });
});

const minutesAgo = (minutes) => new Date(Date.now() - minutes * 60_000);
function listedDb() {
  return reviewDb({
    review: [
      { id: 'r-mey', productId: 'lamp', authorId: 'buyer-2', rating: 3, comment: 'OK', createdAt: minutesAgo(30), updatedAt: minutesAgo(30), hiddenAt: null },
      { id: 'r-sok', productId: 'lamp', authorId: 'buyer-1', rating: 5, comment: '<script>alert(1)</script>', createdAt: minutesAgo(10), updatedAt: minutesAgo(10), hiddenAt: null },
      { id: 'r-chan', productId: 'lamp', authorId: 'buyer-3', rating: 1, comment: 'Spam', createdAt: minutesAgo(5), updatedAt: minutesAgo(5), hiddenAt: minutesAgo(1) },
    ],
  });
}

test('the list shows first names, newest first, and leaves out hidden reviews', async (t) => {
  const db = listedDb();
  Object.assign(db.store.user.find((u) => u.id === 'buyer-1'), { fullName: 'Sok Dara', email: 'sok@x.test' });
  Object.assign(db.store.user.find((u) => u.id === 'buyer-2'), { fullName: '  Mey  ' });
  db.store.user.find((u) => u.id === 'buyer-3').fullName = 'Chan Vanna';
  const { listReviews } = controller(t, db);
  const res = await call(listReviews, { params: { id: 'lamp' }, query: {} });
  assert.deepEqual(res.body.reviews.map((r) => r.name), ['Sok', 'Mey']);
  assert.equal(res.body.total, 2);
  assert.deepEqual(res.body.summary, { average: 4, count: 2, stars: { 1: 0, 2: 0, 3: 1, 4: 0, 5: 1 } });
  assert.equal(res.body.reviews[0].comment, '<script>alert(1)</script>');
  for (const review of res.body.reviews) {
    assert.deepEqual(Object.keys(review).sort(), ['comment', 'createdAt', 'edited', 'id', 'name', 'rating']);
  }
  assert.equal((await call(listReviews, { params: { id: 'draft' }, query: {} })).statusCode, 404);
});

test('reviews come 10 to a page', async (t) => {
  const db = reviewDb({
    review: Array.from({ length: 12 }, (_, i) => ({ id: `r${i}`, productId: 'lamp', authorId: `u${i}`, rating: 4, createdAt: minutesAgo(i), updatedAt: minutesAgo(i), hiddenAt: null })),
    user: Array.from({ length: 12 }, (_, i) => ({ id: `u${i}`, fullName: `User ${i}` })),
  });
  const { listReviews } = controller(t, db);
  const first = await call(listReviews, { params: { id: 'lamp' }, query: {} });
  const second = await call(listReviews, { params: { id: 'lamp' }, query: { page: '2' } });
  assert.deepEqual([first.body.reviews.length, second.body.reviews.length, first.body.total], [10, 2, 12]);
  assert.equal(first.body.reviews[0].id, 'r0');
  assert.equal(second.body.reviews[1].id, 'r11');
});

test('the owner sees hidden reviews, and can hide and show one', async (t) => {
  const db = listedDb();
  const { listReviews, hideReview, myReview } = controller(t, db);
  const owner = await call(listReviews, { user: { id: 'owner' }, params: { id: 'lamp' }, query: {} });
  assert.deepEqual(owner.body.reviews.map((r) => [r.id, r.hidden]), [['r-chan', true], ['r-sok', false], ['r-mey', false]]);
  assert.equal(owner.body.summary.count, 2, 'hidden reviews never count');
  const notOwner = await call(listReviews, { user: { id: 'buyer-2' }, params: { id: 'lamp' }, query: {} });
  assert.equal(notOwner.body.reviews.length, 2);

  const before = db.store.review.find((r) => r.id === 'r-sok').updatedAt;
  assert.equal((await call(hideReview, { user: { id: 'owner' }, params: { id: 'r-sok' }, body: { hidden: true } })).statusCode, 200);
  const sok = db.store.review.find((r) => r.id === 'r-sok');
  assert.ok(sok.hiddenAt);
  assert.equal(+sok.updatedAt, +before, 'hiding is not an edit');
  assert.equal((await call(myReview, as('buyer-1'))).body.review.hidden, true);
  assert.equal((await call(listReviews, { params: { id: 'lamp' }, query: {} })).body.total, 1);

  await call(hideReview, { user: { id: 'owner' }, params: { id: 'r-sok' }, body: { hidden: false } });
  assert.equal(sok.hiddenAt, null);
  assert.equal((await call(hideReview, { user: { id: 'owner' }, params: { id: 'r-sok' }, body: { hidden: 'yes' } })).statusCode, 400);
  assert.equal((await call(hideReview, { user: { id: 'owner' }, params: { id: 'nope' }, body: { hidden: true } })).statusCode, 404);
});

test('optional sign-in lets a missing or bad token through as anyone', async (t) => {
  const db = reviewDb();
  const { optionalAuth } = load(t, 'middleware/auth.js', db);
  for (const authorization of [undefined, 'Bearer nonsense', 'Basic abc']) {
    const req = { headers: authorization ? { authorization } : {} };
    let passed = false;
    await new Promise((resolve) => { optionalAuth(req, {}, (error) => { passed = !error; resolve(); }); });
    assert.equal(passed, true, String(authorization));
    assert.equal(req.user, undefined);
  }
});

test('a hidden review cannot be deleted and posted again to undo the hide', async (t) => {
  const db = listedDb();
  db.store.review.find((r) => r.id === 'r-sok').hiddenAt = new Date();
  const { deleteReview } = controller(t, db);
  const res = await call(deleteReview, as('buyer-1'));
  assert.equal(res.statusCode, 409);
  assert.ok(db.store.review.some((r) => r.id === 'r-sok'), 'still there, still hidden');
});
