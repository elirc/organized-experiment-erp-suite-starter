# Reading Order

This repo is small, so the goal is not to read everything in order. The goal is to build a correct mental model in layers.

## Stage 0: Start with the shape of the system

Read:

- `README.md`
- `docs/onboarding/00-codebase-map.md`

Why this comes first:

- You need the vocabulary before you need the implementation.
- The repo mixes many ERP modules into one service file, so a high-level map prevents early confusion.

Try to learn:

- what the product does
- what is and is not present in this repo
- where the main architectural boundaries are

Checkpoint:

- After this stage, you should understand that this is a backend-only ERP starter with thin routes, a large service layer, and an in-memory store.

## Stage 1: Learn the shared language of the codebase

Read:

- `src/domain/models.ts`
- `docs/onboarding/files/src/domain/models.ts.md`

Why this comes before logic files:

- Types tell you what concepts exist and which invariants the code is trying to preserve.
- Without this file, the service methods can feel like a wall of business logic.

Try to learn:

- the main domain entities
- the document types and status model
- how `ERPState` is shaped
- what information belongs in `RequestContext`

Checkpoint:

- After this stage, you should be able to explain what a sales invoice, purchase receipt, stock ledger entry, and GL entry each represent in this codebase.

## Stage 2: Learn where state lives and how it starts

Read:

- `src/domain/store.ts`
- `docs/onboarding/files/src/domain/store.ts.md`

Why this comes before the service:

- The service mutates store state everywhere.
- If you do not understand how state is laid out and seeded, the service methods are harder to reason about.

Try to learn:

- how IDs and timestamps are created
- how document numbering works
- how company scoping is enforced
- what demo data exists by default

Checkpoint:

- After this stage, you should understand why every request eventually depends on `ERPStore` state and why tests can create a fresh app for isolation.

## Stage 3: Learn the API boundary

Read:

- `src/app.ts`
- `docs/onboarding/files/src/app.ts.md`

Why this comes before the big service file:

- This file gives you the route surface and shows how requests enter the system.
- It also shows a deliberate design choice: routes are mostly thin delegates into service methods.

Try to learn:

- how auth context is created
- how company selection works
- what the major route groups are
- how errors become HTTP responses

Checkpoint:

- After this stage, you should be able to point to the entry route for each major business flow.

## Stage 4: Read the core business engine in passes, not all at once

Read:

- `src/domain/erp-service.ts`
- `docs/onboarding/files/src/domain/erp-service.ts.md`

Suggested passes:

1. Read the top section with validation schemas and auth helpers.
2. Read the sales flow methods.
3. Read the buying and inventory methods.
4. Read the accounting and reporting methods.
5. Read the helper methods at the bottom.

Why this stage is last among production files:

- This file is the densest and most interconnected file in the repo.
- It makes more sense once you already know the models, store, and route boundary.

Try to learn:

- how a create method differs from a submit method
- which transitions trigger stock posting
- which transitions trigger GL posting
- where idempotency is enforced
- how reporting depends on ledgers rather than direct totals

Checkpoint:

- After this stage, you should be able to explain the full flow of at least one sales transaction and one purchasing transaction.

## Stage 5: Read the tests as executable documentation

Read:

- `tests/erp.test.ts`

Why this comes after the implementation:

- The tests are easier to learn from once you already know what the routes and service methods mean.
- They act as “what behavior matters most” documentation.

Try to learn:

- which flows the code treats as essential
- what invariants are asserted in tests
- how the app is exercised end to end

Checkpoint:

- After this stage, you should understand what a safe change needs to preserve.

## Suggested tracing exercises

### Exercise 1: Trace login and company scoping

Trace:

- `POST /auth/login`
- `GET /auth/me`
- one authenticated request that uses `x-company-id`

You should notice:

- login is separate from per-request company scoping
- `RequestContext` is the object that carries runtime identity into service logic

### Exercise 2: Trace one quote-to-cash path

Trace:

- create quotation
- submit quotation
- convert to sales order
- submit sales order
- create sales invoice
- submit sales invoice
- create and submit payment

You should notice:

- some methods create records
- some methods transition state
- some methods also create ledger side effects

### Exercise 3: Trace one stock-affecting path

Trace:

- create purchase receipt
- submit purchase receipt
- read stock ledger
- read stock balance

You should notice:

- the stock balance is computed from ledger entries
- ledger writes happen during submit, not during create

### Exercise 4: Trace one permission rule

Trace:

- create a purchase order over the approval threshold
- submit it
- try approval as purchase user
- approve it as company admin

You should notice:

- authorization is enforced in the service, not just by route naming
- business rules and permission rules are coupled at important transitions

## What to do after the first reading pass

Once you finish the stages above, do one of these:

- Add a tiny feature, like a new report export target.
- Add a missing test around an obvious edge case, like overpayment or negative stock.
- Refactor one repeated pattern only after you can describe the invariant it protects.

That last point matters. In this codebase, a “cleanup” can easily break a business rule if you do not first understand why the current duplication exists.

## Exercise ladder (junior to senior)

Each rung has a **Goal** and a **Check**. A Check is something you can confirm by reading the cited lines or by running code, not just by agreeing with it.

**How to run Checks without installing anything.** `node --experimental-strip-types` cannot load `erp-service.ts`, because the parameter property at `src/domain/erp-service.ts:177` is unsupported in strip-only mode. `node --experimental-transform-types` (Node 22.7+) can load it. Set up a scratch harness:

1. Copy `src/domain/*.ts` into a scratch folder.
2. Rewrite `from "./models.js"` and `from "./store.js"` to `.ts`.
3. Add a stub `node_modules/uuid` exporting `v4 = () => crypto.randomUUID()`.
4. Add a stub `node_modules/zod` whose builders are chainable no-ops and whose `.parse` returns its input.

The stub turns off validation and defaults, so pass every field yourself (including `currency`). Anything that needs `src/app.ts` (Fastify) or the real Vitest suite needs `npm install` first.

### Rung 1: arithmetic of the existing tests (junior)

- **Goal:** Explain why `tests/erp.test.ts:136-137` expects a trial-balance debit and credit total of 310.
- **Check:** Sum the postings by hand.
  - The receipt of 3 units at 30 posts Inventory Dr 90 / GRNI Cr 90 (`erp-service.ts:721-734`).
  - The invoice of 2 units at 75 posts AR Dr 150 / Sales Cr 150 (`:535-548`).
  - COGS is 2 × `standardCost` 35 = 70, posted as COGS Dr 70 / Inventory Cr 70 (`:550-566`).
  - 90 + 150 + 70 = 310 on each side. Then derive `assets: 170`: Inventory 90 − 70 = 20, plus AR 150. Derive `equity: 80` from `balanceSheet` adding `netProfit` (`:1320-1325`).

### Rung 2: document numbering (junior)

- **Goal:** Predict the first two sales-invoice numbers of a fresh store.
- **Check:** `nextNumber` increments the counter and then pads to 5 digits (`store.ts:83-88`), so the numbers are `SINV-00001` and `SINV-00002`. This was run in the harness and passed.

### Rung 3: auth without login (junior to mid)

- **Goal:** Show that `POST /auth/login` is not required to call the API.
- **Check:** Read `store.ts:201-204`, then call `service.authenticate("admin@acme.local-token")`. It returns the admin context (finding F1, run and passed). Write down which line you would change to issue random tokens per login.

### Rung 4: which submits are idempotent (mid)

- **Goal:** List every `submit*` method and say whether a retry returns early.
- **Check:** `grep -n "ensureDraftLike" src/domain/erp-service.ts` finds 9 call sites plus the definition at `:1649`. Of the nine methods, eight have an early-return guard just above the call (`:470`, `:526`, `:625`, `:697`, `:774`, `:841`, `:888`, `:941`). `submitQuotation` (`:398-406`) does not, so a second submit throws `Document cannot be submitted from status submitted`, which maps to 400.

### Rung 5: status-before-validation (mid)

- **Goal:** Find every submit that assigns `status = "submitted"` before a check that can throw.
- **Check:** There are two: `submitStockEntry` (assigns at `:947`, throws at `:952/969/980/991`) and `submitPurchaseReceipt` (assigns at `:702`, throws at `:708`). Reproduce both in the harness (findings F2 and F3; run and passed). Then propose the fix of validating all lines first and mutating status last. Check the fix by re-running the same two cases and expecting status `draft` after the throw.

### Rung 6: dedupe that is too broad (mid to senior)

- **Goal:** Explain why value-equality dedupe in `postGL`/`postStock` is wrong for a journal with repeated lines.
- **Check:** In the harness, submit a journal `Bank 50 Dr`, `Bank 50 Dr`, `Retained Earnings 100 Cr`. The trial balance comes out debit 50 / credit 100 (F4, run and passed). Design the replacement: key postings by `(voucherId, lineIndex)`, or rely only on the document-status guard. Name which existing test would still pass under each design (`tests/erp.test.ts:172-198` passes under both, because the second submit already exits at `:526-528`).

### Rung 7: payment integrity (senior)

- **Goal:** List the checks `submitPayment` should make on its reference, and prove one is missing.
- **Check:** Read `applyPaymentToReference` (`:1430-1449`). Nothing checks that the invoice is submitted, that `partyId` matches the invoice's customer or supplier, or that `direction` matches `referenceType`. Overpayment is also unchecked: `Math.max(0, …)` clamps the outstanding amount, but the GL still posts the full amount (`:850`, `:1438`). Reproduce the draft-invoice case (F7, run and passed: AR balance −75).

### Rung 8: approval bypass (senior)

- **Goal:** Decide whether the PO approval workflow (`:604`, `:630-637`, `:647-664`) actually gates anything downstream.
- **Check:** `createPurchaseReceipt` and `createPurchaseInvoice` accept any `purchaseOrderId` string without a lookup (`:683`, `:758`). Receiving goods against a `pending_approval` PO, or a nonexistent one, therefore succeeds (F11, run and passed with `"no-such-po"`). Write the guard, then write the Vitest case you would add to `tests/erp.test.ts`. That case cannot be run here because it needs dependencies.
