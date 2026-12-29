# Analysis Pro, two ways to buy

Built 22 Dec 2026 (Joey's brief of 20 Dec and the master brief, AGENT 3 b;
migration 0523). Suites: `scripts/test-analysis-pro-rules.mjs` (93, no
database), `scripts/test-analysis-pro.mjs` (database, routes, screens), by
hand `scripts/test-analysis-pro-stripe.mjs` (the real refund).

## What it is

1. **The club's way**: Coach Pro for a team (`docs/COACH_PRO.md`). Every
   family in that team has Analysis Pro, free.
2. **The parent's way**: Analysis Pro for ONE child, when the team does not
   have it — monthly or per season (twelve months). Stripe on the web, Apple
   in the iPhone app, Google Play on Android. **One entitlement per child,
   whichever shop**: bought on the phone, used on the web.

"Analysis Pro for this child" is one helper, `app_private.analysis_pro_for(player)`
= the team has Coach Pro OR the child has a live entitlement. Every reader
asks it. Parents still never pay for anything core, and nothing that was
free is locked: every screen and function here is new.

**Not on sale.** `platform_settings.analysis_pro_live` is false: no family
sees a row, a price or a button. Joey puts it on sale — or pilots it for one
club's families — on `/platform/billing` → Analysis Pro for parents.

## What it unlocks today, and what is waiting on other builders

| | Today | Where |
|---|---|---|
| Minutes, goals, assists, cards (game by game, this season, all time) | built | `/analysis/player/{id}` · `child_analysis(player)` |
| A game's timeline for one child (their goal, assist, card, on/off; no other child named) | built | same screen · `child_game_timeline(event, player)` |
| Sideline match logging by a parent, typed or live, incl. a child whose club is not on Squadroom | built | `/analysis/{kind}/{id}`, `/analysis/log/{game}` · `family_games_of`, `log_family_game`, `family_game_event` … |
| Development plan view, fitness testing, training load, season and career record | **wired** (0524): Agent 2's family reads all go through `app_private.family_may_read(player, feature)` (0471), which now answers yes where the club has the feature switched on and the child has Analysis Pro. The screens are Agent 2's | `family_may_read` |
| Highlights reel | Agent 5's highlights — "full reel with Analysis Pro": gate with `analysis_pro_for` |

The helper goes in exactly two shared gates — `family_may_read` (0471, widened in 0524) and `board_readable` (0455, widened in 0523) — and nowhere else. For highlights (and anything new), a builder uses, in the database
`if not app_private.analysis_pro_for(p_player) then … end if;` and on the
screen, where the thing would be:

```tsx
import { AnalysisProLine } from '@/components/analysis-pro-line'
<AnalysisProLine name={child.first_name} what="The full highlights reel is" href={`/analysis/player/${child.id}`} />
```

(`what` must read before "are part of Analysis Pro": pass a plural, e.g.
"Development plans".) One calm line and Upgrade. Never a sheet, a dialog or
an overlay; `test-analysis-pro-rules` fails if the component grows one.

## NEEDS JOEY

1. **The prices** (placeholders, flagged wherever shown): A$6.00 a child a
   month, A$48.00 a season. `/platform/billing`. The store prices are set in
   each console and should match (`docs/APP_STORE.md` §8).
2. **Is "a season" twelve months?** Built as a yearly subscription called a
   season, because Apple and Google have no nine-month period.
3. **The stores**: products to create, notification URLs and environment
   names are in `docs/APP_STORE.md` §8. Until then the apps cannot sell it
   (and never link out to the website to pay).
4. **The webhook secret** is club billing's: `STRIPE_BILLING_WEBHOOK_SECRET`
   (`docs/BILLING.md`, NEEDS JOEY 4). Until it is set a web purchase still
   switches on when the buyer returns from Checkout.
5. **A refund is automatic and yours to know about**: when a team gets Coach
   Pro, every child of that team whose parent pays on the web is refunded
   the unused part of their last payment (to the cent, rounded down) and
   the subscription is cancelled. Stripe's fee on the original charge is not
   returned to Squadroom.
6. **Apple and Google buyers cannot be refunded or cancelled by us.** They
   are told at once how to cancel; until they do, the store keeps charging
   them for something that is now free. Say if you would rather contact them.
7. **GST**: prices include it; a parent's receipt is Stripe's/the store's.

## Built, and not yet seen working for real

- **Apple**: signature verification (offline, to Apple Root CA - G3, whose
  fingerprint the suite checks), transactions, renewal info, App Store
  Server Notifications V2. Proven against a certificate chain the suite
  mints itself. **Never run against a real Apple receipt.**
- **Google Play**: the Developer API read-back, acknowledgement and RTDN.
  The mapping is proven with made-up answers; **the two HTTP calls have
  never been made** (no Play account, no Android project).
- **The phone's purchase bridge** (`lib/adapters/purchases.ts`): an
  interface to a plugin that is not installed. **Not working.**
- **Stripe**: the rules and the database are proven; the real Checkout,
  webhook and refund are the by-hand suite.

## What exists

| | |
|---|---|
| Settings | `analysis_pro_live`, `analysis_pro_pilot`, `analysis_pro_month_cents`, `analysis_pro_season_cents`, `analysis_pro_price_placeholder`, `store_fee_apple_bps`, `store_fee_google_bps`, `store_fee_placeholder` |
| Tables (closed to every browser) | `child_analysis_pro` (+ `_history`), `analysis_pro_intents`, `family_children`, `family_games`, `family_game_events` |
| The rule | `app_private.analysis_pro_for(player)`; `child_entitled(player)`, `family_child_entitled(child)`, `entitlement_live(row)`; `app_private.board_readable(event, player)` (0455's, widened) |
| A family's | `analysis_pro_children()`, `analysis_pro_intent(kind, id, plan, platform)`, `child_analysis(player)`, `child_game_timeline(event, player)`, `add_family_child`, `remove_family_child`, `family_games_of(kind, id)`, `log_family_game(kind, id, jsonb)`, `delete_family_game`, `family_game(game)`, `family_game_event(…)`, `family_game_undo` |
| The server's (service role) | `analysis_pro_record(jsonb)`, `analysis_pro_ended(entitlement, refund_cents, reason)`, `comp_analysis_pro(kind, id, until, reason, on)` (also Joey), `analysis_pro_refresh_markers()` |
| Joey's | `set_analysis_pro({live} / {pilot:{academy,on}})`; prices through `set_billing_setting` |
| Routes | `POST /api/analysis-pro/checkout {kind,id,plan}`, `confirm {sessionId}`, `cancel {entitlementId,resume?}`, `restore {transactions?,tokens?}`, `apple/verify`, `apple/notifications`, `google/verify`, `google/rtdn?token=`; Stripe's events arrive at `/api/billing/webhook` |
| No double paying | trigger `team_coach_pro_supersedes_analysis_pro` → `billing_jobs` `end_analysis_pro` → `lib/analysis-pro/jobs.ts` (refund, cancel, `analysis_pro_ended`); store buyers messaged by the trigger |
| Screens | More → Analysis Pro (`/analysis`), a child (`/analysis/{player|own}/{id}`), the sideline logger (`/analysis/log/{game}`), `<AnalysisProLine>` |
| Code | `lib/analysis-pro/rules.ts` and `apple-verify.ts` (no app imports; the suite loads them), `apple.ts`, `google.ts`, `server.ts`, `jobs.ts`, `lib/adapters/purchases.ts` |

A suite: `scripts/_analysis-pro.mjs` — `pilotAnalysisPro(admin, [DEMO_ACADEMY])`,
`lendAnalysisPro(admin, 'player', id)`, `recordPurchase(admin, intent, 'apple')`.
