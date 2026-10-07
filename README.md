# ERP Suite Starter

Modular ERP MVP foundation for small-to-mid-sized businesses, built as a TypeScript/Fastify API with a shared master-data and document engine.

> **About these docs (refine, not inflate).** The code is six TypeScript files (2,854 lines counted with `wc -l`: `src/domain/erp-service.ts` 1,717, `src/domain/models.ts` 353, `src/domain/store.ts` 270, `src/app.ts` 203, `src/server.ts` 15, `tests/erp.test.ts` 296). The onboarding guide in `docs/onboarding/` was already ~9.2k words, so it was **refined rather than expanded 5-7x**: wrong or imprecise claims were corrected, and verified findings, Goal + **Check** exercises and debugging scenarios were added. Growth is capped at roughly 1.5x; going further would mean padding. Every senior finding in `docs/onboarding/00-codebase-map.md` was reproduced against the real domain code; that section says exactly what was run.

## Included modules

- Auth and demo users with role-based access control
- Multi-company-aware company, customer, supplier, item, and warehouse master data
- CRM basics: leads and quotations
- Sales flow: quotation -> sales order -> sales invoice -> payment
- Buying flow: purchase order -> approval -> purchase receipt -> purchase invoice
- Inventory ledger, stock balance, and stock entry APIs
- Accounting journal, GL posting, trial balance, P&L, balance sheet, and aging
- Projects, tasks, and timesheets
- Comments, attachments, dashboard summaries, search, CSV exports, and audit logs

## Tech stack

- Node.js 22+
- TypeScript
- Fastify
- Vitest
- In-memory data store for rapid MVP iteration

## Run locally

```bash
npm install
npm run dev
```

The API starts on `http://localhost:3000`.

Production build:

```bash
npm run build
npm start
```

## Demo login accounts

Use `POST /auth/login` with password `password`.

- `admin@acme.local`
- `sales@acme.local`
- `purchase@acme.local`
- `inventory@acme.local`
- `accounts@acme.local`
- `projects@acme.local`
- `audit@acme.local`

The seed also creates `system@erp.local` (role `system_admin`, same password), which is the only user allowed to call `POST /companies` (`src/domain/store.ts:183-191`, `src/domain/erp-service.ts:231`).

After login, send:

- `Authorization: Bearer <token>`
- `x-company-id: <company id from GET /auth/me>` (optional: when it is omitted, `assertContextCompany` falls back to the user's first company, `src/domain/store.ts:100`)

Demo-only caveat: every session token is the fixed string `<email>-token` and is created at boot (`src/domain/store.ts:201-204`). `POST /auth/login` just looks that token up (`src/domain/erp-service.ts:189-197`). Anyone who knows an email can therefore skip login and the login rate limiter completely.

## Important implementation rules

- Stock is derived from `stock_ledger_entries`, not ad hoc quantity mutation.
- Accounting balances are derived from `gl_entries`.
- Business documents carry status, company scope, creator, and timestamps.
- Purchase approvals are enforced server-side from configurable workflow records.
- Submit actions are idempotent for already-posted ledger flows. Retrying a submit on a sales order, either invoice, a purchase order, purchase receipt, payment, journal entry or stock entry returns early. Retrying `POST /sales/quotations/:id/submit` does **not** return early: it fails with 400 `Document cannot be submitted from status submitted` (`src/domain/erp-service.ts:398-406`, `1649-1653`).

## Key endpoints

`src/app.ts` registers 64 routes (32 `app.get`, 32 `app.post`, counted with `grep -c`).

- `GET /health` (no auth)
- `POST /auth/login`
- `GET /auth/me`
- `GET|POST /companies`
- `GET|POST /customers`
- `GET|POST /suppliers`
- `GET|POST /items`
- `GET|POST /warehouses`
- `GET|POST /crm/leads`
- `GET|POST /sales/quotations`
- `POST /sales/quotations/:id/submit`
- `POST /sales/quotations/:id/convert`
- `GET|POST /sales/orders`
- `POST /sales/orders/:id/submit`
- `GET|POST /sales/invoices`
- `POST /sales/invoices/:id/submit`
- `GET|POST /buying/orders`
- `POST /buying/orders/:id/submit`
- `POST /buying/orders/:id/approve`
- `GET|POST /buying/receipts`
- `POST /buying/receipts/:id/submit`
- `GET|POST /buying/invoices`
- `POST /buying/invoices/:id/submit`
- `GET|POST /accounting/payments`
- `POST /accounting/payments/:id/submit`
- `GET|POST /accounting/journal-entries`
- `POST /accounting/journal-entries/:id/submit`
- `GET|POST /inventory/stock-entries`
- `POST /inventory/stock-entries/:id/submit`
- `GET /inventory/stock-balance`
- `GET /inventory/stock-ledger`
- `GET|POST /projects`
- `GET|POST /projects/tasks`
- `GET|POST /projects/timesheets`
- `GET|POST /documents/:entityType/:id/comments`
- `GET|POST /documents/:entityType/:id/attachments`
- `GET /dashboards/summary`
- `GET /search?q=term`
- `GET /reports/trial-balance`
- `GET /reports/profit-and-loss`
- `GET /reports/balance-sheet`
- `GET /reports/aging`
- `GET /reports/export/:collection`
- `GET /audit-logs`

## Tests

```bash
npm test
```

`tests/erp.test.ts` has six `it(...)` cases in a single `describe` block (counted). They cover:

- sales lifecycle transitions
- stock ledger correctness
- GL posting correctness
- approval enforcement
- idempotent submit behavior
- projects/search/comments/attachments/export flows

## Current limits

- Persistence is in-memory; restarting the server resets data.
- Manufacturing, assets, batch/serial tracking, and multi-currency are not fully implemented yet.
- Attachments are metadata-only hooks in this starter.
- There is no negative-stock guard and no cancellation or reversal flow. `DocumentStatus` includes `"cancelled"` and `"approved"`, but no code ever assigns either status (checked with `grep`).
- The submit paths have known partial-failure and dedupe gaps. See "Verified senior findings" in `docs/onboarding/00-codebase-map.md`.
- Background jobs and a frontend UI are planned next layers rather than part of this initial backend foundation.
