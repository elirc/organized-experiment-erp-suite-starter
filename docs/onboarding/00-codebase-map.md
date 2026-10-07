# Codebase Map

> **Scope of this guide.** The onboarding docs were refined, not inflated: the codebase is 6 TypeScript files and 2,854 lines, and the guide was already ~9.2k words. Expansion is capped at roughly 1.5x. New material is limited to corrections, file:line traces, the verified findings table, Goal + **Check** exercises (in `01-reading-order.md`) and debugging scenarios. Anything beyond that would be padding.

## What kind of application this is

This repository is a backend-first ERP starter built with TypeScript and Fastify. It exposes HTTP endpoints for CRM, sales, buying, inventory, accounting, projects, comments, attachments, reporting, and audit logs.

Observed from code:

- There is no frontend in this repo today.
- Persistence is in-memory, not a database.
- Most business behavior is concentrated in one domain service class.

Inference / likely intent:

- This is meant as an MVP foundation or learning scaffold, not a production-finished ERP.
- The code is organized to keep the HTTP layer thin and put business rules in one place.

## Major architectural layers

### 1. Process entry

- `src/server.ts` starts the Fastify server.
- It is intentionally tiny. That is a good sign: bootstrapping is separated from business logic.

### 2. HTTP and API composition

- `src/app.ts` builds the Fastify app, creates the store and service, registers routes, extracts auth context, and maps errors to HTTP responses.
- This is the main runtime boundary between outside callers and the domain code.

### 3. Domain and application logic

- `src/domain/erp-service.ts` holds the bulk of the rules:
  - validation
  - role checks
  - document state transitions
  - stock posting
  - GL posting
  - report derivation
  - comments, attachments, search, exports
- If you want to understand behavior, this is the center of gravity.

### 4. Domain model and contracts

- `src/domain/models.ts` defines the shared types for roles, documents, ledgers, projects, comments, and the overall `ERPState`.
- It shows what the system considers a “thing” and which invariants are supposed to exist.

### 5. Persistence and bootstrapping

- `src/domain/store.ts` is an in-memory store with helper methods for IDs, timestamps, numbering, company scoping, and demo seed data.
- In a larger system this layer would usually become a database adapter or repository layer.

### 6. Behavioral specification

- `tests/erp.test.ts` is not production code, but it is important for onboarding.
- It demonstrates the flows the codebase currently treats as critical:
  - quote to cash
  - stock ledger posting
  - GL correctness
  - approvals
  - idempotent submit behavior

## Major runtime boundaries

In this repo, the important boundaries are simpler than in a typical larger application:

- Client or test caller -> HTTP API
- HTTP API -> domain service
- Domain service -> in-memory store
- Domain service -> derived reports and ledger views

Observed from code:

- There is no database boundary yet.
- There are no background jobs, queues, websockets, caches, or external integrations yet.

Inference / likely intent:

- The code is organized so those boundaries could be added later without rewriting every route.
- The service class is acting as an application-service layer that would likely remain even if persistence changes.

## Most important directories

### `src/`

Top-level production code.

### `src/domain/`

The core of the system. This directory owns:

- types and contracts
- persistence state shape
- business workflows
- invariants around stock, GL, approvals, and document status

### `tests/`

High-value integration-style tests that exercise major flows through the Fastify app.

### `docs/onboarding/`

The onboarding docs you are reading now. These are meant to explain how to think about the code, not just where files are.

## How data flows through the app

The common flow is:

1. A request enters through a Fastify route in `src/app.ts`.
2. `getContext` extracts the bearer token and optional `x-company-id`.
3. `ERPService.authenticate` turns that into a `RequestContext`.
4. The route calls a service method like `createSalesInvoice` or `submitPurchaseReceipt`.
5. The service:
   - checks roles first. Every `create*` method calls `requireRoles` before `schema.parse`, as in `createSalesInvoice` at `src/domain/erp-service.ts:498-499`. `approvePurchaseOrder` is the one exception: it loads the document and workflow before the role check (`:648-654`).
   - validates input with `zod`
   - looks up related entities
   - mutates the in-memory store
   - posts stock and/or GL entries when needed
   - returns a plain object response
6. The route returns the result.
7. If anything throws, `app.ts` maps the error string to an HTTP status.

Example: purchase receipt submit

1. `POST /buying/receipts/:id/submit` hits `src/app.ts:101-103`.
2. `ERPService.submitPurchaseReceipt` (`src/domain/erp-service.ts:694`) checks roles, then loads the receipt with `findDocument` (`:696`). If it is already `submitted`, it returns early (`:697-699`).
3. It changes status to `submitted` (`:702`). This happens **before** the per-line validation, which matters (see finding F3 below).
4. It posts stock ledger entries for each line (`:706-719`). A line without `warehouseId` throws at this point (`:707-709`).
5. It posts GL entries to `Inventory Asset` and `Goods Received Not Billed` (`:721-734`).
6. Stock balance and trial balance later read from those ledger entries rather than from separate mutable totals (`stockBalance` at `:1229`, `trialBalance` at `:1258`).

That last point is one of the most important design ideas in the repo.

## Key concepts and invariants

### Company scoping matters everywhere

- Nearly every entity carries `companyId`.
- Requests are authenticated into a `RequestContext` with a single active company.
- Many queries filter through `byCompany`.

Practical lesson:

- If you add a new entity or endpoint, company scoping is not optional. It is part of correctness, not just access control.

### Business documents have lifecycles

- Documents like quotations, sales orders, invoices, purchase orders, and stock entries have statuses.
- Submit actions usually move a document from `draft` to a later state and trigger side effects.

Practical lesson:

- Status transitions are where hidden bugs appear, because they often trigger ledgers, approvals, or related document updates.

### Stock is derived, not manually maintained

- Stock balance is computed from `stockLedgerEntries`.
- Sales orders also affect “available” quantity through reservation logic.

Practical lesson:

- If you change stock by writing a direct quantity field somewhere, you are probably breaking the system model.

### Accounting is derived from GL entries

- Trial balance, P&L, and balance sheet all read from `glEntries`.
- Invoices and payments post GL entries as side effects of submit actions.

Practical lesson:

- When changing accounting logic, always think in terms of journal effects first and reports second.

### Submit behavior is meant to be idempotent

- `postStock` and `postGL` try to avoid double-posting identical entries.
- Several submit methods return early if a document is already submitted.
- The early return is what makes the repo's idempotency test pass. The second `submitSalesInvoice` call in `tests/erp.test.ts:184-185` exits at `src/domain/erp-service.ts:526-528` and never reaches `postGL` again.
- The helper dedupe compares field values only, with no line identity: `postGL` checks `:1593-1603` and `postStock` checks `:1552-1561`. As a result, two genuinely identical lines in one voucher are collapsed into one (findings F4 and F5).

Practical lesson:

- Retry safety matters in distributed systems, even in a small MVP.

## Where a junior dev should be careful

- Do not update inventory or balances directly when the code expects them to be derived from ledgers.
- Do not add an endpoint without checking auth, company scoping, and role requirements.
- Do not change a document status without tracing which side effects are supposed to happen with that transition.
- Be careful with “simple” report changes. Many report values are downstream of ledger rules, not local calculations.
- Be cautious around error handling. Right now HTTP status mapping depends on matching text inside thrown error messages.

## Big picture risks and complexity hotspots

### The service class is doing a lot

Observed from code:

- `src/domain/erp-service.ts` owns validation, authorization, orchestration, ledger posting, reports, and some formatting.

Risk:

- This makes the file high leverage but also easy to overgrow into a maintenance bottleneck.

### Persistence and mutation are tightly coupled

Observed from code:

- The store exposes raw arrays, and service methods mutate them directly.

Risk:

- That is fine for an MVP, but it makes transaction boundaries, rollback, and concurrency harder later.

### Some logic is heuristic rather than strongly modeled

Observed from code:

- Account categories are inferred from account-name strings in `accountCategory`.
- Error handling in `app.ts` infers HTTP status from message text.

Risk:

- Small renames can accidentally change accounting classification or HTTP behavior.

### Cross-module flows are where most bugs will hide

Examples in this repo:

- quotation -> sales order -> sales invoice -> payment
- purchase receipt -> inventory + GRNI
- sales invoice -> receivable + revenue + COGS + inventory reduction

If you want to build programming judgment here, trace those flows end to end instead of studying one method in isolation.

## Verified senior findings

**How these were verified.** No `node_modules` exist, so the Vitest suite (`npm test`) was **not run**. Instead, `src/domain/store.ts`, `erp-service.ts` and `models.ts` were copied unchanged into a scratch folder. The only edit was rewriting the `./x.js` imports to `./x.ts` (confirmed with `diff --strip-trailing-cr`). Two stubs replaced the dependencies:

- `uuid` became `crypto.randomUUID`.
- `zod` became a chainable no-op whose `.parse()` returns its input unchanged. **Validation and `.default()` values are therefore not applied in this harness**, so every call passes `currency` explicitly.

A 16-case `node:test` file then drove the real `ERPService` directly:

- `node --experimental-strip-types --test` **fails** on Node 22.16 with `ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX`. The cause is the TypeScript parameter property `constructor(private readonly store: ERPStore) {}` at `src/domain/erp-service.ts:177`.
- `node --experimental-transform-types --test` gives **16 pass, 0 fail**.

`src/app.ts` imports Fastify, so it could not be loaded. Its error-mapping expression (`src/app.ts:184-194`) was copied verbatim into the test as a pure function instead.

| # | Finding | Evidence | Reproduced result |
|---|---|---|---|
| F1 | Bearer tokens are fixed strings `<email>-token` created at boot. `authenticate` accepts them without `login` ever being called, so the IP rate limiter in `app.ts:22-35` protects nothing. | `store.ts:201-204`, `erp-service.ts:200-216` | `authenticate("admin@acme.local-token")` returned the admin context |
| F2 | `submitStockEntry` sets `status = "submitted"` before validating warehouses. When validation throws, the entry is left `submitted` with no ledger rows, and a retry hits the early return. | `erp-service.ts:941-943`, `947`, `951-953` | transfer without `toWarehouseId`: throws, status `submitted`, retry succeeds, 0 stock-ledger rows |
| F3 | `submitPurchaseReceipt` has the same order problem, plus a partial post: lines before the bad one are already stocked, and the GL is never posted. | `erp-service.ts:697-699`, `702`, `706-719`, `721` | 2-line receipt with second line missing warehouse: 1 stock row, 0 GL rows, retry is a no-op |
| F4 | `postGL` dedupes by value equality, so a balanced journal entry with two identical lines posts unbalanced. | `erp-service.ts:865-869` (balance check), `1593-1607` | lines `Bank 50 Dr`, `Bank 50 Dr`, `Retained Earnings 100 Cr` produce trial balance debit 50 and credit 100 |
| F5 | `postStock` has the same value-equality dedupe. An invoice with two identical lines books COGS for both but moves stock once. | `erp-service.ts:550-579`, `1552-1564` | COGS debit 70, a single stock row of `-1` |
| F6 | There is no negative-stock guard on sales invoice submit. The existing sales-lifecycle test does this silently: it invoices 2 units with no prior receipt (`tests/erp.test.ts:60-67`). | `erp-service.ts:568-579` | stock balance quantity `-1` |
| F7 | A payment can reference a **draft** invoice. `applyPaymentToReference` never checks invoice status, so the invoice becomes `paid` while AR was never debited. | `erp-service.ts:1430-1441` | invoice status `paid`, `Accounts Receivable` balance `-75` |
| F8 | Dashboard receivables and aging include draft invoices, because `outstandingAmount` is set to `total` at create time. | `erp-service.ts:514`, `1160`, `1345-1346` | `receivablesOutstanding` 75 with only a draft invoice |
| F9 | Converting a quotation has no status guard, so converting a `completed` quotation creates a second sales order. | `erp-service.ts:408-436` | 2 sales orders from one quotation |
| F10 | A receipt line with `rate: 0` puts 0 into the GL (`receipt.total`) but values stock at `line.rate \|\| item.purchasePrice`, because `0 \|\| 30` evaluates to 30. | `erp-service.ts:712`, `721-726` | stock value 60, `Inventory Asset` debit 0 |
| F11 | `purchaseOrderId` on receipts and purchase invoices is stored but never looked up. A receipt can cite a nonexistent or unapproved PO, which bypasses the approval workflow. | `erp-service.ts:107`, `683`, `758` | `purchaseOrderId: "no-such-po"` accepted |
| F12 | `accountCategory` classifies accounts by substring: `"Cash"` becomes `expense` and `"Bank Charges"` becomes `asset`. | `erp-service.ts:1701-1716` | asserted both |
| F13 | `csvCell` quotes values but does not neutralise leading `=`, `+`, `-` or `@` (CSV/formula injection into spreadsheet tools). | `erp-service.ts:1424-1428` | `=HYPERLINK("x")` is exported as `"=HYPERLINK(""x"")"` |
| F14 | The string-based status map sends bad credentials (`Invalid credentials`) and `Unknown user` to **400**, not 401. `Session not found` maps to **404** because it contains `not found`. | `app.ts:184-194`, `erp-service.ts:186`, `191`, `212` | asserted on a verbatim copy |
| F15 | `approvePurchaseOrder` loads the document before the role check, so a non-approver can tell valid IDs from invalid ones (404 vs 403). | `erp-service.ts:647-654` | `sales_user` probing a random ID gets `Document not found` |

Read-only observations (not executed):

- Every `ERPService` method is synchronous. `grep` finds no `await`, `async` or `Promise` in `erp-service.ts` or `store.ts`; the only match is the word "awaiting" at `:656`. Within one Node process two requests therefore cannot interleave inside a submit, so the race-condition worries in `02-review-checklists.md` become real only once persistence turns async.
- `timesheetSchema` accepts any `userId` (`erp-service.ts:169`), and `createTimesheet` never checks it (`:1051-1062`). A project user can log hours for anyone.
- `createCustomer` and `createSupplier` derive default codes from a count (`:268`, `:292`), and nothing enforces uniqueness of codes or SKUs.
- `rateLimitLogin` keys on `request.ip`, counts successful logins too, and never prunes `authAttempts` (`app.ts:12`, `22-35`).

## Debugging scenarios

| Symptom | Where to look | Cause |
|---|---|---|
| A stock entry shows `submitted` but stock balance is unchanged, and resubmitting "works" with no effect | `submitStockEntry` (`erp-service.ts:938-1004`) | status set at `:947` before the warehouse check threw; the early return at `:941` hides it (F2) |
| Trial balance debits ≠ credits after a journal entry that passed the "must balance" check | `postGL` dedupe `:1593-1607` | two identical lines collapsed (F4) |
| A stock value differs from `Inventory Asset` in the trial balance | `submitPurchaseReceipt` `:712` vs `:724` | `rate` 0 falls back to `purchasePrice` for stock only (F10); or a sales invoice line had no `warehouseId`, so COGS posted but stock did not (`:568-571`) |
| Login with a wrong password returns 400 instead of 401 | `app.ts:185-194` | `"Invalid credentials"` matches none of the 401 strings (F14) |
| Endpoint returns 403 `Forbidden company scope` for a valid user | `store.ts:99-106` | `x-company-id` names a company that is not in `user.companyIds` |
| `system@erp.local` gets 403 on `GET /customers` | `erp-service.ts:256` | `system_admin` is not in that role list. In fact `system_admin` appears only in `listCompanies` and `createCompany` (`:226`, `:231`) |
| Dashboard shows receivables but aging/trial balance has no AR | `dashboard` `:1160` | draft invoices counted (F8) |
| `GET /reports/export/foo` returns 400 | `getCollectionRows` `:1419-1420` | `Unknown export collection`; valid names are the 12 `case` labels at `:1395-1418` |
| `POST /documents/lead/:id/comments` returns 400 `Entity type not supported` | `ensureEntityBelongsToCompany` `:1524-1541` | `lead`, `payment_entry`, `journal_entry`, `stock_entry` and `timesheet` are not in the map |
