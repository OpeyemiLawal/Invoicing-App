# Deployment guide (Vercel + Supabase)

How to put Body Amor live. Follow the steps in order.
Local setup and tests are in `docs/SETUP.md`.

---

## 0. Before every release

Run these on your computer. Don't deploy if any of them fails.

| # | Command | Expected result |
|---|---|---|
| 1 | `pnpm check` | Typecheck, lint, unit tests and the production build all pass |
| 2 | Start **Docker Desktop**, then `pnpm db:start` | Local Supabase starts (first run downloads images, 10+ minutes) |
| 3 | `pnpm db:test` | All database test files pass (`supabase/tests/database/*.test.sql`) |
| 4 | `pnpm test:e2e` | The full business workflow and quality checks pass (see `docs/SETUP.md` §6) |
| 5 | `pnpm exec supabase stop` | Stops the local stack |

---

## 1. Update the database first

The new app code calls new database functions, so the database goes first.

```bash
pnpm exec supabase link --project-ref <your-project-ref>   # once per computer
pnpm db:push                                               # applies any new files in supabase/migrations
```

- Migrations only **add** to the database. They never change or delete your records.
- `db:push` shows the files it will apply and asks before applying them.

---

## 2. Create the Vercel project (first time only)

1. Sign in at **vercel.com** with your GitHub account.
2. **Add New… → Project** → import the **Invoicing-App** repository.
3. Framework preset: **Next.js** (detected automatically). Leave the build and install commands as they are: Vercel uses `pnpm` because of `pnpm-lock.yaml`.
4. Before you press Deploy, add the environment variables from step 3.

## 3. Environment variables

Vercel → Project → **Settings → Environment Variables**. Add each one for **Production** (and **Preview** if you use preview deployments).

| Name | Value |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase → Project Settings → API → Project URL (`https://<ref>.supabase.co`) |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase → Project Settings → API Keys → **Publishable** key (older projects: `anon` key) |
| `NEXT_PUBLIC_SITE_URL` | Your live address, e.g. `https://invoicing-app.vercel.app` or your own domain. No trailing slash. |

**Never add** the Supabase secret / `service_role` key. The app doesn't use it.

> These values are built into the app. **After changing any of them, redeploy** (Deployments → ⋯ → Redeploy).

## 4. Pick the server region (recommended)

Vercel runs the app's server code in Washington, D.C. (`iad1`) unless you change it. Put it next to your database instead:

1. Supabase → **Project Settings → General**: note the region (e.g. *West EU (London)*).
2. Vercel → Project → **Settings → Functions → Function Regions**: pick the closest one (London `lhr1`, Dublin `dub1`, Paris `cdg1`, Frankfurt `fra1`, Washington `iad1`).
3. Redeploy.

## 5. Deploy

Press **Deploy** (first time) or push to the `main` branch (later releases deploy automatically).

## 6. Point Supabase Auth at the live site

Supabase → **Authentication → URL Configuration**:

| Setting | Value |
|---|---|
| Site URL | your live address (same as `NEXT_PUBLIC_SITE_URL`) |
| Redirect URLs | add `https://<your-live-address>/**` (keep `http://localhost:3000/**` for local work) |

Without this, password-reset emails link to the wrong site.

## 7. Supabase settings for a live business

| Setting | Where | Why |
|---|---|---|
| **Turn off sign-ups** | Authentication → Sign In / Providers → *Allow new users to sign up* → off | You already have the owner account. With sign-ups on, anyone who finds your Supabase URL can create an account and use the app (they can't see your data, but they can store their own). |
| **Custom SMTP** | Authentication → Emails → SMTP Settings | Supabase's built-in email sends only a few messages per hour, so password resets can fail. |
| **Reset-password template** | Authentication → Emails → Reset Password | Use `supabase/templates/recovery.html` (see `docs/SETUP.md` §2). |
| **Leaked-password protection** | Authentication → Sign In / Providers → Email (if your plan offers it) | Blocks passwords known from data breaches. |
| **Security Advisor** | Database → Advisors → Security | Should show no errors. |

## 8. Smoke test on the live site (10 minutes)

Use a test customer, then archive it.

1. Sign in. Dashboard loads with your real numbers.
2. Add a customer → add measurements → create an order.
3. Create the invoice → issue it → record a small payment.
4. Open the receipt → **View / print** opens the PDF; **Download PDF** saves it; print one page.
5. Dashboard: the outstanding amount and recent activity are updated.
6. Sign out → open `/dashboard` → you're sent to sign-in.
7. Phone: open the site, use the menu, open an invoice, try **Share**.

## 9. Check the records (any time, read-only)

Supabase → **SQL Editor** → New query → paste `supabase/audits/financial_integrity_audit.sql` → **Run**.

- One row per check: **PASS**, **WARN** or **FAIL**.
- It only reads. It cannot change or fix anything.
- Any **FAIL**: don't edit records by hand. Note the examples shown and ask a developer.

Good times to run it: right after going live, then monthly.

## 10. Backups and plan limits

| Plan | What to know |
|---|---|
| **Free** | The project is **paused after 1 week without activity** (you can resume it from the dashboard). **No automatic backups.** |
| **Pro** ($25/month) | Never paused. **Daily backups kept for 7 days.** |

Recommendation: move to **Pro** before you rely on the app for real customer money. On Free, download a backup regularly:

```bash
pnpm exec supabase db dump --remote --data-only -f backup-$(date +%Y-%m-%d).sql
```

Keep backup files private: they contain your customers' details. The dump covers database records; logo files live in Storage (Storage → business-assets) and can be downloaded there.

## 11. Rolling back

- **App:** Vercel → Deployments → pick the previous good deployment → **Promote to Production**. Instant, and data is not affected.
- **Database:** migrations are additive, so an older app version still works with the newer database. Never delete migration files that are already applied.

---

## Security headers (already configured)

Set in `next.config.ts` (`src/lib/security-headers.ts`), applied to every response:

| Header | Effect |
|---|---|
| `Content-Security-Policy` | Only this site's own scripts, styles and fonts; images also from your Supabase project (logos); no plugins; forms can only post to this site; other sites can't frame it. PDFs are excluded so the browser's PDF viewer works. |
| `Strict-Transport-Security` | Browsers always use HTTPS (production only) |
| `X-Frame-Options: DENY` | No embedding in other sites (click-jacking) |
| `X-Content-Type-Options: nosniff` | Files are only treated as their declared type |
| `Referrer-Policy: strict-origin-when-cross-origin` | Full page addresses aren't sent to other sites |
| `Permissions-Policy` | Camera, microphone, location and payment APIs are switched off |
| `Cross-Origin-Opener-Policy: same-origin` | Isolates the app window from pages it opens |

Invoice and receipt PDFs are also sent with `Cache-Control: private, no-store`, so they aren't cached by shared caches.
