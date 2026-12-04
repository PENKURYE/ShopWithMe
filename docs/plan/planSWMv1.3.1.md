# ShopWithMe v1.3.1: Profile Holds "Become a Seller" and "Log out" (Implementation Plan)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move "Become a Seller" and "Log out" out of the web top nav and into Profile (web and mobile). Store setup opens behind a button, and logging out asks for confirmation first.

**Architecture:** UI-only change. Reuse the existing `StoreSetupForm`, `useAuth().logout()` and the app's confirm pattern (`window.confirm` on web, `Alert.alert` on mobile). No backend, API or schema changes.

**Tech Stack:** Next.js (pages router) in `apps/web`, React Native/Expo in `apps/mobile`.

**Spec:** `docs/superpowers/specs/2026-12-02-profile-seller-and-logout-design.md`

## Global Constraints

- No backend changes. `POST /api/sellers/become` and its validation stay as they are.
- No new dependencies and no new modal component.
- Web confirm text, exactly: `Log out of ShopWithMe?`
- Mobile confirm: `Alert.alert('Log out', 'Log out of ShopWithMe?', [{ text: 'Cancel', style: 'cancel' }, { text: 'Log out', style: 'destructive', onPress: logout }])`
- Logged-out nav (Log in / Sign up) is unchanged.
- Profile must stay reachable from the nav on every page, including `/seller/*`.

## Testing Note

Web and mobile have no UI test harness (the mobile `npm test` covers services only), and the spec forbids new dependencies. Each task is therefore verified by driving the real app, with exact checks listed. Existing suites must stay green: `npm test` in `backend` and `apps/mobile`.

## Review Focus

1. **Cancel on the logout confirm.** The user stays logged in and stays on Profile. Check in Tasks 1 and 2.
2. **Seller on `/seller/dashboard`.** No Log out in the nav, but the Profile link is there and Log out works from Profile. Check in Task 1.
3. **Cancel on the store form after typing.** The form closes. Reopening it may show a fresh form; it must not submit. Check in Tasks 1 and 2.
4. **Validation error from the server** (e.g. blank store name). The form stays open and shows the field error, as it does today. Check in Tasks 1 and 2.
5. **Already a seller.** No "Become a Seller" button anywhere; web shows the existing "Open Seller Center" card. Check in Tasks 1 and 2.

---

### Task 1: Web: nav cleanup, Become a Seller button and Log out with confirm

**Files:**
- Modify: `apps/web/components/Layout.js:120` (drop `logout` from `useAuth()`), `:224-252` (remove the "Become a Seller" `<Link>` branch and the "Log out" `<button>`; keep Seller Center for sellers, Profile and the Buyer/Seller switch). Remove the `logout` entry in the `NavIcon` icon map (`:97`) only if nothing else uses it.
- Modify: `apps/web/pages/profile.js`: `ProfilePage` (around `:238-270`) and `StoreSetupForm` (`:185`).

**Interfaces:**
- Consumes: `useRequireAuth()` → `{ user, ready, refreshAfterBecomingSeller }`; add `logout` from `useAuth()` (`apps/web/lib/useAuth`). `logout()` returns nothing; it clears the token and the user.
- Produces: `StoreSetupForm({ user, onCreated, onCancel })`. The new `onCancel: () => void` renders a secondary "Cancel" button next to submit (`className="seller-button"`, `type="button"`).

- [ ] **Step 1: Nav.** In `Layout.js`, for a logged-in user render only: Seller Center (if `user.isSeller`), Profile, and the Switch button (if `user.isSeller`). Delete the non-seller "Become a Seller" link and the Log out button.
- [ ] **Step 2: Become a Seller card.** In `ProfilePage`, add `const [showStoreSetup, setShowStoreSetup] = useState(false)`. When `!user.isSeller && !showStoreSetup`, render a `seller-panel seller-become-card` with heading "Start selling on ShopWithMe", one line "Open a store to list your products.", and a `seller-button seller-button--primary` button "Become a Seller" that sets `showStoreSetup` to true. When `showStoreSetup`, render `<StoreSetupForm user={user} onCreated={handleStoreCreated} onCancel={() => setShowStoreSetup(false)} />`. The seller branch stays as it is.
- [ ] **Step 3: Log out.** At the bottom of `ProfilePage`, after the seller section, add `<button type="button" className="seller-button">Log out</button>`. On click: `if (!window.confirm('Log out of ShopWithMe?')) return; logout(); router.push('/');`
- [ ] **Step 4: Verify in the browser** (dev servers on :3000/:4000). As a non-seller on `/profile`:
  - the nav has no "Become a Seller" and no "Log out";
  - clicking "Become a Seller" shows the form;
  - Cancel hides it;
  - submitting with a blank store name shows the field error and keeps the form open;
  - a valid submit lands on `/seller/dashboard`;
  - as a seller, the nav still shows Profile, and `/profile` shows "Open Seller Center" with no Become a Seller button;
  - Log out → Cancel keeps you logged in on `/profile`;
  - Log out → OK lands on `/` with the nav showing Log in / Sign up.
- [ ] **Step 5: Commit**

```bash
git add apps/web/components/Layout.js apps/web/pages/profile.js
git commit -m "v1.3.1: web profile holds Become a Seller and Log out with confirm"
```

### Task 2: Mobile: Become a Seller button and Log out with confirm

**Files:**
- Modify: `apps/mobile/src/screens/ProfileScreen.js`: `ProfileScreen` (`:226-262`) and `StoreSetupForm` (around `:185-224`).

**Interfaces:**
- Consumes: `useAuth()` → `{ user, mode, setMode, logout, refreshAfterBecomingSeller }` (already imported). `Alert` is already imported from `react-native`.
- Produces: `StoreSetupForm({ user, onCreated, onCancel })`. `onCancel: () => void` renders a "Cancel" `TouchableOpacity` under the submit button.

- [ ] **Step 1: Become a Seller button.** Add `const [showStoreSetup, setShowStoreSetup] = useState(false)`. Replace `{!user?.isSeller && <StoreSetupForm …/>}` with: if not a seller and the form is hidden, a "Become a Seller" button (reuse `styles.button` / `styles.buttonText`) that shows it; if shown, `<StoreSetupForm user={user} onCreated={refreshAfterBecomingSeller} onCancel={() => setShowStoreSetup(false)} />`.
- [ ] **Step 2: Log out confirm.** Change the Log out `onPress` to call the exact `Alert.alert(...)` from Global Constraints.
- [ ] **Step 3: Run the existing tests**

Run: `npm test` in `apps/mobile` and in `backend`
Expected: all pass (no tests changed).

- [ ] **Step 4: Verify in Expo** (`npx expo start` in `apps/mobile`, with `EXPO_PUBLIC_API_URL` set):
  - as a non-seller, Profile shows the "Become a Seller" button and no open form;
  - tapping it shows the form, and Cancel hides it;
  - a blank store name shows the error;
  - a valid submit switches to seller mode;
  - Log out → Cancel keeps you signed in;
  - Log out → Log out returns to the login screen.
- [ ] **Step 5: Commit**

```bash
git add apps/mobile/src/screens/ProfileScreen.js
git commit -m "v1.3.1: mobile profile Become a Seller button and logout confirm"
```

### Task 3: Docs

**Files:**
- Modify: `README.md:18`

- [ ] **Step 1:** In the "Become a Seller" bullet, say the button is in Profile and opens the store setup form. Add one line: "Log out is in Profile and asks for confirmation."
- [ ] **Step 2: Commit**

```bash
git add README.md
git commit -m "v1.3.1: docs for profile seller and logout"
```
