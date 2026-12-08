# Phase 4 Completion Summary: Mobile Redesign, Order Support, Dark Mode and Khmer (v1.3.1 to v1.3.6)

Covers the work from 2026-12-01 to 2026-12-04, after [Phase 3](PHASE3_COMPLETION_SUMMARY.md). There were no commits from 5 to 7 December. Everything is merged into `master` (last commit `f53236d`).

This summary was written on 2026-12-09 from the git history and the plan files in `docs/plan`.

## In short

- The mobile app now looks like the web app and has the same buyer support pages.
- Both apps have dark mode, Khmer, and three ways to view the marketplace.
- The database did not change. The only server change was how image addresses are saved.

## Test counts

| Suite | End of Phase 3 | End of Phase 4 |
|---|---|---|
| `backend` | 37 | **38** |
| `apps/mobile` (includes shared code) | 2 | **26** |
| `apps/web` | none | none |

The Phase 4 numbers are counted from the test files at `f53236d`. The tests were not run again on that old version for this summary. All suites pass on today's version (see [Phase 5](PHASE5_COMPLETION_SUMMARY.md)).

## What was built

### ✅ Profile holds "Become a Seller" and "Log out" (v1.3.1, 2 December)
- Both moved from the web top bar into Profile, on web and mobile.
- Store setup opens from a button, and logging out asks for confirmation.
- Two small follow-ups made the seller button compact and matched the mobile name card to web.

### ✅ Framework upgrade (2 December)
- Expo 51 → 58, React Native 0.74 → 0.88, React Navigation 6 → 7.
- React 18 → 19.3 for the whole project, so web and mobile use the same version.

### ✅ Mobile restyle (v1.3.2, 3 December)
- Every mobile screen and the navigation use the web app's colours, cards, buttons and status labels.
- Mobile got quantity controls on the product and cart screens.
- Profile shows saved addresses and the address form as separate sections (web and mobile).

### ✅ Startup skeleton (v1.3.3, 3 December)
- While the app checks the login, people see a loading outline instead of a blank screen (mobile) or jumping links (web).
- The check stops after 8 seconds and treats the person as logged out, so the app can't hang there.

### ✅ One-button refund start (v1.3.4, 4 December)
- On web, a buyer with no refund history sees one **Request a refund** button instead of a form for every item.

### ✅ Order support on mobile (v1.3.5, 4 December)
- New buyer screens: Refunds, Warranties, Support (with conversations) and Notifications.
- Notifications has its own tab with an unread count on mobile, and a bell in the web top bar.

### ✅ Filters, views, dark mode and Khmer (v1.3.6 and the work just before it, 4 December)
- **Filters:** price ranges and a custom budget slider on web and mobile, and a sort sheet on mobile.
- **Views:** Grid, Featured and List.
- **Appearance:** Device, Light or Dark.
- **Language:** English or Khmer, for buyer and seller pages. Text written by sellers is not translated.
- These choices are saved on each device, not on the account.

## Bugs found and fixed

1. **Photos uploaded on web didn't show on phones.** Image addresses were saved with `localhost` in them. They are now saved as `/uploads/…`, and each app adds the right server address. Older saved addresses also work on mobile.
2. **The mobile Profile tab crashed** because of stray spaces in its navigation code.
3. **Many web styles were switched off** by a missing closing bracket in `globals.css`.
4. **The keyboard covered buttons and fields** on mobile login, sign-up and other forms.
5. **Web logout could be skipped** if the page changed first. The login is now cleared before leaving the page.

## New packages (mobile)

`expo-linear-gradient`, `react-native-svg`, `expo-system-ui`, `expo-localization`, and the development tools `typescript` and `@types/react`.

## Not verified

- **Phone checks:** the plans asked for checks in Expo Go, but the results were not written down. The steps in the v1.3.1 to v1.3.6 plans were never ticked, even though the work is merged.
- **Android:** the restyle plan left Android unchecked on a device.
- **Khmer wording:** there is no record of a Khmer reader checking it.

## Left for later at the end of this phase

- Only images can be attached to support messages on mobile, and attachments can't be opened there.
- Sellers handle refunds, warranties and support only on web.
- Sellers couldn't see the buyer's delivery address, passwords couldn't be reset, and the marketplace loaded only the newest 20 products. Phase 5 fixed these three.
- No real payments.

## About the version numbers

`v1.3.2` and `v1.3.3` were each used twice: first for small Profile changes on 2 December, then for the restyle and the startup skeleton. The framework upgrade was committed as `v1.4.0`, which is not the v1.4 order delivery work in Phase 5.

## Size

82 commits after `2b673bc` (the Phase 3 merge), and 116 files changed, not counting `package-lock.json`.

## Plans

[v1.3.1](docs/plan/planSWMv1.3.1.md) · [v1.3.2](docs/plan/planSWMv1.3.2.md) · [v1.3.3](docs/plan/planSWMv1.3.3.md) · [v1.3.4](docs/plan/planSWMv1.3.4.md) · [v1.3.5](docs/plan/planSWMv1.3.5.md) · [v1.3.6](docs/plan/planSWMv1.3.6.md)
