# Club billing

Built 22 Dec 2026 (master brief, AGENT 3 a; migrations 0520–0521).
Suites: `scripts/test-billing-rules.mjs` (the rules, no database),
`scripts/test-billing-club.mjs` (the database, the routes, the screens),
`scripts/test-billing-local.mjs` (Joey's side, by hand, local database),
`scripts/test-billing-stripe.mjs` (Stripe test clocks, by hand).

## What it is

Squadroom bills **clubs and academies**, per active team, monthly or yearly,
by card or BECS direct debit, on **Squadroom's own Stripe account** (the same
account and the same test-mode guard as Coach Pro). Leagues, tournament
organisers and schools are free unless Joey says otherwise for one
organisation. **Parents never pay Squadroom for anything core**, and nothing
here can reach a family's invoice: club billing shares no table, function or
route with the clubs' own fees (`lib/stripe`, `app/api/payments`).

**It is dormant.** `platform_settings.billing_live` is `false`. While it is,
no organisation is billed, nothing is queued, nothing is read-only, and no
screen shows a row or asks a question. Proven: `test-billing-club` §1 and
test-rls 5201 (a club whose rows *say* 31 days overdue is limited in nothing).

## NEEDS JOEY

1. **The prices** (placeholders today, flagged on every screen that shows
   them, on no public page):
   - per team per month: **A$5.00** (`billing_team_price_cents` = 500)
   - per team per year: **A$50.00** (`billing_team_price_year_cents` = 5000)
   - Coach Pro per team per month: A$10.00 (0450's placeholder, set on `/platform`)

   Set them on **/platform/billing → The plan**. Prices include GST.
2. **The legal name and ABN** for tax invoices (placeholders:
   "Squadroom (legal name to come)", no ABN). Until both are set and you
   press "The legal name and ABN above are real", every invoice prints
   *"PLACEHOLDER: … not yet a valid tax invoice"*.
   An invoice keeps the seller as it was on the day it was first recorded.
3. **Is Squadroom registered for GST?** The build assumes yes: prices are
   GST-inclusive and an invoice shows the GST inside the total (an eleventh).
   If Squadroom is not registered yet, invoices must not say "Tax invoice"
   or show GST: say so and `billing_gst_bps` becomes 0 with the heading
   changed. **FOR THE ACCOUNTANT.**
4. **The webhook secret** (only once this is deployed and billing is to be
   piloted; until then billing still records on the payer's return and by
   the daily sweep):
   1. Stripe dashboard, **Test mode** on → Developers → Webhooks → **Add
      endpoint** (or "Add destination").
   2. Events from: **Your account** (not "Connected accounts").
   3. Endpoint URL: `https://squadroom-dev.netlify.app/api/billing/webhook`
   4. Events: `checkout.session.completed`,
      `checkout.session.async_payment_succeeded`,
      `checkout.session.async_payment_failed`,
      `customer.subscription.created`, `customer.subscription.updated`,
      `customer.subscription.deleted`, `invoice.finalized`, `invoice.paid`,
      `invoice.payment_failed`, `invoice.voided`,
      `invoice.marked_uncollectible`.
   5. Save, open the endpoint, **Reveal** the signing secret (`whsec_…`).
   6. Put it in `.env.local` as `STRIPE_BILLING_WEBHOOK_SECRET=whsec_…` (a
      new line; `STRIPE_WEBHOOK_SECRET` and
      `STRIPE_COACH_PRO_WEBHOOK_SECRET` stay as they are), add the name to
      the allow-list in `scripts/deploy.mjs`, then
      `node scripts/deploy.mjs --sync-env` at the next deploy.

   The same endpoint hears a parent's Analysis Pro (0523). Coach Pro bought
   team by team keeps its own endpoint (docs/COACH_PRO.md).
5. **BECS direct debit** must be switched on for Squadroom's own Stripe
   account: Stripe dashboard → Settings → Payment methods → **BECS Direct
   Debit** → Turn on (test mode has it on by default; live asks for it).
6. **Turning it on.** Two ways, both on `/platform/billing`:
   - **A pilot** (recommended first): open one club's **Deal** → "Pilot
     billing on this organisation only". Billing is on for that club alone,
     its free start from that day.
   - **Everyone**: "Turn billing on". Every existing club's free start
     begins that day (nobody is billed for the time before).
7. **Going live with real money is a decision, not a setting**, exactly as
   for Coach Pro: every Stripe call here refuses a key that is not
   `sk_test_` ("Squadroom billing is not switched on yet"). To take real
   money: a live key, a live-mode webhook endpoint, and a change to
   `isTestKey` in `lib/billing/rules.ts` (and the `cs_test_` check in the
   confirm route), with the guard tests rewritten on purpose.
8. **Decisions made for you; say if you want them otherwise:**
   - The price is per **active team**, at least one. Ending a team takes it
     off the next invoice pro rata; adding one adds it pro rata.
   - A club that ends its free start **without choosing how to pay** is
     treated like a failed payment: reminders at 1, 7, 14 days, notice at
     23, read-only at 30 (so 60 days from sign-up at the earliest).
   - **Who runs a club's billing: its owners and its Treasurer.** An admin
     who is neither is told to ask them.
   - Emails beside the reminders go only when a mail key is set
     (`docs/GO_LIVE.md`); in-app and push go regardless.

## The rules

| | |
|---|---|
| Who is billed | type `academy` or `club`, unless `org_billing.free` says otherwise; anything else free unless `free = false` |
| Free start | `billing_trial_days` (30) from the later of: the club's creation, the day billing began for it. No card. A deal can move it |
| Plan | `teams × price per team`, monthly or yearly; a deal's price per team replaces the plan's (`custom_team_price_cents`) |
| Coach Pro | bought by a coach for their team: its own subscription (0450). Bought by the owner or Treasurer of a paying club: a second line on the club's bill (`team_coach_pro.source = 'bill'`) |
| Paid by | card or BECS direct debit (Stripe Checkout; no Klarna, Zip or Link) |
| Cancel | any time, from the billing page; stops at the end of what is paid for; "Keep my subscription" undoes it. No lock-in |
| Overdue | counted from the day the oldest unpaid invoice fell due (or the free start ended). Reminders day 1, 7, 14; **seven days' notice** from day 23; **read-only** from day 30 **only if** the notice is at least seven days old |
| Told | the club's owners and Treasurer, in the app and by push (and email with a mail key). A family is never told |

### Read-only: exactly what it is

Enforced in the database by one trigger function,
`app_private.refuse_when_billing_read_only`, attached to **seven set-up
tables**, refusing **only people who run the club** (owner, admin, any
committee role), on the statement they sent:

| Table | What is refused |
|---|---|
| `teams` | add, rename, change or end a squad |
| `programs` | make or change a registration program and its fees |
| `academy_extras` | add or remove a feature |
| `club_roles` | give or take a committee role |
| `venues` | add or change a ground |
| `competitions` | start or change a tournament the club runs |
| `academies` | the club's settings and branding (never its deletion) |

The sentence the admin is shown (error code `SQ402`, kept whole by every
screen's error line):

> Club set-up is read-only: the club's Squadroom bill is over 30 days
> overdue. Pay it in More → Billing. Families are not affected.

**Never refused, by construction** (not attached, and the function lets
anyone who does not run the club through): chat, fixtures and events,
availability, attendance, live scores, safeguarding reports and their
review, registrations and join requests and their approval, members (a
person can always be removed), a family paying the club, messaging the
club. A coach who is not staff is not refused anything. Paying the bill
lifts it at once.

## What exists

| | |
|---|---|
| Settings | `platform_settings`: `billing_live`, `billing_live_at`, `billing_pilot` ({org id: started}), `billing_team_price_cents`, `billing_team_price_year_cents`, `billing_price_placeholder`, `billing_trial_days`, `billing_gst_bps`, `billing_legal_name`, `billing_abn`, `billing_identity_placeholder` |
| Tables (closed to every browser) | `org_billing` (one row a club), `org_billing_invoices`, `org_billing_reminders`, `org_billing_history`, `billing_jobs` (work for the server: cancel at Stripe, count a bill again) |
| The rules | `app_private.billing_on_for(org)`, `billing_free`, `billing_applies`, `billing_trial_end`, `billing_unpaid_since`, `billing_read_only`, `billing_standing` (jsonb: phase off/free/trial/active/ending/unpaid/notice/read_only), `may_run_billing`, `billing_team_price(org, interval)`, `billing_teams`, `is_billing_admin()` |
| A club's readers | `billing_state(org)` (owners, Treasurer), `billing_notice(org)` (staff and committee), `billing_invoice(id)`, `i_may_run_billing(org)` |
| A club's writer | `set_billing_details(org, name, abn, email)` |
| Joey's | `platform_billing()`, `set_billing_setting(key, value)`, `set_org_billing(org, deal)` (`free`, `free_reason`, `custom_team_price_cents`, `custom_note`, `trial_ends_at`, `pilot`), `i_am_billing_admin()` |
| The server's (service role) | `billing_record(org, jsonb)`, `billing_invoice_record(org, jsonb)`, `coach_pro_bill(team, on, profile)`, `queue_billing_reminders()` (pg_cron, 09:40 Sydney), `billing_refresh_markers()` |
| Routes | `POST /api/billing/checkout {academyId, interval}`, `confirm {sessionId}`, `payment-method {academyId}`, `cancel {academyId, resume?}`, `coach-pro {teamId, on}`, `webhook`, `drain` (service-role key only) |
| Scheduled | `netlify/functions/billing-sweep.mts`, daily 09:50 Sydney: knocks on `/api/billing/drain` (the queue, a re-read of every subscription, the reminder emails) |
| Screens | More → Billing (`app/more/billing`), the tax invoice (`app/more/billing/invoice/[id]`), the banner on More (`components/billing-banner.tsx`), `/platform/billing` |
| Code | `lib/billing/rules.ts` (no imports; the suite loads it), `lib/billing/server.ts`, `lib/billing/jobs.ts` |

How a screen knows a club is billed without asking: a row `billing` in
`academy_extras` (the list every screen already reads through `extras_on`),
kept by `app_private.billing_mark`. It is a **marker, not a switch**: the
database never reads it to decide anything, a club cannot add or remove it,
and it is not in `EXTRAS` or `ALL_EXTRAS` (a suite's `lendAll` never lends it).

## Coach Pro's billing, changed here (0521)

- **Seven days' grace on a failed card, then off** (it used to switch off at
  once): `team_coach_pro.past_due_since`, kept by `coach_pro_record` from the
  first failure (Stripe's retries do not restart it), read by
  `app_private.coach_pro_on`.
- **A team that ends or is deleted is cancelled at Stripe**: triggers on
  `teams` and `team_coach_pro` queue `cancel_coach_pro` in `billing_jobs`;
  the queue row outlives the team; `lib/billing/jobs.ts` cancels it.
- A deleted organisation's own subscription is queued the same way
  (`cancel_club_bill`).

## For a suite

```js
import { pilotBilling, makeReadOnly } from './_billing.mjs'
const endPilot = await pilotBilling(admin, [DEMO_ACADEMY])   // billing on for the demo club alone
try { await makeReadOnly(admin, DEMO_ACADEMY) /* … */ } finally { await endPilot() }
```

Never set `billing_live` in a suite: squadroom-dev is the live site's
database, and the real clubs must never see a bill because a test ran.
