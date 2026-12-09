# Phase 6 Completion Summary: Payments, Seller Care on Mobile, Order History and Reviews (v1.6 to v1.8)

Covers the work from 2026-12-09 to 2026-12-10, after [Phase 5](PHASE5_COMPLETION_SUMMARY.md). v1.6, v1.6.1 and v1.7 are merged into `master` and pushed to GitHub. v1.8 is merged into `master` together with this summary.

## In short

- Buyers pay by card or KHQR, and get their money back when an item is cancelled or a refund is approved. This runs only with the pretend payment company so far.
- Sellers can handle support, refunds and warranty claims from the mobile app.
- Buyers can see an order's history and follow a courier's tracking link.
- Buyers who received a product can review it, and the shop owner can hide a review.

## Test counts

| Suite | End of Phase 5 | Now |
|---|---|---|
| `backend` | 102 | **224 pass, 0 fail** |
| `apps/mobile` (includes shared code) | 53 | **77 pass, 0 fail** |
| `apps/web` | 10 | **10 pass, 0 fail** |

The web build and the iOS and Android bundles succeed.

**API scenarios** (the real server on a separate test database, rerun for v1.6 on 2026-12-09):

| Run | Pass | Fail | Needs a decision | Not applicable |
|---|---|---|---|---|
| v1.4.5 | 109 | 2 | 4 | 3 |
| v1.6 | **127** | **2** | 4 | 2 |

The two failures are the same ones as before, SUP-02 and SEC-04. The 15 new payment, refund and payout scenarios all pass, including the races, each run 10 times. Nothing was tried against ABA PayWay. Details are in [TEST_SCENARIO_RESULTS.md](TEST_SCENARIO_RESULTS.md).

## What was built

### ✅ Payments, refunds and seller payouts (v1.6, 9 December)
- **Buyers** pay by card or KHQR on web and mobile, see whether an order is paid, and can try again if a payment fails. An unpaid order is cancelled after a time limit and its stock is returned.
- **Refunds** send the money back once, even when two requests arrive at the same moment or an answer from the payment company is lost.
- **Sellers** see an order only after it is paid, no longer mark orders as Paid themselves, and see what they've earned, what's waiting and what's been paid out. They add their own KHQR to be paid.
- **The owner** has one Payments page showing what to pay each seller and any refund that needs attention.
- With `PAYMENTS="test"` the app uses a pretend payment company. The server refuses to start with that setting in production.

### ✅ Seller care on mobile (v1.6.1, 9 December)
- In seller mode, Profile has a **Customer care** card. From there, sellers answer support tickets (with photos, status, priority and internal notes), review refund requests and send the money back, and move warranty claims forward.
- Support, refund and warranty notifications open these screens.
- Web and mobile share one copy of the status rules, and a backend test checks it against the server.
- The owner checked it on a phone on 2026-12-09.

### ✅ Order history and tracking links (v1.7, 10 December)
- Buyers can open **Order history** under each order, on web and mobile. It shows when the order was placed, paid, shipped, delivered or cancelled, which items each step was for, and who cancelled.
- Sellers can add a **Tracking link** when they ship. Buyers see **Track on** followed by the link's site name.
- The history comes from records the server already kept, so older orders show it too.
- The server accepts only plain `https://` links with an ordinary site name, so a link can't pose as ABA or a courier.

### ✅ Reviews from verified buyers (v1.8, 10 December)
- Product pages show the average rating, how many reviews gave each number of stars, and the reviews, 10 at a time, with the reviewer's first name and **Verified purchase**.
- A buyer whose item was delivered gets **Write a review** in Orders. They give 1 to 5 stars and up to 1,000 characters, and can change or delete it. One review per buyer per product. The product's own seller can't review it.
- The shop owner can **Hide** a review on the web product page. A hidden review isn't listed or counted, its writer sees "The shop hid this review.", and it can't be deleted and posted again.

## Bugs found by review, and fixed

1. **v1.6.1:** warranty claims failed with "Invalid claim resolution". This was also broken on web. Two other bugs from the same review were fixed too.
2. **v1.7:** a tracking link with lookalike letters (for example a Russian "а" in "aba") could read "Track on aba.com.kh" but go somewhere else.
3. **v1.7:** when the owner closed an unpaid order, the buyer's history said the seller had cancelled it.
4. **v1.8:** deleting a hidden review and posting it again made it public.
5. **v1.8:** on mobile, the screen jumped back to the reviews while the buyer typed.
6. **v1.8:** tapping "Show more" twice showed the same reviews twice, and the web page jumped back to the form after each save.

The v1.6 review fixes are listed in [planSWMv1.6.md](docs/plan/planSWMv1.6.md).

## Database changes

Three migrations, applied to `shopwithme` and `shopwithme_test`. None of them removes data:

| Migration | Adds |
|---|---|
| `20261211090000_payments` | Payments, seller payouts and seller KHQR details; a pay-by time and paid time on orders; refund links to payments; the owner flag |
| `20261212090000_tracking_link` | A tracking link on order items |
| `20261213090000_reviews` | On the unused `Review` table: an edit time, a hidden time, and one review per buyer per product |

## New packages

`expo-web-browser` (mobile), which opens the payment page.

## Not verified

- **Phone checks in Expo Go** for v1.6 payments, v1.7 and v1.8 are still open. The steps are in each plan. The owner chose to merge v1.7 and v1.8 before doing them.
- **ABA PayWay** hasn't been tried. Everything was tested with the pretend payment company.
- **Khmer wording** has not been confirmed by the owner.
- **Two taps racing on Save** for a review were tested only against the test suite's stand-in database, not real PostgreSQL.

## Still missing before launch

- **PayWay sandbox test:** payments, wrong amounts, refunds and lost answers. It also needs to show how quickly PayWay reports a refund. If that takes more than 2 minutes, a buyer could be refunded twice.
- **Hosting (roadmap Phase 4):** HTTPS, lasting file storage, backups and monitoring. Real payments are switched on only after that.
- **Phase 0 decisions:** launch countries, return, refund and dispute policy, commission (now 0%), whether sellers may buy their own products, and local advice on holding sellers' money and tax.
- **Real email:** set `SMTP_URL` to a mail server.
- **Try limits** are counted in memory, so they reset when the server restarts.
- **Reviews:** there's no Report button and no written review policy yet.

## Next steps

1. The owner does the phone checks for v1.6, v1.7 and v1.8.
2. The owner gets PayWay sandbox keys and chooses a host.
3. Later: ratings on marketplace cards as part of the UI consistency work, and a Report button for reviews.

## Size

51 commits from `dfc3872` to the end of v1.8, and 122 files changed, not counting `package-lock.json`.

## Added later: v1.9, ready for hosting

Built on 2026-12-10 on the branch `v1.9-hosting-prep` from [planSWMv1.9](docs/plan/planSWMv1.9.md). Nothing changes in the apps. Once the owner chooses a host, the server can go online by changing settings:

- **Uploaded files** live in folders on a lasting disk, or in one private bucket at an S3-compatible service such as Cloudflare R2. `npm run copy-files` moves the existing files. Picture addresses don't change.
- **Limits on tries** are counted in the database on a live server, so a restart no longer resets them.
- **The server refuses unsafe settings,** such as a sample `JWT_SECRET`, no `CLIENT_URL` or an `http://` public address. `TRUST_PROXY` stops every visitor counting as one behind the host's HTTPS layer.
- **`/health`** also checks the database, for an uptime service.
- **[docs/HOSTING.md](docs/HOSTING.md)** lists every setting, the first start, backups and restore. A restore of the test database was tried: 30 tables and 21,080 rows came back the same.

Two migrations add the `RateLimit` table. One new package: `@aws-sdk/client-s3` (server).

Tests: backend **241** (and 5 more against the test database), mobile **77**, web **10**, all passing. The web build succeeds. The final review found that a dropped connection to the storage service gave error 400 instead of 500, that limit end times were stored 7 hours off, that an unreadable upload folder looked like "not found", and that a wrong bucket name looked like a missing file. All four were fixed. Storage services are checked only with a stand-in until there's a bucket.

## Plans

[v1.6](docs/plan/planSWMv1.6.md) · [v1.6.1](docs/plan/planSWMv1.6.1.md) · [v1.7](docs/plan/planSWMv1.7.md) · [v1.8](docs/plan/planSWMv1.8.md) · [v1.9](docs/plan/planSWMv1.9.md)
