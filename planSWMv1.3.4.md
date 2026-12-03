# ShopWithMe v1.3.4: One-Button Refund Start (Implementation Plan)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Status:** Waiting for owner approval. Do not start Task 1 until the owner approves this plan.

**Goal:** On the web Refunds page (Order Support), a buyer with no refund history no longer sees an empty history box plus a refund form for every purchased item. They see one **Request a refund** button. The forms appear only after they click it.

**Architecture:**
- **Web only:** one boolean state in `apps/web/pages/refunds.js` that decides whether the request forms are shown.
- No backend, API, mobile or CSS changes. Reuse the existing `utility-empty-state` box and `seller-button seller-button--primary` button.

**Tech Stack:** Next.js 16 pages router, React state.

## Global Constraints

- **No new dependencies, components or styles.**
- **Unchanged when history exists:** a buyer who has at least one refund request sees the page exactly as today.
- **Deep link still works:** the "Request refund" link on Orders (`/refunds?orderItem=<id>`) opens the forms straight away, with that item first and highlighted, as today.
- **Never a dead-end button:** if no items can be refunded, show the existing "No order items available / View orders" message instead of the button.
- **Accessibility:** a real `<button type="button">`. After clicking, move focus to the "Request a refund" heading so keyboard and screen-reader users land on the forms.
- **Starting point:** work on branch `refund-one-button`, created from `master`. Ask the owner before merging to `master`.

## Behaviour

| Buyer state | What the page shows |
|---|---|
| No refund history, has refundable items, no `?orderItem` | One box: "You haven't requested any refunds yet." plus a **Request a refund** button. Forms are hidden. |
| Same, after clicking the button | The button box goes away. The existing "Request a refund" section with its forms appears. |
| No refund history, arrived via `?orderItem=<id>` | Forms are shown straight away (as today). |
| No refund history, nothing refundable | The existing "No order items available / View orders" message. No button. |
| Has refund history | Unchanged: history list plus forms. |
| Submits the first request | History list appears with the new request (as today). |

## Review Focus

1. **`router.query` is empty on the first render** in the Next pages router. The deep-link check must use the query after the router is ready, or the forms stay hidden when arriving from Orders. Check in Task 1 Step 3.
2. **Item highlighting.** With `?orderItem`, the matching item is still sorted first and has `is-highlighted`.
3. **No layout jump for buyers with history.** Their page renders the same markup as before.

---

### Task 1: Web Refunds page, one button when there's no history

**Files:**
- Modify: `apps/web/pages/refunds.js`

- [ ] **Step 1: Branch.** `git switch -c refund-one-button`
- [ ] **Step 2: Add the state and the rule.**
  - `const [showRequestForm, setShowRequestForm] = useState(false);`
  - `const formsOpen = refunds.length > 0 || showRequestForm || Boolean(router.query.orderItem);`
- [ ] **Step 3: Change the render.**
  - When `refunds.length === 0`, replace the history panel's empty state with:
    - `eligibleItems.length > 0 && !formsOpen`: "You haven't requested any refunds yet." and `<button type="button" className="seller-button seller-button--primary" onClick={…}>Request a refund</button>`. The click sets `showRequestForm` to true and focuses the request heading (via a `ref` on its `<h2>` with `tabIndex={-1}`).
    - `eligibleItems.length === 0`: the existing "No order items available / View orders" message, and the request section is not rendered.
  - Render the "Request a refund" section only when `formsOpen`.
  - Check: open `/refunds?orderItem=<id>` directly (full reload). The forms show and the item is highlighted.
- [ ] **Step 4: Browser check** with a buyer account that has no refunds:
  - `/refunds`: only the button is shown, with no forms.
  - Click it: the forms appear and focus moves to the "Request a refund" heading.
  - Submit one request: the history list shows it, and the forms stay visible.
  - Reload: page looks as it does today for a buyer with history.
  - From Orders, click "Request refund" on an item: the forms show straight away, with that item highlighted.
  - At 360px width: no horizontal scroll.
- [ ] **Step 5: Run the tests.** `npm --prefix backend test`: all pass (no backend change expected).
- [ ] **Step 6: Commit**

```bash
git add apps/web/pages/refunds.js
git commit -m "feat(web): one Request a refund button before the first refund"
```

- [ ] **Step 7: Ask the owner** before merging `refund-one-button` into `master`.
