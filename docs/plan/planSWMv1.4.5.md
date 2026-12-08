# ShopWithMe v1.4.5: Browsing and Search (Design and Build Tasks)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement the build tasks one by one. Steps use checkbox (`- [ ]`) syntax for tracking.

**Status:** Design approved by the owner on 2026-12-09, including the six choices at the end of the design. Built, reviewed and approved for merging into `master`. The phone check in Expo Go is still open.

**Goal:** Buyers can find any product on sale by browsing, filtering, sorting or searching, on web and mobile.

**Why now:** The apps load only the newest 20 products. From the 21st product on, older ones can't be found by browsing.

**Version:** This is what the roadmap called v1.5. Payments stay next, as v1.6.

## What changes for people

Buyers can:
- see every product, 20 at a time
- filter by every category, with correct product counts
- filter and sort by price across the whole shop
- search by name, brand, description, category or store, in capitals or small letters
- on web, share a link to a search, or go back to it

Sellers:
- can choose a category when adding a product on the phone, which isn't possible today
- must choose a category to publish a product

## Current problems

| Problem | Where |
|---|---|
| Only the newest 20 products are loaded, with no way to get more | `apps/web/pages/index.js`, `apps/mobile/src/screens/MarketplaceScreen.js` |
| Filters, sorting and counts use only those 20 | `filterProducts` and `sortProducts` in `packages/shared/src/marketplace.js` |
| The filter has 3 of the 6 categories, written into the code | `CATEGORY_OPTIONS` in the same file, and its copy in `index.js` |
| Beauty, Sports and Toys have no Khmer name | `packages/shared/src/i18n/index.js` |
| Search checks only the title, and capitals matter | `listProducts` in `backend/src/controllers/productController.js` |
| Mobile "Add product" has no category field | `apps/mobile/src/screens/AddProductScreen.js` |
| Prices are saved as text, so the database sorts 100 before 25 | `Product.price` |
| The seller's own product list has the same search and price-sort problems | `listSellerProducts` |

## Approaches considered

| Approach | Trade-off | Result |
|---|---|---|
| **A. Search, filter and sort on the server, using the current database** | No new service. Doesn't correct typos. | **Chosen by the owner** |
| B. A, plus category pages, subcategories and store pages | About twice the work, and the pages would look empty with few products. | Can be added later |
| C. A, plus a separate search service | Handles typos and suggestions, but is another service to run, pay for and keep in sync. | Worth it with thousands of products |

## Rules

### Categories

- The list is the current six plus **Other**: Beauty, Electronics, Fashion, Home & Living, Sports, Toys, Other. Other is always last.
- Both apps get the list from the server, so adding a category later needs no change to the filter screens. It does need a Khmer name.
- All seven have Khmer names.

**For sellers:**
- A category is required when a product is published. Drafts don't need one.
- Products already on sale without a category stay on sale. They appear under All Products and in search.
- Changing only the stock of such a product still works. The full edit form asks for a category before saving it as published.
- Publishing an unpublished product without a category is refused, with a message to choose one.

### Search

- Looks in the product name, brand, description, category and store name.
- Capitals don't matter.
- Every word must match, but in any order and in any of those places. "red nike" finds a red shoe whose brand is Nike.
- Parts of words match, so "phon" finds "phone". This also makes Khmer work, because Khmer is written without spaces between words.
- A category is found by its English or its Khmer name.
- **Products whose name has all the words come first,** then the rest, newest first in each group. If the buyer chooses a price sort, that is used instead.
- `%` and `_` are treated as ordinary characters.
- Up to 100 characters and 8 words are used. The rest is ignored.

### Filters and sorting

- The price ranges stay as they are, including the custom slider. A $25 product is in "$25 – $100" only.
- Sorting stays: Newest, Price: Low to High, Price: High to Low. With a search, the first choice is shown as **Best match**.
- A new search keeps the chosen category and price on both apps. Today, web clears them and mobile keeps them.
- When nothing matches, the screen offers **Clear filters** if any are set.
- The number beside each category follows the current search and price range.

### Loading more

- 20 products at a time.
- **Web:** a **Load more** button, with "Showing 20 of 134".
- **Mobile:** more products load when the buyer nears the end of the list.
- If loading more fails, the products already shown stay, with a **Try again** button.
- Changing the search, a filter or the sort starts again from the top.

## Screens

### Web marketplace

```
[ Search products...                        🔍 ]

[ All Products ▾ ]  [ Any price ▾ ]  [ Best match ▾ ]   ▦ ▤ ☰
  All Products   134
  Beauty          41
  Electronics     38
  ...
  Other            5

  (products)

           Showing 20 of 134
            [ Load more ]
```

The page address holds the search, category, price and sort, for example `/?q=phone&category=Electronics&sort=price-low`. Back, refresh and shared links all show the same results.

### Mobile marketplace

The layout doesn't change. The filter sheet shows all categories with their counts, and its button still says how many products will be shown.

### Add product (mobile) and product form (web)

Mobile gets a **Category** choice. On web, the field is marked as required for a published product, and the error appears at the field.

All new text is in English and Khmer.

## Technical design

### Database

One additive PostgreSQL migration:

- `Product.priceAmount`: a number column that PostgreSQL calculates from `price` by itself. The app never writes it, so the two can't disagree. `price` stays as it is, so cart, checkout and refunds are not touched. The column can't hold absurdly large numbers, so a price above 999,999,999,999 is refused.
- Adds the category **Other** if it doesn't exist.

Before it runs, a check confirms that every saved price is a valid number. The dev database (10 products) and the test database (1,158 products) both pass today. The retained SQLite files are not updated, as in v1.4 and v1.4.1.

### API

| Route | Change |
|---|---|
| `GET /api/products` | Adds `category` (name), `minPrice`, `maxPrice`, `belowPrice` and `sort`. `q` follows the new search rules. `page`, `pageSize` and `categoryId` still work. |
| `GET /api/products/categories` | Returns each category with its `count`, plus the `total`. Accepts the same `q` and price values. Counts only products on sale. |
| `POST /api/products`, `PUT /api/products/:id` | Refuse publishing without a category: 400 with `field: "categoryId"`. |
| `GET /api/sellers/products` | Search ignores capitals, and sorting by price is correct. |

- `minPrice` and `maxPrice` include the price itself. `belowPrice` doesn't, which keeps a $25 product out of "Under $25".
- An unknown category gives an empty list, not an error. Invalid prices, sorts and page numbers fall back to the defaults, and so does a value sent twice. None of them may cause a server error.
- Every sort ends with the product id, so the order is the same on each page.

### Search query

One function builds the conditions used by both the list and the counts, so they always agree. Search text is always sent to the database as a parameter, never joined into the query.

It reads every product on sale, which is fast enough at this size. The build measures it with 10,000 products on the test database. If a search takes longer than 300 ms, we add a PostgreSQL text index (`pg_trgm`) in this version. Otherwise the index waits.

### Apps

- `filterProducts`, `sortProducts` and `CATEGORY_OPTIONS` are removed from the shared package, because the server does this work now. One shared function turns the chosen filters into API values for both apps.
- If an older reply arrives after a newer one, it is ignored. Otherwise fast typing or tapping could show the wrong products.
- A product that appears again on the next page, because a new one was added meanwhile, is shown once.
- The "Show 12 products" number in the mobile sheet and the web price window comes from the server, shortly after the buyer stops changing the filter.

### New dependencies

None.

## Not included

- Correcting typos, and suggestions while typing
- Category pages, subcategories and public store pages
- A screen for adding or renaming categories
- Filters for brand, stock or rating
- Sorting by popularity
- Remembering how many products were loaded when coming back from a product page on web. The search and filters are kept, and the list starts from the first 20.

## Build order

Each phase leaves the app working:

1. **Server:** migration, search, filters, sorting, counts, category rule and tests.
2. **Mobile Add Product and web product form:** the category field. This comes straight after the server, because publishing from the phone needs it.
3. **Web marketplace.**
4. **Mobile marketplace.**
5. **Wrap-up:** README, test scenarios, the speed check, then a full check of both apps.

**Branch:** `v1.4.5-browse-search`, from `master`. The owner approves before any merge.

## How we know it works

**Automated tests**
- Capitals, word order, parts of words, Khmer text, and `%` or `_` in a search.
- A product name match comes before a description match.
- $25 is in exactly one price range, and 100 sorts after 25.
- Going through every page shows each product once.
- Category counts match the list for the same search and price.
- Drafts and unpublished products never appear in lists or counts.
- Publishing without a category is refused. A stock change on an older product without one works.
- Strange values in the address never cause a server error.

**Scenarios against the real test database**
- New: search, price sorting, paging and counts with more than 1,000 products, and the speed check with 10,000.
- The scenario script's own products get a category, because publishing now needs one.

**By hand, on web and in Expo Go**
1. Filter by Beauty and see the products that can't be filtered today.
2. Search in small letters for a product whose name has capitals, then search in Khmer.
3. On web, open a product from a filtered list and go Back. The filters are still there.
4. Add a product on the phone with a category, and find it on web.
5. Repeat in Khmer and in dark mode.

To see "Load more" you need more than 20 products on sale, and the dev database has 5. We check that part on the test database, so no sample products are added to yours.

## Six choices approved by the owner

1. **Categories:** keep the six and add Other. The alternative is to name more now, such as Food & Drinks or Phones.
2. **Category is required to publish.** Products already on sale stay visible.
3. **Search order:** matches in the product name come first, then the rest.
4. **Loading more:** a button on web, and automatic on the phone.
5. **A new search keeps the filters.** The alternative is to clear them on both apps.
6. **Category counts follow the search and price.** The alternative is always showing each category's full number.

---

# Build Tasks

**Architecture:** The server turns the query string into Prisma conditions in one file, used by the product list and the category counts. A calculated number column makes price filters and sorting correct. Both apps send their filters through one shared function and keep only the pages they have loaded.

**Tech stack:** Express + Prisma 5 + PostgreSQL, Next.js 16 pages router, Expo SDK 58, `@shopwithme/shared` (CommonJS), `node --test`.

**Spec:** the design above.

**Checked before writing these tasks** (on 2026-12-09, in a throwaway schema of the test database, since removed):
- Prisma 5.22 works with the calculated column when it is declared as below. Creating and updating a product fills it, sorting by it is correct, and `prisma migrate diff` finds no difference.
- Prisma's `contains` treats `%` and `_` as wildcards. A backslash before them fixes it.
- `contains` with `mode: 'insensitive'` finds Khmer text.
- The column refuses numbers from 10^35.

## Global Constraints

- No new dependencies.
- Page size 20 in both apps. The server's maximum stays 50.
- Search text: the first 100 characters and 8 words.
- Only products with `status: 'PUBLISHED'` and `isActive: true` appear in public lists and counts.
- Never write `priceAmount` from the app, and never return it from the API.
- Categories: Beauty, Electronics, Fashion, Home & Living, Sports, Toys, then Other last.
- Every new text key goes in both `en.js` and `km.js`. Server messages stay in English.
- Web: follow `apps/web/AGENTS.md`. New colours must also work in dark mode.
- Expo: start from the uppercase path `E:\`.
- Work on `v1.4.5-browse-search`. Don't merge or push without the owner's approval.
- Leave `swmRoadMap.md` out of these commits.

## Review Focus

1. **Tapping filters quickly on a slow connection:** the products shown always belong to the filters shown, including when "Load more" is still running. (Tasks 4 and 5)
2. **Older products without a category:** still listed, and their stock can still be changed. (Task 2)
3. **Odd addresses** such as `?q=a&q=b`, `?page=1e300`, `?minPrice=abc` or `?q=%`: a normal reply, never a server error. (Task 1)
4. **Paging through a search:** name matches and the other matches are two groups, and no product is lost or repeated where they meet. (Tasks 1 and 6)
5. **Back, refresh and a shared link on web:** the search box, filters and products all agree, with no extra Back steps. (Task 4)

## File Map

| File | Purpose |
|---|---|
| `backend/prisma/schema.prisma` + one migration, `prisma/seed.js` | `Product.priceAmount` and the category Other |
| `backend/src/utils/catalogQuery.js` (new) | Query string → conditions and sorting, without Prisma calls |
| `backend/src/controllers/productController.js` | List, counts, category rule, seller list |
| `backend/test/catalog.test.js` (new) | Server tests for v1.4.5 |
| `packages/shared/src/marketplace.js`, `i18n/` | Filters → API values, category order and names, new text |
| `apps/web/pages/index.js`, `components/SellerProductForm.js` | Web marketplace and category field |
| `apps/mobile/src/screens/{Marketplace,AddProduct}Screen.js` | Mobile marketplace and category field |

---

## Phase 1: Server

### Task 1: Search, filters, sorting and counts

**Files:** Create the migration, `catalogQuery.js`, `catalog.test.js`. Modify `schema.prisma`, `seed.js`, `productController.js`.

**Produces:**
- Schema: `priceAmount Decimal? @default(dbgenerated())` on `Product`
- `parseCatalogQuery(query)` → `{ groups, orderBy }`
  - `groups`: one condition, or two for Best match (name matches, then all other matches). Listing them in order gives the results. Together they hold each match once.
  - `orderBy`: always ends with `{ id: 'asc' }`
- `searchWhere(q, fields)` → the conditions for a search text, also used by the seller list
- `GET /api/products` accepts `q, category, categoryId, minPrice, maxPrice, belowPrice, sort, page, pageSize`. `sort` is `best`, `newest`, `price-low` or `price-high`. The default is `best` with a search and `newest` without.
- `GET /api/products/categories` → `{ categories: [{ id, name, count }], total }`. Accepts `q, minPrice, maxPrice, belowPrice`. `total` includes products without a category.

- [x] **Step 1: Write the failing tests.**
  - `every word must match, in any field`: "red nike" gives two conditions joined with AND, each covering title, brand, description, category and store name.
  - `% _ and \ are ordinary characters`: each gets a backslash in the condition.
  - `long searches are cut`: 100 characters, then 8 words.
  - `a category is found by its Khmer name`, and the server's Khmer names match `km.js`.
  - `best match lists name matches first, then the rest`, with a page that starts in the first group and ends in the second.
  - `price limits`: `minPrice` and `maxPrice` include the value, and `belowPrice` doesn't.
  - `odd values fall back to the defaults`: repeated values, text as a number, negative and very large pages.
  - `replies don't contain priceAmount`: list, detail, create, update and the seller's routes.
- [x] **Step 2:** Run `npm --prefix backend test`. The new tests fail.
- [x] **Step 3: Apply the migration.** Ask the owner to stop the backend dev server first, because Windows locks the Prisma client. First confirm, read-only, that every `price` is a number below 10^12. Name it `migrations/20261210090000_browse_search`:

```sql
ALTER TABLE "Product" ADD COLUMN "priceAmount" DECIMAL(65,30) GENERATED ALWAYS AS ("price"::numeric) STORED;
INSERT INTO "Category" ("id", "name") VALUES (gen_random_uuid()::text, 'Other') ON CONFLICT ("name") DO NOTHING;
```

  Apply it with `npx prisma migrate deploy` to `shopwithme`, then run `npx prisma generate`. Never reset the database. Add Other to `seed.js`.
- [x] **Step 4: Implement.** Count each group, then read only the part of each group that the page needs. Use `groupBy` on `categoryId` for the counts. Keep the Khmer category names in `catalogQuery.js`, because the backend doesn't use the shared package.
- [x] **Step 5: The seller's product list** searches title and SKU through `searchWhere`, and sorts by `priceAmount`.
- [x] **Step 6:** `npm --prefix backend test` passes.
- [x] **Step 7: Commit:** `feat(api): search, filter and sort the whole catalog`

### Task 2: Category rule and product forms

The server rule and both forms go in one commit. Otherwise publishing from the phone would stop working in between.

**Files:** Modify `productController.js`, `catalog.test.js`, `AddProductScreen.js`, `SellerProductForm.js`, `en.js`, `km.js`, `i18n/index.js`, `apps/mobile/test/i18n.test.js`, `run-scenarios.js`.

**Produces:**
- 400 `{ error: 'Choose a category to publish this product', field: 'categoryId' }`
- 400 `{ error: 'Selling price is too high' }` above 999,999,999,999
- `categoryLabelKey(name)` knows all seven categories

- [x] **Step 1: Write the failing tests.**
  - `publishing needs a category`: on create, on changing to Published, and when a published product's category is removed.
  - `a draft doesn't need one`.
  - `an older published product without a category can change its stock`: a request without `categoryId` works.
  - `a price above the limit is refused`.
  - `all seven categories have Khmer names`. The old test expects Toys to have none, so it changes.
- [x] **Step 2:** Run the backend and mobile tests. The new ones fail.
- [x] **Step 3: Implement the rules,** and add these keys in English and Khmer:

| Key | English |
|---|---|
| `category.beauty` | Beauty |
| `category.sports` | Sports |
| `category.toys` | Toys |
| `category.other` | Other |
| `productForm.categoryRequired` | Choose a category to publish this product. |

- [x] **Step 4: Forms.** Mobile loads the categories with `listSellerCategories` and shows them as `Chips`, with the error below. If they can't be loaded, it shows the error and a Try again button. Web shows the error at the category field and moves the keyboard focus there. Both check before uploading pictures.
- [x] **Step 5:** The scenario script's `product()` gets a category, and so do the scenarios that publish directly.
- [x] **Step 6:** The backend, mobile and web tests pass, the web build passes, and the iOS and Android bundles compile.
- [x] **Step 7: Commit:** `feat: a category is required to publish a product`

## Phase 2: Marketplace screens

### Task 3: Shared filters and wording

**Files:** Modify `marketplace.js`, `apiClient.js`, `en.js`, `km.js`, `apps/mobile/test/marketplace.test.js`.

**Produces:**
- `catalogParams({ q, filters, sort, page })` → the values for `api.listProducts`, without empty ones
- `api.listCategories(params)`
- `sortCategories(categories)`: by name, with Other last
- `mergePage(products, next)`: adds a page without repeating a product

`filterProducts`, `sortProducts` and `CATEGORY_OPTIONS` stay until Task 5, because the mobile screen still uses them.

- [x] **Step 1: Write the failing tests.**
  - `each price range becomes the right limits`: `under-25` → `belowPrice: 25`, `25-100` → `minPrice: 25, belowPrice: 100`, `over-500` → `minPrice: 500`. Custom uses `minPrice` and `maxPrice`, with no `maxPrice` at $500+.
  - `defaults send nothing`.
  - `Other is last`.
  - `a repeated product is shown once`.
- [x] **Step 2:** Run `npm --prefix apps/mobile test`. The new tests fail.
- [x] **Step 3: Implement,** and add these keys in English and Khmer. `common.tryAgain` already exists.

| Key | English |
|---|---|
| `sort.best` | Sort by: Best match |
| `sortShort.best` | Best match |
| `marketplace.showing` | Showing {shown} of {total} |
| `marketplace.loadMore` | Load more |
| `marketplace.loadingMore` | Loading more… |
| `marketplace.loadMoreError` | Could not load more products. |
| `marketplace.clearFilters` | Clear filters |

- [x] **Step 4:** `npm --prefix apps/mobile test` passes.
- [x] **Step 5: Commit:** `feat(shared): catalog filters for the server and wording`

### Task 4: Web marketplace

**Files:** Modify `apps/web/pages/index.js`, `styles/globals.css`. Create `apps/web/lib/catalogUrl.js` and its test.

**Produces:** `readCatalogUrl(query)` → `{ q, filters, sort }`, and `catalogUrl({ q, filters, sort })` → the path. Reading what was written gives the same values. Unknown values become the defaults.

- [x] **Step 1: Write the failing tests** for `catalogUrl.js`: every filter there and back, "Home & Living", Khmer text, a custom price, defaults giving `/`, and odd or repeated values.
- [x] **Step 2: The address is the only place the search, filters and sort are kept.** Changing one uses `router.push` with `shallow: true` and `scroll: false`. The text being typed in the search box stays in the page until it is submitted. Wait for `router.isReady` before the first load, so a shared link doesn't load the unfiltered list first.
- [x] **Step 3: Loading.** Give each load a number, and ignore a reply whose number isn't the latest. A filter change cancels a running "Load more". Load the categories with the same search and price.
- [x] **Step 4: Screen.** All categories with counts and simple icons, "Showing 20 of 134", Load more, Try again and Clear filters. After Load more, the keyboard focus stays on the button, and screen readers hear the new "Showing" text. The price window's number comes from the server 300 ms after the last change.
- [x] **Step 5: Check in a browser** against a test backend on `shopwithme_test`, using a production build on port 3100: every filter and sort, Load more to the last page, Back from a product, refresh, a shared link, and a delayed older reply. Repeat in Khmer, in dark mode and at phone width, in all three views.
- [x] **Step 6:** `npm --prefix apps/web test` and `npm --prefix apps/web run build` pass.
- [x] **Step 7: Commit:** `feat(web): browse, filter and search the whole shop`

### Task 5: Mobile marketplace

**Files:** Modify `MarketplaceScreen.js`, `marketplace.js`, `apps/mobile/test/marketplace.test.js`.

- [x] **Step 1: Loading.** The same rules as web for older replies. `onEndReached` loads the next page, one at a time, and stops at the total. Pull to refresh starts from the first page.
- [x] **Step 2: Screen.** All categories with counts in the filter sheet. "Show N products" comes from the server 300 ms after the last change. The end of the list shows loading, or the error with Try again. An empty result offers Clear filters. Best match is in the sort list only while there is a search.
- [x] **Step 3: Remove** `filterProducts`, `sortProducts`, `CATEGORY_OPTIONS` and their tests. `git grep` finds no other use.
- [x] **Step 4:** `npm --prefix apps/mobile test` passes, and the iOS and Android bundles compile (`npx expo export`).
- [x] **Step 5: Commit:** `feat(mobile): browse, filter and search the whole shop`
- [ ] **Step 6: The owner checks in Expo Go:** the five steps under "By hand" in the design.

## Phase 3: Wrap-up

### Task 6: Real-database scenarios, speed and documentation

**Files:** Modify `run-scenarios.js`, `TEST_SCENARIO_RESULTS.md`, `README.md`.

- [x] **Step 1: Scenarios,** on `shopwithme_test` after `npx prisma migrate deploy` there. Never use the dev database.
  - PROD-13: capitals, word order, Khmer text, brand, store and category are all found, and `%` finds only a product with `%` in it.
  - PROD-14: a name match comes before a newer description match.
  - PROD-15: prices 9, 25 and 100 sort correctly, and 25 is in one range only.
  - PROD-16: going through every page of a 45-product search, with both kinds of match, shows each product once.
  - PROD-17: each category count equals the list's total for the same search and price.
  - PROD-18: the odd addresses in Review Focus 3 all return 200.
- [x] **Step 2: Speed.** Add products to the test database until 10,000 are on sale. Time a common word, a rare word, a Khmer word, a price sort, the last page and the counts, 20 times each. If the slowest typical time (median) is above 300 ms, add a `pg_trgm` index in a second migration and measure again. Remove the added products afterwards. Record the numbers either way.
- [x] **Step 3: Run all scenarios** and record the real results, including any failures.
- [x] **Step 4: Update the README:** browsing and search, the category rule, how to add a category, the new migration, and what search doesn't do.
- [x] **Step 5: Final check.** All three test suites, the web build and both mobile bundles pass.
- [x] **Step 6: Commit:** `docs: v1.4.5 browsing and search, with scenario results`
- [x] **Step 7: One separate reviewer** checks the whole branch. Fix what matters, each with a failing test first where one is possible.
- [x] **Step 8: Ask the owner** to try it and approve the merge into `master`.
