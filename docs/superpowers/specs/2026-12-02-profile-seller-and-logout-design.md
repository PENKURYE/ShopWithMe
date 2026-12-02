# Profile: Become a Seller and Log out (Part 1)

## Intent
Make Profile the single place for account actions, Facebook-style: starting a shop and logging out live there, not in the top nav. Part 2 (multiple shops per person, with a shop switcher in Profile) is a separate project and is out of scope here.

## Goals
- Web nav: remove the "Become a Seller" link and the "Log out" button (`apps/web/components/Layout.js`). Keep Profile, Seller Center and the Buyer/Seller switch as they are.
- Web Profile (`apps/web/pages/profile.js`): a non-seller sees a "Become a Seller" card with a button. Clicking it opens the existing `StoreSetupForm` (same required fields and validation), with a Cancel button that closes it. On success, the behavior stays as it is today: refresh the token and go to `/seller/dashboard`.
- Mobile Profile (`apps/mobile/src/screens/ProfileScreen.js`): same pattern. A "Become a Seller" button reveals the existing `StoreSetupForm`, with Cancel.
- Log out sits at the bottom of Profile on both web and mobile and asks before acting:
  - Web: `window.confirm('Log out of ShopWithMe?')`, the same confirmation pattern the app already uses. On confirm, call the existing `logout()` and go to `/`.
  - Mobile: `Alert.alert` with Cancel / Log out (destructive style). On confirm, call the existing `logout()`.

## Non-goals
- No backend changes. `POST /api/sellers/become` and its validation stay as they are.
- No new modal component; the existing confirm pattern is reused.
- No change to the logged-out nav (Log in / Sign up).

## Anti-goals
- A seller must not lose a way to log out: Profile stays reachable from the nav on every page, including Seller Center.

## Approaches
Only one sensible way: reuse the existing form, auth context and confirm pattern. A custom modal was considered and dropped because the app has none, and `window.confirm` is already the house pattern.

## Left to the builder
- Wording and styling of the "Become a Seller" card, using the existing `seller-panel` / `seller-button` classes.
- Updating existing tests that reference the nav buttons, if any.
