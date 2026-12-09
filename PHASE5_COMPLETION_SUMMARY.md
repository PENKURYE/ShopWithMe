# Phase 5 Completion Summary: Order Delivery, Security, Accounts and Search (v1.4 to v1.4.5)

Covers the work from 2026-12-08 to 2026-12-09, after [Phase 4](PHASE4_COMPLETION_SUMMARY.md). v1.4, the security fixes, v1.4.1 and v1.4.5 are merged into `master` and pushed to GitHub (`dfc3872`). v1.6 payments is **planned only**; none of it is built.

## In short

- Sellers can deliver an order, and buyers can follow it.
- People can recover and protect their account.
- Buyers can find every product in the shop.
- The design and build tasks for real payments are ready.

## Test counts

| Suite | End of Phase 4 | Now |
|---|---|---|
| `backend` | 38 | **102 pass, 0 fail** |
| `apps/mobile` (includes shared code) | 26 | **53 pass, 0 fail** |
| `apps/web` | none | **10 pass, 0 fail** |

All three suites were run again on 2026-12-09 for this summary.

**API scenarios** (the real server on a separate test database):

| Run | Pass | Fail | Needs a decision | Not applicable |
|---|---|---|---|---|
| v1.4 | 96 | 3 | 4 | 3 |
| v1.4.1 | 103 | 2 | 4 | 3 |
| v1.4.5 | **109** | **2** | 4 | 3 |

The two remaining failures were left as they are:
- **SUP-02:** the server returns error 400 instead of 404. Access is still blocked.
- **SEC-04:** the check flags a fixed theme script that contains no user input.

Details are in [TEST_SCENARIO_RESULTS.md](TEST_SCENARIO_RESULTS.md).

## What was built

### ✅ Order delivery (v1.4, 8 December)
- **Sellers** see the delivery address and phone, and mark items paid, shipped (with courier and tracking number) or delivered, on web and mobile.
- **Buyers** see each item's status and tracking, and can cancel an item while it is Pending.
- **Alerts** in the app for new orders, shipping, delivery and cancellations.
- **Order rules:** Delivered and Cancelled are final. Cancelling returns the stock once. Ship skips an item while its refund request is undecided.

### ✅ Security fixes (8 December)
- The login page can no longer send people to another website.
- The public product list returns at most 50 products at a time.
- Sellers find staff by email only, without seeing the person's name.
- Error messages no longer show server file paths.
- Sign-up refuses a name or phone that isn't text.
- Packages with known security problems were updated, including Next.js.

### ✅ Account basics (v1.4.1, 8 and 9 December)
- Reset a forgotten password with a 6-digit code sent by email.
- Change the password, name and phone in Profile.
- Changing or resetting the password logs out every other device.
- New passwords need at least 8 characters. Older, shorter ones still work.
- Login, sign-up and code tries are limited. For example, the 11th wrong password is refused.

### ✅ Browsing and search (v1.4.5, 9 December)
- Buyers can browse every product, 20 at a time, instead of only the newest 20.
- Category, price and sorting work across the whole shop, with correct counts.
- Search looks in the name, brand, description, category and store, in English and Khmer.
- On web, a search can be shared as a link.
- Sellers must choose a category to publish a product, and can now do so on mobile.
- With 10,000 products, normal searches took about 0.1 seconds or less (middle result). An extreme search of 8 single letters took about 0.6 seconds.

### 📝 Payments (v1.6, planned only)
- The owner chose ABA PayWay for credit cards and KHQR, and approved all seven choices.
- The design and 10 build tasks are in [planSWMv1.6.md](docs/plan/planSWMv1.6.md), on the branch `v1.6-payments`, which is on GitHub but not merged into `master`.
- **No payment code exists.** Checkout still creates an order without charging anyone.

## Bugs found by testing and review, and fixed

1. **Cancelling an item and requesting a refund at the same moment** could lock the database and return a server error.
2. **Resetting and changing a password at the same moment** had the same problem.
3. **Changing the password** could log out the device being used.
4. **A password reset guess** could be counted on an old code but compared with a newer one.
5. **Search on older browsers** could fail because of a missing browser feature.
6. **The search box** kept the old text after pressing Back.
7. **An unusual sort value** in the seller's product list wasn't handled safely.

## Database changes

Three migrations. They only add things, and no data is removed:

| Migration | Adds |
|---|---|
| `20261208090000_order_delivery` | Phone on addresses, courier and tracking number on order items |
| `20261209090000_account_basics` | Password reset codes, and a number used to end old logins |
| `20261210090000_browse_search` | The price as a number for sorting, and the category "Other" |

## New packages (server)

`express-rate-limit` (limits on tries) and `nodemailer` (email).

## Not verified

- **Phone checks in Expo Go** for v1.4, v1.4.1 and v1.4.5 are still open. The steps are in each plan.
- **Khmer wording** has not been confirmed by the owner.

## Still missing before launch

- **Real payments, refunds and seller payouts:** planned as v1.6.
- **Real email:** set `SMTP_URL` to a mail server. In development, codes only appear in the backend window.
- **File storage:** product and support files are still saved on the server's own disk.
- **Try limits** are counted in memory, so they reset when the server restarts.
- **Email addresses** can't be changed and aren't confirmed at sign-up.
- **Reviews** are not available.

## Next steps

1. The owner does the phone checks.
2. The owner says whether their business or bank account is in Cambodia. The PayWay part depends on it.
3. The owner gives the go to start building v1.6.

## Size

38 commits from `f53236d` to `dfc3872`, and 105 files changed, not counting `package-lock.json`. The v1.6 plan is one more commit.

## Added later: v1.6.1, seller care on mobile

Built on 2026-12-09 on the branch `v1.6.1-seller-care` from [planSWMv1.6.1](docs/plan/planSWMv1.6.1.md). In seller mode, Profile has a **Customer care** card. From there, sellers can:

- answer support tickets, with photos, status, priority and internal notes
- review refund requests and send the money back
- move warranty claims forward

Support, refund and warranty notifications open these screens. Web and mobile now share one copy of the status rules, and a backend test checks it against the server.

Tests: backend **207**, mobile **71**, web **10**, all passing. The web build succeeds. The owner checked it on a phone on 2026-12-09. The final review found three bugs, which were fixed. One of them, warranty claims failing with "Invalid claim resolution", was also broken on web.

## Added later: v1.7, order history and tracking links

Built on 2026-12-10 on the branch `v1.7-order-history` from [planSWMv1.7](docs/plan/planSWMv1.7.md). On web and mobile:

- buyers can open **Order history** under each order. It shows when the order was placed, paid, shipped, delivered or cancelled, which items each step was for, and who cancelled
- sellers can add a **Tracking link** when they ship, and buyers see **Track on** followed by the link's site name

The history comes from records the server already kept, so older orders show it too. The server accepts only plain `https://` links with an ordinary site name, so a link can't pose as ABA or a courier. One new database column, `OrderItem.trackingUrl`, was added to `shopwithme` and `shopwithme_test`.

Tests: backend **212**, mobile **74**, web **10**, all passing. The web build and the iOS and Android bundles succeed. Checked in a browser on the test database in English and Khmer, light and dark, at desktop and phone width. The final review found lookalike-letter links getting through and an owner's cancellation shown as the seller's; both were fixed. The phone check in Expo Go is still open.

## Added later: v1.8, reviews from verified buyers

Built on 2026-12-10 on the branch `v1.8-reviews` from [planSWMv1.8](docs/plan/planSWMv1.8.md). On web and mobile:

- product pages show the average rating, how many reviews gave each number of stars, and the reviews, 10 at a time, with the reviewer's first name and **Verified purchase**
- a buyer whose item was delivered gets **Write a review** in Orders. They give 1 to 5 stars and up to 1,000 characters, and can change or delete it. The product's own seller can't review it
- the shop owner can **Hide** a review on the web product page. A hidden review isn't listed or counted, its writer sees "The shop hid this review.", and it can't be deleted and posted again

The `Review` table, unused until now, gained an edit time, a hidden time and one review per buyer per product. The migration was applied to `shopwithme` and `shopwithme_test`.

Tests: backend **224**, mobile **77**, web **10**, all passing. The web build and the iOS and Android bundles succeed. Checked in a browser on the test database: writing, editing and deleting, a buyer whose item only shipped sees no form and the server refuses them, hiding and showing, text such as `<script>` shown as text, and Khmer, dark mode at phone width. The final review found that deleting and re-posting undid a hide, and that the mobile screen jumped while typing; both were fixed. The phone check in Expo Go is still open.

## Plans

[v1.4](docs/plan/planSWMv1.4.md) · [v1.4.1](docs/plan/planSWMv1.4.1.md) · [v1.4.5](docs/plan/planSWMv1.4.5.md) · [v1.6](docs/plan/planSWMv1.6.md)
