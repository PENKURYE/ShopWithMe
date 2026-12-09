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
