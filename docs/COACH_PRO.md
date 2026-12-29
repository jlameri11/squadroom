# Coach Pro

Built 20 Dec 2026 (docs/HIRO_BUILD.md, item "pro"; migrations 0450–0451).
Suite: `scripts/test-hiro-00-coach-pro.mjs`.

## What it is

A paid add-on **per team**: the coaching and development features (the match
board, the line-up planner, safety checks, concussion stand-down, the
playbook, development plans, fitness testing, training load, the career
record, the coach dashboard). Bought by a club's owner or admin, or by that
team's coach or manager, **from Squadroom**, as a monthly Stripe subscription
on Squadroom's own Stripe account. A parent is never charged and is never
shown a button to pay; it is never a line on a club's invoice to a family,
and its code shares nothing with the clubs' fees (`lib/stripe`,
`app/api/payments`).

## NEEDS JOEY

1. **The price.** `platform_settings.coach_pro_price_cents` is **1000 (A$10
   per team per month): a placeholder.** Set the real one on `/platform` →
   "Coach Pro price" (the "Placeholder, not priced yet" label goes when you
   save). Every screen and the checkout read that setting; no price is
   written in the code. Teams already paying keep the price they started on.
2. **The webhook secret** (only needed once this is deployed; until then
   Coach Pro still switches on when the buyer comes back from Checkout, but
   a renewal, a failed card or a cancellation made at Stripe is not heard):
   1. Stripe dashboard, **Test mode** on (top right) → Developers → Webhooks
      → **Add endpoint** (or "Add destination").
   2. Events from: **Your account** (NOT "Connected accounts": that is the
      existing endpoint for the clubs' fees, and it stays as it is).
   3. Endpoint URL: `https://squadroom-dev.netlify.app/api/coach-pro/webhook`
   4. Events: `checkout.session.completed`, `customer.subscription.updated`,
      `customer.subscription.deleted`, `invoice.payment_failed`,
      `invoice.paid`.
   5. Save, open the endpoint, **Reveal** the signing secret (`whsec_…`).
   6. Put it in `.env.local` as `STRIPE_COACH_PRO_WEBHOOK_SECRET=whsec_…`
      (a new line; do not touch `STRIPE_WEBHOOK_SECRET`), then
      `node scripts/deploy.mjs --sync-env` at the next deploy.
3. **Going live later is a decision, not a setting.** Every Coach Pro call to
   Stripe refuses unless the key starts with `sk_test_` ("Coach Pro is not on
   sale yet"). To sell it for real: a live key in Netlify, a live-mode webhook
   endpoint as above, and a change to `isTestKey` in
   `lib/coach-pro-rules.ts` (and the confirm route's `cs_test_` check), with
   the suite's guard tests rewritten on purpose. Before that day, decide:
   - ~~A failed card switches Coach Pro off at once.~~ **Decided (Joey, 22 Dec
     2026; 0521): seven days' grace on a failed card, then off.** The day the
     card first failed is `team_coach_pro.past_due_since`; Stripe's retries
     do not restart it. A paid month still has three days' grace for a late
     webhook.
   - ~~A deleted or ended team keeps its subscription at Stripe.~~ **Decided
     (the same day; 0521): it is cancelled at Stripe.** A team that ends or
     is deleted queues `cancel_coach_pro` in `billing_jobs`; the server
     cancels it (`lib/billing/jobs.ts`: after any billing webhook, and by
     the daily sweep). See `docs/BILLING.md`.
   - GST, receipts and the wording of the terms for a paid add-on.

## For a builder (hiro items 25–35)

A Coach Pro feature needs BOTH the club's switch (More → Add features, like
any feature) and the team's Coach Pro.

**Database** (every function behind the feature):

```sql
if not app_private.pro_feature_on(p_team, 'match_board') then
  raise exception 'Coach Pro is not on for this team' using errcode = '42501';
end if;
-- the two halves, when you need them apart:
--   app_private.feature_on(academy_id, 'match_board')   the club's switch
--   app_private.coach_pro_on(team_id)                   the team's Coach Pro
```

**Screen:**

```tsx
import { WhenPro } from '@/components/coach-pro-lock'

<WhenPro teamId={team.id} feature="match_board">
  <MatchBoard teamId={team.id} />
</WhenPro>
```

- switch off: nothing (no row, no line, no request);
- switch on, team has Coach Pro: the children;
- switch on, no Coach Pro: one line and "Add Coach Pro" (or "Ask your club"
  for someone who may not buy). `staffOnly` hides the lock from everyone who
  may not buy; `line="…"` replaces the default "<Feature> is part of Coach
  Pro."

`useCoachPro(orgId)` (`lib/coach-pro.ts`) gives `{ loaded, wanted,
available, on, anyOn, has(teamId), mayAdd(teamId), price, teams }`.

**Suite:**

```js
import { lendAll } from './_extras.mjs'            // or one academy_extras row
import { lendCoachPro } from './_coach-pro.mjs'
const takeBack = await lendCoachPro(admin, TEAM_ID)  // comped, no Stripe
try { /* … */ } finally { await takeBack() }
```

## What exists

| | |
|---|---|
| Tables | `platform_settings` (key, value; read by anyone signed in, written only by `set_platform_setting`), `team_coach_pro` (one row a team), `team_coach_pro_history` (every change). The last two are closed to every browser. |
| The gate | `app_private.coach_pro_on(team) → boolean`; `app_private.pro_feature_on(team, feature) → boolean` |
| Readers | `coach_pro(academy)` → rows for the teams the caller runs; `coach_pro_state(academy)` → `{ price, on, teams }`; `may_add_coach_pro(team)` |
| Writers | `comp_coach_pro(team, until, reason, on)` (a platform admin, or the service role); `coach_pro_record(…)` (the service role, after Stripe); `set_platform_setting(key, value)` (a platform admin) |
| Routes | `GET /api/coach-pro/status`, `POST /api/coach-pro/checkout {teamId}`, `POST /api/coach-pro/confirm {sessionId}`, `POST /api/coach-pro/cancel {teamId, resume?}`, `POST /api/coach-pro/webhook` |
| Screens | More → Coach Pro (`app/more/coach-pro`), the lock (`components/coach-pro-lock.tsx`), `/platform` → Coach Pro price |

The real Checkout (Stripe's test card, the return, cancel and keep) is
section 7 of the suite, by hand: `STRIPE_E2E=1 node --env-file=.env.local
scripts/test-hiro-00-coach-pro.mjs`. It needs no `stripe listen`. The
webhook route's signature check has not been exercised against Stripe (no
secret exists yet); its logic is unit-tested with made-up events.
