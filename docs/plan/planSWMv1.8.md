# ShopWithMe v1.8: Reviews From Verified Buyers (Design and Build Tasks)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Status:** Approved by the owner on 2026-12-10 with the recommended decisions D1 to D6. Built on 2026-12-10 on the branch `v1.8-reviews` in Tasks 1 to 6, reviewed, and fixed after review. The owner approved the merge on 2026-12-10, with the phone check in Expo Go (Task 5 Step 4) still open. Merged into `master`.

**Goal:** A buyer who received a product can rate it from 1 to 5 stars and write a short review. Everyone sees the product's average rating and its reviews, and the shop owner can hide a review that breaks the rules.

**Why now:** This is roadmap Phase 5. Every launch task left needs something from the owner (PayWay keys, a host, policy decisions), and this one doesn't. Product pages now say "Product reviews are not available yet."

**Architecture:** The unused `Review` table gets an edit time, a hidden time and one-review-per-buyer-per-product. A new `reviewController` serves the list and rating summary to everyone, and the buyer's own review to the buyer. The server decides who may review: only a buyer with a delivered item of that product. Web and mobile each get a `ProductReviews` section on the product page, and delivered items in Orders get a **Write a review** link.

**Tech Stack:** Express + Prisma (PostgreSQL), Next.js web, Expo 58 / React Native 0.88, `@shopwithme/shared` (CommonJS), `node --test`.

**Spec:** This file.

## What changes for people

Everyone, on the product page (web and mobile):
- sees the average rating, for example **★ 4.3 · 12 reviews**, and how many reviews gave each number of stars
- reads the reviews, newest first, 10 at a time with **Show more**. Each shows the stars, the text, the date, the reviewer's first name and **Verified purchase**

Buyers:
- once an item is delivered, see **Write a review** next to it in Orders, which opens the product page at the review form
- choose 1 to 5 stars and may add up to 1,000 characters of text
- can change or delete their review later. Changing it shows **Edited**
- who never received the product see no form, and the server refuses them anyway

The shop owner, on web:
- sees **Hide** on each review, and **Show again** on hidden ones. A hidden review isn't listed and doesn't count towards the average. Its writer still sees it with the note "The shop hid this review."

## Rules

| Rule | Value |
|---|---|
| Who may review | A signed-in user with at least one `OrderItem` of this product in status `DELIVERED`, in an order they bought, who isn't the product's seller |
| How many | One per buyer per product. Saving again changes it. Buying again doesn't add a second one |
| Rating | Whole number 1 to 5, required |
| Text | Optional, trimmed, at most 1,000 characters. Blank is stored as empty |
| Name shown | The first word of the writer's full name, or "Buyer" if it is empty. No email, id or surname |
| Summary | `{ average, count, stars: { 1..5: count } }` over reviews that aren't hidden. `average` is rounded to 1 decimal, `null` when `count` is 0 |
| List | Not hidden, newest first, 10 per page, `?page=` |
| Product not found, unpublished or inactive | 404, as `GET /products/:id` already does |
| Hiding | Shop owner only (`requireAdmin`). Hiding doesn't change `updatedAt`. Editing a hidden review keeps it hidden |
| Deleting | The writer can delete their own review. It's really deleted, so they can write a new one |

**Routes**

| Route | Who | Answer |
|---|---|---|
| `GET /products/:id/reviews?page=` | anyone | `{ summary, reviews: [{ id, rating, comment, name, createdAt, edited, hidden? }], page, pageSize, total }`. `hidden` and hidden reviews only for the shop owner |
| `GET /products/:id/reviews/mine` | signed in | `{ canReview: boolean, review: { id, rating, comment, createdAt, edited, hidden } \| null }` |
| `PUT /products/:id/reviews/mine` | signed in, may review | `{ review }`, 201 when new, 200 when changed |
| `DELETE /products/:id/reviews/mine` | signed in | 204, or 404 when there's none |
| `PATCH /admin/reviews/:id` with `{ hidden: boolean }` | shop owner | `{ review }` |

`GET /products/:id/reviews` is public. A new `optionalAuth` middleware in `backend/src/middleware/auth.js` sets `req.user` when the request has a valid token and otherwise lets it through as anyone, so the shop owner gets the extras and nobody else does.

## Not included

- Showing ratings on marketplace cards and sorting by rating. This fits with the later UI consistency work.
- Seller replies to reviews, and alerts to the seller about new reviews.
- A **Report** button for buyers and sellers. The owner hides reviews by reading them for now.
- Photos in reviews.
- `SellerProfile.rating`, which stays unused.

## Decisions for the owner

- **D1: How many reviews.** Recommended: one per buyer per product, which they can change. Alternative: one per order item, so someone who buys three times can write three. That gives repeat buyers more weight and is easier to abuse.
- **D2: Who may review.** Recommended: only after the item is **delivered**, and never the product's own seller. Alternative: as soon as it's paid. That's quicker for buyers, but they review something they haven't received.
- **D3: Name shown.** Recommended: first name and **Verified purchase**. Alternative: the full name, which is more trustworthy to read but shows more about the buyer.
- **D4: Moderation.** Recommended: the shop owner can hide and show reviews on the web product page. Alternative: also a **Report** button for buyers and sellers, with a list for the owner. That's more to build and can follow.
- **D5: Where ratings show.** Recommended: product page only in v1.8. Alternative: also on marketplace cards in all three views, which touches every card style on web and mobile.
- **D6: Branch** `v1.8-reviews`, merged into `master` as `Merge v1.8: reviews from verified buyers`.

# Build Tasks

## Global Constraints

- One migration, `backend/prisma/migrations/20261213090000_reviews`. It changes only the empty `Review` table: `updatedAt`, `hiddenAt`, a unique `(productId, authorId)` and an index `(productId, hiddenAt, createdAt)`. Both databases have 0 reviews (checked 2026-12-10). No new packages.
- Every new piece of text goes through `t()`, with a key in both `packages/shared/src/i18n/en.js` and `km.js`, in the plain style of the existing `product.*` keys. Remove `product.reviewsUnavailable` and anything else that only it used.
- Review text is shown as plain text (React escapes it; no `dangerouslySetInnerHTML`), and wraps.
- Stars are shown as text (`★★★★☆`) with an accessible label such as "4 out of 5 stars". The star picker is 5 buttons with `aria-pressed` on web and `accessibilityState={{ selected }}` on mobile, each at least 44 points high.
- Mobile uses `useThemedStyles(createStyles)` and the house components. Web reuses the product page's existing classes and adds `product-reviews*` classes in the same stylesheet.
- Error messages show the server's `error` text if there is one, else a new `reviews.*Error` key.
- Start Expo from `E:\` (upper case). Metro serves the app at `/apps/mobile/index.bundle`.

## Review Focus

1. **Someone who may not review calls the API directly:** a stranger, a buyer whose item is only paid or shipped, a buyer whose item was cancelled, and the product's seller. Expect 403 with nothing saved. Owned by Task 1.
2. **A double tap or two open tabs send two first reviews at once.** Expect one review, not two and not a 500. The unique key and an upsert handle this. Owned by Task 1.
3. **A hidden review leaks:** in the public list, in the count or average, or through `GET …/mine` for someone else. Expect it only for its writer and the owner. Owned by Task 2.
4. **Text that looks like code or is very long** (`<script>`, 1,001 characters, long Khmer words with no spaces). Expect 400 for over 1,000, plain text on screen, and wrapping with nothing cut off. Owned by Task 1 (server) and checked by hand in Tasks 4 and 5.
5. **Ratings that aren't whole numbers from 1 to 5:** `0`, `6`, `4.5`, `"5"`, missing. Expect 400 with `field: 'rating'`. Owned by Task 1.

## File Map

| File | Task | Change |
|---|---|---|
| `backend/prisma/schema.prisma`, new migration | 1 | Review fields and keys. |
| `backend/src/controllers/reviewController.js` | 1, 2 | New. |
| `backend/src/routes/productRoutes.js`, `backend/src/routes/adminRoutes.js` | 1, 2 | Routes. |
| `backend/src/middleware/auth.js` | 2 | `optionalAuth`. |
| `backend/test/helpers.js` | 1, 2 | `review` table, relations and unique key; `groupBy`. |
| `backend/test/reviews.test.js` | 1, 2 | New. |
| `packages/shared/src/apiClient.js`, `packages/shared/src/reviews.js`, `packages/shared/src/index.js` | 3 | API calls and display helpers. |
| `packages/shared/src/i18n/{en,km}.js` | 3 | Keys. |
| `apps/mobile/test/reviews.test.js` | 3 | New. |
| `apps/web/components/ProductReviews.js`, `apps/web/pages/products/[id].js`, `apps/web/pages/orders.js`, web stylesheet | 4 | Web. |
| `apps/mobile/src/components/ProductReviews.js`, `apps/mobile/src/components/OrderLine.js`, `apps/mobile/src/screens/{ProductDetailScreen,OrdersScreen}.js`, `apps/mobile/src/navigation/OrdersStack.js` | 5 | Mobile. |
| `PHASE5_COMPLETION_SUMMARY.md`, `swmRoadMap.md`, this plan | 6 | Results. |

## Task 1: Writing, changing and deleting a review on the server

**Files:**
- Modify: `backend/prisma/schema.prisma` (`Review`), `backend/src/routes/productRoutes.js`, `backend/test/helpers.js`
- Create: the migration, `backend/src/controllers/reviewController.js`, `backend/test/reviews.test.js`

**Interfaces:**
- Produces: `Review { id, productId, authorId, rating Int, comment String?, createdAt, updatedAt, hiddenAt DateTime? }`.
- `parseReview(body) → { data: { rating, comment } } | { error, field }` (exported for tests).
- `canReview(db, userId, product) → Promise<boolean>`: the **Who may review** rule.
- Handlers `myReview`, `saveReview`, `deleteReview`, on the routes in **Rules**. `myReview` answers `{ canReview, review }` with `edited: updatedAt - createdAt > 1000 ms` and `hidden: Boolean(hiddenAt)`.

- [x] **Step 1: Write the failing tests** in `backend/test/reviews.test.js`. Set up with `fakeDb` (add `review: []` to its store, `UNIQUE` on `productId+authorId` as a combined key, and relations `review.author → user`, `review.product → product`):

```js
test('a review needs a whole rating from 1 to 5 and at most 1,000 characters', () => {
  assert.deepEqual(parseReview({ rating: 4, comment: '  Good  ' }), { data: { rating: 4, comment: 'Good' } });
  assert.deepEqual(parseReview({ rating: 5, comment: '   ' }), { data: { rating: 5, comment: null } });
  for (const rating of [0, 6, 4.5, '5', undefined, null]) assert.equal(parseReview({ rating }).field, 'rating', String(rating));
  assert.equal(parseReview({ rating: 3, comment: 'x'.repeat(1001) }).field, 'comment');
  assert.equal(parseReview({ rating: 3, comment: 7 }).field, 'comment');
});

test('only a buyer with a delivered item, who is not the seller, may review', async (t) => {
  // product 'lamp' by seller-a. Orders: buyer-1 DELIVERED, buyer-2 SHIPPED, buyer-3 CANCELLED; seller-a bought own lamp, DELIVERED.
  for (const [user, status] of [['buyer-1', 201], ['buyer-2', 403], ['buyer-3', 403], ['seller-a', 403], ['stranger', 403]]) {
    const res = await call(saveReview, { user: { id: user }, params: { id: 'lamp' }, body: { rating: 4 } });
    assert.equal(res.statusCode, status, user);
  }
  assert.equal(db.store.review.length, 1);
});

test('saving again changes the one review, and deleting lets the buyer write a new one', async (t) => {
  // buyer-1 saves rating 4, then rating 2 with text: one row, rating 2, status 200, edited true in myReview.
  // DELETE -> 204 and no row; DELETE again -> 404; PUT again -> 201.
});

test('two first reviews at once make one', async (t) => {
  const send = () => call(saveReview, { user: { id: 'buyer-1' }, params: { id: 'lamp' }, body: { rating: 5 } });
  const results = await Promise.all([send(), send()]);
  assert.deepEqual(results.map((res) => res.statusCode).sort(), [200, 201]);
  assert.equal(db.store.review.length, 1);
});

test('reviews of a product that is missing or not published are 404', async (t) => {
  // product 'draft' with status 'DRAFT', and 'gone' not in the store: saveReview and myReview both 404.
});
```

- [x] **Step 2:** Run `npm --prefix backend test`. Expect the new tests to fail.
- [x] **Step 3:** Change the schema and write the migration (`ALTER TABLE "Review" ADD COLUMN "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, ADD COLUMN "hiddenAt" TIMESTAMP(3);`, the unique index and the index). Write `parseReview`, `canReview` and the three handlers. `saveReview` uses `prisma.review.upsert` on the unique `productId_authorId`, and tells new from changed by whether a row existed just before; on a unique-key race (`P2002`) it retries once as an update. Add the routes to `productRoutes.js` with `requireAuth`, before `/:id` routes that could shadow them.
- [x] **Step 4:** Run `npm --prefix backend test` and `npx --prefix backend prisma validate`. Expect all to pass.
- [x] **Step 5: Apply the migration** as in v1.7 Task 1 Step 5: check nothing listens on port 4000 or uses `backend/generated/postgres-client`, then `npx prisma migrate deploy` on `shopwithme` and `shopwithme_test`, then `npx prisma generate`.
- [x] **Step 6: Commit** `feat(api): verified buyers can review a product`

## Task 2: Listing, summary and hiding on the server

**Files:**
- Modify: `backend/src/controllers/reviewController.js`, `backend/src/routes/productRoutes.js`, `backend/src/routes/adminRoutes.js`, `backend/test/helpers.js` (add `groupBy` for `by` one column with `_count: true`)
- Test: `backend/test/reviews.test.js`

**Interfaces:**
- Consumes: Task 1's table and `myReview`.
- Produces: `listReviews` and `hideReview` on the routes in **Rules**. `reviewSummary(groups) → { average, count, stars }`, exported, from `groupBy({ by: ['rating'] })` rows.

- [x] **Step 1: Write the failing tests**

```js
test('the summary counts each star and rounds the average to one decimal', () => {
  assert.deepEqual(reviewSummary([{ rating: 5, _count: 2 }, { rating: 4, _count: 1 }]), { average: 4.7, count: 3, stars: { 1: 0, 2: 0, 3: 0, 4: 1, 5: 2 } });
  assert.deepEqual(reviewSummary([]), { average: null, count: 0, stars: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } });
});

test('the list shows first names, newest first, and leaves out hidden reviews', async (t) => {
  // Reviews by 'Sok Dara' (rating 5, newest), 'Mey' (3), and a hidden one by 'Chan Vanna' (1).
  // Anyone: names ['Sok', 'Mey'], total 2, summary.count 2, average 4. No authorId, email or hidden field in any review.
  // 12 visible reviews: page 1 has 10, page 2 has 2.
});

test('the owner sees hidden reviews, and only the owner can hide one', async (t) => {
  // hideReview as a non-owner is refused by requireAdmin (route test, as other admin routes do).
  // As the owner: hide -> hiddenAt set, updatedAt unchanged; list as anyone leaves it out; myReview as its writer shows hidden: true.
  // { hidden: false } shows it again. { hidden: 'yes' } -> 400.
});
```

- [x] **Step 2:** Run `npm --prefix backend test`. Expect the new tests to fail.
- [x] **Step 3:** Implement. The list selects only `id`, `rating`, `comment`, `createdAt`, `updatedAt`, `hiddenAt` and `author.fullName`, and maps the name to its first word. Add `optionalAuth` next to `requireAuth` (same token checks; on any failure call `next()` without `req.user`) and use it on this route. When `req.user` is set, look up `isAdmin`; for the owner, include hidden reviews with `hidden: true`. The summary always leaves them out. Add a test that a bad or missing token gets the public list, not a 401.
- [x] **Step 4:** Run `npm --prefix backend test`. Expect all to pass.
- [x] **Step 5: Commit** `feat(api): product rating summary, review list, and hiding reviews`

## Task 3: Shared calls, helpers and wording

**Files:**
- Modify: `packages/shared/src/apiClient.js`, `packages/shared/src/index.js`, `packages/shared/src/i18n/{en,km}.js`
- Create: `packages/shared/src/reviews.js`, `apps/mobile/test/reviews.test.js`

**Interfaces:**
- Produces, from `@shopwithme/shared`:
  - API: `productReviews(id, page)`, `myReview(id)`, `saveReview(id, { rating, comment })`, `deleteReview(id)`, `setReviewHidden(reviewId, hidden)`.
  - `starText(rating) → string`: `'★'.repeat(n) + '☆'.repeat(5 - n)` for a whole rating 0 to 5, using `Math.round`.
  - `REVIEW_MAX = 1000`, and `reviewDraftError(draft) → null | 'rating' | 'comment'`, the same rules as `parseReview`, so the apps can disable **Save** before asking the server.

New keys (English; Khmer in `km.js`):

| Key | English |
|---|---|
| `reviews.title` | Reviews |
| `reviews.summary` | {average} out of 5 · {count} reviews |
| `reviews.none` | No reviews yet. |
| `reviews.stars` | {count} out of 5 stars |
| `reviews.starCount` | {stars} stars: {count} |
| `reviews.verified` | Verified purchase |
| `reviews.edited` | Edited |
| `reviews.showMore` | Show more |
| `reviews.yours` | Your review |
| `reviews.write` | Write a review |
| `reviews.edit` | Edit your review |
| `reviews.ratingLabel` | Your rating |
| `reviews.commentLabel` | Your review (optional) |
| `reviews.save` | Save review |
| `reviews.delete` | Delete review |
| `reviews.deleteConfirm` | Delete your review of {title}? |
| `reviews.hiddenNote` | The shop hid this review. |
| `reviews.hide` | Hide |
| `reviews.show` | Show again |
| `reviews.hiddenTag` | Hidden |
| `reviews.loadError` | Reviews could not be loaded. |
| `reviews.saveError` | Your review could not be saved. |
| `reviews.buyer` | Buyer |

- [x] **Step 1: Write the failing tests** in `apps/mobile/test/reviews.test.js`: `starText(4) === '★★★★☆'`, `starText(0) === '☆☆☆☆☆'`, `starText(4.6) === '★★★★★'`; `reviewDraftError({ rating: 0, comment: '' }) === 'rating'`, `({ rating: 3, comment: 'x'.repeat(1001) }) === 'comment'`, `({ rating: 3, comment: '  ' }) === null`; and a test that runs the same drafts through the server's `parseReview` (`require('../../../backend/src/controllers/reviewController')`) and checks the two agree.
- [x] **Step 2:** Run `npm --prefix apps/mobile test`. Expect the new tests to fail.
- [x] **Step 3:** Implement, add the keys, and remove `product.reviewsUnavailable` and `product.reviewsLabel` if nothing else uses them.
- [x] **Step 4:** Run `npm --prefix apps/mobile test`. Expect all to pass.
- [x] **Step 5: Commit** `feat(shared): review calls, stars and wording`

## Task 4: Web

**Files:**
- Create: `apps/web/components/ProductReviews.js`
- Modify: `apps/web/pages/products/[id].js`, `apps/web/pages/orders.js`, the stylesheet with the `product-*` classes

**Interfaces:**
- Consumes: Task 3.
- Produces: `<ProductReviews product={product} />`, replacing the "not available" section. It loads the list, and `myReview` when signed in. Its form has `id="write-review"`.

- [x] **Step 1:** `ProductReviews` shows the summary (or `reviews.none`), the five star counts, the list with **Show more**, and, when `canReview` or there is a review, the buyer's form: the star picker, a `<textarea maxLength={REVIEW_MAX}>` with a character count, **Save review**, and **Delete review** (with `window.confirm`). When the user `isAdmin`, each review has **Hide** or **Show again**, and hidden ones have a **Hidden** tag. Saving reloads the list and the summary.
- [x] **Step 2:** `orders.js`: a delivered item gets a **Write a review** link to `/products/<productId>#write-review`.
- [x] **Step 3:** Run `npm --prefix apps/web test` and `npm --prefix apps/web run build`. Expect both to pass.
- [x] **Step 4: Check in a browser** on the test database, in English and Khmer, light and dark, and at phone width: a buyer with a delivered item writes, edits and deletes a review; a buyer with a shipped item sees no form; the owner hides and shows a review and the summary changes; `<script>alert(1)</script>` shows as text; a 1,000-character Khmer review wraps.
- [x] **Step 5: Commit** `feat(web): product reviews`

## Task 5: Mobile

**Files:**
- Create: `apps/mobile/src/components/ProductReviews.js`
- Modify: `apps/mobile/src/screens/ProductDetailScreen.js`, `apps/mobile/src/components/OrderLine.js`, `apps/mobile/src/screens/OrdersScreen.js`, `apps/mobile/src/navigation/OrdersStack.js`

**Interfaces:**
- Consumes: Task 3.
- Produces: `<ProductReviews product={product} />` as on web, without the owner's buttons (the owner moderates on web). `OrderLine` takes an optional `onReview`, shown as **Write a review** for delivered items; only `OrdersScreen` passes it. `OrdersStack` gains `ProductDetail`, navigated to with `{ id, review: true }`, which scrolls to the form.

- [x] **Step 1:** Build `ProductReviews` with the house components (`GlassCard`, `Button`, `TextField` with `multiline`, `Notice`), and confirm deleting with `Alert.alert`, Cancel first. Replace the `reviewsUnavailable` line in `ProductDetailScreen`.
- [x] **Step 2:** Add `ProductDetail` to `OrdersStack`, and `onReview` in `OrdersScreen`.
- [x] **Step 3:** Run `npm --prefix apps/mobile test`, and check that fresh iOS and Android bundles compile in Metro. Expect both to pass.
- [ ] **Step 4: The owner checks in Expo Go,** in Light, Dark and Khmer: write, edit and delete a review from **Write a review** in Orders; the keyboard doesn't cover the text box; a long Khmer review wraps; the star buttons are easy to tap.
- [x] **Step 5: Commit** `feat(mobile): product reviews`

## Task 6: Results

- [x] **Step 1:** Run all suites: `npm --prefix backend test`, `npm --prefix apps/mobile test`, `npm --prefix apps/web test` and `npm --prefix apps/web run build`. Record the counts.
- [x] **Step 2:** Tick this plan's checkboxes, set **Status** to built, add a "v1.8" section to `PHASE5_COMPLETION_SUMMARY.md` with the test counts, and update `swmRoadMap.md`: Phase 5 boxes, the Reviews row of "What we have today", and the delivery order.
- [x] **Step 3: Commit** `docs: v1.8 reviews from verified buyers, with check results`. Ask the owner before merging into `master` as `Merge v1.8: reviews from verified buyers`.

## Build notes

- **Migration:** `20261213090000_reviews`, generated with `prisma migrate diff` against `shopwithme_test`, applied to `shopwithme` and `shopwithme_test`, and the client regenerated. Both had 0 reviews.
- **Tests:** backend 224, mobile 77, web 10, all passing. The web build and fresh iOS and Android bundles succeed.
- **Browser check:** on `shopwithme_test` (API on port 4100 with `CLIENT_URL=http://localhost:3100` and `PAYMENTS=test`, website on 3100). A buyer went from Orders to the form and wrote, edited and deleted a review. A buyer whose item only shipped saw no form and got 403 from the API. The owner hid and showed a review, a visitor saw nothing while it was hidden, and its writer saw the note. `<script>alert(1)</script>` showed as text. A 995-character Khmer review wrapped in dark mode at 390 pixels.
- **Changed from the plan:**
  - Saving uses `create`, then `update` when the review already exists (`P2002`), instead of an upsert. This tells a new review (201) from a changed one (200), also when two taps race.
  - The server sends `name: null` for an empty name, and the apps show "Buyer".
  - Hiding and showing write an audit record.
  - The reviews section sits after **Add to cart** on web, and in its own card under the product on mobile.
  - `Screen` takes an optional `scrollRef`, so the product page can scroll to the reviews when opened from Orders.
  - `reviews.summary` has a singular and a plural form in English.
  - `product.reviews`, `product.reviewsLabel` and `product.reviewsUnavailable` were removed.
- **Review fixes:**
  - A hidden review can't be deleted: deleting it and writing it again had made it public. Its Delete button is gone too.
  - On mobile, the screen scrolls to the reviews once, instead of jumping back while the buyer types.
  - **Show more** can't load the same page twice.
  - On web, the page no longer jumps back to the form after each save.
- **Left as they are:**
  - The name shown is the first word of the full name. Khmer names are usually written family name first, so "Sok Dara" shows "Sok".
  - Saving, hiding or showing reloads the list from page 1.
  - If loading your own review fails, the form just doesn't show.
  - The two-tap race is only tested on the fake database.
