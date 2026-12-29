# Master brief (Joey, 22 Dec 2026)

This replaces the order in `docs/HIRO_BUILD.md` (whose rules for a builder,
switch keys, survey and ledger still stand) and gathers the briefs of 20 Dec
(hiro, Club desk, Analysis Pro, the look, player accounts, highlights).

## Joey's words, verbatim

> MASTER BRIEF (Joey, 22 Dec). Everything outstanding, in order. Work as a lead with parallel subagents, each in its own git worktree and branch with its own reserved migration range (as in HIRO_BUILD.md) so they never touch the same files; the lead merges one branch at a time, runs the full suite after each merge and fixes conflicts. Every new feature sits behind its switch, OFF by default; a club with nothing switched on sees today's lean app. Commit and push after every item. Deploy once the full suite is green, weekdays only. If you hit the usage limit, pick up exactly where you stopped. Don't stop to ask.
>
> STEP 0 — NOW
> Commit and push the 28 files in progress (offers 0361–0363, line-up planner 0459–0460, match board). Run the full suite and DEPLOY everything finished since 7 Dec (it's a weekday). Desk checks before deploying: test the real Open-Meteo call once; check the desk as a Treasurer-only and a committee-only person; check the two-step wall on desktop; production build.
>
> AGENT 1 — CLUB ADMIN (hiro parity Part 1)
> Finish offers (trial group → offers in one action, family accepts by link, signs the code of conduct, pays a deposit, becomes a member). Then kit ordering inside registration (sizes, paid with the fee, supplier CSV for Libero Apparel), Xero export, compliance dashboard, rollover wizard, squad-wide view, season analysis, then the club website on /[slug] with news and own-domain steps. Update HIRO_PARITY after each.
>
> AGENT 2 — COACH PRO (hiro Parts 3–4)
> Finish the line-up planner (0459–0460) and how families are told; safety gates on publishing a result; concussion stand-down; playbook; development plans; fitness testing; training load; leaderboards and career record; coach dashboard. Coach Pro billing decisions: 7-day grace on a failed card, then off; a deleted team's subscription is cancelled at Stripe.
>
> AGENT 3 — MONEY AND SIGN-IN
> a) Club billing: Squadroom bills CLUBS and ACADEMIES only; parents never pay for anything core; leagues and tournament organisers free by default (a setting per organisation). Plans as settings (price per team per month, Coach Pro per team; placeholders), custom price per club for deals, start free for a set number of days (default 30, no card), monthly or yearly, card or BECS direct debit, tax invoices with GST and ABN placeholder, club billing page for owners and Treasurer (cancel any time, no lock-in), overdue: reminders at 1/7/14 days then admin read-only after 30 days with 7 days' notice, NEVER blocking families (chat, fixtures, safeguarding, paying the club keep working). Platform admin page for Joey (joeylameri@outlook.com only): every organisation, plan, status, revenue, trials ending. Stripe webhooks tested with test clocks.
> b) Analysis Pro two ways: a club buys it per team (that's Coach Pro, free to that team's families), or a parent buys it per child when the team doesn't have it (minutes, goals, highlights reel, development plan, season and career record, sideline match logging; works even if the club isn't on Squadroom). Parents pay by Apple In-App Purchase in the iPhone app, Google Play Billing on Android, Stripe on the web; one entitlement per child shared across all three; restore purchases. If the club adds Coach Pro later, the parent's subscription ends (pro-rata refund on web; told how to cancel on Apple/Google). Paywall is one calm line + Upgrade, never a pop-up. List the store products to create in docs/APP_STORE.md.
> c) Sign-in to match hiro: Google and Apple sign-in (Apple required once Google is offered; match existing accounts by email, no duplicates), passkeys and Face ID / Touch ID / fingerprint in the phone app, "Email me a code instead" for everyone. Two-step for owners/admins stays.
> Update /terms and /privacy drafts for club subscriptions and parent purchases, marked FOR LAWYER REVIEW.
>
> AGENT 4 — THE LOOK AND THE DASHBOARDS (visual only)
> a) The Squadroom look everywhere, phone and desktop, light and dark: Squadroom has no colour of its own — black #0B0B0C, white, paper #FAFAF8, greys; the club's colour is the ONLY accent with automatic readable text; no gold anywhere; orange only for "needs you" counts. Barlow Condensed 700 capitals for headings, scores, times and big numbers; Inter for the rest. 4–6px corners, thin rules not shadows, 4px top rule on key panels, square-ish buttons. Signatures: the matchday strip (week as day tiles on a club-colour band), scoreboard rows for games, fixture cards like tickets. One thin-stroke icon set. Motion 150ms, off with reduce-motion. Tokens + docs/DESIGN.md.
> b) Desktop (1024px+) follows design/dashboard-club.dc.html, dashboard-parent.dc.html and dashboard-player.dc.html: a WHITE side menu (condensed capitals, a club-colour bar on the current item, counts in black). This replaces the top-tab desk in club-desk-v2 and the "no left rail" line. Club staff get the club menu (This week, Chat, Teams & people, Fixtures, Join requests, Money, Competitions, Events, Coach Pro, Settings, "You're also a parent — Switch"); parents the family menu (Home, Fixtures, Chat, My family, Payments, Following, Settings); players 13+ the dark player menu (Home, Fixtures, Team chat, My stats, Highlights, Development, Training log). The club page keeps the club-colour band with the one-line headline ("3 jobs. 6 sessions. 2 games."), the sticky Do anything bar, the 7 day tiles, then To do (numbered, clears as you go), Club health (four rings), Scoreboard. Phones keep the bottom tabs exactly as they are.
> Before/after screenshots of every main screen for owner, coach, parent and player, light and dark, at 375 and 1440, in .shots/look/.
>
> AGENT 5 — PEOPLE AND EVENTS
> a) First screen for a parent with no link: three big choices — "I have a link or code" (every join link gets a 6-character code shown under its QR, expiring with the link, rate-limited), "Find my club" (search; register if open, else "Ask to join" into the club's Join requests), "Just follow a team" (follow with no account). Reachable later from Home ("Add a club or team"). Nobody gets into a team chat without the club's approval or a valid link.
> b) Host an event (core, not a switch): one-screen create (name, date, venue, photo, description; invite whole club / age groups / teams / staff / public; for a league every club or public; optional capacity, cut-off, guests, ticket types with prices through the club's Stripe, free by default). Invite notification + on Home and Fixtures; share link, text and QR; public events on the club website. RSVP Going/Can't go with adults and kids, pay in the same tap, waitlist with automatic promotion. Host view: counts, paid, not answered with Nudge, money, export, updates to everyone going, cancel = everyone told and refunded. Check-in by QR or names, offline. Reminders the day before and 2 hours before. Events show on the dashboards' week tiles and To do.
> c) Player accounts 13+ (club switch, OFF by default): only players 13+ by date of birth, club switch on AND a parent approves; either can revoke; turns adult at 18. Parent taps "Give Leo his own login". A teen can see fixtures, answer Going/Out (parent sees and can change it), team chat, vote Player of the Match, log training effort, see own stats/plan/highlights, follow teams, make highlights. A teen cannot pay, register, edit details, see medical notes or anyone's contacts, see admin, or be in any private chat with an adult; teen-to-teen DMs off. Players-only chats always include at least two staff with WWCC.
> d) Player highlights: trim from the game's match video or upload a phone clip (max 60s, compressed), tag game, minute and type, add a note. Visible to the player, their parents and the team's staff only, unless a coach shares it with the team. Coaches get "Highlights to review" on Home and the desk; feedback is visible to player AND parents (no private coach–player thread); coaches can hide/remove; anyone can report; welfare officer sees reports. Under-13s: the parent makes the clip. Basic highlights free when the club has Match video on; full reel with Analysis Pro.
> Update /privacy and /terms drafts for 13–17 accounts and player video, FOR LAWYER REVIEW; note the App Store age rating in docs/APP_STORE.md.
>
> AFTER ALL AGENTS
> Remaining hiro items (team management Part 2, Part 0 items 3–5, the white-label plan doc). Then a full sweep: every role at 375 and 1440, security suite, production build, deploy. Keep HIRO_PARITY.md showing level / ahead / behind for every hiro feature, and write a short "what's new" list in docs/NIGHT_LOG.md each day for Joey.

## How the five agents work

Each agent has its own worktree, branch, dev-server port and migration range.
The database (squadroom-dev) is shared by all of them and by the live site.

| Agent | Branch | Worktree | Port | Migrations |
|---|---|---|---|---|
| 1 Club admin | `agent/club-admin` | `../squadroom-wt/club-admin` | 3101 | hiro numbers for its items (0367–0387, 0486–0489) |
| 2 Coach Pro | `agent/coach-pro` | `../squadroom-wt/coach-pro` | 3102 | 0461–0485 (0400–0402 leaderboards), 0452 |
| 3 Money and sign-in | `agent/money` | `../squadroom-wt/money` | 3103 | 0520–0549 |
| 4 Look and dashboards | `agent/look` | `../squadroom-wt/look` | 3104 | 0550–0554 (expected: none) |
| 5 People and events | `agent/people` | `../squadroom-wt/people` | 3105 | 0560–0599 |

Setting up a worktree (from the main checkout, once):

```
git worktree add ../squadroom-wt/<name> -b agent/<name> main
cd ../squadroom-wt/<name>
cp -cR ../../squadroom/node_modules node_modules     # an APFS clone: instant, no space
cp ../../squadroom/.env.local .env.local              # gitignored; never committed, never printed
mkdir -p .cache && (nohup npx next dev -p <port> > .cache/dev.log 2>&1 &)
```

Suites in a worktree run with `BASE_URL=http://localhost:<port>` (most read
it through `scripts/_base-url.mjs`; fix a suite that hard-codes :3000 if you
need it). `.env.local`'s `NEXT_PUBLIC_SITE_URL` stays as it is.

Rules on top of HIRO_BUILD.md's:

1. **Only your own files and your own migration numbers.** The shared files
   every agent must touch (`lib/features.ts`, `scripts/_extras.mjs`,
   `scripts/test-rls.sql`, `docs/SIMPLICITY.md`, `docs/HIRO_PARITY.md`,
   `CLAUDE.md`) get the smallest possible edit, appended at the END of the
   relevant list or section, so the lead's merges are mechanical. Do not
   commit `lib/database.types.ts` regenerated from the shared database
   (it would carry other agents' functions): run `npm run types` to
   type-check, commit only the hunks for your own tables and functions, or
   leave it and say so; the lead regenerates it after each merge.
2. **The shared database.** Apply ONLY your own migration files, one by one
   (never `migrate.mjs` bare: it applies everything pending), and record
   them as the earlier builders did. Never re-create a function another
   agent owns without saying so in your report. A migration must replay
   from empty on its own branch (`node scripts/local-db/run.mjs`).
3. **Quiet hours for the full suite.** When the lead says "suite running",
   do not run browser suites or change demo rows in the shared database
   until told "database free" (code, local replays and type-checks are
   fine). The lead's full suite takes about 75 minutes.
4. **Commit and push your branch after every item** (`git push -u origin
   agent/<name>`); never push to main, never merge. The lead merges one
   branch at a time and runs the full suite after each merge.
5. **Report after each item** to the lead (SendMessage to "main" if you are
   mid-run, and a final report at the end): what landed, the commit, the
   suite and its count, what the lead must know to merge.
6. **If the usage limit stops you**, you will be resumed with your context;
   pick up exactly where you stopped. Keep a short running note of where
   you are at the top of `.cache/agent-progress.md` in your worktree.

## Ledger

| When | What | Commit | Suite |
|---|---|---|---|
| 22–29 Dec | Step 0: everything in progress committed; desk checks; full suite green (197 suites); production build; DEPLOYED 29 Dec 12:45 pm | `97b924a` | all |

## Joey, 29 Dec 2026 (after the Step 0 deploy), verbatim

> Carry on from the master brief: prove and merge the five agent branches one at a time (club-admin, coach-pro, money, people, look last), full suite after each, deploy each merge on a weekday, update HIRO_PARITY. Also apply the 23 Dec dashboards note (coach and organiser designs, key numbers with trends). If you hit the usage limit, pick up exactly where you stopped. Don't stop to ask.

Merge queue: club-admin → coach-pro → money → people → look. For each: the
agent proves its items on the shared database and reports; it merges main
into its branch; the lead merges the branch into main, regenerates the
types, runs the full suite, fixes what breaks, deploys (weekdays), logs it
and updates HIRO_PARITY. The 23 Dec designs (`design/dashboard-coach.dc.html`,
`design/dashboard-organiser.dc.html`, the key-numbers row on
`design/dashboard-club.dc.html`) are Agent 4's: real numbers only, a trend
only when both periods can be measured.
