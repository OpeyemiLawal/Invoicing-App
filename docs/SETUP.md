# Setup guide

How to run the Tailor Business Management System locally and connect it to Supabase.
For product scope and rules, see the root `README.md`.

## 1. Requirements

| Tool | Version | Why |
|---|---|---|
| Node.js | 20.9 or newer | Runs Next.js |
| pnpm | 10 | Package manager (`corepack enable` installs it) |
| Docker Desktop | running | Only needed for the local database tests |
| Supabase CLI | installed with `pnpm install` | Migrations and tests (`pnpm exec supabase …`). CLI v3 targets the **local** stack by default; add `--remote` for your hosted project. |

## 2. Supabase project (one-time, in the dashboard)

1. **Turn off public sign-ups**: Authentication → Sign In / Providers → turn off *Allow new users to sign up*.
2. **Create the owner account**: Authentication → Users → *Add user* → email + strong password (at least 8 characters).
3. **URLs**: Authentication → URL Configuration
   - Site URL: `http://localhost:3000` (change to the production URL when you deploy)
   - Redirect URLs: add `http://localhost:3000/**` (and later `https://<your-domain>/**`)
4. **Password-reset email**: Authentication → Emails → *Reset Password* template. Replace the link with:
   ```html
   <a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=/reset-password">Choose a new password</a>
   ```
   The same template is in `supabase/templates/recovery.html`.
5. **Before going live**: set up custom SMTP (Authentication → Emails → SMTP). Supabase's built-in email only sends a few messages per hour.

The storage bucket is created by a migration. You do not create it by hand.

## 3. Environment variables

```bash
cp .env.example .env.local
```

| Variable | Where to find it |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Project Settings → API → Project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Project Settings → API Keys → Publishable key (older projects: `anon` key) |
| `NEXT_PUBLIC_SITE_URL` | `http://localhost:3000` locally; your real URL in production |

Never add the service-role / secret key. The app does not use it.

## 4. Apply the database migrations

```bash
pnpm install
pnpm exec supabase login
pnpm exec supabase link --project-ref <your-project-ref>   # ref = the part before .supabase.co
pnpm db:push                                               # = supabase db push --remote (applies supabase/migrations/*)
```

## 5. Run the app

```bash
pnpm dev        # http://localhost:3000
```

First sign-in: you'll be asked for your business name once (`/setup`), then land on the dashboard.

## 6. Checks and tests

| Command | What it checks |
|---|---|
| `pnpm typecheck` | TypeScript |
| `pnpm lint` | ESLint |
| `pnpm test` | Unit tests (money, dates, validation, filters, redirect safety, security headers, logos) |
| `pnpm build` | Production build |
| `pnpm check` | All of the above |
| `pnpm db:start` then `pnpm db:test` | **Database tests** (pgTAP) against a local Supabase in Docker |
| `pnpm test:e2e` | **End-to-end tests** in a real browser against the local Supabase (below) |

### Database tests (`supabase/tests/database`)

| File | Covers |
|---|---|
| `01_access_boundaries` | Owner A can't read, change or upload into owner B's business; signed-out visitors see nothing |
| `02_customers_measurements_orders` | Measurement history, order numbering, totals, status rules |
| `03_invoices_payments_receipts` | Invoice maths, payments, one receipt per payment, overpayment, reversals, immutability |
| `04_dashboard` | Every dashboard number, and that one business never sees another's |
| `05_security_review` | RLS on every table, no access for signed-out visitors, only the expected functions callable, private storage |

They run in a transaction and never touch your hosted project. Stop the local stack afterwards with `pnpm exec supabase stop`.

### End-to-end tests (`e2e/`)

They run the README §10 workflow (customer → measurements → order → invoice → ₦40,000 + ₦30,000 + final payment → receipts and PDFs → delivery → another owner is blocked), then accessibility (axe, WCAG 2.1 AA), phone/tablet/desktop layout and keyboard checks.

They only run against the **local** Supabase stack: they refuse any other address.

```bash
pnpm db:start                          # Docker Desktop must be running
pnpm exec supabase status              # shows the local URL and keys
cp .env.e2e.example .env.e2e           # fill in: API URL, Publishable key, Secret key (local ones)
pnpm exec playwright install chromium  # first time only
pnpm test:e2e                          # starts its own app server on port 3100
```

- Each run creates two new throwaway owners in the local stack.
- To test a production build instead: `pnpm build` with the same local `NEXT_PUBLIC_*` values, then `E2E_SERVER=start pnpm test:e2e`.
- Report: `pnpm exec playwright show-report e2e/report`.

## 7. Database (Milestone 1)

| Migration | Creates |
|---|---|
| `20261210120000_foundation.sql` | `business_settings`, `profiles`, `set_updated_at()`, `handle_new_user()` trigger, `current_business_id()`, `create_business()`, privileges, RLS policies |
| `20261210120100_storage_business_assets.sql` | Private `business-assets` bucket (PNG/JPEG/WebP, 2 MB) + storage policies |
| `20261210180000_invoices_payments_receipts.sql` | **Milestone 3:** `invoices`, `invoice_items`, `payments`, `payment_reversals`, `receipts`, views `invoices_with_balance`, `payments_with_status`, `customer_balances`, invoice/payment functions, RLS. Also widens `document_counters`, adds `orders (business_id, customer_id, id)` unique key and an order-cancellation guard. |
| `20261210150000_customers_measurements_orders.sql` | **Milestone 2:** `customers`, `measurement_templates`, `measurement_profiles`, `measurement_values`, `orders`, `order_items`, `document_counters`, view `orders_with_totals`, write functions, RLS |
| `20261212150000_auto_invoice_orders.sql` | Every new order gets a draft invoice automatically; editing the order updates it, cancelling discards it |
| `20261222060000_backfill_order_invoices.sql` | One-time: adds the draft invoice to open orders that never had one |

**Scoping model:** every business table has a `business_id`. `business_settings.id` is the business id. A user's business is found through `profiles.business_id` by `current_business_id()`, which every RLS policy uses. Staff accounts later = more profiles on the same business, no data migration.

**Key protections**
- RLS is on for both tables. Signed-out visitors have no table access.
- Owners cannot insert or delete businesses directly, change a business id, or move their profile to another business (column-level grants).
- A business is created only through `create_business()`, once per user, in one transaction.
- Logos live in `<business_id>/…` in a private bucket. Policies allow access only to your own folder. The app shows logos through 1-hour signed links. Uploads are checked by their actual bytes, so a renamed file is rejected, and SVG is not allowed.

### Milestone 2 data rules

| Rule | How the database enforces it |
|---|---|
| Measurement history is permanent | `measurement_profiles` / `measurement_values` have triggers that block every UPDATE, DELETE and TRUNCATE (even by the database owner). "Editing" records a new dated set. |
| Renaming/hiding a field never changes history | Each value stores a snapshot of the field name and unit. Fields are hidden (`archived_at`), never deleted. |
| Orders keep their measurement set | `orders.measurement_profile_id` never changes automatically; a composite foreign key requires the set to belong to the order's customer. |
| Order numbers | `ORD-YYYY-NNNN`, issued by `create_order()` from a row-locked counter per business and year (restarts every 1 January, Lagos time). Unique constraints on `(business_id, order_number)` and `(business_id, order_year, order_seq)`. A repeated submit with the same request id returns the first order. |
| Exact totals | `order_items.line_total` = `quantity × unit_price` (generated `numeric` column); order totals come from the `orders_with_totals` view. `unit_price` and measurement `value` are unconstrained `numeric` with CHECK constraints (`= round(x, 2)` / `round(x, 1)`), so extra decimals are rejected on every write path, never silently rounded. |
| Dates | `order_date` and `expected_delivery_date` are `date` (no time zone). |
| Customers | Name and gender (male/female) required; phone optional. Never deleted. Archiving sets `archived_at` and is reversible; archived customers keep all orders and history but can't get new orders or measurements until restored (the check locks the customer row, so a simultaneous archive can't slip an order through). The app warns (doesn't block) when another customer has the same name or phone. |
| Status workflow | Pending → In Progress → Completed → Delivered, one step back allowed, Cancel until Delivered. Delivered and Cancelled are final (enforced by a trigger). |
| Cross-business safety | Every table has `business_id` + RLS; composite foreign keys make it impossible to link records from another business. |

### Milestone 3 financial rules

| Rule | How the database enforces it |
|---|---|
| Draft → issued | Drafts are editable and have no number. `issue_invoice()` assigns `INV-YYYY-NNNN`, totals the items in `numeric`, and freezes snapshots of the business (incl. the exact **logo path**), customer and items. |
| Issued documents can't change | Triggers block UPDATE/DELETE/TRUNCATE of issued invoices, their items, payments, reversals and receipts, even for the database owner. The only change allowed is issued → void. |
| Balance is never stored | `invoices_with_balance` calculates amount paid (non-reversed payments) and balance; status (Unpaid / Partially Paid / Paid / Overdue) is derived from these and the due date. |
| Payment + receipt are atomic | `record_payment()` locks the invoice row, rejects zero/negative/over-2-decimal/overpaying/future-dated amounts, then inserts the payment and exactly one receipt (unique `payment_id`) in the same transaction. A repeated request id returns the first result. |
| Numbering | `INV-`, `PAY-` and `RCT-YYYY-NNNN` from the row-locked counters; a receipt shares its payment's sequence (PAY-0007 ↔ RCT-0007). Failed transactions roll the counter back. |
| Corrections | `reverse_payment()` (whole payment, reason required) keeps the payment and receipt, marks them Reversed and restores the balance. `void_invoice()` only works when nothing is paid; `create_replacement_draft()` copies a voided invoice into a new draft. |
| Orders | One active (non-void) invoice per order; an order with an active invoice can't be cancelled. |
| Logos | Old logo files are kept when the logo is replaced or removed, so issued documents keep theirs. |

### PDFs

Invoices and receipts are rendered on the server (`/invoices/[id]/pdf`, `/receipts/[id]/pdf`) with `@react-pdf/renderer`, using **Noto Sans** (`src/assets/fonts`, SIL Open Font License) because the UI font has no ₦ glyph. Logos are embedded from the document's snapshot path; WebP logos are converted to PNG with `sharp`. Sharing uses the device share sheet with the PDF attached where supported; otherwise WhatsApp opens with a prepared message and the PDF must be attached manually.

### Milestone 4: dashboard and production readiness

- **Dashboard** numbers come from one read-only database function, `dashboard_summary()`. It runs with the signed-in user's own permissions (SECURITY INVOKER), so the normal access rules apply, and it also filters by the caller's business. Money is returned as exact text.
- **Upcoming deliveries** = orders not yet delivered or cancelled that are overdue or due within 7 days (the same rule as the Orders page filters).
- **Record payment** (quick action) opens the invoices that still have money to collect, overdue first: a payment always belongs to an invoice.
- **Recent activity** is built from the latest orders, invoices and payments. There is no separate activity log.
- **Integrity audit**: `supabase/audits/financial_integrity_audit.sql`, read-only. How to run it: `docs/DEPLOYMENT.md` §9.
- **Security headers and CSP**: `src/lib/security-headers.ts`, listed in `docs/DEPLOYMENT.md`.

### Before using the financial features for real

Run the real Supabase database tests (Docker Desktop must be running):

```bash
pnpm db:start     # first run downloads Supabase images (can take 10+ minutes)
pnpm db:test      # runs supabase/tests/database/*.test.sql with real pgTAP
pnpm exec supabase stop
```

After changing the schema, regenerate types with `pnpm db:types`.

Going live: follow `docs/DEPLOYMENT.md`.

## 8. Technical decisions

| Decision | Reason |
|---|---|
| Next.js 16 `proxy.ts` (formerly `middleware.ts`) | Refreshes the Supabase session and redirects signed-out users before any page renders |
| Session checked with `getClaims()` on the server, never `getSession()` | `getClaims()` verifies the token, so a forged cookie is rejected |
| Cache Components kept on (Next.js default) | Pages that read the session sit behind `<Suspense>`, so nothing private is ever prerendered |
| Geist font from the `geist` npm package | Self-hosted, so builds don't depend on Google Fonts |
| shadcn/ui components added by hand in `src/components/ui` | Same code shadcn/ui generates (Radix-based); `components.json` is set up so `pnpm dlx shadcn add <name>` works later |
| No browser Supabase client | All reads and writes happen on the server, so the browser never talks to Supabase directly (this keeps the CSP tight) |
| App shell streams; each page has its own `loading.tsx` | The sidebar shows instantly and page navigations show a skeleton straight away (Next.js "instant navigation"), instead of waiting for data |
| CSP without nonces (`'unsafe-inline'` scripts) | Cache Components serve a static shell that can't carry a per-request nonce; everything else in the policy is locked down |
| Dates shown with built-in `Intl` in Africa/Lagos time | No extra date library needed |
