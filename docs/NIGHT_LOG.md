# Night log

Newest first. Each entry: what got done, what broke, and anything that needs
Joey. The **NEEDS JOEY** list below the summary is the one to read first —
every item on it is something no amount of building can get past.

---

**NEEDS JOEY (Coach Pro, 20 Dec 2026; the detail and the clicks are in
`docs/COACH_PRO.md`):** (a) **the price**: A$10 a team a month is a
placeholder, set the real one on `/platform` → Coach Pro price; (b) **the
webhook secret**: a second Stripe endpoint ("Your account", test mode,
`/api/coach-pro/webhook`), its `whsec_…` into `.env.local` as
`STRIPE_COACH_PRO_WEBHOOK_SECRET`, then `deploy.mjs --sync-env`; until then
renewals, failed cards and cancellations made at Stripe are not heard (the
buyer's return from Checkout still switches it on); (c) **going live** is a
code change on purpose: every Coach Pro call refuses a key that is not
`sk_test_`. Two things to decide before then: a failed card switches Coach
Pro off at once (no grace), and a deleted team's subscription is not
cancelled at Stripe.

---

**29 Dec 2026 (Tue), 10:05 pm: every hiro item is merged; NOT deployed yet, one thing needs Joey.**

- Main (`cd979e5` plus two suite corrections) now holds all 37 hiro items:
  team management 17–20 and 22–24 (0600–0606) and the club side 3–7 and 14
  (0346, 0352, 0355, 0358, 0379). 394 migrations replay from empty; 407
  database checks pass. Parity: 3 ahead, 33 level, 1 behind (by choice).
- Full suite on it, in three runs because the database dropped out twice
  more (9:02 pm and about 9:45 pm, under a minute each, Cloudflare 521):
  236 suites; 233 green; **3 red for one cause** (security-attack,
  organisations, notices).
- The cause is a leftover, not a hole. `test-family-view` links the demo
  parent Sam to a child of another club to prove that child stays out of
  his list. Since hiro 6 (0355) a guardian link also makes the parent a
  member of that club and squad, and the suite removed only the link. Sam
  has been a member of Inner West FC (U8 Red) since 8:20 pm, so the three
  suites rightly say he reads a second club. The suite now removes what
  the trigger adds (run twice, green, demo left as found).
- **Needs Joey:** deleting Sam's two leftover rows was declined by the
  permission layer, so they are still there: `academy_members`
  `6fbb184b-8faa-457a-8ccf-8574eced3c6c` and `team_members`
  `2fb294e5-dfe1-45fc-9235-82ea1a840cbd` (profile `…00b1`, Inner West
  `…0a0009`). Once they are gone, re-run those three suites, then deploy.
  The live site is still the 7:30 pm deploy (`389b98f`).
- A product point the leftover shows: taking a guardian link away does not
  take the club membership away again. Joey's to decide.
- `test-reminders` now accepts the club's name in front of a reminder's
  title, which is hiro 19 when a club has switched it on.

**What's new, 30 Dec 2026 (Wed), deployed at about 3:10 am, for Joey.**

- **Live now** (`dd79d74`): every hiro item (the last two merges: team
  management 17–20 and 22–24, the club side 3–7 and 14), the Register fix
  at 375px, the sweep's fixes, and Joey's 30 Dec decisions below.
- **A family link taken away takes what it made** (0607): the squad place
  and, once the last link in that club is gone, the club membership and
  its chat seats, unless the person holds it in their own right (joined by
  code, a hat, a committee role, a player). Applies to links made from now
  on; no existing row was marked or removed. Chosen by the builder, for
  Joey to know: a child who moves squad takes the family's place in the
  old squad with them; a committee member who is also a parent stays a
  member but leaves the child's squad.
- **Coach Pro** (0608): a failed card keeps Coach Pro for seven days and
  the gate ends it from the stored day by itself; the people who manage
  the team read the day it stops, with a new **Update card**. A team that
  is ended or deleted has its subscription cancelled at once (no refund),
  queued in the same transaction and retried. Real Stripe test mode: 13
  by-hand checks on a test clock. Not exercised: the Coach Pro webhook's
  endpoint, Stripe's hosted card page, `resyncCoachPro`. Needs Joey: the
  Coach Pro webhook endpoint and its secret are still not set up
  (`docs/COACH_PRO.md`); until then a failed card is heard by the daily
  sweep, up to a day late.
- **The four small things:** a long name wraps to two lines in the desk
  rail; Chat's search reads "Search anything"; results to enter is one
  number on Home and desk (45; the desk had counted a list capped at 40);
  an owner reads "Owner" everywhere (an admin "Admin": the secretary had
  read "Owner" on the desk, the same fault the other way).
- **Two real faults the overnight run found, both fixed:**
  a concussion dated today was refused before 11 am Sydney, because the
  database measured "today" in UTC, and the form offered the UTC day
  (0609: the club's own day); and a move of players said no parent joined
  a chat once 0607 was in (0610).
- **One assertion is red and was deployed with, on Joey's "deploy, don't
  stop to ask":** security-attack "Demo Academy parent: 3 leaks". It is
  Sam's seat in Inner West's "Club Notices" chat, the third row of the
  29 Dec leftover (`channel_members`
  `decff614-6a2c-4211-998b-4385fdea7e6d`); the suite reads exactly that
  chat, its member list and its 3 messages. Joey named two rows to delete
  (done); the permission layer declined this third. **Needs Joey to name
  it.** No real person is affected: Sam is a demo account, Inner West a
  demo club.
- **The database went away four more times** (9:02 pm, about 9:45 pm,
  2:03–2:26 am, about 2:55 am); during the 23-minute one the live site's
  own probe timed out, so the live site was down for its users. Supabase
  said "healthy" throughout. A run cut off this way leaves what a suite
  had lent (the demo coach's clearance from test-no-signal: that suite now
  removes its own).
- Not seen: the Register on the live site with my own eyes (fixed and
  viewed locally); the full suite as one unbroken run (it ran in pieces
  around the outages: 147, then 95, then the ones cut off).
- Session stopped about 3:20 am: Joey's 30 Dec list is done and live.

**29 Dec 2026 (Tue), 10:55 pm: the sweep, and a broken Register found.**

- **The Register on a game's page was laid out sideways at 375px** (the
  heading, "Everyone's here", the list and Save in one row; the list a
  46px strip). It was so with the squad vote on or off. Fixed in `4f2f94d`
  (before and after pictures in `.shots/sweep/register/`). The deployed
  commit (`389b98f`) has the same faulty line, so the live site almost
  certainly shows it (not looked at on live). The fix is not deployed.
- `scripts/sweep-roles.mjs`: eleven demo people, eight main screens, every
  switch on and bare, 375 and 1440, light and dark: 352 screens measured
  for sideways scroll, clipped or squeezed text, console errors and failed
  requests. Final run: nothing flagged. About 50 looked at by eye, the
  rest by the script only. It opens main screens only: game pages, squad
  sub-screens, admin screens and sheets are not in it.
- Also fixed: a coach's desk asked for minutes it was refused (403); the
  Coach Pro tag cut feature names short at 375; eleven team-management
  buttons drew without padding; Coach Pro lock cards sat flush.
- Seen and left for Joey: "DEMO PREMIER LEA…" cut in the desk rail; the
  Chat search placeholder cut at 375; the organiser's Home says 45 results
  to enter and the desk 40; the owner reads "Admin" on the phone and
  "Owner" on the desk.
- Session stopped about 11 pm: everything that does not need Joey is
  done; the deploy waits on Sam's two leftover rows (entry below).

**What's new, 29 Dec 2026 (Tue), third deploy at about 7:30 pm, for Joey.**
- The new look is live: the new typefaces and tokens on every screen, and on
  a screen 1024px or wider the white side-menu desk for five kinds of person
  (club, league, coach, family, player), with the coach's and organiser's
  Homes built to the 23 Dec designs and the row of key numbers with trends
  under the club's band (a dash where a number cannot be measured, a trend
  only when both periods exist).
- The desk now reads the other branches' work: events on their day, "to do"
  rows for unanswered invitations and refunds, highlights to review, a
  coach's league position (new, 0551) and minutes shared, the Analysis Pro
  line for a family, and a teenager's own Home.
- Headings are in capitals now (the look's rule). Seventeen older suites and
  the live check compared exact words and were corrected; no app words
  changed. In Trials a star character became the star icon.
- The white-label plan is written: `docs/WHITE_LABEL.md` (item 37).
- **The database was unreachable from about 5:29 to 6:34 pm** (Cloudflare 522
  on every read, the management API timing out too, Supabase still listing
  the project healthy). The live site could not read data for that hour. It
  happened in the middle of a full test run; Postgres kept logging, so it
  was not a crash, and the cause was not established. Worth a look at the
  project's usage graphs for that hour, and a reason to give the tests a
  database of their own one day.
- Built and waiting to be proven on the database: hiro items 3–7 and 14
  (Agent 1) and team management 17–20, 22–24 (Agent 2).
- Not seen with real data yet: a real 13–17 login on the desk, a club's
  event tiles with a real event, "minutes shared fairly" with a number, the
  Analysis Pro line drawn.

**What's new, 29 Dec 2026 (Tue), second deploy at about 4:10 pm, for Joey.**
Four of the five agents' branches are merged, proven and live (all off until
a club adds them, except the two that are core):
- Club admin: kit chosen at registration inside the fee's one total, the
  Treasurer's three Xero files, the compliance dashboard, the rollover
  wizard with undo, every squad on one screen, the season analysis, and a
  club's own website on `/{slug}`.
- Coach Pro's other nine: the safety check before a result, concussion
  stand-down to a date, the playbook, development plans, fitness testing,
  training load, leaderboards (free), the career record and the coach
  dashboard.
- Money and sign-in: club billing (dormant), Analysis Pro for one child (not
  on sale), passkeys, Apple and Google buttons (hidden until set up), and
  "Email me a code instead" for everyone.
- People and events (core): three ways in for someone with no link, and a
  club or league hosting an event with tickets and a waiting list; behind
  switches: player accounts from 13 and player highlights.
- Still to merge: the new look with the coach and organiser dashboards (23
  Dec designs, key numbers with trends). It goes last, with its own full run.
- One thing to know: in the full run something took the lent switches away
  part-way (17 suites said a feature was "switched off" and passed when run
  again). Not the app; the cause in the runner is still to be found.

**What's new, 29 Dec 2026 (Tue), for Joey.** Deployed at about 12:45 pm:
clubs beside their leagues and tables; a public "every game today, by
ground, live" page; Coach Pro (test mode) with the match board, time on
field and the private line-up planner; the Code of Conduct signed by name
and a deposit on a fee; trials to offers by link; and the Club desk at
1024px and wider. All of it is off until a club adds it. Written on the five
agents' branches and waiting to be proven on the shared database and merged
one at a time: club admin (kit, Xero, compliance, rollover, squad view,
season analysis, the club website), Coach Pro's other nine features, club
billing with Analysis Pro and Google/Apple sign-in, the new look and the
white-menu dashboards, and the three ways in, hosting an event, player
accounts 13+ and highlights. `docs/MASTER_BRIEF.md` is the brief and plan.

**Session log.** 22 Dec 2026 (Tue) 11:00 am to 7:00 pm, then 29 Dec from
12:35 pm — the master brief's Step 0. The builders were stopped by the usage
limit several times and resumed where they were. The full suite was cut
short twice by a Supabase timeout (the first time it left every feature
lent, on the real NRIFA club too; put back at once, and the runner now
returns them whatever ends a run and never lends to a real club). The suite
finished green at 7:00 pm on 22 Dec; the session then sat stopped until 29
Dec, when the deploy was made from the same commit.

---

**Session log.** 20 Dec 2026 (Sun), from 7:00 pm Sydney, still running —
**the hiro brief, the Club desk and Analysis Pro (Joey, 20 Dec).** The brief,
the order, a switch key and migration numbers per item and the ledger are in
`docs/HIRO_BUILD.md`; the gap per hiro feature is `docs/HIRO_PARITY.md`.
Landed and pushed so far: item 1 (clubs ↔ competitions, `8fad951`), item 2
(live today by ground, `c6e7f41`), Coach Pro itself (`91014fa`). Building:
the match board and time on field (25–26), offers, conduct and deposits
(8–9), the Club desk. Queued next: Analysis Pro per child, then 27–29, 10–11,
36, 17–24, the rest.
**Stops:** the builders were stopped by the usage limit at about 8:20 pm and
again at about 9:50 pm, and resumed each time from where they were; nothing
was lost. **Nothing was deployed: it is Sunday.** The full suite and the
first deploy are for Monday.

---

**Session log.** 7 Dec 2026 (Mon), 10:00 am to 12:30 pm Sydney — **Joey's
four decisions of 7 Dec, built, deployed at 12:20 pm and stopped because the
work was done.** Full suite: 187 suites, 4,772 assertions, all passing (the
database checks failed once on an HTML error page from Supabase's API and
passed, 290, on a re-run; two Stripe suites are by hand).

1. **Demo and real, apart.** `…0a0001` is now **Demo Academy**
   (`/demo-academy`) and `…0a0003` **Demo Premier League**; the demo club's
   teams in competitions are "Demo U8 SPL" etc. (SPL Season 3 was reopened
   for that rename and ended again with its date unchanged); the gala day is
   `/c/demo-spring-gala`. A fresh **NRIFA Football Academy** (`/nrifa`,
   `REAL_NRIFA` in `scripts/_orgs.mjs`) is owned by Joey, with the crest and
   blue: 1 member, 0 teams, 0 players. `scripts/split-demo-from-nrifa.mjs`
   did it and is safe to run again. 182 scripts renamed (`DEMO_ACADEMY`);
   `npm run test:all` now fails any suite that leaves a demo account in the
   real club, and `scripts/check-real-nrifa.mjs` is that check by hand.
   - **Found on the way: a new club starts with two-step on.** The real
     NRIFA asked Joey's account for a code that nothing can deliver (no
     Twilio or Resend key), on every screen. Turned off on the real club,
     as the old row had it; he turns it on in Settings → Club after
     `docs/GO_LIVE.md`. No code was ever issued to his account.
   - **Still open:** about 110 suites sign in as Joey's own account (the
     demo's owner since the seed). He now also owns the real club, so those
     suites hold owner rights over it. They work in the demo club by id and
     the browser ones now pin it, and the runner would name any change to
     the real club, but the clean fix is a demo owner who also coaches U8
     SPL and U12, and the suites moved to that account.
   - Joey's own registration draft stayed with the demo club. The demo club
     still wears NRIFA's crest. `/clubs` lists the demo clubs beside NRIFA.
2. **/support, /privacy, /terms** are public pages with a contact form
   (0336, `contact_messages`; read on `/platform`; emailed to
   `SUPPORT_EMAIL` once that and Resend are set). Privacy and terms are a
   draft for a lawyer: no legal entity or governing law is named.
3. **Block a person in chat** (0337): hidden for the blocker, no private
   messages either way (refused in the database), club staff never hidden
   in team chats, reports untouched, undone in Settings → Sign-in &
   security → Blocked people. Not done: "typing…" still names a blocked
   person; their reactions and reply counts still show.
4. **`docs/APPLE_SETUP.md`** and `scripts/native/apns-key.mjs` (one command
   puts the push key in `.env.local` and asks Apple if it is good). Not
   verified with a real key or a real iPhone.

**NEEDS JOEY:** a lawyer's read of /privacy and /terms and the legal name to
put on them; which inbox `SUPPORT_EMAIL` is; whether staff should be exempt
from a parent's block on private messages; whether to move the suites off
his own account (recommended).

---

**Session log.** 2 Dec 2026 (Wed) midday, Sydney — **ready for the keys, the
iPhone build and NRIFA's first week. Nothing deployed** (Joey: "Don't deploy
anything new").

1. **Resend and Twilio are keys only** (`docs/GO_LIVE.md`, five steps).
   Sign-up, sign-in and reset codes, email confirmation, emailed notices,
   receipts and the two-step code were already wired; they start when the
   keys are in `.env.local` and Netlify (`deploy.mjs --sync-env`, then a
   deploy). New: `scripts/check-go-live.mjs` asks Resend and Twilio whether
   the keys and the domain are good and sends nothing (free); a league's
   invite to a club can be emailed from the invite list (0334, applied to
   dev; the button shows only when there is a mail key; three an invite,
   counted by the server; test-rls 326, `test-invite-email`). Settings →
   Club no longer says "authenticator app" for the code that is texted.
   **Not built, on purpose:** a text for "Add families by phone" (texts cost
   money and a general SMS was cut), and an email to a teenager's address.
2. **The iPhone app** at `db1ffbd`: `ios/` (Swift packages), icon and launch
   image from `brand/`, push entitlement and token hand-off, a tapped
   notification opens its page, `docs/APP_STORE.md`. **Never compiled** — no
   Xcode on this Mac. `npm run ios:prepare` passes its 16 checks.
3. **`docs/SOFT_START.md`**: two squads, a Monday start, the parents'
   message, what to watch.

Checked: tsc clean; test-rls 283; `two-step`, `simple-shell`, `invite-email`
pass. The full suite was NOT run (no deploy asked). The web changes here
(the invite's Email button, the tap listener, the Settings sentence) go out
with the next deploy, after a full run.

**NEEDS JOEY from this:** (a) the demo families in NRIFA before any real
family joins (clear them, or move the demo to its own club); (b) Xcode, the
Apple Developer Program, the APNs key; (c) a support page address for the
App Store listing; (d) whether chat needs a "block this person" control for
Apple's review (reporting exists; blocking does not). Stopped because the
list is done.

---

**Session log.** 2 Dec 2026 (Wed) morning, Sydney — **five small fixes,
deployed about 11:15 am.** Joey's list, and what was done:

1. **Division table on the squad page too.** It is on `/admin/teams/[id]` in
   the lean app again (as well as on the game). A parent has no squad page,
   so their Home has one line per squad with a league file ("U8 · U8
   Premier") that opens the table in one tap; nothing for a squad with no file.
2. **More names the organisation it acts for**, first line.
3. **Two-step: once asked, stays asked** (0333). The day a claim-founded
   club first has a second active team or a second owner/admin is kept
   (`academies.two_step_asked_at`, by trigger; a browser cannot write or wipe
   it). Shrinking back changes nothing.
4. **Settings → Club reads "Not required yet"** for a club still exempt
   (`two_step_state`), with no switch to press.
5. **The nightly tidy-up fired by itself**: `cron.job_run_details` shows
   `sweep-wizard-drafts` started 1 Dec 17:40:00 UTC (4:40 am Wed 2 Dec,
   Sydney), status succeeded. Joey asked for this "tomorrow morning"; the
   first firing had already happened, so it is confirmed from today's. A
   second look on 3 Dec needs a session running then.

test-rls: 282 checks (324, 325 new; 321 now expects "still asked"). Full
suite: first run 2 of 184 not passing — simple-shell (my new check assumed
the parent's organisation) and tournament-link (expected a shrunk club to be
exempt again); both test faults. Second run: 184 suites, 4,684 assertions,
all passing. Deployed, `check-live` green. Stopped because the list is done.

---

**Session log.** 1 Dec 2026 (Tue) evening into 2 Dec (Wed), Sydney — **the
lean app is on for everyone, and deployed.** Joey answered the open questions
of the simplicity rebuild (`docs/SIMPLICITY.md`, "What Joey decided") and said:
"Run the full suite until green, deploy, check-live, log it, commit and push."

What was decided and built:

1. **Lean on for everyone** (0321). Every phone shows the lean app with no
   choice made; `?simple=off` on any page is the per-phone hatch back to the
   old layout (`?simple=on` returns). **One list of features now**: a feature
   outside the core is on once a club added it, on the screen and in the
   database's own gate (`app_private.feature_on`) alike — it was screen-only
   before. The old names (`features_off`, `set_feature`) answer from the same
   list, so a phone still running last week's screens agrees. Settings →
   Features is now More → Add features. NRIFA and the SPL have added nothing.
2. **Claims**: the organiser keeps seeing the claimer's name and email. No change.
3. **Two-step** (0324): a club founded by claiming one team is not asked for
   a code while it has one active team and one owner or admin; a second of
   either and it is asked like any club. Counted live, so a club that shrinks
   back is exempt again. Also closed on the way (0322): an owner could switch
   a club's two-step requirement off by updating the club's row directly.
4. **Followers get phone pushes with no account** (0327–0328): "Get
   notifications" on a team's link subscribes the browser; a new time, a new
   field, called off, back on, and full time each send one line with team
   names only. The members' sender sends them. Sign-in stays as a small link.
5. **The tournament is Dates → Teams → Venue → Preview → Publish → Share
   links** (0330–0332). Nothing public exists before Publish — no slug, no
   page, no link. Unpublished drafts untouched for 14 days are removed at
   4:40 am (pg_cron `sweep-wizard-drafts`); its dry run on dev was empty.
6. **The youngest play first** by default; game lengths untouched. **With
   that, the proof case (U8/U10/U12, 6/8/10 teams, four fields) ends at
   3:25 pm, not 2:20 pm** — the preview says "25 minutes past 3:00 pm" before
   Publish and offers an "Earliest finish" chip, which gives 2:20 pm back. The
   proof case is 15 things to do (was 17).
7. **Program registrations on Home** (left to Claude): unchanged — the row
   opens the registration, where a squad or place is chosen. Nothing built.

The older suites: the first full run against the lean default had twelve
suites reading the old layout (the Admin hub's rows, the old Home's tiles and
"Needs you", the features screen). Each is rewritten to prove the same thing
in the lean app, none by flipping to the hatch. Rewriting them found things
the lean app had lost, all fixed before the deploy:

- More → Discipline and More → Referees opened the wrong tab (the tab was
  chosen before the club's features had arrived).
- Waiting **role requests** were on no lean screen: now a line in the owner
  Home's Registrations block and a row under More while one waits.
- The **two-step reminder** for a club from before the rule went with the
  Admin hub: now one line at the top of More, for the owner.
- A **coach** had no route to the families waiting on them or to Programs: now
  rows under More (Registrations only while someone waits).
- A **President or Treasurer by club role** (not a staff membership) had no
  route to the money: More now offers Collect payments and Message the club
  to the seat that runs that area.
- A league's More rows pointed at the competitions list for a moment before
  they knew the competition: the list waits.

How the suites see features now: the demo clubs have added none, so `npm run
test:all` lends every feature to every organisation for the run and takes
back exactly what it lent (it did: 0 rows after the run); the lean suites
clear the list for themselves (`scripts/_extras.mjs`). To run one suite on
its own with the features there: `npm run test:all -- <name>`.

The full suite, three runs:
- Run 1 (to find the stale suites, with three agents building beside it):
  20 not passing — twelve stale suites, the rest noise from the parallel work.
- Run 2, alone: 184 suites, 3 not passing, each a test fault — `features`
  closed its page before the tap's request left; `league-season` fails when
  the draw's rotation puts its played game in the round it washes out (it
  follows random ids; the washout takes round 3 then); `screens` one page
  timeout, passes alone.
- **Run 3: 184 suites, 4,668 assertions, all passing.** test-rls: 280 checks.
  Auth limits back to strict (30/30/150).

Not exercised, plainly:
- **No real phone and no real push service** for the follower pushes: what
  is sent is proven on the queue and through the sender with a recording
  stand-in. Whether an iPhone's Add to Home Screen opens the team (not
  sign-in) is unverified.
- The nightly sweep firing by itself (only the function it calls was run).
- Nobody timed a person through the wizard; drag with a finger; the phone's
  share sheet — as before.

For Joey to know:
- **Two older suites used to sign in as joeylameri@outlook.com** (to read
  NRIFA as its owner; one added a membership and removed it). One of them was
  run once tonight in that old form before it was rewritten — read-only,
  nothing enrolled, nothing pressed. All now use the demo owner.
- Things the lean app does differently that someone may miss: a squad's
  division table is on its games (Fixtures → a game), no longer on the squad
  page; More does not name the organisation it acts on (Home's bar does);
  switching hat or organisation is two taps, not one.
- The two-step exemption is live-counted; say if a club that grew should stay
  asked forever. Settings → Club still reads "Required" for an exempt club.

Stopped 2 Dec, about 1:30 am: finished and deployed.

---

**Session log.** 30 Nov 2026 (Mon), Sydney, afternoon and evening — **the
simplicity rebuild** (Joey, 30 Nov: "ease and simplicity is the product's main
goal… too busy, even for parents"). **Built behind a switch, NOT deployed —
Joey sees it first.** The whole of it is written up in `docs/SIMPLICITY.md`
(top section), with each role's top ten jobs before and after; screenshots,
before and after side by side, are `.shots/simple/pair-<role>-<screen>.png`,
the tournament's steps `tournament-*.png`, the shared link `link-*.png`.

**To look at it on a phone or laptop:** the dev server, then any page with
`?simple=on` (`?simple=off` puts the old app back). The live site has none of
the new screens; its database has the new tables and functions, all additive.

What changed, by the brief's parts:

- **Part 1 — the lean app.**
  1. *Features off by default.* More → Add features: 24 for a club, 15 for a
     league, each one tap (0307, `academy_extras`). NRIFA and the SPL have
     added nothing. Safeguarding is not a switch: Report a concern, Working
     With Children Checks and Welfare reports are under More → SAFETY.
     **The lean list hides things on screen only** — the database's own
     switches still read the old list, because the live app shares it.
  2. *Tabs, four at most*, by role; More in the top corner; `/teams` is the
     new Teams / My team tab; the old Admin and Settings addresses show More.
  3. *Home, three blocks*, one request (`simple_home`, 0310): 760 / 461 / 622
     / 769–839px for owner / coach / parent / organiser at 375×812.
  4. *Fewer words.* More has no line under a name; Fixtures and Chat lost
     their subtitles; Fixtures is the next twelve with Show more (an owner's
     page 5,979px → 1,146px; a coach's 10,550px → 1,223px, their own squads
     first); the league's Fixtures is the next match days (5,414px →
     1,538px); Chat folds the empty rooms; the squad page is 6,336px → 2,607px.
- **Part 2 — tournament in four steps** (0313–0314, `tournament_wizard`):
  Dates, Teams, Share, Venue, then the draw built by itself, a preview by
  field and by team, one Publish. From the link (0317–0318): follow a team
  with no account and add it to a calendar; "This is my team" waits for the
  organiser's one tap; one tap a goal and Full time, with no signal too.
- **Part 3 — the proof.** U8 / U10 / U12 with 6, 8 and 10 teams on 4 fields
  at 375px: **17 things to do**, 39 games 9:00 am – 2:20 pm, no clashes. The
  script takes 4–14 seconds; a person's one to two minutes is an estimate,
  nobody timed a person. The old setup is about 110–125 actions (read, not
  driven). Four new suites: `test-simple-shell` (44–46 checks, some depend on
  the day's data), `test-simple-home` (78), `test-tournament-wizard` (81),
  `test-tournament-link` (70); test-rls is at 262 checks.

How it was built: the switch, the feature list, the tabs, More, Teams, lean
Fixtures / Chat / squad page by the lead; Home, the wizard and the link each
by a sub-agent in the same tree (migration numbers and RLS check numbers
dealt out in advance, database work behind a lock). Migrations 0307, 0310,
0313, 0314, 0317, 0318 — all replay from empty, all applied to dev.

What went wrong on the way: for one commit (`6cd86b6` → `d34da53`) the pushed
tree had no `/competitions/new` page — one agent's commit carried another's
half-staged rename. Nothing was deployed from it. And my change to make the
tab bar share Home's request stalled a single-club coach's My team until the
shell suite caught it (fixed the same hour).

**The full suite: green on the seventh run** — 183 suites, 4,405 assertions,
all passing (1:53 am, 1 Dec). The six before it each had one or two suites
not passing, **every one a fault in a test and none in the app**, each fixed:
`push-wake` three ways (it counted a rolling ten-minute list by length; it
did not wait out the sender's 15-second quiet window; its counting rows woke
the real sender, which claimed them too), `simple-shell` reading Home before
its bar had painted, `test-branding` closing its browser before its "put Sam
back" write landed — which left the demo parent in Black & white, Dark and
made `game-page` fail after it — and three that broke only because the runs
crossed midnight (test-rls 204, `game-day`, `grounds`: "two hours ago" is
yesterday after midnight, and `toISOString()` on a local date is a day
behind). Sam's appearance was put back by hand. After the third run the
sign-in limits read 1,000 although the run said it had restored them; set
back to strict by hand, and strict (30 / 30 / 150) after every run since.

**Stopped 1 Dec, about 2 am: finished. Not deployed — waiting on Joey to look.**

Not done, said plainly: nobody timed a real person through the wizard; drag
between groups is proven with a mouse pointer and the tap alternative, not a
finger; the phone's own share sheet is not exercised (the fallback is);
followers get no pushes; a successful one-tap approve on Home is not
exercised against the demo (the optimistic row and its rollback are); the
called-off banner had no demo data. **For Joey to decide:** the seven items at
the foot of the lean section of `docs/SIMPLICITY.md`.

---

**Session log.** 30 Nov 2026 (Mon), Sydney — **the deploy** Joey asked for.
The security pass's route fixes and the whole usability pass are live (Deploys
table). Two things the 29 Nov entry below does not say: 0306 (a coach's Squad
tile opens their own squads' next game — role-nav found it), and the suite's
figures: 179 suites, 4,121 assertions on 29 Nov with one false alarm
(`public-registration`, a name matched as a substring) and the same count on
30 Nov with one false alarm (`push-wake`, above). Both tests are fixed.
**Stopped 30 Nov, about 12:50 pm: finished.** Waiting on Joey: the seven items
at the foot of `docs/SECURITY_REVIEW.md` and the usability decisions below.

---

**Session log.** 29 Nov 2026 (Sun), Sydney — **the usability pass** (Joey,
29 Nov: ease and simplicity). Screenshots before and after in `.shots/ux/`.
**Not deployed — it is the weekend; it goes out Monday morning once the full
suite is green.** What changed, by Joey's numbers:

1. **A league sees its own games.** The organiser's Fixtures said "Nothing
   coming up for your teams" and Home "Nothing in the next three weeks" under
   a strip counting 9 games. Both now show the league's draw, every division,
   by day (0298, 0300 `league_games`); a game past full time with no score
   carries **Enter result** in place. The club-only actions are gone from a
   league's Fixtures.
2. **League Admin is a league's:** The draw, Referees, Results and match
   sheets, Clubs entered, Entry fees, Notices, + Enter a team; then People
   and safety, Grounds, League set-up. Hidden for a league: kit list,
   sponsors, club health, new season, rosters — and teams and players,
   programs, the register link, imports, collect payments, game day and
   message the club, which are a club's too.
3. **`sweep-screens.mjs` opens the real Team tab** (`/directory`; it had been
   opening `/team`, a calm "Not found" that passed) and now fails on a
   not-found page. Re-run: 183 loads, none wrong — and looked at, which found
   item 12.
4. **Owner Admin:** This week (Registrations and requests · Collect payments ·
   Game day · Message the club · Teams and players), then four headings that
   open. **One place for everyone waiting** — Admin → Registrations and
   requests (`/admin/requests`, "Waiting on you"); the banner, Programs and
   Sign-ups no longer compete with it, and Home's tile and Needs-you row lead
   there too.
5. **Settings is a menu** (812px, was ~3,600): Me, My family, Payments,
   Notifications, Sign-in & security, Help — plus Refereeing and Club
   settings for those who have them. Nothing removed.
6. **Parent Fixtures:** **Going to all training** per child, to the end of
   term, with Undo (0304 `answer_all_training`; never overwrites an answer,
   skips called-off sessions); rows name the child where a family has two;
   "To answer" is an outline, not a shout.
7. **Money with separators everywhere** — one `lib/money.ts`, and the SQL
   that writes amounts (0305). CSV exports stay plain numbers.
8. **Plain words:** attendance to mark; counts that can be one ("1 sheet
   missing"); the Treasurer's header says Treasurer (`lib/role-word.ts`).
9. **Chat:** one list by latest message; rooms nobody has posted in go
   below, a competition's empty Notices last. Direct messages are in the same
   list now.
10. **Register:** the only open program is chosen already.
11. **+ Add team** at the top of the Team tab for owners, admins and
    coordinators (a coordinator in their own age groups — 0299, which is a
    widening: say if you would rather they could not), first on Admin → Teams
    and players, "Add your first team" on a new club's Team tab and Home; for
    a league it reads **+ Enter a team** (competition, division, name).
12. **Found by looking (item 3):** a big club's parent opened the Team tab
    onto every family in the club — 1,100 rows, a 69,517px page — and four
    icon buttons squeezed names to "Aisha Rah…". It now opens on **your own
    squads** and the people who run the club, Everyone one tap away, fifty at
    a time; a row is the name, and Message / Call / WhatsApp / Save to my
    phone open under it in words.

**The walks at 375px, taps from Home:** owner adds a team 3 (then the squad's
page, ready for players); organiser enters a team 3, sees this weekend's
games 0, enters a result 2, reaches referees 3; parent answers a game 1,
reaches Pay 1; coach posts 2, marks attendance 3 in a live session; a new
parent on `/nrifa/register` starts on the child's details with the program
chosen. **Not exercised, said plainly:** saving a real result and appointing
a referee on the demo's Season 4 (the pool is empty and a save would write to
the demo — the screens were opened, not submitted); the Pay button itself
(the demo club has no Stripe account); the no-teams state was simulated.

**For Joey to decide:** (a) coordinators adding teams in their own groups
(0299); (b) direct messages merged into the one chat list; (c) the register
form still shows "FIFA ID (optional)" and "FFA number" to every parent — it
reads as something to explain; (d) a member of a league who does not run it
gets "Nothing for you here" on Admin.

---

**Session log.** 26–29 Nov 2026 (Thu–Sun), Sydney — **the security pass
before real families** (Joey, 26 Nov). All of it is written up in
`docs/SECURITY_REVIEW.md`; read its "What needs you" first (seven items, the
first being that real families should not share a database with the test
suite and the demo accounts). In short: **another club's data — nothing got
through** (nine identities × 94 tables × the other clubs, other people's
account rows, another family's private rows, 193 read functions called with
another club's ids; now a suite, `scripts/test-security-attack.mjs`). **Four
serious holes found at the edges and closed:** a public team-join route that
could hand an account to a stranger who knew its mobile (A-1); two-step that
a password alone could walk around (A-3); one-time codes guessable in bulk
by sending guesses at once (A-4); and the rule that a child is never alone
with an adult in a chat, which held in the screens but not against the
browser console (C-1 to C-6 — five of the attacks worked before 0294, none
after; no child has a sign-in yet, so none had been used). Also: the live
project's **sign-in limits had been left at 1,000 per five minutes** for the
test suite — now Supabase's defaults, raised only while `npm run test:all`
runs and put back when it ends; Supabase's security advisors from six kinds
of warning to three (each explained in the review); leaked-password
protection on; `npm audit` 9 → 0; no key in the code, the bundle or any of
519 commits; uploads hold. Migrations **0293–0297**, applied to dev (which
the live site uses, so the database fixes are live); the route fixes go out
with the next deploy. **What broke on the way:** 0296's trigger failed every
save of an account's email for about five minutes on 29 Nov, late morning
(it named a column of the other table; test-rls caught it; 0297). test-rls
is 249 checks, all passing. **Not deployed: it is the weekend.**

---

**Session log.** 24–26 Nov 2026 (Tue–Thu), Sydney — Joey's decisions of 24
Nov, done in order, then the final sweep. **Stopped 26 Nov: finished.**
(1) The demo's **SPL Season 4** seeded from Season 3 (90 games from 29 Nov,
published at `/c/spl-season-4`), Season 3 ended, the stray cleared. (2)
**Lint**: 45 app errors fixed, lint scoped to the app, 0 errors. (3) The two
webhook secrets written down. (4) **Deployed 25 Nov, 2:24 pm** (Deploys
table), check-live green. (5) **The sweep.** *Security*: every public table
has row security; no policy applies to anon; a stranger can call sixteen
`public_*` functions and nothing else of ours; the only public buckets are
crests and sponsor logos; the live site sends HSTS, nosniff, frame DENY and a
referrer policy; every API route refuses an unsigned call (the webhook 400
without a signature). *Screens*: `scripts/sweep-screens.mjs` — fifteen demo
roles × Home, Chat, Fixtures, Team, Admin, Settings × light and dark at 375px,
plus three public pages as a stranger: **183 loads, none with a page error,
an error message, a blank or a sideways scroll**; a sample looked at by eye.
*Edge cases*: `scripts/sweep-edge-cases.mjs` — a person in no organisation, a
brand-new empty club (every screen and its checklist), a 120-character squad
name, a 55-character child with 900 characters of notes, the same
registration sent twice, and **one find: a parent could answer a game that
had been called off** from a page left open or the offline queue — **0291**
refuses it with a sentence (test-rls 246, all 246 pass; on the database the
live site uses, so it is live without a deploy). The Season 4 seed had also
moved three RLS checks that named Season 3; they follow the live season now.
The third full `test:all` before the seed read 4 not passing of 4,035
(game-page and edit-occurrence, fixed by Season 4; push-wake and one screens
navigation timeout, both timing); it has not been run again since the lint
refactors — a handful of suites were, green — so a full run is the first
thing next session.

- **26 Nov, later — the Next.js security upgrade, at Joey's word.** Done in
  a separate worktree and merged: **next 16.4.3 → 16.4.6** (a patch bump,
  package.json and the lockfile only; seven moderate advisories fixed in
  16.4.5; the build nudge is gone). Three independent reviews (breaking
  changes, the advisories, the diff) all said safe; types, lint and a
  production build pass. The full suite on it read 9 not passing of 4,017 —
  none the upgrade's: four suites still named Season 3, four pass alone
  (load), and **one was a real regression of the 24 Nov lint fix, LIVE since
  the 25 Nov deploy: Home showed only its two default sections whenever its
  layout was already cached** (the seeding compared against itself). Fixed.
  Also **0292**: a new season keeps who runs it (`new_season_from` dropped
  the league's name, so Season 4 read as run by nobody to the entered clubs;
  on the database, so live). RLS 246/246.
- **Deployed 26 Nov, 10:55 pm** (Deploys table): the upgrade and the Home fix are live. Before the next season run: `npm i --no-save embedded-postgres@17.11.0-beta.19` (`npm ci` removed it).

---

**Session log.** 17–18 Nov 2026 (Tue–Wed), Sydney, continuing the 16 Nov
briefs: **files through the real storage** (the simulation's FS1–FS6, all
green on their own — chat photos as PNG and JPEG, an iPhone HEIC refused with
the fix in a sentence instead of going up as a broken picture, a 26 MB photo
refused before a byte goes up, a draw PDF, match photos with the consent
warning and a family's takedown, a registration photo private until approved
— through the stack's storage service with the real policies; **0286** staff
who may read a squad chat may open its photos; `fixtures.mjs` makes the test
files). **League setup in thirty minutes** (Joey, 16 Nov): `/start` offers
the four agreed choices and no others (League and Tournament & league
organiser both found an organiser organisation — the same kind, named for who
picks it; School is gone, a school picks Academy); **0287** gives the league
its own checklist — `setup_progress` branches for a league: Crest & colours,
then the newest competition's eight steps from `competition_setup` (Venues &
pitches → Create the competition → Divisions & rules → Invite clubs / open
entries → Entry fees → Referees → Build & check the draw → Publish), every
tick read from the data; the three steps that had no state are given one —
`add_division` names a division before any club enters it, "no entry fee" is
a decision (`mark_entry_fees_free`, `competitions.fees_decided_at`, also set
by the fee trigger), a checked draw is noted (`note_draw_checked`,
`draw_checked_at`, from the Check screen); test-rls 240–241, **all 241 pass on
dev**. The screens: a **Setup tab first** inside an unpublished competition
(`competition-setup.tsx`: the steps with ticks, the division form, Set a fee /
No entry fee, the publish control; the tab goes away once published), venues
and pitches reachable from the competition (`/admin/venues?back=…` comes
back), the draw builder links to the grounds when there are none,
`/competitions/new` defaults to the organisation showing and lands on the
Setup tab, Home shows "Finish setting up the league" to the league's owner,
`/start/setup` speaks of a league. **LS1** ("a brand-new organiser starts a
league from sign-up to a published draw", in the pre-season week and in
`step.mjs --plan league`): sign-up through the real routes, the league, two-step
sign-in, two grounds with a full field and two halves each, the competition,
two divisions and their rules, sixteen clubs invited, entries open, a fee,
six referees, both divisions drawn onto their grounds, checked, published —
**33/33, 16 minutes at a thumb's pace** (62 fields typed, 37 taps, 15 screens
read, 55 s waiting; the model is six seconds a field, three a tap, thirty a
screen — the same as test-playfootball-first's; 8–12 s of calls), 112 games
and both ladders on the public page, the Setup tab and Home's checklist and
`/start` photographed at 375px light and dark (`.cache/screens/<seed>-league/`).
Two harness traps on the way: a league's staff pages want a two-step session
(`pageAs(…, { aal2: true })`, the same reason as the SQL calls' claim), and
`next build` now **stops its first run with a Next.js security-upgrade nudge**
(`SecurityFatalError`) — not a build error; the retry builds; the rebuild
script had started the old build regardless, which is why the first browser
run saw the old screens. A short run's report had overwritten
`docs/SIMULATION.md` in the working tree; restored to the full-season one (the
next full season rewrites it). **Payments through Stripe test mode** (19 Nov;
PY0–PY4 in round 10, `scripts/simulation/scenarios-stripe.mjs`, on its own with
`step.mjs --plan extra --round 10 --step PY`): stand-in merchant accounts for
two clubs and the league (Stripe's test identity values, no dashboard, closed
at the end), `stripe listen --all-snapshot` forwarding platform and
connected-account events to the app built for the stack, and a signed probe
proving the server verifies with the listener's secret before a cent moves;
a family pays a $90 program fee on Stripe Checkout and the webhook marks it
paid, the receipt queued, the quote at nothing owed; a $120 levy in three
instalments — a declined test card first and nothing marked paid, then part
one and part two, the quote and the Treasurer's Who owes following; a
withdrawal inside the window, the refund issued on Stripe and marked refunded
by the webhook, the Treasurer's list and Home clearing; a club's $750 entry
fee paid onto the league's account — 41 checks. Two findings, fixed by
**0288**: the Treasurer — whose Home said "1 refund to issue" and who saw the
club's entry fee owed — could do neither, because the refund and entry-fee
routes took owner/admin only and the entry fee row was hidden from the money
role; now `i_may_run_club` lets the routes ask the policies' question, both
routes accept whoever runs the club's money, and entry fees are readable by
it (test-rls 242–243, **all 243 pass on dev**; PY3 and PY4 read FIXED).
Harness notes: Stripe Checkout now draws its whole form inside its own frame
with new field ids (`#cardNumber` is gone; the simulation's driver types into
the frame by id, name or autocomplete and reads the email back, because Link
re-draws that box on first load — the same driver is ported into
`test-stripe-e2e.mjs`, syntax-checked but not run there, since that suite
needs the dev server to verify webhooks with the CLI's secret, below); `.env.local`'s STRIPE_WEBHOOK_SECRET (70 characters) is not the
CLI listener's (38) — by its shape the deployed endpoint's own — so
`.cache/rebuild-sim.sh` gives the simulation server the listener's from
`stripe listen --print-secret` and the file is not touched.

**Seed 5 ran to the end** (19–22 Nov; 40 pass · 30 fixed · 7 fail · 12 bugs
in 29 minutes, after a first attempt stopped at round 4 on a harness `const`
in the washout catch-up loop). Of the twelve, two were the product's: **a tap
made on one phone never showed on the other after a refresh** when the second
phone had the game page cached — the page seeded its answer buttons from the
cached first paint and ignored the fresh data that followed (fixed in
`event-detail.tsx`: the buttons follow fresh data, content-keyed, an
optimistic answer left alone); and **a squad's manager saw no past season on
Fixtures** — `my_seasons`/`season_fixtures` (0279) asked "staff, member or a
parent" and a team manager holds a club role on the squad, not a membership
(**0289**, test-rls 244, **all 244 pass on dev**). The other ten were the
harness's: the discipline sheets went in at Saturday noon after 9:15 and
10:30 kick-offs had locked them (so no card could be recorded and no
suspension followed — the sheets now go in on Friday with the picked players
on them); ten catch-up moves refused because a player in two squads would be
in two places at once (now counted as the product's right answer and left to
the league); the Easter-round Home check ran on Sunday night, when "this
weekend" is over (Monday morning now); the refund Home check assumed one
refund in the club (relative now); the MiniRoos head-to-head check asked as
a player with no guardian; the public game page's "Head to head" is an
eyebrow the stylesheet sets in capitals (matched regardless of case); and
the Season 5 plan could not run alone (the step runner finds the 2028
competition). A screen check the first attempt flagged nineteen times was
mine: 0287 had put a league's named divisions first on the competition page,
which moved every ladder and run-sheet check off its first division — the old
order (the entries', alphabetical) is back, with a division named before any
club enters it listed after them.

**Seed 6 ran to the end** (22 Nov; 40 pass · 31 fixed · 2 fail · 4 not run ·
2 bugs in 27 minutes). Neither was the product's: the simulation server had
been rebuilt during a network hiccup and come up without the CLI listener's
webhook secret, so the Stripe group's signed probe said "Bad signature" and
its four payment scenarios stood down (the rebuild script now retries the
lookup and refuses to serve without it; the group is green again on its own);
and the washout's catch-up step still counted two refusals it could not
name — it now says what is left to the league and why (a person in two
places, no room on the pitch that day, or something else, which alone is a
failure) and keeps a one-in-ten guard. **Seed 7 is running.**

**Seed 7 ran to the end** (22 Nov; 43 pass · 33 fixed · 1 fail · 0 not run ·
2 bugs in 32 minutes). Both were one harness choice, not the product: the
match-photos scenario's "a parent" was drawn from the squad's parents and
drew its team manager, who runs the squad as a coach would (0236:
`is_team_coach` is the coach, the club's staff, or whoever runs the team), so
the taken-down photo still opened for them and they could put it back — by
design. The files scenarios now act as a plain parent: no staff seat, no club
role. Two full seasons in a row (6 and 7) have found nothing new in the
product; **seed 8 is the confirming run.**

**Seed 8 ran clean — the simulation campaign is closed** (22 Nov, 12:26 UTC;
**44 pass · 33 fixed · 0 fail · 0 not run · 0 bugs** in 33 minutes). Six full
seasons since the 16 Nov groups were added (seeds 3–8, two seasons each,
20 rounds, the finals, the rollover, Season 5's first three rounds, the real
app opened in a browser at six moments as nine people, 200 families joining,
files through storage, Stripe test mode, a brand-new league set up in a
modelled 16 minutes): the ledger holds 35 rows, every one fixed or shown to be
the harness's; the last two seasons found nothing new in the product and the
last found nothing at all. `docs/SIMULATION.md` is seed 8's report. Nothing
simulated was ever on dev — the only row on dev that answers to the
simulation's names is the stray "spl season 4" of 16 Nov, created by no
account (above). The simulated league lives in the local embedded Postgres
(`.local-db/`, gitignored), stopped now; `scripts/local-db/serve.mjs` brings
it back for a look, `season.mjs --rebuild --seed N` plays it again. The full
dev suite (`npm run test:all`) was started after the last season, with no
simulation browsers running; its result is the next line.

**The full dev suite after the campaign** (`npm run test:all`, 23 Nov; 178
suites, 3,707 assertions, 45 not passing on the first run). Two causes, neither
a regression in what families or clubs do. (1) **0285 had made a squad with
history undeletable, for people** — right in the app, but 39 suites tidy up by
deleting their throwaway squads with the service key and were each leaving one
behind, which the demo guard then flagged for every suite after. **0290**: the
service role (a script, an operator; no route in the app) may delete a squad;
a person still may not (test-rls 245). (2) **The ownership fix of 16 Nov moved
the SPL from Joey's account to the League organiser's**, and some twenty
league suites still acted on the SPL as Joey, so every organiser action in
them was refused. They now act as `organiser@squadroom-demo.test` — wholesale
where every owner action was the league's, split where club-side actions stay
NRIFA's (discipline, sheet rules, blue cards, match sheets) — and the
organisations suite, whose premise was one person owning both, now founds a
throwaway academy for the organiser and removes it (a new organisation asks
its staff for two-step sign-in, so the throwaway is made two-step-free at
once, or it walls the organiser's every other browser session — which is
how two unrelated suites failed on "ORGTEST Academy — your six-digit code").
Three suites had drifted from the product for other reasons: the circular
suite expected the pre-PlayFootball-first refusal (an unconfirmed child is let
in as pending now), draw-and-ops asserted a `draw_quality` shape three
migrations old, and RLS check 114 wanted its probe event inside the grid's
first four (fifty now). The league suites are green one by one; the full run
is next, and its line follows here.

- **NEEDS JOEY (24 Nov): the demo league's draw has run out.** SPL Season 3's
  last game was 20 Nov 2026; `refresh-demo` puts NRIFA's trainings and
  friendlies back around today but, by design, leaves fixtures where they are,
  so there is no upcoming U8 competition game in the demo — `test-game-page`
  and `test-edit-occurrence` need one and stand down until there is. The
  honest fix is the demo's next season (the rollover the simulation plays:
  `start_next_season`, then a draw from today), which is a demo-content
  decision: say the word and I seed SPL Season 4 for the demo. Two smaller
  notes from the same run: `refresh-demo`'s step that gives phone-joined demo
  accounts addresses answered "Bad Request" (the accounts already have them —
  the step should skip quietly); and the stray "spl season 4" on dev (16 Nov,
  no account) is still there, left as found.
- **Lint, decided and done (Joey, 24 Nov):** the 45 errors in app/,
  components/ and lib/ are fixed — 33 `set-state-in-effect` sites now start
  their load or read the phone on the next microtask (a callback, which is
  what the rule wants; the timing is the same), Home seeds its editable layout
  during render keyed by identity, four clocks are read once lazily and one
  through a helper, five page links are `<Link>`, ChildChips takes `items`,
  the in-view hook writes its latest callback in an effect — and lint is the
  app's: scripts/, supabase/ and the caches are ignored. `npm run lint`: 0
  errors, 19 warnings (unused names), types clean.
- **Decided (Joey, 24 Nov):** `.env.local`'s STRIPE_WEBHOOK_SECRET is the
  deployed site's; the Stripe CLI's secret is for local tests only, given to
  the server under test through its environment (CLAUDE.md). Setting
  payments up (`/api/payments/connect`) stays owner/admin only.
- **NEEDS JOEY (18 Nov):** `next build` says this Next.js version "is affected
  by a known security vulnerability" and asks for `next upgrade
  --agent=security`; it is a dependency change, so it is yours to say — the
  deploy's build stops on the same nudge until it is done (a retry gets past
  it). And a competition **"spl season 4"** appeared on dev under the Sydney
  Premier League on 16 Nov at 8:28 pm Sydney, created by no account, with four
  entries and two games — no suite names it (test-organiser-journey's "SPL
  Season 4" lives under its own Magic Group and goes with it); left as found;
  say if it is yours or should go.

---

**Session log.** 16 Nov 2026 (Mon), Sydney, overnight into the morning: the
**seed-3 season ran to the end of Season 5** (30 pass · 19 fixed · 4 fail,
25 bugs logged in 25 minutes, committed after every round). Every one of the
25 was the harness's, not the product's: a PostgREST left over from an
aborted run had held the local stack's port for eleven hours, so every
screen check since noon on the 15th — including seed 3's five moments — had
looked at the wrong week, and the simulated sessions (400 days) expired once
the browser's clock reached 2028; the Season 5 checks and screens ran before
Season 5's first round because the driver ran all remaining steps at once
when the calendar ran out of Saturdays; fifteen rolled-over squads had no
coach because a coach whose own child plays came through the rollover as a
parent; a referee with an unanswered offer was treated as the referee; the
washout's catch-up moves expected a coach to be in two places. All fixed
(`stack.mjs` clears its ports, notices a child that dies, waits for the stop,
mints ten-year sessions and refuses a server whose clock is not the season's
through `public.sim_now()`; the driver runs the off-season a step at a time;
the clock never goes backwards and says so; `refereeOf` is the accepted
referee; the sheet falls to the team manager when the coach may not; the
ground manager tries later in the day). **Seed 4 ran clean through both
seasons** (30 pass · 19 fixed · 4 fail · 7 bugs): one real product bug — the
new **public game page failed on the server** (a function handed to a client
component; fixed, `head-to-head.tsx`/the page) — and six harness
expectations (a nine-team division has no second meeting; finals of four are
three games; the rollover's managers must go through `grant_club_role`, and
a coach whose check has lapsed stops only their own squad; the catch-up
moves). **The `test-many-hats` timeout was a product bug, and Joey's own
kind of account:** a person wearing several hats bounced between Home and
sign-in for ever, because the setup checklist answered `null` to a President
who is not an owner and the screen hook read every `null` as "signed out"
(135 reloads in 25 seconds). Fixed in `lib/hooks/use-screen.ts` (the session
decides) and **0282** (the committee that runs the club reads the checklist;
test-rls 235, all 235 pass on dev); the suite passes end to end.
`scripts/local-db/serve.mjs` holds the local Postgres up for ad-hoc queries;
`.next-sim` (2,515 build files) had been committed by mistake and is
untracked. Joey's next two briefs arrived during the morning: **(a) more
simulation scenarios** (files through real storage, 200 families joining
mid-season through the sign-up flow, role requests, Stripe test mode for a
sample of clubs, two devices and two parents, admin mistakes, feature
switches off, a family's export and deletion) — the local stack now has an
auth service (the admin API, the password grant, magic links — accounts are
rows in `auth.users`, the 0272 triggers do the rest) and a storage service
(files on disk, rows in `storage.objects` written as the caller so the real
policies decide; `stack-services.mjs`, smoke-tested end to end), and the
four product areas have been mapped, and the first groups are built and
green on their own (role requests; two parents and two devices — which found
**0283**, one answer a child: the register, the game screen's roster, a
parent's own view, the Saturday view, the manager's tile and a parent's
reply count had five different ideas of a child two guardians answered for,
and a coach whose join link is used is now told; 208 families joining
through the real sign-up routes in two seconds, all approved and in their
squads); **(b) the registration flow, PlayFootball first** — **0284** is on
dev (the club-level switch, the import kept as rows to claim from, a
family's claim by name + birthday + FFA number, "PlayFootball pending"
admission with the team sheet as the gate, the Registrar's weekly import
reminder, the chase for every pending child, the Registrar reading the
queue, fees as extras on the front door; test-rls 236–237, all 237 pass)
and **the screens are built**: the Step 1 screen with the club's
PlayFootball link and "I've done it" (`components/playfootball-first.tsx`,
on the public register page and both join screens), the claim card in the
form, emergency contact and kit size as the only new questions, "club
extra" on the program card, the fee line and the pay-now card, the
PlayFootball-first switch and page under Settings → Club, the Registrar's
queue accepting a pending child, the import screen's standing line, and the
routes carrying it all; **`scripts/test-playfootball-first.mjs`** (a real
browser at 375px on a throwaway club): the family whose child is in the
import finishes step 2 in **about 6 seconds at a thumb's pace, 7 things
typed, nothing the import had asked twice**; the family whose child is not
is let in as PlayFootball pending, chased with no game in sight, the club
reminded to import a week on (once), and confirmed by the next import; a
club that does not require PlayFootball skips Step 1 — all green; **(c) the
ownership fix** (NRIFA and the SPL are
separate organisations): applied on dev by `scripts/demo-spl-ownership.mjs`
— Joey owns NRIFA only, the League organiser account owns the Sydney
Premier League beside SPL Admin, NRIFA stays entered in SPL Season 3 with
its three squads, so Joey sees the league as a club head; `docs/DEMO.md`
updated. Then three more simulation groups built and green on their own —
feature switches, admin mistakes, a family's data — which found **0285**: a
switched-off feature still worked through its functions (now off means
off, polls by a trigger, the poll button hidden); a wrong draw import had no
undo (`undo_event_import`); re-publishing a draw mid-season met eight pairs
three times (the pair skip looked only at a pinned game in the same round);
a squad with 15 players and 52 games could be deleted outright (refused
now, End the season offered; the two composite set-null keys named their
column); a family's erasure took their payment records with the login
(`payments.profile_id` set null instead). test-rls 238–239, all 239 pass —
after lending Joey the SPL's seat for the suite's run, since the league
checks were written when one account owned both. A trap found on the way, now in CLAUDE.md: `migrate.mjs` knows a
migration by its name without the number, so `0284_playfootball_first`
read as 0162 and "applied" nothing until renamed.

- **NEEDS JOEY (simulation, 16 Nov):** a referee's offer that nobody
  answers is never chased — the league's Home counts the game as without a
  referee, and the coordinator must notice; say if a reminder to the
  referee (and the coordinator after three days) should exist. After a
  rollover a coach whose own child is in the squad comes back as a parent
  on the new squad (one row a person); the club re-adds them as coach, which
  the role-request path already handles — say if the rollover should carry
  coaches and managers across by itself.

---

**Session log.** 14–15 Nov 2026 (Sat–Sun), Sydney: **the SPL Season 4
simulation is built and running** (`docs/SIMULATION.md`, `docs/BUGS.md`,
`scripts/simulation/`). A made-up league — 60 clubs, 300 teams, 4,500
players, 12 grounds, 150 referees, every role — plays February to June 2027
on the local Postgres with a simulated clock (`clock.sql`), the crons and
the push drain emulated, every scenario on Joey's list of 13 Nov as timed
steps, and (from 15 Nov) **the real app opened in a browser at 375px** at
five moments as nine people, against a small local Supabase (`stack.mjs`:
PostgREST on the embedded Postgres, an auth stub, a proxy; the app built
once for it on :3300). A full season takes about 21 minutes; it commits
after every round. The first full runs found and fixed: **0276** (a draw of
two legs and bye weeks, round dates in the competition's zone, Joey's draw
rule of 15 Nov — a coach or manager never in two games, families at two
grounds a warning, club clashes fine — a game moved by name lands on its
pitch, the field in the mirrored event, a team withdraws, referees told of
a call-off or a move, finals of four, a shootout, a minimum sheet, under-18
referees off U15+, entry-fee reminders, incident and abuse reports pushed),
**0277** (the league's Home on a Sunday), **0278** (staff read the squad
chat, team managers read the notices, a forfeit is off for the families, a
ladder that is off is off). All applied to dev with types and test-rls
(230 checks). The UI gained the two-leg draw and bye weeks, finals of four,
the minimum sheet, the shootout on a ruling and "withdraw" on the entries.
No deploy (Joey says when). The seed-2 season found 9 bugs against the
first run's 31 — the fixes hold — and **Joey's past seasons + head to head
brief (15 Nov) is built: 0279** (a finished season is read-only and never
deleted — `end_season`/`reopen_season` and a guard on every table of it;
the season switchers on the match centre, the competition page and
Fixtures; `new_season_from`; a team's history through the rollover lineage;
a family's past seasons with results; a public game page), **0280** (the
Treasurer sees the entry fees and the levy — found by the simulation) and
**0281** (head to head is this season's only, Joey's correction the same
afternoon). The simulation now plays a **second season**: after the grand
final the league ends Season 4, the sixty clubs roll over to 2028, SPL
Season 5 starts from Season 4 and plays three rounds, and PS1/HH1 check
that Season 4 is reachable from every place and that head to head stays
inside the season. All applied to dev (234 RLS checks). **Next:** the
seed-3 run with the second season; reruns with new seeds until a full run
finds no new high or medium bug.

- **NEEDS JOEY (simulation, 15 Nov):** three rules were assumed and are
  easy to change — an under-18 referee is kept off U15 and older games
  (`referee_unavailable_reason`); half an hour is the travel time between
  grounds in the coach-clash rule (`staff_clash`); a club whose entry fee
  is still owed is reminded every fortnight after fourteen days
  (`queue_entry_fee_reminders`). A withdrawn team still shows on the ladder
  with the games it played and no label yet. The hydration warning in
  `next dev` and `test-many-hats` timing out on the dev server are still to
  be looked at (the production build is clean).

---

**Session log.** 11 Nov 2026, evening Sydney: **Big Club Mode Phase 1 is
done by its own definition** (`test-definition-of-done` on Inner West FC,
`scale/message-the-club` on the local big dataset), Phase 2 is planned in
`BUILD_PLAN.md` item 11, and Joey's **role requests** brief (11 Nov) is built
and proven (0255–0256). Built today: 0249 trials, 0250 grounds and slots,
0251 game day, 0252 volunteers, 0253 safety, the Inner West FC demo, 0254
(a club in club mode gets its new age-group channels as notices — found by
the definition of done). Everything is applied to dev. **Deployed at about
8:45 pm Sydney** once Joey had rotated the two tokens (#25 done): the first
upload came up unstyled (the deploy script published the wrong folder —
fixed, redeployed, checked with the new `check-live`; Deploys, below). Part C
is done (0257–0261) and the registration brief is under way — gap 1 pay-now
(0262), gap 2 the photo (0263), gap 3 the Active & Creative Kids voucher (0264),
gap 4 the family dashboard (0265), gap 5 Find a club (0266), gap 6 Register
as (0267), gap 7 the club's review (0268), gap 8 save and resume (0269) and
gaps 9–10 receipts and the card fee (0270) are built and proven, and the
brief's own test list is covered suite by suite (two children in one
checkout included) — **the registration brief is done**. The full run that
followed found one real regression (0261 had locked every coach's join link;
0271) and eighteen suite problems, all fixed. **Joey's sign-up and account
creation brief (12 Nov; `BUILD_PLAN.md` item 17) is built (0272, 13 Nov
2026)** — the row below says what, and what it changed in the suites — and
**the "Feels instant" pass (item 16) is built the same day (0273–0275;
`SCALE.md` §6 has the before and after)**. Next: the SPL Season 4
simulation (`docs/SIMULATION.md`), local Postgres only.

- **New NEEDS JOEY #26 (from the sign-up brief, 12 Nov):** turn on
  **leaked-password protection** in Supabase Auth when the project moves to
  Pro (Authentication → Settings → Password security; it is a Pro feature).
  And **#19 (Resend + a sending domain) now also gates real families signing
  up**: the 6-digit confirmation code goes by email, and Supabase's built-in
  sender is rate-limited to a handful an hour. Commit and push hourly;
Joey says when the next deploy is.
- **New NEEDS JOEY #27 (the "Feels instant" pass, 13 Nov):** Netlify runs
  our server code in **us-east-2** and refuses to move it on this plan
  (`PATCH /sites/{id} {functions_region: "ap-southeast-2"}` → 422 "You
  cannot edit functions regions"; Personal / nf_team_dev). Every main screen
  now loads from the browser straight from Sydney, so this only costs the
  API routes (approve, pay, account, webhooks) a Pacific crossing — but a
  plan that allows a Sydney region (Site configuration → Build & deploy →
  Functions → Region, then a redeploy) would take that away too. Also from
  the pass: **production's `password_min_length`** is still Supabase's 6
  (dev is 8 — Authentication → Providers → Email → minimum password length).

## Day summary — 9 Nov 2026 (Mon): the token, migration day, the deploy

- **Token renewed and checked read-only** (200; squadroom-dev the only
  project visible). **0044a and 0208–0228 applied to squadroom-dev** in one
  go, all 22 clean; **0229** followed the same afternoon (a grant the first
  real run found). Types regenerated (114 tables, 304 functions).
- **Three full runs with the demo guard on.** #21 (143 suites, 3,007
  assertions) was the first time the sections that had waited for the token
  ran for real: six things found, two of them real bugs (the league's
  Notices composer behind a missing grant; the email gate never showing in a
  development build), one a real gap (an unsynced Appearance choice lost on
  reload), three test premises. #22 (3,022): two harness-side misses the
  working gate exposed. #23 (3,026): one timing miss (`push-wake`, a shared
  15-second window; hardened, green twice on re-run). Everything else green;
  the demo guard quiet throughout.
- **Deployed to squadroom-dev** (the Deploys table below): the second
  deploy under the milestone rule — 0208 → 0229, a Monday, after the runs
  above. Demo refreshed and demo passwords set, twice (before #22 and after
  #23). Every phone-joined demo account now has a demo email, because the
  gate works.
- **Built today before the token arrived:** R-20 offers to returning
  players (0221–0222), M5 game photos (0223), S-07's database half (0224),
  G-07 helpers (0225), B-08 bank payments and pay later (0226–0227), the
  division table from a league's file (0228).
- **Joey's decisions (9 Nov):** #23 the club collects the whole fee and the
  league sees what each club owes it; #22 two-step compulsory for owners,
  admins and league staff; #21 Supabase Pro, Small compute (December). Then
  two briefs, in order: the organiser groups and "Academy vs league
  organiser"; and after those, **Big Club Mode** (`docs/BIG_CLUB_MODE.md`).
- **Joey, later the same evening — two more, and a change of order.**
  (1) **Two-step by text, not an app** ("too hard for volunteers"): built
  first, as asked — **0232–0233 applied to dev.** The second step for
  owners, admins and league staff is a six-digit code texted by Twilio
  Verify (emailed when there is no mobile; shown on the screen for a demo
  account); "Trust this device for 30 days"; an authenticator app optional
  for anyone, never required; coaches and families untouched. The
  organiser-groups work in progress (0232 as it was, the chat list's
  Competitions group, the Admin rename, the People card, demo accounts,
  test-rls 170–173, test-club-heads) was stashed for it and is next.
  (2) **A full-season simulation** ("SPL Season 4", 300+ teams, ~60 clubs,
  14 rounds and finals, every role, every "must not", peak timings, a
  bugs file) — saved verbatim in `docs/SIMULATION.md`, queued after Big
  Club Mode. **The queue now:** organiser groups + "Academy vs league
  organiser" → Big Club Mode → the simulation. Commit and push hourly; no
  deploy until Joey's next milestone.
- **Then the organiser groups** (0234–0235, after the two-step change):
  a two-way Clubs room per competition for the league and the entered
  clubs' heads, organiser↔head direct chats, a Referees room per
  organiser, the Competitions group in the chat list, the People card on
  the Clubs tab, "Organise a tournament or league" on Admin, and the two
  one-role demo sign-ins. L-30 and D-7 in the spec; test-rls 174–177;
  `test-club-heads`.
- **Big Club Mode began** (10 Nov): the audit, then step 1 — streams, the
  eight club roles with a scope, the activity log (0236). Joey's 10 Nov
  brief then set the order: four audit fixes first (roles as a set on one
  membership, adults, team categories, the Welfare officer), the rest of
  Phase 1 with the organiser group, the Dribl gaps, then the simulation.
  **Part A done the same day:** 0237–0238 (hats), 0239 (adults), 0240
  (categories), 0241 (the Welfare officer). Three more briefs arrived and
  were saved verbatim: registration as close to Dribl as possible
  (`REGISTRATION_BRIEF.md`, after Part C), feature switches
  (`SIMPLICITY.md`, built right after Part A so Part B arrives with its
  switches), and the organiser group (Part B).
- **Found on the way, fixed:** `/competitions` and Home's Competitions card
  had been empty for everyone — a foreign-key hint that does not exist made
  PostgREST answer 400, quietly. `test-competitions-list` now looks.
- **New NEEDS JOEY #24:** the live site texts no codes until
  `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` and `TWILIO_VERIFY_SERVICE_SID`
  are in Netlify's environment (they are in `.env.local`; a text costs
  money, so that is Joey's switch to flip, not mine). Until then a real
  owner of a club that requires two-step is offered the authenticator app
  on the live site; demo accounts are unaffected (the code is on screen).
  Email codes also wait on Resend (#19). NRIFA and the SPL still do not
  require two-step (#22, Club settings → one-way switch).

## Day summary — 4 Nov 2026 (after the deploy; migrations blocked all day)

The Supabase access token died on the afternoon of 3 Nov and Joey will
replace it "tonight or tomorrow", so everything below is **code only**.
Nothing was deployed after the 3/4 Nov milestone deploy (Joey: "don't
deploy for this alone"); it all waits for the next milestone or his word.

- **Every screen follows the organisation the browser is showing.** Seven
  pages still took "the first academy by name"; the Admin hub, Admin →
  Payments, Members, Invites, the roster importer, Scan and the family's
  Payments became thin pages with browser-side loaders. `test-org-follows`
  21.
- **Home simplicity pass** (Joey's nine points): parent Home 2.4 → 1.4
  screens, coach 1.7 → 1.3; one Needs-you list (the parent's jobs are rows
  in it), one orange card, one number for "to answer", no Channels on Home,
  the next two fixtures (three for a coach), fortnight-old announcements
  hidden, signed-out → /signin, training rows padded, "not answered", an
  Edit button. "COACHES SPL" was a custom chat with two parents (now out);
  a coach's Admin hub no longer offers what the database refuses.
  `test-coaches-channel` 5, `test-coach-scope` 15, 0208 written (unapplied).
- **Referee payouts parked** (Joey): tracking only; the Stripe routes and
  button removed.
- **Tidy:** the stray `nrifa-1` organisation deleted; no test leftovers in
  the database; F-06 (Squadi) will not be built — Dribl only; spec rows
  R-17, X-02, B-08, B-09 corrected, R-21 renumbered.
- **X-10, the labels half:** a 21-screen accessibility audit
  (`test-a11y`), 93 things fixed (placeholder-only fields, 16–22px text
  buttons via `.tap`), the light accent deepened to 5.2:1 and orange
  surfaces on `--accent-ink`.
- **R-21 Registration dashboard** on Admin → Programs, staff only,
  computed in the browser. `test-registration-dashboard` 8.
- **S-07 Two-step sign-in, the app's half:** enrol in Settings, a gate
  above every page, a nag for staff. `test-two-step` 16. The database's
  half is a migration.
- **B-08, the safe half:** new club accounts ask Stripe for BECS.

**Full runs:** #14 (122 suites, 2402), #15 (124, 2423), #16 (125, 2444;
caught the orange contrast), #17 (126, 2446; two timing failures that pass
alone — my browser tests were competing with it), #18 (127, 2469, after
S-07, run on a quiet machine: clean). All green bar `test-rls`, which
cannot run without the token.

**Needs Joey:** #12 the Supabase token (then: 0208, test-rls, photos, the
division table, BECS "processing", pay-later, the fee split, the 2FA
policies); #14 Stripe on the live site + NRIFA's Express click-through;
#4 the privacy notice; #5 Xcode.

**Late evening, 4 → 5 Nov (four briefs from Joey, in the order sent):**
- **X-10 Dynamic Type:** every text size in rem; Android follows the phone
  (the `text-scale` tag), the iPhone through a pre-paint script; three rows
  that broke at 200% now wrap. `test-text-size` 17, `test-a11y` at 200%.
- **G-09 the Squadroom brand:** white on near-black `#101012`, colour only
  for needs-you / going / out; the SR icon, the logo, every app icon and a
  manifest from `brand/`. Before/after at 375px. `test-brand` 29.
- **G-10 club & league branding + Appearance:** logo upload with colours
  suggested from it and a phone preview before Save; the logo replaces the
  initials everywhere; club colours on the bar, buttons and tabs with
  black-or-white text by contrast; Appearance per person (Club colours /
  Black & white × Match my phone / Light / Dark). **0209 written,
  unapplied.** `test-branding` 42 (+2 waiting for 0209).
- **X-05 the game page as a match preview:** the hero, Preview | Match
  sheet | Ladder, availability first, both sides' form and ladder rows —
  and every game time in the venue's timezone (a 2:20 pm kick-off had been
  able to read 3:20 am). **0210 written, unapplied.** `test-game-page` 26.
- **The scale test** is queued for after the weekend (NEEDS JOEY #18: two
  questions — branching costs money, and a branch is its own project).
- Nothing deployed (Joey: no deploy). New NEEDS JOEY: #16 SPL's real logo,
  #17 one reading of "4 designs" to confirm, #18 the scale test.
- **5 Nov afternoon:** full run **#19** (131 suites, 2,620 assertions) —
  green bar `rls` (the token) and two suites that turned out to be
  colliding with the demo data; both fixed (build-log row "The suites were
  damaging the demo"), the demo's games, trainings and U8 chat restored.
- **5 Nov evening → 6 Nov (Joey: "keep going", then the league notices
  brief):**
  - **X-09, score taps with no signal** — and the first browser test of the
    outbox found it had never kept anything offline (it asked the auth
    server who was signed in). Fixed with seven related faults; RSVPs, the
    register and score taps now all work with no signal. `test-no-signal` 33.
  - **League notices** (0212–0213), **every account has an email** (0214)
    and **a teenager's login with a parent's yes** (0215): the app halves
    done and tolerant; the migrations wait for the token (#12). Two recorded
    decisions reversed at Joey's word and written into CLAUDE.md and the
    spec (D-5, D-6).
  - New NEEDS JOEY: **#19** Resend + a sending domain for December, **#20**
    three questions the 13+ logins reopen (the under-16 rules first).
  - Full run **#21**: 135 suites, 2,690 assertions — not passing: `rls`
    (the token), and two the evening's changes caused, fixed and re-run
    green: `register-flow` 16 (registration now needs an email) and
    `text-size` 17 (email HTML is exempt like the sign-in email: mail
    clients read px). No suite left the demo changed. 0208–0215 parse with
    PostgreSQL's own parser (pglast), every function and trigger body too.
  - Nothing deployed (the brief: no deploy).
- **6 → 7 Nov (Joey: "keep building", then "use the free local Supabase"):**
  every key screen timed and under 1 s (the chat's 61 requests are 14; a
  person's Appearance, which had never loaded, does); a local Postgres that
  applies all 217 migrations and passes all 133 RLS checks on a copy of the
  demo — so the eight migrations waiting for the token are tested, and two
  faults in the history were found and fixed (0044a, 0121); the scale test
  done locally (`docs/SCALE.md`), with 0216 from it. New NEEDS JOEY #21 (the
  launch plan). Nothing deployed.

## Evening summary — 3 Nov 2026: the money moves (Stripe test mode), and the first deploy

Joey pasted the Stripe **test** key and, an hour later, a Netlify token.
Both are in `.env.local` only (gitignored; the file was checked). Stripe
confirms `livemode: false` before anything runs; the test card is
4242 4242 4242 4242 and nobody is charged.

**Proven end to end on Stripe test mode** — `scripts/test-stripe-e2e.mjs`,
run by hand with `STRIPE_E2E=1`, the dev server and `stripe listen`
forwarding platform and Connect events to the webhook (migration 0207):

| | What Stripe and the webhook did |
|---|---|
| Connect | `POST /api/payments/connect` makes the club's **Accounts v2 Express** account and an onboarding link; status read back on demand and on every `capability.updated`. |
| Registration fee | Leo's $45 paid on Checkout; charged on the club's own account, **no application fee**; the webhook marks the row paid; the family's list shows it. |
| Several kids, one checkout | One session, a line per child, a payments row per child; $30 + $27 (the seed's 10% second-child ladder); both rows paid by one event. |
| Voucher + instalments | $20 off an $80 camp in four parts; the first checkout charges exactly part 1 ($15); the schedule then shows part 1 paid, part 2 next, and the next checkout is part 2. |
| Refund | The club issues $15 of the $45 on its own account; Stripe says succeeded; the webhook marks the one row the refund named; a parent cannot issue one; twice is refused. |
| League entry fee | The Ravens' owner pays the SPL's $120 on the **league's** account; a parent cannot; the webhook marks it paid; the league's fees view shows it; the league's balance is $120. |
| Referee payout | **Stripe refuses:** *"Cannot create transfers between connected accounts."* The route marked nothing; the run stayed draft for the treasurer. **Joey, the same evening: parked** — tracking only, no Stripe payouts, no bank files; the referee's "Connect Stripe", the league's "Pay through Stripe" and both routes removed. |

**Three things found and fixed on the way:**
- Stripe's AU defaults put **Klarna, Zip and Link** on a junior club's fee
  page; Checkout is now **cards only** (one line in each checkout route;
  reversible if a club asks). Checkout also pre-ticks "Save my information
  with Link", which adds a required phone number.
- The webhook matched refunds through `charge.refunds`, which current API
  versions no longer send; it now listens to `refund.created/updated`.
- `test-payments` deleted the club's real billing row at the end of every
  run — it now puts back what it found.

**What a script cannot do:** finish an Express account's onboarding. Stripe
owns requirement collection for Express — the API refuses to write its
identity, people or terms acceptance once the link exists, and the hosted
test-mode pages (with their "Use test phone number" shortcuts) sit behind
an hCaptcha that answers "Challenge closed" to any automated browser,
headless or not. So the suite proves the route and then moves the money on
a test-mode account the API *can* activate (`scripts/_stripe-test-accounts.mjs`:
no dashboard, platform collecting fees and losses, Stripe's test values),
and closes everything it made at the end. Clicking through NRIFA's real
Express onboarding in test mode is a two-minute job for a person (NEEDS
JOEY #14).

**Also today:** the Supabase personal access token in `.env.local` began
answering `401 Invalid access token` mid-afternoon (NEEDS JOEY #12). It was
valid an hour earlier; nothing here changed it. It blocks `npm run
db:migrate`, `scripts/_sql.mjs` and `test-rls` until a new one exists; 0207
was applied before it died.

**Deploy:** see the Deploys table.

**Session log:** see the line under the Deploys table.

## Morning summary — 3 Nov 2026 (the 2–3 Nov run; Joey sent two more items during the day)

**Done, in the order asked (STEP 0–3, then Joey's two daytime messages):**

- **STEP 1 Product direction** → CLAUDE.md (customers, the four-role
  navigation rule, the new deploy rule, session logging).
- **STEP 2** security sweep (0185: five anon-callable functions and an
  allow-list test), test reliability (sessions cached, dev auth limits
  raised, retry), role navigation (0186 `home_jobs` + a browser test per
  role proving the two-tap rule).
- **M9 League mode complete** bar the three Stripe halves (L-17…L-28 in
  0187–0191); `test-league-season` passes.
- **G-01** self-onboarding checklist (0192), **money polish** without the
  key (vouchers, overdue chase, 0193), **G-08** `/for-clubs` with the free
  trial, **M7** prepared as far as this machine allows (NEEDS JOEY #5).
- **M3 complete:** C-05 voice/video, C-06 threads, then **C-11** (0194:
  typing, ticks, link previews, swipe to reply). 0195 fixed two polls from
  before 0044 that drew blank.
- **G-05** development (0196): coach notes, termly reports with ratings,
  clips as links — on the player card; the family sees what is shared.
- **R-19 New season, graded** (0197, Joey's first daytime message): the
  rollover preview is a plan — re-grade, split, merge, leave out, the
  oldest group kept or released, a new intake — and a mid-season "move
  players" tool. (Notice of Offer renumbered R-20.)
- **L-29 Venue & pitch layout designer** (0198, Joey's second daytime
  message, asked for as "L-27" — which is Nominations): venues with a pin
  and amenities, pitches drawn and cut up, hours, sizes per age group, the
  clash rule in a trigger, the draw on pitches, call-off by pitch, the
  family's map with directions.

**Afternoon and evening, 3 Nov (Joey: "Stripe key next couple of days;
continue the next phase"):** the rest of **M4** — E-05 availability grid,
E-06 the team sheet that tells the families, F-07 the match-day list and
the hour-before push, F-05 results from a league export and the squad's
form (E-07 and E-08 were already done by X-19 and L-29) — then **M5** —
X-02 goals and assists, X-03 Player of the Match with the family vote,
X-01/G-06 the live ticker into the chat, X-07 the club table, X-11 the
parent pulse, X-04's Player of the Match card (nameless, like every card).
**M4 is complete; M5 is complete bar photos on the match centre and X-08
sponsor slots (M8).** Migrations 0199–0204.

**Full runs:** #3 green (pushed), #6 green bar my own premature RLS check,
#7 green (108 suites, 2,170), #8 green bar test-search's speed check under
load (460 ms vs 205 ms alone — a flake), #9 green (111, 2,301), #10 green
(115, 2,387); pushed after each green run. **105 → 117 suites, ~2,450
assertions.**

**Deploys:** M9 (and now M3) are complete milestones, so a production
deploy is due under the new rule — **blocked: no `NETLIFY_AUTH_TOKEN` on
this machine** (NEEDS JOEY #7; it is a Tuesday, so the day is allowed).

**Two ID collisions, both decided and logged:** Joey's "R-19" collided with
the plan-only Notice of Offer → that became R-20. Joey's "L-27" collided
with Nominations (built) → the venue designer is **L-29**. If either
should be the other way round, say so and the docs change; nothing in the
code carries the numbers.

**Still needs Joey:** #1 Stripe test key (eight money items) — **Joey, 3 Nov
afternoon: "next couple of days"**, so the Stripe halves are queued right
behind it; #5 Xcode and CocoaPods (free) then the Apple account; #7 the
Netlify token (two milestones waiting to deploy); #9–#11 unchanged.

**Session log:** stopped 3 Nov 2026 at the end of L-29 — see the line under
the Deploys table.

## Morning summary — 1 Nov 2026 (overnight run)

**M9 League mode is complete bar the three Stripe halves, and its
acceptance test passes:** `test-league-season` runs a simulated SPL season
as five people — 6 divisions, 8 clubs, 168 games drawn weekly on two
grounds and mirrored into families' calendars; a referee appointed,
accepting, checking in, reporting and paid; sheets from both sides,
confirmed by the other; a red card that suspends a child and is refused by
name on next week's sheet; a washout that postpones a round and tells the
U8 parent why, then a reschedule that tells them it is back on; ladder,
then a final seeded first v second; the public page with the lot and not
one phone number; the parent seeing the draw and nothing else.

**Built since the last summary:** L-06 referees (pool, block-outs,
appointments with a push, check-in, report) · L-07 referee payments (fees,
runs, bank/cash, CSV; Stripe transfer waits on the key) · L-12 share link
and embeddable widget · L-13 league roles (competition manager, referee
coordinator, discipline officer, ground manager — writes scoped by area)
· L-15 reports (results, ladders, discipline, entries, referee payments as
CSV) · L-14 a league imports its own draw from a file · L-02/L-16 entry
fees and public tournament entry (online payment waits on the key) ·
**R-18 Circular 26-02** from your message, with `SQUADI_INTEL.md` §6
folded into the plan docs and your pricing rule in CLAUDE.md. Migrations
0161 → 0167; test-rls now 74; every new screen checked at 375px in both
themes. `smoke-demo` has a four-role league section.

**Deploy:** Sunday 1 Nov 8pm Sydney was the weekly slot. **Not deployed —
no Netlify token on this machine** (NEEDS JOEY #7). The full suite was not
run for it either, for the same reason; next slot Sunday 8 Nov.

**Next, in the agreed order:** M10 Differentiators (W-02 concussion
register and W-03 safeguarding gate first, both P1) unless you move it
(NEEDS JOEY #10); M7 native is blocked on the Apple account (#5); then M3.

**Needs you:** #1 Stripe test key (now blocks the league's online fees and
the referee transfers as well as everything in M1/M6) · #7 Netlify token ·
#9 is the SPL sanctioned / is NRIFA a Club (decides which programs get the
PlayFootball switch) · #10 M10's slot · #11 pricing.

## Morning summary — 30 Oct 2026 (overnight run)

**Built and pushed, each with its own suite, test-rls after every
migration (now 53 checks), every new screen checked at 375px in both
themes:** G-02 the club's front door · R-11 program questions (builder,
four types, validated) · R-07 bulk approve on both queues · R-17 Settings →
My family · B-02/B-03 instalment and family-discount settings · R-14
PlayFootball status with weekly family reminders · R-12 season rollover ·
R-13 trials → offer → pay · B-05 finance CSVs · R-15 withdraw with refund
before a cut-off · X-06 the player card with a private photo · R-02 the
three-step register flow with a resumable draft. Plus the sweep's fixes
(critical Next RCE, two anon-callable write paths, the push-queue counter)
and `docs/DRIBL_PARITY.md`, the Connect parity tracker you asked for.
Migrations 0131 → 0146. Nothing in the plan was dropped.

**Then M9 League mode, through the day (30 Oct):** L-01 division rules ·
L-03/L-05 season squads, eligibility and match sheets from both sides ·
L-08 discipline (cards → suspensions → blocked from the sheet) · L-09
match-day ops (call off a day, postpone, reschedule, forfeit, bye — every
change pushed with its reason) · L-10 ladder adjustments with reasons ·
L-11 league comms to club staff only · L-04 the card at the ground (league
officials, and the opposition on match day) · L-12 top scorers on the public
page · **L-06 referees** (pool, block-outs, offer/accept/decline with a
push, check-in, report, the Refs tab and `/referee`) · and, from your
message, **R-18 Circular 26-02** (PlayFootball first — per program,
Accept refused until confirmed, the club's own export imported, fees
tick) with the whole of `SQUADI_INTEL.md` §6 folded into the plan docs and
your pricing rule in CLAUDE.md. Also fixed: nav badges never loaded (an
unbound `rpc`), and a React 19 hydration warning on every page (the theme
script sat outside `<head>`). Migrations 0147 → 0162; test-rls now 67.

**Still blocked on the Stripe test key** (the one thing that unblocks the
most): the card charge itself, instalment retry, several children in one
checkout, vouchers, bank transfer / pay later, the league–club fee split,
and actually *issuing* a refund (everything up to the Stripe call is
built and tested).

**Needs you, in order of what it unblocks:** #1 Stripe test key · #7 a
Netlify token (production is at least three days stale and on the
vulnerable Next; I cannot deploy without one) · #6 file-upload questions
(a decision) · #8 may I delete the stray "NRIFA" organisation (its screen
bug is fixed).

**Broke:** nothing that stayed broken. Eleven of the suites' first runs
caught a bug in what they tested — each fixed the same hour and noted in
its commit.

### Morning summary — 29 Oct 2026

**Done:** the tidy-up (Step 0), the Step 1 plan (M9 and C-10 written into
the docs, two decisions recorded in CLAUDE.md), and the **project sweep Joey
asked for before building** — which paid for itself: a critical RCE in the
share-card renderer, two database write paths open to strangers (one could
un-cancel a called-off game), a null reason, and a push-queue counter that
never moved. All fixed, all asserted, audit at 0. Details under "Project
sweep". Tests no longer depend on a healthy dev server, and
`docs/SQUADROOM_SPEC.md` now matches the code — five statuses in it were
wrong, two of them saying work was blocked that has in fact been applied
for days.

**Broke:** nothing — no feature code was touched. But the tidy-up turned up a
**real pre-existing defect in the push queue** (the retry counter never
increments through the RPC path, so the retry cap never engages), written up
below. And a full `npm run test:all` can no longer be trusted on demand:
**34 of 58 suites could not sign anybody in**, which is the Supabase project's
**auth rate limit**, not a failure. Running the whole suite twice in an hour
is what exhausts it — I did exactly that tonight. The suites that need no
sign-in all passed: outbox 31, recurring 22, join-codes 16, league-draw 9,
project-guard 9, reminders 8, minor-dms 3, navigation 2.

**The one thing that would unblock the most work:** a Stripe **test** key.
It is free, it takes about three minutes, and it is currently the only thing
standing between us and eight of the registration and billing items Joey
asked for — one checkout for several children, the sibling discount,
instalments, promo codes, refunds, overdue reminders and the finance export.
Exact steps are in NEEDS JOEY below.

---

## Build log — 29 Oct 2026, overnight (M1 + M6, non-Stripe parts first)

| Item | Status | Proof |
|---|---|---|
| **G-02** `/{slug}` front door | **Done.** Crest, colour, open programs with price and places left, Register, the public draw. Cached, cookie-less, indexable; unknown slug is a 200 "not found". The app's tab bar was painting under it — fixed in the shell with one `isPublicPage` rule | test-public-academy 18, screens, navigation, a look at both themes |
| **R-11** program questions | **Done, four types.** Builder on the program screen; text / yes-no / pick-one / date; validated and normalised by a trigger; answers checked in the route; queue shows labels | test-program-questions 21 |
| R-11 file upload | **Not built — needs Joey** (below) | — |
| **R-07** bulk approve + assign | **Done, both queues.** Select → tick → one squad for all → Accept N; progress shown, failures named | test-bulk-approve 11, in a real browser at 375px |
| **R-17** Settings → My family | **Done.** Each child: about, squad and number, kit sizes (editable), medical and emergency (editable), agreements (view, withdraw, re-agree). A withdrawal by either parent registers at once | test-my-family 22, test-rls 46–47, screens both themes |
| **B-02 / B-03** admin UI | **Done, the non-Stripe half.** Club settings → Family discounts (the 0102 ladder, as percent); "Ask for a payment" → paid in 1–12 instalments, fortnightly to termly. Retry/dunning and the actual card charge still need the Stripe key | test-fee-settings 11, screens both themes |
| **R-14** PlayFootball status | **Done.** Status + FFA number on the roster; count per squad; parent's view; weekly reminder to the family a fortnight before the next match — for 'pending' only, after the first version queued 30 against the seed | test-official-rego 14 |
| **Parity tracker** | `docs/DRIBL_PARITY.md` — 20 rows against Dribl Connect, each with a spec ID and an honest status. Three new IDs: B-07 vouchers, B-08 bank transfer / pay later, B-09 fee split | — |

| **C-11** the small things that make chat feel like WhatsApp — "typing…", ticks, link previews, swipe to reply (STEP 3 item 6; the last M3 row) | **Done** (0194). The composer says "typing" on the channel's private broadcast topic — a second policy on `realtime.messages` lets members SEND on their own topic, a stranger still cannot even listen; the line forgets a nudge after four seconds. Ticks on a sender's own messages from `channel_members.last_read_at` (✓ sent · ✓✓ some · ✓✓ blue all), the same fact as the announcement "seen by"; a parent may ask about their own, a host about anyone's. Link previews fetched ONCE by the server (`/api/link-preview`: signed in, http(s) to a public host only, the private ranges and the metadata address refused, 5 s, 512 KB, cached a week, 60 an hour per person) — a phone never reaches out to a URL somebody else typed. Swipe right on a bubble to reply; links in a body are tappable. **M3 is complete.** | test-chat-polish 32 (rules, the route's refusals, a real typing nudge between two browsers at 375px, the swipe, the card), test-rls 101; chat both themes |
| **G-05** development — coach notes, termly reports, clips on the player card (STEP 3 item 6, second half; the first of W-09) | **Done** (0196). A coach's note is private by constraint and policy; a termly report (text + four optional 1–5 ratings) is private until shared, and sharing tells the family once with a push that opens the card; a clip is a link to video that lives elsewhere (http(s) only, the club's own games only as the source), shared by default, never public. Writers: owner/admin or the squad's cleared coach; readers: writers, and the family for what is shared; a teammate's parent or another club is told no. Also 0195: two hand-made polls from before 0044 kept string options and drew blank — backfilled, test-rls 102 guards it. | test-development 40, test-rls 103; card as coach and as parent, both themes |
| **R-19** New season, graded — Joey's 3 Nov message, slotted after G-05 | **Done** (0197, Admin → New season). The preview is now a plan the owner edits before confirming: a select per player sends them to any of the new squads or leaves them out (a select, not a drag — a drag is a desktop gesture and this screen is used on a phone); "Split into two" and "Merge into…" per squad; players on the club's oldest age group listed on their own with move up / keep (a same-age squad made on demand) / leaving — nobody dropped by default; "Add a new intake squad" opens a squad with nobody on it and its registration program open. The plan is checked whole before anything moves (a child with no destination is an error by name; a foreign or already-rolled squad is refused). Split and kept squads descend from the old one so the re-registration report chases them; the intake is not chased. Mid-season, "Move players between squads": pick a squad, tick players, pick where, preview (who joins the chat, the number staying, games landing on the calendar), confirm. Chats follow via 0098's trigger, numbers via the per-season pool, calendars because events belong to the squad. **Renumbered:** the plan-only "Notice of Offer" was R-19; Joey filed this as R-19, so Notice of Offer is now R-20 in SPEC, PARITY and BUILD_PLAN. | test-regrading 42, test-season-rollover re-run green; season screen both themes |
| **X-12 Matchdays** — Joey's 3 Nov evening list, item 1 (core, free) | **Done** (0206). Fixtures tab: Upcoming · Matchdays. Matchdays is the played games — the score (from the game or its fixture), the scorers, the video — and no Player of the Match. A coach adds the video by pasting a link or uploading a file (a private bucket, 50 MB — the project's file limit — bigger goes by link); one push per member of the squad, "U8 SPL v Hornsby Heat — video is up"; only the squad's people and the club's staff see any of it; the coach is told that a link follows that service's privacy settings and can be forwarded while an upload stays private. **Item 2 (R-19 extras) was already built in 0197** — verified, nothing to add. **Item 3 (Analysis Pro) is planned, not built** — BUILD_PLAN "M7b" and SPEC X-13. **Item 4** — CLAUDE.md's pricing rule now reads: core never charged to parents; optional extras may be bought by any individual account. | test-matchdays 27, test-rls 110; Matchdays and the video on a game shot both themes |
| **G-03 / X-08** help inside the app, and a thank-you to the sponsor (M8, the two pieces that need no account from Joey) | **Done** (0205). Settings → Help and support: write to Squadroom, see your threads, get a push when a person replies; the platform admins' inbox and status notices on /platform; a public /status page. Admin → Sponsors: the club's own sponsors (logo, link, slots, pause, views in 30 days), a strip under the public match centre's header counted once per load by the server, and "with thanks to" in the footer of every share card. Squadroom takes nothing. | test-support 19, test-sponsors 18, test-rls 109; help, status, sponsors and the strip shot both themes |
| **X-07 / X-11 / X-04** the whole club on Saturday, how it felt, and the star as a card (M5) | **Done** (0204). "Results across the club" folded above the draw on the Fixtures tab: every squad's P W D L GF–GA, last five, latest score. After a game, one tap per family — 😀 😐 🙁 and a word — seen only by the coaches, with the family's name. The Player of the Match share card keeps the rule every card has: **no child's name on it** — the trophy, the squad, the coach's word, the score. With this, **M5 is complete bar photos on the match centre and X-08 sponsor slots (M8)**. | test-club-results 16, test-rls 108; table, pulse (parent and coach) shot both themes |
| **X-01 / G-06** the whistle and the roar — live score taps (M5) | **Done** (0203). From half an hour before kick-off the coach taps kick-off, +1 us (scorer, optional assist), +1 them, half time, full time, a card, a word; each tap is a chat line from the coach that 0088 pushes to every family, and a timeline row; a slip is undone within a minute and its line comes down. Full time writes the result and the goals into the stats; a game in our own competition keeps its official score on the sheet. | test-live 22, test-rls 107; the game live as coach and parent, both themes |
| **X-02 / X-03** who scored, who starred (M5) | **Done** (0202). Goals, assists and minutes per child per game, entered by the coach after the whistle; the season on the card and as a table on the squad's page. One Player of the Match per game, picked with a word and posted once to the squad's chat as a 🏆 announcement; an optional family vote (one per adult, kick-off to a day after; the coach sees the tally live, the families once it closes). | test-stats 25, test-rls 106; game (parent and coach), card and team page shot |
| **F-05** results from a league export, and the squad's form (M4) | **Done for results and form** (0201). The importer gained score columns (home/away, for/against, or one "2 - 1" column) turned into ours and theirs by which side was ours; `apply_imported_results` puts them on the games the file imported, matched by reference or by day and opponent; a scoreless row leaves a result alone, a corrected score corrects it, a score for a game we lack is counted. `team_form` and a form strip (last five as W/D/L, season totals) on the team page. **Not built:** a division table from the export — every club's games would have to be stored; our own competitions already have a ladder. | test-results-import 16; form strip both themes |
| **F-07** the match-day list and the hour-before push (M4) | **Done** (0200). Five items on every game for the coaches: team sheet (ours links to our sheet and ticks itself when submitted; a league export's says "submit it at the league — a late sheet is fined" and is ticked by hand; we never link into Dribl), publish the side, kit and first aid, the register, the score — the ones the database can see tick themselves. A pg_cron sweep every ten minutes pushes each coach of a squad with a game 50–70 minutes out what is still to do, once; nothing for training, a called-off game or a parent. Note: I briefly overwrote `scripts/test-match-day.mjs` (L-09's suite) with the new one — caught it in the same minute, restored it from git, and the new suite is `test-match-day-list.mjs`. | test-match-day-list 22, test-rls 105; the list on a game, both themes |
| **E-05 / E-06** the coach's availability grid, and the team sheet that tells the families (STEP 3 item 8: the rest of M4) | **Done** (0199). The grid on the squad's team page: players × the next four games and sessions, the last two registers alongside, a tap for the reason and who gave it. Publishing a team sheet (0125) now pushes each selected family their spot, meet time, ground and kit — once per player per role — and the left-out families only when the coach ticks it, gently. E-07 was already done by X-19 + the attendance panel; E-08 by L-29; both rows updated. | test-availability 21; grid both themes |
| **L-29** Venue & pitch layout designer — Joey's 3 Nov message (asked for as "L-27"; that is Nominations, built 2 Nov, so filed as **L-29**) | **Done** (0198). Venues get a map pin and amenities; pitches are drawn on a canvas — a full pitch, cut into halves, thirds or quarters, dragged with a finger, named, with hours per day; sizes per age group with MiniRoos-style defaults and a per-division override. The clash rule lives in a trigger on fixtures (a pitch, its parent and its sub-pitches never double-booked; outside the hours refused) and keeps the old text labels true, so nothing downstream changed. The draw builder draws a division on the right-sized pitches inside their hours around what is booked and says what did not fit; the call-off takes one pitch; the referee's list is as before; a family's game page shows the ground drawn with their pitch marked and Directions. Admin → Venues and pitches is new; the draw builder, division settings and call-off gained a choice each. Also: full run #8 flagged only test-search's speed check (460 ms under full-run load vs 205 ms alone) — a timing flake, not a failure. | test-pitches 48, test-rls 104; venues, layout, game page, call-off at 375px both themes |
| **G-08** the public "for academies, clubs and leagues" page with the free trial (STEP 3 item 7) | **Done** (`/for-clubs`). Static and cookie-less, no tab bar; what Squadroom does for a club and for a league, how the trial works, the club-pays rule said plainly, no price. "Start free" → sign up by email → found the club → the half-hour checklist | test-for-clubs 10, navigation and screens suites re-run, screens both themes |
| **M7** native app — what can be done without the Apple account (STEP 3 item 5) | **Blocked on tools, not on the account.** The shell, the adapters and the push server side were done in an earlier phase. This machine has no Xcode, CocoaPods or JDK, so `npx cap add ios` cannot run — and a simulator build, which needs no paid account, cannot either. `native/README.md` gains the App Store review notes and the deep-link steps. NEEDS JOEY #5 reworded: install the free tools first | — |
| **B-07 / B-12 / B-04** vouchers and the overdue chase — the money polish that needs no key (STEP 3 item 4) | **Done** (0193). Vouchers per club: a code with a dollar value or a percentage, a kind (Active Kids-style government, club, coach, volunteer, scholarship, sibling), uses, an expiry; a family types it on one child's fee and the redemption is recorded for the books; the one price function takes it off after the family discount, so who-owes, the family's list, Needs you and the checkout agree. The chase: a daily sweep tells the family three days before a fee is due and at 3, 7 and 14 days overdue, then fortnightly, once each; a club can switch it off. What still needs the key — the charge itself, instalment retry, several children in one checkout, bank transfer, the league–club split, issuing a refund — stays under NEEDS JOEY #1 | test-vouchers, test-rls 100, payments / fees / program-fees / finance-export / withdrawals / fee-settings / trial-offers suites re-run, screens both themes |
| **G-01** self-onboarding in under 30 minutes (STEP 3 item 3) | **Done** (0192, `/start/setup`). Founding a club lands on a six-step checklist with a clock: crest and colours inline (swatches, any colour, the crest into a public crests bucket in the club's folder — the one picture that belongs on the public page), then squads, roster, programs, coaches and first training, each one tap to the page that already does it and each tick read from the data, never from the list. The moment the five core steps are first all done is recorded on the club, so the half hour is measured on every club that signs up. The owner's Home shows "Finish setting up — n of 6 · m min" until then | test-self-onboarding, test-rls 99, first-run / role-nav / organisations suites re-run, screens both themes |
| **L-25 / L-27 / L-28** referee extras, nominations, bulk tools — **M9 complete bar the Stripe halves** | **Done** (0191). Referees: a decline needs a reason, a late pull-out is refused, referees of the allowed grades take open games from their own page, a club puts up its own referee inside the window (unpaid, marked as the club's), an under-18 names who is paid; rules per competition on the Refs tab. Nominations: a club proposes a division with a comment and the squad locks; the league sets the division and unlocks; a date-of-birth band per division enforced on the sheet with an exemption. Bulk: scores for many games, a round moved by days (every family told, games pinned), a round called off; on the run sheet | test-league-tools, test-rls 98, referees / referee-auto / referee-payments / match-sheets / sheet-rules / league-season / draw-and-ops / chain suites re-run, screens both themes |
| **L-18 / L-20 / L-22** scorer handoff, sanction codes and one-card-away, forfeit chain (M9 remainder, P2) | **Done** (0190). Cards take the federation's codes (Y1–Y6, R1–R8); a suspension carries the code of the card that tipped it; the club is pushed when a player is one yellow out and again when it lands or a red is shown; the discipline tab shows the codes and the warning. A forfeit is asked for by the coach, approved by the club, decided by the league — only then the forfeit score — with each step pushed, club staff skipping the club step, and the league seeing waiting forfeits on the match-day list. The scorer hands their phone to the referee, who types the mobile the league holds (any format) and Confirm: verified and ended in the referee's name, failed tries on the record, no referee account needed; a referee ending from their own phone verifies too | test-match-day-chain, test-rls 97, discipline / match-sheets / sheet-rules suites re-run, screens both themes |
| **L-23 / L-24 / L-26** fixture flowing, draw quality, match-day ops (M9 remainder, P1) | **Done** (0189). Fixture flowing: the league opens a window (until when, days either side); inside it a home club's move that the other club agrees to is done on the spot and everyone is told; an away club's, a far-off, or an after-the-window move waits for the league as 0174 had it. Draw quality: pairs, home/away and slot balance per team, two teams of one club on at once, double headers, travel, empty slots; a closed field's impact before it is closed. One source of truth: a game moved by hand is pinned and a rebuild draws around it. Match-day ops: the league's live list on the run sheet — sheets missing, scores to resolve, not ended, referee reports due, no referee this week, suspended, corrections, change requests. The existing `match-day-ops.tsx` was briefly overwritten by a file of the same name and restored from git within the minute; the dashboard lives in `match-day-dashboard.tsx` | test-draw-and-ops 30, test-rls 96, fixture-changes / league-draw / fixture-generation / match-day / finals suites re-run, screens both themes |
| **L-17 / L-19 / L-21** sheet lock, match lifecycle, finals eligibility (M9 remainder, P1) | **Done** (0187). Per division: sheets lock N minutes before kick-off (30; 15 for youth), finals need N games on a sheet, playing up is capped. After the lock a manager is refused with the time; the accepted referee or the league can still put a sheet in, logged as changed after the lock. A game is ended by the referee or the league once it has kicked off and is locked from then on; what is wrong becomes a correction request (score / event / sheet / other) pushed to the competition's runners, applied (a score is set; anything else reopens the game for the fix) or declined with a note, the requester told, all in the match log. Finals eligibility and the borrowing cap are counted from the sheets and refused on the sheet by name. The full run also caught 0185 revoking `generate_fixtures` from the organiser's screen — 0188 puts the organiser check in the function itself and the grant back | test-sheet-rules 25, test-rls 95, match-sheets / discipline / league-season re-run (the season test now submits sheets an hour out, as a match day goes), screens both themes |
| **Full `test:all`, first in weeks** | First run: 100 suites, 1,775 assertions, 16 not passing. Second: 102 suites, 4 not passing (one more hygiene offender, `test-registration`). **Third, 21:47: 103 suites, 2,026 assertions, all passing** — the first fully green run, and the one the night's commits were pushed on. The failures, all traced: three to 0185's `generate_fixtures` grant (0188); one to a season-test step that still expected a parent to see a league broadcast (0157 moved those to coaches channels — expectation fixed); three to `test-navigation` not seeing links built as `${origin}/ref/…` (paths written out); the rest to **suite hygiene** — `test-clearances` wiped NRIFA's clearances and put nothing back, and `test-import-diff` deleted Marcus's seed U8 coaching in its teardown, so every later suite found the U8s with a lapsed or missing coach and failed on his behalf. Both now snapshot and restore. The seed was repaired by hand | the reruns below |
| **Role navigation** (Joey's STEP 2c, 2 Nov) | **Done.** `home_jobs` (0186) works out which of the four people is looking — parent, coach, owner / club admin, league organiser (a league's staff or anyone holding a league role) — and Home opens with that person's three jobs as tiles, each a link to the exact page: parent *Answer · Team chat · Pay* (+ the latest announcement); coach *Post · Squad · Attendance* (the register's session if one is open, else the next); owner *Registrations · Who owes · Message everyone* (+ "today across all teams"); league *The draw · Referees · Results* (+ "this weekend"; the counts are L-26's missing sheets, unfilled referees and disputes). Chips above the tiles switch organisation in one tap, each labelled with the persona there. `?tab=` deep links on the competition page. Nothing is greyed out: a parent has no Admin tab, no "Run the club"; a league's footer says "Run the league" | test-role-nav 36 in a real browser (four people, every job in two taps, the one-tap switch), test-rls 94, Home as all four roles at 375px in both themes |
| **Security sweep** (STEP 2a) | **Done.** The catalog said 166 of 295 public functions were executable by anon — `create or replace` keeps the old ACL, so 0132's closed default never reached them. 0185 revokes EXECUTE from anon and PUBLIC on every non-extension function, re-grants exactly five (`public_academy`, `public_programs`, `public_match_centre`, `public_competition_entry`, `peek_competition_invite`), recorded with a reason in `app_private.anon_callable`; two internal helpers (`resolve_source`, `generate_fixtures`) lose their authenticated grant too. Every other security-definer function a member can call names its caller in its body (asked of the catalog, not the files). `scripts/_sql.mjs` is the read-only catalog query used for the sweep | test-rls 92 (fails the day an off-list anon function appears) and 93 (every secdef function checks its caller); public-academy, public-registration, league-public, league-entry, join-flow, join-codes re-run green |
| **Test reliability** (STEP 2b) | **Done.** Three things: `scripts/_auth.mjs` signs a person in once and caches the session in `.cache/` (gitignored) for every later suite, refreshing rather than re-verifying — 24 suites with the stock sign-in rewired to it; `scripts/configure-auth-limits.mjs` raised the DEV project's verify / OTP / refresh limits from 30 to 1000 per five minutes (through `endpoint()`, so only squadroom-dev; production keeps the defaults); `test-all` waits a minute and retries a suite that still trips the limit instead of recording a failure | a full `npm run test:all` after the night's changes (below) |
| **Product direction** (STEP 1) | **Done** in CLAUDE.md: customers, the four-role navigation rule with each role's top three jobs, the new deploy rule (milestone complete + full tests green, never Sat/Sun, security fixes at once, every deploy logged, missing `NETLIFY_AUTH_TOKEN` → NEEDS JOEY), and session logging | — |
| **C-05** voice notes + short video | **Done.** Same private `attachments` bucket, same path rule and the three 0034 policies, now accepting audio and video up to 25 MB (about thirty seconds of phone video; the picker refuses bigger before uploading). The send button becomes a mic when nothing is typed; tap to record (up to 60 s), Done adds it as a pending chip, send as usual. Voice notes play inline; video plays inline, capped at 60vh, `playsInline`. Chat list says "🎙 Voice note" / "🎬 Video", the push says "sent a voice note". The photo-consent prompt also fires for video. Safari records AAC/MP4, Chrome Opus/WebM — the adapter labels whichever it got | test-media 15, test-rls 91, chat / threads / mentions / digest suites re-run, screens both themes |
| **C-06** threads on announcements | **Done.** Replies to an announcement fold under it in the feed ("8 replies ›", tap to open); a reply notifies only the announcement's author and the people already in the thread, never the channel; a reply to an ordinary message is unchanged; a mention inside a thread still reaches whom it names. `channel_messages` carries `reply_count` and `reply_to_announcement` | test-threads 10, test-rls 90, chat / mentions / digest suites re-run, screens both themes |
| **C-07** notification digest | **Done.** Off by default; grouped every 10 / 30 / 60 minutes per channel ("5 new messages in U8 SPL"), timed for the end of the window, counted up in the queue row itself; announcements, mentions, DMs and everything urgent still go at once. Settings → Message pushes | test-digest 12, chat / mentions / notifications suites re-run, screens both themes |
| **C-04** scheduled messages | **Done.** "Send later…" → a message only the sender can see until a minute-by-minute publisher sends it as an ordinary one at its time, through the same triggers; strip above the composer to move or cancel. Two migrations because Postgres will not use a new enum value in the transaction that added it | test-scheduled 19, test-rls 89, chat suite re-run, screens both themes |
| **C-03** @mentions (M3 begins; M10 complete bar W-09's "later" list) | **Done.** `@` autocompletes from the channel (names and labels, no phones); a mention is its own push through a mute and quiet hours; `@everyone` for hosts only; bold in the bubble | test-mentions 11, test-rls 88, chat suite re-run, screens both themes |
| **W-08** chat in your own language | **Done.** A per-person language (off by default); messages render translated with "original" one tap away; translated once per message per language (Haiku) and cached; read only by the channel's members; capped in the database per person and per club per day. **The suite never calls the model unless `TRANSLATE_TEST_LIVE=1`** — your no-spend rule. 0178: a new profiles column needs its own column grant (0012's pattern), found by the suite | test-translate 14, test-rls 86–87, chat suite re-run, screens both themes |
| **W-06** QR check-in | **Done.** A per-game QR on the match page for the manager or the league; the referee scans and lands checked in — only the appointed referee, only inside the window | test-qr-checkin 10, test-rls 85, screens both themes |
| **W-01** respect marks | **Done.** Opposition manager and referee mark players / coaches / spectators 1–5 after a game with a note; league dashboard lowest first with the notes; a club sees its own averages; a parent nothing; never public (the table has no read policy at all). The referee's report form carries the marks for both sides | test-respect 21, test-rls 83–84, screens both themes |
| **W-07** game changes + overdue block | **Done.** A club proposes a move with a reason, the other club agrees or declines (pushed, with a note), the league approves — through the ordinary reschedule, so families hear — or rejects; a notes thread for the managers; a parent sees none of it. The overdue-fee block is a club setting (off by default) with a grace period; it only ever stops a *yes*. The suite needed NRIFA's U8 coach as the club's manager (the owner also owns the SPL) and had to park the seed's old unpaid fees | test-fixture-changes 28, test-rls 81–82, screens both themes |
| **W-05** auto referee assignment | **Done.** Preview a day (who is free, lightest load first, keep a referee at the ground for back-to-back games), Ask them all as one batch of ordinary offers, Undo the ones not yet accepted. The suite's first run exposed a real flaw in 0161's clash rule — the 30-minute travel buffer applied between two fields at the same ground, so nobody could ever do 9:00 and 10:00 at one venue — fixed in 0173 | test-referee-auto 24, test-rls 80, test-referees re-run, screens both themes |
| **W-04** privacy centre + the notice | **Done.** One section per child on My family — who sees what, from the code that decides it; the parent's public-name switch wins at once on the public page; links to the card, export and erase. `/privacy` is the notice written for a nine-year-old first, with the parents' version under it, cookie-less, linked from every public competition page; every sentence in it is checked against a migration | test-privacy-centre 15 (public page re-checked after the switch), test-rls 79, screens both themes |
| **W-03** safeguarding gate + conduct register | **Done.** A lapsed WWCC (expired, barred, not found) removes coaching rights on the spot — roster, sheets, posting to children's channels — and the board says so; renewal gives them back; nothing recorded stays the 0120 backlog. A reportable-conduct register any member can file into from Settings, read only by safeguarding officers, with referred-to and outcome. First run found the roster still readable through team membership (0170); the live policies use `app_private` helpers, not 0013's public ones | test-safeguarding-gate 24, test-rls 77–78, chat / sheets / card / family suites re-run green, screens both themes |
| **W-02** concussion register (M10 begins) | **Done.** A parent or coach records it; the child is refused on every sheet by name until the club accepts a medical clearance uploaded into a private bucket (family + club coaches only); the referee's card says "No play". Neither Squadi nor Dribl holds this | test-concussion 19, test-rls 75–76, screens both themes |
| **M9 acceptance** `test-league-season` | **Passes.** Six divisions, eight clubs, 168 games drawn weekly on two grounds and mirrored into families' calendars; a referee appointed, accepting, checking in, reporting and paid; both sheets, confirmed by the other side; a red card that suspends a child and is refused by name on next week's sheet; a washout that postpones 24 games and tells the U8 parent why, then a reschedule that tells them it is back on; the ladder, then a final seeded first v second; the public page with 169 fixtures, the ladder and top scorers and not one phone number; the parent seeing the draw and nothing else. 44 assertions as five people. `smoke-demo` gained a four-role league section | test-league-season 44 |
| **L-02 / L-16** entries and fees | **Done bar the Stripe charge.** Entry fees per division with the league's own "how to pay"; owed the moment an entry exists, owned by the club that claims it, ticked off by the treasurer (bank / cash / waive); the club sees what it owes. Teams enter from the public page with no account, rate-limited, and an accepted request becomes an entry plus the same join link an invited club gets. Online payment to the league waits on the key (B-09) | test-league-entry 31 through the real route, test-rls 73–74, screens both themes |
| **L-14** a league brings its draw | **Done.** `/competitions/[id]/import`: a file the league exported itself, mapped column by column with a human, previewed day-first, written once — entries per division (linked to entered clubs by name), fixtures at local time with the file's match id kept so a re-import moves a game instead of doubling it and leaves a played one alone. Squads stay with each club's roster import. Hit the regex-after-a-statement ASI trap for the sixth time; named the value | test-league-import 18, test-rls 72, screens both themes |
| **L-15** reports | **Done.** Results, ladders, discipline and entries as CSV from one route (referee payments from L-07's); each through the caller's own session, so a club gets its competition and the organiser the contacts; a Reports card on the Clubs tab. No migration — every report reads what was already built | test-league-reports 9 through the real route |
| **L-13** league roles | **Done.** Competition manager, referee coordinator, discipline officer, ground manager — held at the league, given to its members by staff. Writes are scoped by area (`may_run`), so the referee secretary cannot touch a ladder and the ground manager cannot overturn a suspension; every official still sees the draw and never a club's people. The twenty area functions were regenerated from the live database with one guard swapped rather than retyped. First run caught `v_areas \|\| 'staff'` being read as array-concat (0165) | test-league-roles 35, test-rls 70–71, four earlier suites re-run green, screens both themes |
| **L-12** share link + widget | **Done** (L-12 complete). A Share button on the public page; `/c/[slug]/embed` is the widget — no header, a link back, the one path the site allows to be framed (`frame-ancestors *` on that path only; DENY everywhere else) — and the organiser copies an iframe snippet from the publish control, choosing ladder / fixtures / scorers. The dev server needed a restart for the header change | test-league-public 19, screens both themes |
| **L-07** referee payments | **Done bar the Stripe transfer.** Fees per role; a run from the games referees checked in to (never twice, amounts locked at build time); paid by bank transfer / cash in one tap or by Stripe transfers when the key and both accounts exist (the route says which is missing); void a draft; the treasurer's CSV with bank details; the referee's page shows fee, owed and paid, and takes bank details that only the league's staff can read | test-referee-payments 23, test-rls 68–69, screens both themes |
| **R-18** Circular 26-02 (Joey's ask, 30 Oct) | **Done.** Per-program "requires PlayFootball registration"; FFA number + FIFA ID on the public form, the request and the roster; Accept refused in the route *and* by a trigger until the club confirms (one tap on the request) or the export says so; `/admin/import/playfootball` reads the club's own export — never a login, never a scrape; a per-season "fees are in PlayFootball" tick in club settings. Plan docs for the rest of SQUADI_INTEL §6 landed in the same hour (BUILD_PLAN, DRIBL_PARITY, SPEC, CLAUDE.md) | test-circular-26-02 21, test-rls 66–67, screens both themes |
| **L-06** referees | **Done.** A league's pool with claim links (a referee is never a member of anything), block-outs, availability per game with the reason, offer → accept/decline → withdraw each with a push, check-in three hours either side of kick-off, the referee's report (organiser reads it; clubs see that it exists). "Refs" is the sixth tab on a competition; `/referee` is the referee's own page, linked from Settings only for referees. First run of the suite found the seed's NRIFA owner also owns the SPL, so the club in the checks is Ravens | test-referees 40 (an official, two referees, a club owner, a parent), test-rls 64–65, screens both themes |
| **L-04 / L-12** card at the ground, top scorers | **Done (L-12 bar the share link and widget).** The player card opens for the league's officials (any child on a season squad in their competition) and for the opposition's manager on match day, from a name on the sheet — ±1 day of kick-off, nothing before or after; neither can edit it. Top scorers on the public page from the sheets, final games only, named by each club's own rule with a family's opt-out winning | test-league-public 13 (an official, a visiting manager, a stranger), test-player-card 16 still green, screens both themes |
| **L-10 / L-11** adjustments, league comms | **Done.** Point adjustments with a reason, shown by every ladder including the public one. League broadcasts moved from each club's academy-wide channel to its coaches channel — the old behaviour sent a league secretary's message to every family at every club, against the "draw, not people" rule | test-ladder-adjustments 9, test-league-comms 6, test-rls 62–63 |
| **L-09** match-day ops | **Done.** Call off a day or a ground, postpone/cancel, reschedule, forfeit, bye; every change reaches each club's squad chat with the reason through the existing fixture → event → push chain | test-match-day 20 |
| **L-08** discipline | **Done.** Rules per competition; red or Nth yellow → suspension automatically; served by missing games; refused on the sheet by name; tribunal, appeal, overturn with a reason; the Cards tab and report. Two first-run bugs fixed (0154, 0155) | test-discipline 24, test-rls 60–61 |
| Nav badges never loaded | **Fixed** — `app-shell` called `rpc` detached from its client (`this.rest` undefined), caught by capturing the browser console during a screenshot | — |
| **L-03 / L-05** squads, eligibility, match sheets | **Done.** Season squads from the roster; playing up by division rank; a sheet with an ineligible child refused by name; both sides submit and confirm each other; goals/cards/subs; both scores — agreed is final, disagreed is disputed until the organiser rules; full log. Also fixed a 0132 regression that had stopped club managers scoring | test-match-sheets 36 across two clubs, test-rls 56–59 |
| **L-01** division rules (M9 begins) | **Done.** Per-division points, tie-break, scores public/hidden, ladder on/off, match length, squad size; the ladder and the public page honour them. 0150 fixed a regression 0148 introduced on the public page for a few minutes | test-league-divisions 12, test-rls 54–55 |
| Push-queue open question | **Decided** (0147, 0149): a claim counts whether or not there is a device — test-notifications had encoded that months ago and its reasoning is better; deliverable rows are claimed first | test-push-wake 9, test-notifications |
| **R-02** three-step register + draft | **Done.** Who's playing → details → review & send; the draft survives a reload and reopens on the step; the fee is shown, not taken | test-register-flow 16, in a real browser |
| Club settings org bug (#8) | **Fixed** — resolves the organisation the browser is showing. Deleting the stray org is still your call | screens both themes |
| **X-06** player card | **Done.** `/card/[id]` — photo in a private bucket under the child's own path, family and coaches only; squad, number, DOB, FFA number, PlayFootball status. Linked from My family and the roster | test-player-card 16, test-rls 52–53 |
| **R-15** withdraw + refund | **Done bar the Stripe call.** Program policy (full until a date, X% after); Withdraw on Sign up with the money said first; refund computed and recorded; Refunds panel on Collect payments issues it on the connected account, or says plainly that Stripe isn't set up | test-withdrawals 17, test-rls 50–51 |
| **B-05** finance export | **Done.** Two CSVs from Collect payments — every fee per child with Stripe ids, and totals by program / squad / family. Money from the one price function | test-finance-export 14 |
| **R-13** trials → offer → pay | **Done.** Offer control on the trial's list (squad program + days); guardians notified; `/offer/[id]` to accept (pre-approved, into the squad, then the fee) or decline; lapses by date. Two of its own bugs caught by the suite and fixed (0141, 0142) | test-trial-offers 26, test-rls 48–49 |
| **R-12** season rollover | **Done.** Admin → New season: preview, then clone / move / keep numbers / open next season's squad program / end the old squad; "not yet re-registered" report with a weekly nudge | test-season-rollover 20, screens both themes |
| **S-07 Two-step sign-in, the app's half** (4 Nov; migration-free; TOTP is enabled on the project) | **Done.** Settings → Two-step sign-in (QR / key, six digits, on; confirm to turn off); a full-screen gate above every page for a password-only session once a factor is verified; the Admin hub asks owners and admins without it. The database's half — refusing AAL1 for staff writes, and the gate being undismissable for staff — is migration-day work. A code is good once per thirty seconds, which the test had to learn | test-two-step 16, gate and settings at 375px light and dark |
| **R-21 Registration dashboard** (4 Nov; migration-free) | **Done.** One card at the top of Admin → Programs: this season's registrations by status, children, new vs back, age groups (U9, U11, …), gender where recorded, places filled against capacity. Computed in the browser from what RLS lets the person read; a parent gets no card. "Against targets" beyond capacity needs a column — migration day | test-registration-dashboard 8, 375px light and dark |
| **X-10, the labels half** (4 Nov; migration-free, picked because the token is dead) | **Done.** A browser audit of 21 screens (parent, coach, owner, stranger; 375px): every control named, every field labelled, every image described, nothing under 24px to tap, the current tab says so. Found and fixed: the chat search, the composer, the message editor, the poll fields and two settings menus had only a placeholder; thirty-odd text-styled buttons were 16–22px tall ("Have a voucher code?", "Withdraw", "Remove", "Add a reaction", the sender's name, "Email me a link instead", "Reply", "Report", "Send later…") — a `.tap` class gives them 32px of hit area in place. B-08's safe half went in the same hour: a new club account asks Stripe for BECS so its review starts; Checkout stays cards-only until BECS is active on the account and `payments` can say *processing* (migration day) Full run #16 then caught the orange cards: white on `#DD5620` is 3.9:1, and once the Admin hub rendered fast enough to be measured the screens suite failed it. The light accent is `#C2410C` (5.2:1 with white) and every orange surface now takes its text colour from `--accent-ink` instead of hard-coded white, which also fixes dark mode's light-orange cards | test-a11y 22 (21 screens + the tab bar), screens 36, tsc clean |
| **X-10, Dynamic Type** (4 Nov; migration-free) | **Done.** Every text size in rem (12 px sizes in 58 files and the stylesheet; the badge, two selects, an attachment chip and a Home tile sized in rem too), no font size on `html`; Android opts in with the `text-scale` meta tag (Chrome 146+ scales the root itself), the iPhone through `lib/text-size.ts` (Dynamic Type via `-apple-system-body`, 16–32px, before the first paint). Two screens broke at 200% — the game page's Going/Maybe/Out and the public match centre's tabs — and now wrap; the chat card's row got the same rule. Unchanged at the default size (screenshots of the rows at 100% and 200%, light and dark). Also: a training session's call-off button said "Call this game off" — the word now follows the event; the five Create Next App SVGs in `public/` deleted | test-text-size 17 (new), test-a11y 64 (21 screens × labels, 125%, 200% + the tab bar), tsc clean, lint clean on the changed files |
| **The Squadroom brand** (Joey, 4 Nov evening, `brand/`; migration-free) | **Done.** White on near-black `#101012`, monochrome greys (no blue tint), colour only where it means something: orange needs you, green going, red out/called off — no navy, no gold, "maybe" grey. `--bar` (the app bar, sign-in, join, the public heroes, the player card) is `#101012` in both themes; `--brand` (primary actions) flips, near-black on light and white on dark, so every surface's text takes that surface's ink — a codemod moved 194 tags from `text-white`/`#fff` to `text-brand-ink`/`yes-ink`/`no-ink`/`maybe-ink`, and 30-odd more by hand (W/D/L tiles, the event chip, respect marks, bar buttons, headers). The "SQ" tile is the SR icon on `/join` (the small variant at 48px) and the logo on sign-in and `/for-clubs`; favicon (16/32/48), apple-icon, PWA 192/512 + maskable, the notification badge and a web manifest rendered from the kit by `scripts/brand-icons.mjs`. The academy colour no longer paints the in-app bar or buttons (the club pages keep it, with black-or-white text by contrast — `lib/brand/colour.ts`; the next brief brings club colours back as a choice). Before/after at 375px, parent, coach and signed out, light and dark (`.shots/brand/compare/`; the coach's before re-taken from the previous commit after the first pass caught a transient redirect) | test-brand 29 (new: every token pair AA in both themes, lowest 4.95:1; the dark blocks identical; no white on a flipping surface; no SQ/gold/navy; icon sizes, colours and the badge's transparency; manifest and head links; the logo and icon placed; the bar and sign-in measured in a browser), test-screens 36 (every screen reads in light and dark), test-a11y 64, test-text-size 17, role-nav 33, org-follows 20, for-clubs 10, join-codes 16, two-step 15, public-academy 17, tsc and lint clean |
| **G-10 Club & league branding + Appearance** (Joey, 4 Nov, late; 0209 written, unapplied) | **Done in the app.** Settings → Club settings (owner/admin): logo upload (PNG/SVG/JPG) with its colours read in the browser and suggested, main and second colour, a phone previewed in light and dark before Save, and in words wherever a colour had to be deepened or lightened to read. The logo replaces the initials in the app bar, the organisation switcher, the front door, the registration form and the share cards (the second colour is the card's rule). Club colours drive the bar, primary buttons, the active tab and highlights for everyone on Club colours (the default); black-or-white text on any colour; orange, green and red never change. A league the same: its colours and logo on its public match centre once 0209's `public_brand` exists. Settings → Appearance (per person): Club colours / Black & white × Match my phone / Light / Dark, applied at once, on this phone now and in the profile after 0209; a cached stylesheet paints the club's colours before the first frame, only on the app's own screens — sign-in, Squadroom's pages and every club's public pages are never the reader's club. Sign-out clears both. The sign-in email moved to Squadroom's black and white. Demo: NRIFA's crest and an SPL stand-in logo (NEEDS JOEY #16) set by `refresh-demo` when a club has none. Screenshots at 375px: `.shots/club-brand/` (NRIFA with its crest, SPL with its logo, a parent in each of the four designs, Appearance, the owner's editor) | test-branding 42 (new) + 2 waiting for 0209; test-rls 112–113 written; test-brand 29, test-screens 36, test-a11y 64 (the front door's header now wraps under the crest at 200%), test-text-size 17, share-cards 14, league-public 18, public-registration 47, public-academy 17, player-card 15, role-nav 33, org-follows 20, for-clubs 10; tsc and lint clean |
| **The game page, as a match preview** (Joey, 4 Nov; X-05; 0210 written, unapplied) | **Done.** A hero at the top of every game: both crests (the other side's when Squadroom knows it — 0210 `fixture_sides`; initials until applied), both names with home on the left, and in the middle the countdown ("In 9 days"), on the day the kick-off time, then the live score, then "Full time 1–3" — on the club's colour. Tabs **Preview \| Match sheet \| Ladder** (Ladder only in a competition; Preview before kick-off, the sheet once it has started; `#sheet`/`#ladder`). Preview: availability first (family and coach), the details, the ground and map, both sides' last five (a league game's results live on the fixture, so in a competition both come from its results), the two sides' ladder rows with the full table a tap away. **Times:** the page formatted every time with the machine's clock — the server's UTC for the first frame on Netlify, the phone's after — so a 2:20 pm kick-off could read 3:20 am. `lib/time.ts` names the venue's timezone (the club's) on every game time, swept across 20 screens (Home, Fixtures, the chat card, match sheets, the public match centre, the importer…); the dates that are not game times (birthdays, due dates, message times) stay the reader's. Training keeps the plain layout. Screenshots: `.shots/game/` (parent and coach, light and dark: Preview, Match sheet, Ladder, a played game, a friendly) | test-game-page 26 (new), availability 21, a11y 64, navigation, matchdays 27, match-day-list 21, nudge 24, live 22, results 21, event-cards 11, role-nav 33, screens 36; tsc and lint clean |
| **The suites were damaging the demo** (5 Nov, found by full run #19) | **Fixed.** Three ways the test suites had been quietly wrecking the data Joey demos with, each now stopped and the damage put back: (1) `test-event-cards` moved the real next U8 game nine days out and restored only its venue, so the game drifted from its fixture; on a Thursday nine days out is the Saturday `test-call-off-day` calls off, which **called off real SPL games** (30 Oct and again today) — it now restores the time too, and the call-off suite picks a Saturday with no real event at all. (2) The call-off suite's "never touches a session under way" check called off **today** at ELS Hall, which took the real U8, U10 and U12 trainings tonight — it now uses a ground only the test has. (3) Five suites deleted their messages the way a person would and cleaned up by matching text a deleted message no longer has, so the U8 SPL chat was **113 "Message deleted" bubbles out of 161** — `scripts/_purge-test-messages.mjs` now removes a suite's own messages and their archive rows, at the end of each. Restored: 5 games and 3 trainings back on (only events carrying the test's own cancellation notes), Rounds 9 and 10 re-timed to 9 am on 14 and 21 Nov on fixture and event alike, 227 test messages purged (the one real archived message kept), `refresh-demo` run | call-off-day 18 (0 real events touched, counted before and after), event-cards 11, game-page 26, chat 14, message-edit 9, privacy 35, reporting 27, search 10, live 22; U8 SPL chat: 0 placeholders after all six message suites ran |
| **E-01b Edit one occurrence** (5 Nov; migration-free; the last BUILD_PLAN item buildable without the token) | **Done.** "Change time or place" on a session's page for its coaches and the club's admins: date, start, finish, arrive-by, ground, address, in the ground's timezone (a coach whose phone says UTC still types 17:30 and gets 5:30 pm in Sydney); the finish and arrive-by move with the start unless changed; only that row of the series moves; the squad gets the existing change alert. A league game says the league sets its time instead. 375px light and dark: `.shots/edit-occurrence/` | test-edit-occurrence 12 (new) |
| **A guard for the demo, in every full run** (5 Nov) | **Done.** `npm run test:all` now snapshots the demo between suites (`scripts/_demo-snapshot.mjs`: clubs, games, fixtures, squads, players, programs, memberships, competitions, clearances, and each chat's message and deleted-message counts — ½ s) and fails any suite that leaves it changed, naming the row. Its first full run (#20) named one more: `test-dms-and-approval` deleted **every direct message in the club** at its start — a demo's real conversations included — and left its own two behind; it now removes only the conversations it opened. Also from #20: `test-availability` compared the grid with every answer row, but a child with two guardians has two (one said yes, one maybe) and the grid rightly shows the latest — the check now compares with the latest. That found a real bug: the coach's who's-coming tally and the grid's "going" count ROWS, so one child answered by both parents is "2 in" — **0211 written, unapplied** (each child once, by their latest answer; test-rls check 114) | full run #20: 132 suites, 2,634 assertions — four not passing: rls (the token), and three fixed and re-run green (dms-and-approval 18 with nothing left behind, availability 21, a11y) |
| **X-10, the 24px floor again, and the brand's radios** (5 Nov) | **Done.** With the demo's real messages visible again the audit met controls it had never seen: the reaction chips (22px tall → 24px), the coach's match-day ticks (20px → a 32px target around the same 20px box), "1 reply ›" (16px → `.tap`). The audit no longer counts a visually hidden heading as "cut off", and it now counts controls under 44px (353 on its 21 screens, for the record — the 24px floor is what fails). Native radios and checkboxes take the brand's colour (`accent-color`), not the browser's blue | test-a11y green, test-brand 29 |
| **X-10, 44px where the thumb goes most** (5 Nov) | **Done** for the app bar. Every link and button in an app bar (Back, the crest, the header's action, the chat's Back and settings) carries a transparent 44px layer centred on it — nothing looks bigger; a tap 3px outside the visible 36px Back still goes back. The audit counts it (342 controls under 44px left, from 353, almost all repeated per-message chat controls and filter chips that already clear the 24px floor). Making those 44px would change how the chat looks; not done without Joey | test-a11y, screens 36, role-nav 33, navigation, org-follows 20 |
| **X-09 Score taps with no signal — and the outbox, which had never worked offline** (5 Nov; migration-free) | **Done.** The live score's taps now go through the outbox like the register and the RSVPs: with no signal the score, the hero and the timeline move at once, marked "waiting for signal", each tap keeps the minute it was tapped, and they arrive once, in order, when the signal is back; Undo on a tap still waiting takes it off the phone, so a slip never reaches the families' chat. **The first time the outbox was driven in a real browser with the signal cut, nothing was kept at all:** it asked the auth server who was signed in, so every write was refused as "Not signed in" — and the home RSVP dropped the answer silently while still showing it chosen, and the game page's and chat card's RSVP threw. It now reads the person from the phone's own session (`lib/offline/owner.ts`). Also found and fixed: a failed fifteen-second refresh blanked the coach's live panel, buttons and all, and stopped the hero refreshing for the rest of the game; a write made as the signal returned overtook the queue ("out" then "in" could arrive as "in" then "out"); every try with no answer counted towards the five-attempt cap, so a goal tapped in a dead spot was thrown away after five glances at the phone; a phone showing bars that carry nothing left a tap spinning for as long as the browser cared to wait (now kept after 6 s); the drain asked the auth server while holding Supabase's lock, so one stalled request could freeze every write after it; a kept write refused later was never mentioned (the bar now says so); the bar sat at the very end of long screens (now stuck above the tab bar, on an opaque ground). **Its two known limits are fixed by 0218** (7 Nov, unapplied; proven locally, test-rls 134): a tap carries an id made on the phone so a replay counts once, and an offline kick-off carries the time it was tapped. 375px light and dark: `.shots/no-signal-*` | test-outbox 46 (was 31), test-no-signal 33 (new: a browser offline, and with bars that carry nothing), tsc clean |
| **League notices** (Joey, 5 Nov, late; extends L-11; 0212–0213 written, unapplied) | **Done in the app.** Each competition has a read-only Notices channel everyone in it is in (league, entered clubs' owners/admins/coaches, families of entered teams, referees), worked out from the competition and never stored as member rows. The league posts to Everyone or Club staff only; push follows; "Seen by N of M" for the league, a count; no replies, reactions, mentions or typing; club-staff notices, pushes and files invisible to families by policy. **Reverses CLAUDE.md's "see the draw, not each other's people" at Joey's word** — recorded there and as spec D-5, with what it protected kept. Found on the way: `channel_messages` reads as its definer and would have handed a family a staff notice; 0213 re-makes it. Email through Resend when there is a key (silent without; NEEDS JOEY #19). The competition's "Send" tab is "Notices"; the old broadcast runs until 0213. Tidy: an empty "SHOT:: Sydney Premier League" competition, left in the SPL by a screenshot script on 3 Nov, deleted. 375px light and dark: `.shots/notices-*` | test-notices 4 (+8 waiting for 0213), test-league-comms 6 (holds before and after), test-rls 115–123 written; chat, message-edit, reporting, search, dms, screens, a11y, nudge re-run green |
| **Every account has an email** (Joey, 5 Nov, late; S-08; 0214 written, unapplied) | **Done in the app.** Joining asks for it beside the mobile (refused without), registration requires it, and an account without one is asked once on its next open with no skip; approval copies it to the account. Kept beside the sign-in address, not in it (a phone-joined parent's placeholder is what the claim routes find them by). Settings → Your email; one-tap confirmation links (Resend; silent without). The news-and-offers box is unticked everywhere, stored with its time, every change kept. Only the person and their own organisation's owners and admins see it. A phone-joined parent is no longer shown their placeholder address in Settings. 375px: `.shots/email-*` | test-required-email 10 (+ the screen once applied), test-rls 124–129 written; join-flow, join-codes, program-questions, public-registration, circular-26-02 now send an email, all green |
| **A teenager's login, with a parent's yes** (Joey, 5 Nov, late; S-06 reversed in part, D-6; 0215 written, unapplied) | **Done in the app.** Under 13 never; from 13, My family → Their own login (the child's own email) → the teenager signs in and waits → the parent approves or says "not them". The database refuses any other route (player membership, player link, squad place). An account already in a club is never claimed as a child's. Regulatory questions in NEEDS JOEY #20 | test-rls 130–133 written (the probes roll themselves back) |
| **The scale test, first half: every key screen under a second** (6 Nov; migration-free bar one grant added to unapplied 0209) | **Done on the dev data.** `scripts/time-screens.mjs` times parent Home, Chat, the U8 chat, Fixtures, a game, coach Home, Admin (coach and owner), the SPL ladder and a public match centre in a production build — cold and warm, requests counted, repeats named. It found: the chat asked for reactions once per bubble (61 requests → 14, `lib/batch.ts`), file links re-signed on every visit (kept per tab, cleared at sign-out: warm chat 788 → 420 ms), the tab bar's badges fetched twice per page, Home a chain of two round trips (now one, `lib/early.ts`), the new email/teen checks on every page (now once per session) — and **a real bug: a person's Appearance had never loaded**, because the theme asked for `*` on profiles and the withheld phone column made the database refuse it; it now asks for its two columns and 0209 grants them. All ten screens under 1 s cold. Write-up and the plan for the big run: `docs/SCALE.md`. The big run itself waits for #12 and #18 | time-screens (a tool, not a suite), test-request-sharing 9 (new); chat, attachments, media, role-nav, self-onboarding, vouchers, brand, branding, first-run, organisations, required-email, screens, a11y, text-size re-run green |
| **A local Postgres for the migrations: all 216 apply, all 133 RLS checks pass** (6 Nov; tooling, one new no-op migration, one fixed) | **Done.** `scripts/local-db/run.mjs` replays every migration into an embedded Postgres 17 on this laptop (opt-in, `npm i --no-save embedded-postgres`; stand-ins for Supabase's auth, storage, realtime, pg_cron and pg_net in `supabase-stubs.sql`); `copy-dev.mjs` copies the demo's rows from squadroom-dev, read-only, so the pending migrations run on top of real data as they will on token day. **0208–0215 all apply on the demo's data, and test-rls passes all 133 checks, 111–133 included** — the eight migrations waiting for the token are no longer untested. Found and fixed: `'tournament'` was never added to `event_type` by a migration (added on the database by hand), so a replay from empty — which is how a Supabase branch is built — failed at 0045 (new 0044a, a no-op on dev); 0121 had an unescaped apostrophe and could never have run as written. Mirrored: Supabase owns the extensions, so 0015's sweep could not revoke citext's EXECUTE there; locally it could, so the runner restores it | test-rls 133/133 locally |
| **The scale test, done on this laptop** (Joey, 6 Nov: "use the free local Supabase … no billed branch"; 7 Nov) | **Done.** `scripts/scale/seed.sql` builds the brief's dataset in the local Postgres (60 clubs, 400 squads, 6,000 players, 10,000 parents, 499,960 messages, a 1,140-fixture season; 20 s); `measure.mjs` times every function behind a key screen as its person under RLS (all under 25 ms; a league notice to 3,602 people 86 ms); `spike.mjs` runs Saturday 8 am (2,000 opens + 300 live games, 15,100 calls through a pool of 15) in 5.6 s. Found and fixed: Home's jobs asked for the next three weeks up to three times an open — **0216** (unapplied), checked against the old version for twenty people, a quarter off an open's database time. Write-up and the launch plan (Pro, Small compute, point-in-time recovery): `docs/SCALE.md` | all 217 migrations apply locally; test-rls 133/133 with 0216 on the demo copy |
| **Late pushes, and the demo's queue** (7 Nov; 0219 written, unapplied) | **Fixed.** The push queue sent any unsent row that had failed fewer than five times, however old — so a sender down for a day, or a person switching push on for the first time, got every queued push at once (and texts the same: a "called off" text about a game already played). **0219:** twelve hours after it was due, a push or a text is history and is not sent (proven locally: due an hour ago claimed, due two days ago not). Found because squadroom-dev's queue held **1,640 unsent pushes, all from the suites** (messages, call-offs, changes) — waiting for the first demo phone to switch push on. Deleted, all of them; dev has no push subscriptions, so none could have been delivered and nobody lost anything. `_purge-test-messages` now removes the pushes queued for a suite's messages too | local check; purge helper checked against dev |
| **An announcement about a day** (Joey's 4 Nov Home ask, second half; 7 Nov; 0217 written, unapplied) | **Done in the app.** A host ticking "Send as an announcement" may give the day it is about ("About a day?"); it is kept as the end of that day at the club (`messages.relevant_until`, announcements only — a check refuses it anywhere else), and Home's card shows the latest announcement still relevant, so a passed one gives way to the one before it. Before 0217 the announcement goes without the date. | test-announcement-day (4 now, 1 once applied); locally, a newer announcement about yesterday gives way to an older undated one |
| **X-09's two limits: a tap counted once, a kick-off that keeps its time** (7 Nov; 0218 written, unapplied) | **Done.** A tap the outbox sent again because its answer was lost was a second goal; each tap now carries an id made on the phone and one already in is not put in again (a unique index, so even two copies at once). A kick-off tapped with no signal carries the time it was tapped, capped to the last three hours. The phone sends either only once `event_live` says `taps_have_ids`. | test-rls 134; test-no-signal 33, test-live green |
| **Referees paid by bank or cash** (7 Nov; 0220 written, unapplied) | **Done.** The three leftovers of the parked Stripe payouts (`referees.stripe_account_id`, `referee_payment_items.stripe_transfer_id`, `paid_method = 'stripe'`) dropped; nothing used them and dev holds no value in any. | test-referee-payments green |
| **R-20 Notice of Offer: last season's players are offered their places** (7 Nov; 0221–0222 written, tested locally, unapplied) | **Done in the app.** Admin → New season → "Offer their places": every returning child on a rolled squad who is not registered is offered their place, to accept by a date (a fortnight by default; the end of that day at the club). Each guardian gets a push that opens the offer, and Home's Needs you gets a row ("A place to accept — Leo — U9 Navy · by Sat 21 Nov"). Accepting is two taps: approved by the club that offered, the squad's fee next. **An open offer holds its place** — trial offers too — against newcomers, never against another offer (fourteen offers for twelve places: first to answer, first in); an offered place bends the program's birth years and dates, never gender. Where PlayFootball comes first the place is held as pending and no money is taken until the club confirms. "Mia won't be back" asks twice, then takes the child off the squad; the club sees who said no and can "Ask again" by name. The report shows each child's offer and form; the reminder is the offer, with its date. | test-rls 135–140 (all 140 pass locally; a broken hold fails 137 and 139); test-returning-offers 20 now (both screens at 375px, light and dark, with 0221's answers stood in), the database half once applied |
| **M5's last piece: the game in pictures** (8 Nov; 0223 written, tested locally, unapplied) | **Done in the app.** On a played game's Match sheet, under the video: the squad's coach picks photos; before anything is sent they are told who in the squad must not be photographed (0128's warning, lifted into `components/photo-consent-warning.tsx` and shared with the chat); each photo goes up twice from the phone (1600px, and a 400px copy so sixty are a couple of megabytes on a data plan); one call adds them and the squad gets one push in six hours ("— photos are up", opening `#sheet`). The squad's people see a grid and tap for the photo; nobody else does (RLS, and a private bucket whose read rule is the row's). **Anyone in the squad can take one down at once** — it asks first, then it is hidden for everyone but the coaches, who are told and put it back or delete it (the files go with it). Matchdays shows the count. | test-rls 141–145 (all 145 pass locally; weakening the take-down rule fails 144); test-match-photos 20 now (coach, family and taken-down screens at 375px, light and dark, with 0223 and the bucket stood in), the database half once applied; test-chat, photo-consent, matchdays, a11y, text-size green |
| **S-07, the database's half: two steps means two steps** (8 Nov; 0224 written, tested locally, unapplied) | **Done in the database.** A person who has turned two-step on, in a session that has not done the second step (aal1), gets no staff, coaching, league or platform powers — one rule in the helpers every policy already uses (`academy_role_of`, `is_team_coach`, `league_roles_of`, `is_platform_admin`, through `app_private.two_step_ok()`); they stay a member, so a parent's own child is still theirs. Everyone without a factor is untouched (nobody on dev has one). `two_step_needed()` gives the app and the suites the database's own answer. Rewritten in PL/pgSQL on the way: a SQL helper is planned again on every call, and the nested check made a staff test 44 µs; in PL/pgSQL it is 6 µs — faster than before (19 µs), and a parent's check 21 → 5 µs. **Not yet mandatory** for staff who never turned it on — NEEDS JOEY #22. | test-rls 146–149 (all 149 locally); test-two-step 2b waits for 0224 |
| **G-07 Helpers wanted** (8 Nov; 0225 written, tested locally, unapplied) | **Done in the app.** Any event a squad or the club can see gets a Helpers section (a game's Preview, a club day's page): jobs with a time on the day and a number of spots; "I can help" / "Can't now"; a full job says Full; the coach builds the list from suggestions in a couple of taps, asks once (to the squad, or the club for a club day; once in twelve hours) and can take someone off — they are told; dropping out in the last two days tells the coach. Reminders at 6 pm the evening before, rebuilt whenever anything changes; a job's time is the club's wall clock on the event's day, so a moved game moves them and a called-off one removes them. | test-rls 150–154 (all 154 locally); test-helpers 13 now (family and coach at 375px, light and dark, with 0225 stood in), the database half once applied; game-page, a11y, text-size, role-nav green |
| **B-08, the bank half: a bank payment clears** (8–9 Nov; 0226 written, tested locally, unapplied) | **Done in the app.** `payments.status` can be *processing*: the webhook sets it when Checkout completes with the payment unpaid (a BECS debit authorised), pays it on `async_payment_succeeded`, fails it on `async_payment_failed`, and a late expiry cannot undo it. While it clears, nobody owes it and nobody is told it is paid: Home's "fees to pay", who-owes, the reminder sweep, the quote (so the checkout never offers that part again — it answers "still clearing"), vouchers and withdrawals all treat it as settled; the family's Payments shows it under "Clearing" with no Pay button and not under Paid; the club's register says "1 clearing" and "bank payment clearing" with no Text link. `academy_billing.becs_enabled` comes from Stripe's `au_becs_debit_payments` capability (read back with the rest of the account) and Checkout offers a bank account beside the card only then, AUD only — so BECS appears for a club the day Stripe switches it on, nothing to deploy. | test-rls 155–157 (all 157 locally); test-bank-payment 8 now (both screens at 375px, light and dark, stood in; a signed `async_payment_failed` posted to the real webhook with Stripe's test-signature helper), the processing flow once applied; payments, fees, program-fees, fee-settings, vouchers, withdrawals green |
| **B-08's last piece: pay later, by a day** (9 Nov; 0227 written, tested locally, unapplied) | **Done in the app.** On a fee the family still owes: "Can't pay today? Pick a day" — a date from tomorrow, within sixty days, before the fee closes (the form opens on the due date); `promise_to_pay` keeps one day per fee per child, a new day replacing the old. The family's row says "You said you'd pay by Mon, 16 Nov. We'll remind you the day before · Change"; the club's register says "2 outstanding (1 promised)", "promised by 16 Nov", and lists that family last — not the ones to ring today; who-owes shows the day. The reminder sweep (0193) holds the chase while the day is ahead, nudges the day before ("you said you'd pay by tomorrow"), and after the day, unpaid, resumes its ordinary overdue schedule. A promise is not a payment: Home, who-owes, the quote and the Pay button are unchanged. Read by the family and the club's staff only. | test-rls 158–160 (all 160 locally — Leo has two guardians in the demo copy, so the after-the-day count is Sam's alone); test-pay-later 10 now (the family's form and the register at 375px, light and dark, stood in), the real flow once applied; payments, fees, vouchers, withdrawals, bank-payment, a11y, text-size green |
| **F-05's last piece: the division table from the league's file** (9 Nov; 0228 written, tested locally, unapplied) | **Done in the app.** The importer kept leaving the other clubs' games out as "Neither team is yours" — rightly, for the calendar — and they are the division table. Every game in a file with two named sides is now kept (`imported_games`; a re-import updates the same game by the file's reference, else the day and the two names, so next week's file fills in last week's scores); the preview says "Another club's game — kept for the division table, not imported"; an optional Division column is suggested on its own. `division_table(squad)` works the division out the way a round robin defines it — the teams our squad's league name plays, the teams they play, and so on, within the season and the division column when there is one — and adds up 3/1/0, goal difference then goals for (the same rule as our competitions). Shown under the squad's form and on a game's Preview outside our own competitions; team names and scores only, as the league prints them, readable by the club's members. | test-rls 161–163 (all 163 locally); test-division-table 17 now (the importer driven with a real CSV and every write stood in — the exact payload asserted — and both screens at 375px, light and dark), the real flow once applied; import, import-diff, import-parsing, import-players, league-import, results-import, game-page, a11y green |
| **B-09 as decided: the league's share of each player** (9 Nov; 0230 written, proven locally, on dev) | **Done.** The league sets a levy per registered player, per division (a division's own rate, else the rate for all), with how to pay. What each entered club owes is worked out when asked — the players on its entered squads today, times the rate — never stored; the league's treasurer records what a club has paid, by bank or cash, and can undo it. On the league's Entries & fees: Player levy — set it, then every club with players · owed · paid · balance, a Paid button that pre-fills the balance, each payment with undo. On the club's competition page: what they owe, what they have paid, how to pay. The club's staff see only their own; a family sees nothing of it. Squadroom takes nothing. | test-rls 164–166 (166 locally; the club's side probed as a head who is not also the organiser, since Joey owns both NRIFA and the SPL in the demo); test-player-levy (real, on dev) |
| **S-07 as decided: two-step compulsory for those who run things** (9 Nov; 0231 written, proven locally, on dev) | **Done.** `academies.two_step_required`: new organisations true from the day they are made, the ones that exist false until an owner turns it on in Settings → Club settings (one way; the consequence written out). Where required, `academy_role_of` gives owners and admins their role only at AAL2, `league_roles_of` the same for league staff, and a competition's Notices give the league its standing the same way; coaches keep 0224's own-choice rule; families are untouched. `two_step_status()` tells the app whether a person is required, enrolled and proven; the wall (`two-step-wall.tsx`, above every page) walks a required, unenrolled person through enrolling — QR, key, six digits — and lifts itself when the session is proven; one enrolled but password-only meets the 0224 gate as before. The test harness gains `totp()` and `enrolTwoStep()`: the suites that sign a new owner up (first-run, self-onboarding, organiser-journey) enrol them as the wall would; the suites that make clubs by hand mark them grandfathered, as every existing club is. Joey's own account is never enrolled by a test. | test-rls 167–169 (all 169 locally); test-two-step rebuilt around the wall |
| **Simplicity pass on Home** (Joey, 4 Nov; parent and coach, 375px) | **Done**, no migration. (1) Parent Home **2.4 → 1.4 screens**: the "Your jobs" strip is folded into Needs you (the three jobs are rows there, still `data-job` for the two-tap rule), the Channels list is gone from Home for everyone (the Chat tab carries it), a parent sees the next two fixtures and a coach three with "All N in the next 3 weeks". Coach Home 1.7 → 1.3. (2) One number: "to answer" everywhere is games and sessions in the next three weeks a child has not been answered for (`home_jobs`'s count) — Needs you says it, the training block's total counts sessions, the Fixtures list's per-game pills say "To answer" without a number so one game never reads as two. (3) One orange card, the most urgent; the rest plain rows. (4) An announcement older than 14 days is not shown (the "event date passed" half needs a column — migration day). (5) A signed-out visit to / goes to /signin: the screen hook now checks the session when a fetch fails. (6) Training rows sat on the card's edge — the block lacked the event card's padding class. (7) "17 quiet" → "17 not answered" (Home and Fixtures). (8) ☰ → "✎ Edit". (9) **Sam in COACHES SPL:** a *custom* chat Joey made by hand with two parents in it, not the coaches channel; the parents are out of it, and `test-coaches-channel` proves no parent sits in any channel named or typed for coaches and that RLS hides the real one from Sam. **Marcus's Admin:** the hub offered a coach New season, Venues and Start a competition, which the database refuses (`only an admin…`) — hidden now; `test-coach-scope` proves the refusals and the hub. One gap: the database still lets a coach *insert* a competition (0022's policy says coach) — **0208 written, unapplied until NEEDS JOEY #12**. Before/after: `.shots/home/{parent,coach}-{before,after}-*.png` (gitignored; on the laptop) | test-coaches-channel 5, test-coach-scope 15 (+1 note), role-nav 33, screens 36, tsc clean; Home as parent and coach at 375px light and dark |
| **Every screen follows the organisation the browser is showing** (4 Nov, found by the 375px pass: Admin → Payments showed the stray "NRIFA" for Joey) | **Done**, no migration. `lib/use-current-org.ts` resolves the remembered organisation against the person's active memberships (else their first, and corrects the memory); the Admin hub, Admin → Payments, Members, Invites, the roster importer, Scan and the family's Payments became thin pages with browser-side loaders (RLS does the reading); Teams and Directory prefer the remembered organisation. NEEDS JOEY #8 closed bar the `nrifa-1` question | test-org-follows 21 (a throwaway "AAA" organisation that sorts first; nine pages; switch; fallback; nothing remembered), role-nav 33 and screens 36 re-run against the new code, tsc + eslint clean, Admin → Payments and the family's list at 375px both themes |
| **The Stripe half** (3 Nov, Joey's key): B-01 card step, R-04 one checkout for the family, B-02 instalments, B-03 siblings, B-07 vouchers, B-04 refunds, L-02/L-16 entry fees; L-07 referee payouts tried and **parked** | **Done** (0207: one payments row per child per session; `entry_fees` remember their session). Routes: connect (Express, v2) · checkout (many children) · entry-fee · refund (named refunds) · webhook (`capability.updated`, `refund.*`). Screens: Admin → Payments reads the status back on return; the family's list gets "Pay … for X and Y in one go". Checkout cards only. Referee payouts: Stripe refuses connected-to-connected transfers; Joey parked them (tracking only) and the referee Stripe button, the league's "Pay through Stripe" and both routes came out. See the evening summary | test-stripe-e2e (by hand, 36 checks, every money path green), payments / fees / program-fees / fee-settings / league-entry / referee-payments / vouchers suites green, tsc + eslint clean |
| **S-07 as Joey changed it: the second step is a code by text** (9 Nov, late; 0232–0233, applied to dev) | **Done.** Where an organisation requires two-step (0231), its owners, admins and league staff now prove a session with a six-digit code: texted by Twilio Verify to the mobile on the account (Twilio makes and checks it), emailed when there is no mobile (ours, salted-hashed), or shown on the wall for a demo/placeholder account. `two_step_passes` holds one row per proven session (the token's `session_id`), minted only by `two_step_pass` (service role) from `/api/two-step/verify`; `two_step_ok_for` takes AAL2 *or* a live pass, so 0231's rule and every helper stand. "Trust this device for 30 days" (ticked by default): the pass runs 30 days and the device's hash is kept, so a new sign-in on it is passed by `two_step_trust_this_session` with no code; unticked, twelve hours. Settings lists trusted devices ("Forget them all"); the authenticator app is the optional extra there, and the Admin hub no longer tells anyone to get one — an owner of a club from before the rule is reminded the switch is theirs. Codes: ten minutes, one a minute, five an hour, five wrong tries (0233 keeps a demo code readable so a reload inside the minute shows it again — found by the suite's first run). Nothing a browser holds can mint a pass; a demo number is never sent to Twilio. **Live: needs the Twilio variables in Netlify (NEEDS JOEY #24).** | test-rls 170–173 (173 locally and on dev); test-two-step rebuilt (the wall, the code on screen, a wrong code, the right code and the powers, 30 days, the device listed; a trusted device skips, a new device asks, a lapsed device asks; a coach never asked; one a minute, five tries burn the code; the optional app and 0224's gate; NRIFA's owner reminded, not pressed); from-empty replay of all 234 migrations |
| **The competitions list and Home's Competitions card showed nothing, for everyone** (9 Nov, late; found by a two-step reproduction's console) | **Fixed**, no migration. Both joined the organiser through a foreign-key hint that does not exist (`academies!competitions_organiser_id_fkey`), so PostgREST answered 400 and the screens quietly rendered empty — `/competitions` for every member, the Home card for every owner — and no suite looked at either. They join through the column (`academies!organiser_id`), and the list falls back to the competition's own `organiser` text where the league's row is withheld from another club's people (the SPL competition now carries "Sydney Premier League", which it did not). The card carries `data-home-competitions`. | test-competitions-list (new: the query, /competitions as a parent, Home's card as the league's owner) |
| **L-30 Tournament & league organiser groups, and "Academy vs league organiser"** (9–10 Nov; 0234–0235, applied to dev) | **Done.** Every competition has a two-way **"<Competition> Clubs"** room — the league's staff and the head (owner or admin) of every entered club, nobody else — whose members are computed from the entries (`clubs_standing`), never stored, so clubs entering and leaving move people in and out by themselves and nobody can add anyone by hand. A league member and a club's head can open a one-to-one chat (`open_competition_direct`; refused for a parent, a coach, a club not entered, or head to head); it lives under the organiser and carries the competition, so the club's side finds it in their own list. Every organiser has a **"<League> Referees"** room (its staff and its pool). The chat list groups Notices, Clubs and Referees under **Competitions**; a room's ⋯ is **Who is in this chat** (names, standing, club); unread and read state through `notice_reads`; pushes reach the computed people through `channel_recipients`, so digest and quiet hours still apply. The competition's Clubs tab has a People card (`competition_people`): the league sees the heads with Message, a head sees the league's staff with Message, both a Clubs chat button. The Admin row reads **"Organise a tournament or league"**. Two demo sign-ins — **Head of academy** (NRIFA owner only) and **League organiser** (SPL admin only), `squadroom-demo` — made on dev by `scripts/demo-accounts.mjs` and in `docs/DEMO.md`. Recorded as the second exception to "the draw, not each other's people" (spec D-7, CLAUDE.md). Found on the way: `public.competition_contacts` already existed (0048, the invite page and the export), so the People card's function is `competition_people`. | test-rls 174–177 (177 locally and on dev); test-club-heads (real, on dev); the chat suites re-run; from-empty replay of all 236 migrations; tsc and eslint clean |
| **Big Club Mode, step 1: streams, roles with a scope, the log** (10 Nov; 0236, applied to dev) | **Done.** After the audit (`docs/BIG_CLUB_MODE.md`): `academies.club_mode` (on for every club signed up from now, an owner switches it on anywhere; the brief's streams ready-named); `streams` on teams, `teams.gender` and `home_venue_id`; age groups past U18 everywhere they are written (U5–U99, Open, Over-NN). Eight club roles, several per person, each with a scope — President and Secretary (the club), Registrar, Treasurer, Welfare officer and Volunteer coordinator (their area), a coordinator (a stream or an age group), a team manager (one team) — in `club_roles` beside the membership, as `league_roles` sits beside it for a league; `grant_club_role` (owners, admins, President, Secretary; a check on record for every role but the Treasurer), `revoke_club_role`, `club_officials`, `my_club_access`. Rights through the helpers every policy already uses: `may_run_club(area)`; `is_team_coach` true for a team's manager and the coordinator over it; `may_develop` not for a manager; the money policies and functions accept a Treasurer and never show one a medical record; the registration ones a Registrar and refuse them money (fourteen functions regenerated from their live definitions with the one guard swapped); `is_safeguarding_officer` the Welfare officer. `activity_log` written by triggers on members, roles, teams, streams, fees, payments' status, refunds and call-offs, read by the committee. Admin → Roles (each role in plain words, a grant sheet), Admin → Activity, the new-team form (adult age groups, who plays, stream), the club-mode switch in Club settings. Joey's 10 Nov order then put the four audit fixes first (roles as a set on the membership, adults, team categories, the Welfare officer in a family's Settings) — next. | test-rls 178–183 (183 locally and on dev); test-club-roles 23 (real, on dev: a parent cannot grant, the owner grants three, the Treasurer reads who owes and no medical record, the Registrar reads registrations and is refused the money, the U8 coordinator changes U8 and not U12, the screens at 375px light and dark); coach-scope, official-rego, payments, referee-payments, regrading, returning-offers, trial-offers, vouchers, withdrawals re-run green; 237 migrations replay from empty |
| **Part A fix 1: one membership, many hats** (10 Nov; 0237–0238, applied to dev) | **Done.** `academy_members.roles` — a set of the base hats (owner, admin, coach, parent, player), several at once — beside `role`, which stays the strongest hat so every older reader sees the answer it saw before; a trigger keeps the two in step and a write to `role` alone swaps that hat and keeps the rest; every row migrated as `roles = {role}`. The helpers ask the new question: `member_roles_of` (two-step and lapse aware per hat), `holds_role`, and `academy_role_of` / `is_academy_staff` / `is_academy_coach` rewritten on top. `add_member_role` / `remove_member_role` (the last owner stays). A team's manager is on the team: `is_team_member` and the roster policy include the people who run it, and the club role puts them in the team chat. Home shows each hat: `home_personas`, `home_jobs(p_academy, p_persona)` with Homes for the President (Club HQ: needs a decision · this weekend · money), Treasurer, Registrar, coordinator, team manager, Welfare officer and Volunteer coordinator; hat chips on Home, remembered per organisation; the Roles screen's "Everyone's hats". 0238: the sync trigger had run as the writer, not its owner, and every app write to a membership failed — found by the first dev run. | test-rls 184–186; test-many-hats 22 (four hats on Sam, each lens its own three jobs, a hat he does not wear refused, a one-role write keeps the rest, the screens); club-roles, role-nav, coach-scope, org-follows green |
| **Part A fix 2: an adult plays for themselves** (10 Nov; 0239, applied to dev) | **Done.** A date of birth is in the past and under a hundred years (the 25-year table rule and `check_registration`'s went); the three 0215 guards let an adult through — their own record (18+ by date of birth) is their membership's and squad place's warrant — and keep refusing a child without a parent's approved login; every reader that found a child only through a guardian finds the person's own record too (`my_upcoming_events`, `my_rsvps_for_event`, `my_family` as "self", `my_offers`, `my_payment_requests`, `my_poll_votes`; `is_guardian_of` already did); the checkout route lets them pay their own fee. An adult team's join link is a players' link: the form asks a date of birth, under 18 is sent to a parent, approval makes their own player record first, then the membership with the player's hat and a player's squad place. The public register form has "I'm registering myself (18 or over)". `team_has_minors` for the chat rules to come. Found on the way: a regenerated reader took an older definition that a later migration had re-created without "or replace" — the generator now reads both forms. | test-rls 187–188; test-adult-player (a 40-year-old joins an Over-35s men's team as themselves, is approved, registers, starts a payment, posts in the team chat, says yes to a game; a 15-year-old is turned away) |
| **Part A fix 3: a team's category, gender and label** (10 Nov; 0240) | **Done.** The category is read from the age group — junior (U5–U18), youth (U19–U23), open, over — so the screens offer Joey's list (Junior · Youth · Open/Seniors · Over-35 · Over-45 · Over-55) and the rules to come ask one question (`age_category`); `teams.gender` is the brief's five words (boys · girls · mixed · men · women, a `team_gender`; 0236's unused player-gender column went); `teams.label` is the club's own ("Women's Premier League"); the Open age group's chat reads "Open Age Group". Existing teams keep every value. The new-team form: category, age group, who plays, stream, label. | test-rls 189–190 (categories, a women's Open team with a label, an odd gender and a long label refused, the Open chat's name; the owner enters an Over-35s team in the SPL) |
| **Part A fix 4: the Welfare officer (Member Protection)** (10 Nov; 0241) | **Done.** The appointment is the club role (0236) and the safeguarding_officers row it writes, so every screen and policy follows; one tap on the Roles screen when nobody holds it. Reports — reported messages and concerns — are read by the officer and the President only (the owner only while nobody is appointed, so nothing goes unread), and a push (`report_filed`) tells them the moment one is filed; the reporter still sees their own. Every family's Settings shows the officer by name with one tap to message them, and a parent may message the officer whatever the club's setting about parents messaging each other (`open_direct_channel`). "Welfare" where the screens said "Safeguarding". | test-rls 191–192 (Sam's concern read by and told to the officer and the President, not the owner; the contact listed and messaged under staff-only DMs) |
| **Feature switches** (10 Nov; 0242, applied to dev) | **Done, as Joey asked the same day** (`docs/SIMPLICITY.md`). `academy_features` holds one row per switched-OFF feature (absent = on, so a feature built tomorrow is on everywhere and the demo stays as it is); `app_private.feature_on` for the database, `features_off` and `set_feature` (owners, admins, President, Secretary; logged) for the screens; `lib/features.ts` is the catalogue — every switchable feature with its one line — and `useFeatures()`; `<WhenOn feature>` renders nothing when off (not a greyed button, not an empty tab). Settings → Features lists them with a switch each and the core list beneath. Gated now: kit, sponsors, helpers wanted, game photos, game video, development notes, digest, referee pay, Fixture Flowing, referee self-appointment, scheduled messages, scan a draw. The rest arrive gated as they are built. Lint debt noticed on the way (not from this work): `set-state-in-effect` in the game page, the register form and the chat composer; `<a>` for two internal links on the fixtures screen — for a lint pass. | test-rls 193 (on by default, a parent refused, off listed, back on, logged); test-features (the hub loses its Sponsors row, Settings shows it off, one tap back on, a parent sees but cannot move the switches, 375px) |
| **Message the club** (10 Nov; 0243) | **Done** (Big Club Mode item 4; core, no switch). Write once; pick who — whole club · streams · age groups · teams · staff · unpaid · not yet re-registered · PlayFootball not done; "This will reach 1,240 people" before sending (`preview_club_message`); pin, an until day, urgent for safety and call-offs (owners, President, Secretary; ignores quiet hours). Who may send is the brief's rule (`may_message_audience`): President and Secretary anyone; Treasurer the unpaid; Registrar the not-yet-re-registered and PlayFootball; coordinators their streams and age groups; managers their team. The recipients are worked out once, when it is sent (a cheap insert); the pushes are a worker's — `fan_out_club_messages`, pg_cron every minute, five hundred a pass, quiet hours held unless urgent — so the tap returns at once and the queue never sees a two-thousand-row transaction; the push drain now sends in batches until the queue is empty. Recipients read `/messages` (pinned first; a push opens the exact message; opening marks it seen); the sender sees "Seen by X of Y" and re-pings the unseen in one tap, once a day. Admin → Messages: Message the club · Club messages. Email through Resend is the next hook (no key yet, NEEDS JOEY #19). | test-rls 194–196 (who may send what, the reach; the worker's batch, seen, the sender's count, the re-ping; a staff-only message hidden from a parent, a coordinator's scope); test-message-club (real, on dev: the reach, the send, the worker, Sam's inbox unread→read, Seen by 1 of N, the re-ping, the Treasurer's and coordinator's audiences, the screens at 375px) |
| **The club's layers of talk** (10 Nov; 0244–0245) | **Done** (Big Club Mode item 4, the layers). In club mode: the club-wide channel becomes **Club Notices** (hosts only — owners, admins, President, Secretary post; everyone reads); the age-group channels hosts only, hosted too by the coordinator over the age group; a hosts-only **channel per stream** whose members follow the teams in it through team_members (join a team, you are in its stream's channel; the team moves stream, you move; leave your last team in it, you leave), hosted by the stream's coordinator; a computed **Committee** room (owners, admins, President and Secretary host; Registrar, Treasurer, Welfare officer and Volunteer coordinator in it) and a computed **Team managers'** room (the managers, with the club hosting) — nobody added by hand, like the Clubs room (0235). An academy that never switches club mode on keeps its open channels. The chat screens know the new rooms (people sheet, header). Found on the way: a Supabase builder that is not awaited never sends — the chat screen's mark-read call and the new inbox's mark-seen call were both bare statements; fixed, and in the gotchas. | test-rls 197–199 (199 locally; the layers exist from a new club's first minute; a team's people follow its stream; the Committee and managers' rooms are their members' and not a parent's); message-club, chat, notices, coaches-channel, club-heads, dms, new-chat, chat-polish on dev |
| **The organiser group** (10 Nov; 0246, applied to dev) | **Done** (Part B, Joey's 5 Nov item, kept simple). The organiser organisation IS the group (`competitions.organiser_id`), and its owners, admins and league-role holders already run every competition it organises (`may_run`, 0164) — nothing new in ownership. What was missing was the presentation: `group_overview(p_academy)` — everything the group runs in one answer, per competition the clubs and teams entered, this weekend's games, games without a referee, disputed scores and missing team sheets, for the group's staff and league roles only (a parent gets null); `my_organisations_with_competitions()` — the switcher's list, each organisation with the competitions it runs underneath (owners, admins, league roles; empty for everyone else). The switcher shows the group with its leagues and tournaments beneath it (tap one and the app switches to the group and opens it); /competitions opens with the overview card ("<Group> runs": one row per competition, orange where something needs the organiser) and then what the organisation has entered, as rows — the rows moved out of the page into `competitions-list.tsx` (pages stay thin); "Run by <Group>" on the competition screen, the public match centre's eyebrow, the Notices room's header (was "From") and the entry form's fee line ("paid to <Group> once accepted" — what a club is told it will pay). The organiser's own row is withheld from another club's people by policy, so every screen falls back to the competition's own `organiser` text. **Found on the way, a real bug:** the switcher had thrown for anyone in two organisations since 24 Oct — it pulled `rpc` off the Supabase client before calling it (`const rpc = createClient().rpc as any`), which loses `this` ("Cannot read properties of undefined (reading 'rest')"), so the sheet never rendered; only Joey has two organisations and no suite had ever opened it. Fixed (the call is made on the client); the new suite lends the league's owner a second organisation so the switcher exists to be tested. | test-rls 200 (the group sees everything it runs with the clubs counted; a parent gets null; the switcher lists its competitions); `scripts/test-organiser-group.mjs` (the RPCs as the SPL's owner and as a parent; /competitions with the overview at 375px, light and dark; the switcher with the SPL's competitions underneath and a tap that opens one — the owner is lent a throwaway second organisation for the run and it is removed after; "Run by" on the competition screen, the Notices room and the public match centre; a parent's plain list) on dev; competitions-list and club-heads green |
| **Getting live: imports in batches with undo, a squad per row, the setup steps, Club health** (10 Nov; 0247, applied to dev) | **Done** (Big Club Mode item 5, and item 12's card). `import_batches` — one import however many calls it took; `start_import_batch`, `import_players` takes `p_batch` and a `team_id` per row (the screen resolves a "Squad" column to the club's squads by every name a squad goes by — name, label, age group + name — and a name that matches nothing is a problem on that row, never a guess; the function checks the id is the club's all the same); 1,500 rows go up 400 at a time with progress; `undo_import_batch` removes exactly the players the import ADDED (stamped `players.import_batch_id`), leaves the ones it matched, and keeps — and names — any child a family has since claimed, who has registered or paid, or whom anything else refers to; the last five imports on the import screen, each undoable until it has been; both logged in the activity log. Guardians stay out of the import (the contacts rule). `setup_progress` grows to the brief's steps: Someone in front of every squad (a coach or a team manager; "2 of 14 squads with nobody yet"), Grounds, Invite families ("38 of 120 players have a family in the app"), and in club mode Streams and age groups and Committee roles; the five that mark setup complete are unchanged. `club_health(p_academy)` — families joined per squad (worst first), squads with nobody in front of them, Working With Children Checks by state (the board's words, counted), PlayFootball not done, the setup count — for owners, admins and whoever `may_run_club('club')` (President, Secretary); a parent and a coach get null. `/admin/health` (four numbers, then a card per line, each a tap from the screen that fixes it); a Club health row on the hub behind the `club_health` switch (SIMPLICITY.md). | test-rls 201 (a batch with a squad per row, a wrong squad reported, undo removes exactly what it added, health is the staff's not a parent's, the new steps — all rolled back on purpose); `scripts/test-getting-live.mjs` (1,200 rows in three calls on one batch into two throwaway squads, 600 each; the same ten again matched not doubled; another club's squad a problem; health with the two squads listed as nobody's and worst-first; a parent and a coach get nothing; the setup steps; undo keeps the one child a family claimed and removes 1,199, refuses a second undo and a parent; the screens at 375px light/dark incl. a CSV through the real importer — Squad suggested, "Nowhere FC" a problem, ten added, Undo this import; the demo as it was) on dev |
| **A family claims their child from the roster** (10 Nov; 0248, applied to dev) | **Done** (the last of Big Club Mode item 5 that keeps the contacts rule: guardians never come in by import — 1,500 families come in one at a time through the squad's code, and must not add 1,500 duplicate children doing it). The join form asks for each child's name AND birthday (one row per child, "Add another"; "as the club has them, so they are matched to the roster rather than added twice"); the request keeps them as `join_requests.children` jsonb beside `children_names` (older clients still send bare names; a birthday that cannot be one is refused with the child's name); approval finds the child already on the roster by name and birthday — anywhere in the club, the link's squad preferred, a child on no squad put on the link's — and only then makes a new record, with the birthday. Without a birthday the old rule holds (a name within the squad). **Printable sheet** `/join/sheet/<code>`: the squad, the code large, the QR, the three steps (incl. the birthdays line), black on white for paper, "Print a sheet for the noticeboard" on the team's link panel. **Not built, on purpose: coach/staff join links by role.** The clearance gate (0120) refuses a coach membership or squad place without a current WWCC, and a clearance needs a profile that a join request does not have until it is approved — so a self-serve coach link needs a pending-coach state first (noted under Phase 2). Coaches keep coming in through Invites. | `scripts/test-claim-child.mjs` (over HTTP: a wrong birthday refused naming the child; three children — one on the squad spelt differently, one on no squad, one new — approved: guardian of three, no duplicate, the squadless child put on the squad, the new one made with the birthday; an older client's bare names still match within the squad; the join form's rows and Add another at 375px light/dark; the sheet with code, QR and the birthdays step); join-flow, adult-player, self-onboarding green on dev |
| **Deploy hygiene** (Joey, 10 Nov) | **Done on our side; two tokens for Joey to rotate (NEEDS JOEY #25).** Confirmed: the 9 Nov deploy's local artefact held `.netlify/functions-internal/___netlify-server-handler/.env.local` with the tools-only `SUPABASE_ACCESS_TOKEN` and `NETLIFY_AUTH_TOKEN` and every runtime secret — Next's standalone output copies the project's env files so the server can read them at runtime, and the Netlify runtime ships that output. Netlify's own environment held only the four public variables and `NODE_VERSION`, so the live site was reading its secrets out of the copied file. Removed the artefact. **`scripts/deploy.mjs`** (`npm run deploy` builds and scans, uploads nothing; `npm run deploy:prod` uploads): audits Netlify's production environment against the allow-list of variables the app reads (abort on a missing required one or a tools-only one present), refuses while the dev server holds :3000 (the build shares `.next`), cleans the old output, moves every env file into `.deploy-hidden/` for the build (restored in `finally` and on SIGINT), runs `netlify build --context production` with a minimal process environment (PATH, HOME, the token, the site id), then **`scripts/check-bundle-secrets.mjs`** fails on any `.env*` file in `.netlify`/`.next`, any value of a non-public local variable (12+ chars), or any tools-only `NAME=` assignment — only then `netlify deploy --prod --no-build`. `--sync-env` copies the runtime allow-list from `.env.local` into Netlify (`--secret --context production`; `NEXT_PUBLIC_SITE_URL` set to the site, never localhost; tools-only never): run once today — 11 variables set. The three `TWILIO_*` lines are empty locally (#24). CLAUDE.md Deployment rule gains "Deploy hygiene"; `.deploy-hidden/` gitignored. | the scanner on the 9 Nov artefact: both tokens' values and the env file found (before removal); on the current tree: clean. A dry run of the whole script (10 Nov, 21:25 Sydney): Netlify has every required and runtime variable; `.env.local` and `.env.before-restore.local` hidden; `netlify build --context production` 17 s; the scan of `.netlify` and `.next` found no env file, none of 9 secret values, no tools-only assignment; nothing uploaded. The server handler built this way has no `.env*` file. Negative test: a planted `.env.local` carrying the token under `.netlify/functions-internal` fails the scanner (exit 1, named by file and variable) |
| **Trials, grading and Publish teams** (10 Nov; 0249, applied to dev) | **Done** (Big Club Mode item 7; switch `trial_ratings`, now built). Reuse first: a trial is a program of kind trial with its registrations; its **sessions** are an event series that now carries the program (`events.program_id`, `event_series.program_id`; `create_trial_sessions` — club-wide, titled after the trial, so every family sees when it is). **Ratings** `trial_ratings` (1–5 and a note, one per coach per child per trial; `rate_trial_player`): the club's coaches, staff and whoever runs its teams read them together (`may_grade`); a family never does (policy; test). **The pencil** `trial_placements` (`place_trial_player`, staff and coordinators only): a draft nobody outside the club can read, so a half-made allocation is never a surprise in a family's app — nothing moves until published. **Publish** `publish_teams(p_academy, p_program, p_teams)`: the pencil becomes `players.team_id` (the 0098 trigger moves each family into the squad's chat), one **welcome in each squad's chat** (coach, manager, training, ground — `team_brief`: coaches on the team, the team-manager club role, the team's training series as "Tue/Thu 5:00 pm at X", the home ground), and **one message per family** listing each of their children (kind `team_published`, to the squad's chat when it is one squad). Who is told: `players.team_since` (a trigger, moves with team_id) against `team_told_at` — so the **Season screen's rollover, moves and offers**, which told nobody their team, now get a "Publish teams" card (`publish_teams_preview`); everyone already on a squad counted as told at migration. `trial_board` for the screen. UI: a Grading card on a trial program (phone list; a table at laptop width): the coaches' average and notes, your five buttons and note, a squad per child with the age band first, "Publish teams · N pencilled in" → a preview → Publish now. **Not built:** nothing of the brief left for item 7. | test-rls 202 (Marcus and the owner rate Leo, the board averages 3.5 from two, the owner pencils and publishes: Leo on U12, one welcome in the chat, one message per guardian, told; a parent reads no ratings, no board, cannot rate — rolled back); `scripts/test-trials.mjs` (a throwaway trial, squad and two children with Sam lent as parent: ratings and refusals, sessions, the pencil nothing moves, preview, publish with the welcome and Sam's one message to the squad's chat, nobody told twice, a published placement locked, the Season path for a move, the screens at 375px light/dark and 1280px, a parent sees no card; the demo as it was) on dev |
| **Training grounds and slots; Close ground** (10 Nov; 0250, applied to dev) | **Done** (Big Club Mode item 8; switch `training_slots`, now built; Close ground is core). Reuse first: a slot IS a weekly series (0090) on a pitch (0198) — `event_series.pitch_id/venue_id` and `events.pitch_id/venue_id`, and the venue text every screen already reads becomes "Ground · Pitch". The clash rule is the fixtures' (a pitch, its parent and its halves are one piece of grass — `pitch_family`) applied to series by weekday and time (`slot_clash`); the hours are the pitch's, else its parent's (`slot_outside_hours`, as `pitch_open` reads them). `create_training_series(…, p_pitch, p_venue)` checks the slot BEFORE a session is made, so a refused slot leaves nothing; `set_training_slot(series, pitch)` moves a series onto a pitch (sessions still to come follow; past ones keep their record) or off it. Readers `team_training(team)` and `ground_slots(venue)` for members. **Close ground** `close_ground(academy, venue, date, reason, note)`: the club's own sessions there that day called off through the same update as `call_off_day` (the cancellation trigger tells every family, SMS inside 24 h), games in competitions the club runs postponed through the organiser's own `call_off_fixtures` one competition at a time (a refusal is reported, not fatal), and games another league holds there named for the club to tell them — never touched. UI: Add training gets a pitch picker (grouped by ground; the typed ground stays for a place not drawn yet) and calls the new function; the team page gets a Training line with the pitch to change; the venues screen gets the ground's week (a list per pitch on the phone, pitches down and the week across on a laptop) and Close ground (date, reason, note → what was called off, what to pass to the league). | test-rls 203 (a slot refused on a taken pitch, on its half, outside the pitch's hours; a parent sets none; closing a ground calls off that ground's sessions that day and no other's — rolled back); `scripts/test-grounds.mjs` (a throwaway ground, a pitch cut in half, two squads: 4+ sessions on the pitch carrying it; 5:30 on the pitch and 5:00 on the half refused in the database's words with nothing made; 6:30 on the half fine; hours 4–7 refuse 7:30; a slot off and back on; a parent refused; the team's slot and the ground's week; close ground: exactly the two sessions there that day, the other ground's untouched, nothing twice, a parent refused; the team page line, the ground's week at 375px light/dark and 1280px) on dev |
| **Game day: MiniRoos keep no score, a result reaches the chat, the sheet is asked for, the club's Saturday** (11 Nov; 0251, applied to dev) | **Done** (Big Club Mode item 9; switch `game_day` for the Saturday view; the rest core). **MiniRoos in one place:** `app_private.scores_shown(team)` — false for U5–U11 unless the club turns scores on (`academies.miniroos_scores`, a checkbox in Club settings) — applied in every reader of a club game's score: `event_result` (the result screen AND the share card read it), `event_live` (the hero and the ticker; `score` null, `scores_shown` false), `live_tick` (the goal is cheered, the tally is not kept on screen; full time says "well played"), `academy_results` (the games, never the numbers), `team_form` (no form), `my_matchdays` (no score, no scorers), `division_table` (reason `miniroos`); `set_event_result` refuses to record one. Competition fixtures keep their own rule (0148). The game page passes the squad's age group and the club's setting so the result box gives way to one line. **A result reaches the squad:** `set_event_result` posts "🏁 Full time: 3–1 — won v …" in the team chat once, "Result corrected: …" on a change, nothing on the same score or a clearing. **The team sheet, the evening before:** `queue_team_sheet_reminders(p_now)` hourly (pg_cron `queue-team-sheet`), from five the club's time, to each game tomorrow's team manager (else its coaches), once: a game in our competitions → "submit it in Squadroom"; any other → "with the league (Dribl) tonight" — honest about Dribl. **The Saturday view** `saturday_view(academy, date)` for owners, admins, President, Secretary and coordinators: every game that day by ground — called off and why, kicked off, finished with the score where one is kept, manager and coaches, yes-count against the format's minimum (4 / 7 / 9 / 11 by age), referee and sheet for our own competitions — with the counts a President would ring around for; `/admin/saturday` (a day at a time; an empty day jumps to the next with games), the hub row. Found on the way: `live_tick` was re-declared in 0218 with two more parameters; a draft of 0251 re-created the old signature as a second overload, which test-rls 92 caught (a stray public grant) before it left the laptop. And the demo's own U8 SPL squad is MiniRoos: under the default, nine older suites (results, the ticker, share cards, match days, the division table…) lost the U8 results the demo is shown with — so **the demo club keeps MiniRoos scores on** (`academies.miniroos_scores = true` for NRIFA, set on dev; `refresh-demo` sets it too), new clubs start off, and test-rls 204 and `test-game-day` probe the default and put the setting back. | test-rls 204 (a score that got onto a U8 game is unreadable and a new one refused; the U12 result read back, one line in its chat; the club's results say which squads keep scores; the Saturday view has both games with the right numbers and nothing for a parent; the sheet reminder once at six and not at seven or noon, naming Dribl; the club turns MiniRoos scores on and the U8 result is readable — rolled back); 162 keeps scores for its U8 probe; `scripts/test-game-day.mjs` (two throwaway squads and three games: refusals, the chat lines incl. a correction and a no-change save, the ticker's goal without a tally, every reader, the setting on and off, the Saturday view and who may read it, the reminder at six and not twice, the screens at 375px light/dark, the U8 game page's one line and no score, the settings checkbox, the hub row; the demo as it was) on dev |
| **Volunteers: a ground's day, a squad's duties by turns, the coordinator's gaps** (11 Nov; 0252, applied to dev) | **Done** (Big Club Mode item 10; the ground rosters under the `helpers` switch, the duties under `duty_roster`, now built). Reuse first: **a ground's Saturday is an event** — club-wide, type other, marked `events.ground_day` (`create_ground_day`, made once per ground and date with the usual jobs: set-up, canteen, BBQ, field marshal, pack-down) — so the helpers machinery of 0225 works on it unchanged (jobs with spots and times, "I can help", the ask to the club, the 6 pm reminder, the editor on the event page), and `event_helpers` now carries the ground's jobs beside a game's own, so a family puts its name down for the canteen from its child's game. Whoever runs volunteers manages a club-wide event's jobs (`may_manage_helpers`). **Duties:** `team_duties` (the titles, by squad; `set_team_duties`) and `event_duties` (one family per title per game); `roster_team_duties(team, games)` — the fewest turns on this squad first, the longest ago first, never twice in one game; `event_duties(event)` for the screens (whose turn, mine); `request_duty_swap` posts "The Whitfield family can't do Oranges on Sat 22 Nov — can anyone swap?" in the squad's chat; `take_duty` by another family on the squad, and the chat hears that too; `queue_duty_reminders` hourly from five the evening before, once per family (kind helper_reminder). **The coordinator:** `volunteer_gaps(academy)` — the next fortnight's ground days with spots filled and open and the games there, game days at a drawn ground with no day set up (one tap sets it up), games whose duties are short or asked to be swapped, squads with no duties; `/admin/rosters`, the hub row; a Duties panel on the team page (titles, "Roster the next 10 games") and a Duties card on the game page ("Can't do it", "I'll take it"). | test-rls 205 (a ground's day made once with its jobs and seen from a game there; duties rostered by turns to two families; a swap asked in the chat; a parent of another squad helps at the ground, takes no duty and reads no gaps; the reminder once — rolled back); `scripts/test-volunteers.mjs` (a throwaway ground, squad and three children with Sam and Marcus lent as parents: the day made once, the game shows its five jobs, Sam on the canteen, the club asked; duties set and rostered to two families, nothing on a second roster, Sam's swap heard in the chat, the gaps counted, a parent reads none, Marcus's family takes it and the owner with no child cannot; the reminders at six and not twice; Rosters at 375px light/dark, the game page for Sam with her turn and her name on the canteen, the team page's panel; the demo as it was) on dev |
| **Safety: coaching accreditation with dates and warnings; incidents from the ground** (11 Nov; 0253, applied to dev) | **Done** (Big Club Mode item 11; accreditation under the `accreditations` switch, incidents core). What already held: a Working With Children Check is one record per person (0120), a lapsed check is no check (0169), warnings 60 days out, the Welfare officer's contact in every family's Settings (0241). **Accreditation** `staff_accreditations` — a course certificate with a date, several per person, its own table because the check's table holds one row per person; `record_accreditation` (an owner or admin, for someone else — never their own), `remove_accreditation`, `accreditation_board` (worst first), `queue_accreditation_warnings` daily at 06:20 Sydney — thirty days out and then every fortnight, to the person ("Your Foundation of Football is running out", to Settings) and to the owners and admins (to Checks). **A lapsed accreditation is flagged and named, and does not take a coach's rights away** — the check is what protects children; a course certificate is not. **Incidents** `incident_reports` — who (a player on the roster or a name), what, when, the first aid given, an ambulance, the parent told; `file_incident_report` by the squad's coach or manager, the staff or whoever runs volunteers (a field marshal), from a game; read by the filer and the welfare people (0241's officers and President, policy); told to them the moment it is filed through the same trigger as a reported concern (`tell_welfare_of_report` learns the third table); `incident_register` and `review_incident` (a note, or it is refused). UI: "Report an incident or injury" beside the register on the game page (a sheet: who, what, first aid, ambulance, parent told, a nudge to record a head knock as a concussion too); Incidents on the Welfare screen; Coaching accreditation on the Checks screen (a course from the FA's list or another, a number, the date; days left; remove). | test-rls 206 (recorded for someone else, never oneself; the board for the staff and null for a parent; the owner reads their own and a parent nobody's; warnings to the person and the club once, not twice; a parent files no incident, the coach does, the filer reads it and a parent cannot, the welfare people told exactly once each — rolled back); `scripts/test-safety.mjs` (Marcus's throwaway certificate, the refusals, the board, the warnings' two voices and the fortnight; a throwaway squad and game: a parent refused, the coach files, the filer reads, a parent cannot, the welfare people told, a welfare contact reads the register and reviews it, a blank review refused; Checks at 375px light/dark, the game page's form filed through the screen; the demo as it was) on dev |
| **Inner West FC — the Big Club Mode demo** (11 Nov; data only, on dev) | **Done** (Big Club Mode item 14). `scripts/seed-inner-west.mjs` — dev only (refuses any other project), idempotent, a fixed random seed so a rerun finds its own people; `--reset` deletes the club first. The club in club mode with six streams (MiniRoos, Juniors, Girls, NPL, Seniors, Over-35s); 40 squads; 800 players (700 children in 643 families, 100 adults who are their own members); 1,034 parents; 36 coaches, each with a current check; the committee as club roles with scopes (President owner, Secretary admin, Registrar, Treasurer, the U9–U12 coordinator, 22 team managers, the Welfare officer appointed safeguarding officer, the Volunteer coordinator); two drawn grounds (Hawthorne Reserve, Cintra Park) with pitches and halves, open weeknights four to nine; a slot per squad (halves for U14 and under) and 640 sessions over eight weeks; 80 games — last Saturday played with results for the squads that keep scores, next Saturday with 429 answers in; the Winter Skills Clinic mid-way (58 registered, 8 waiting, 36 paid, 14 owing); a Saturday at Hawthorne with five jobs and one name down; duties for six squads with one swap asked for; a little chat. Eleven demo logins (password squadroom-demo) and the ten-minute walkthrough in `docs/DEMO.md`. Every script that looks an auth user up now pages through them all (`scripts/_users.mjs`): the demo takes the dev project past a thousand accounts, and the seed's first tidy of leftover accounts read one page of members and took every adult, every coach and the last families for leftovers — found by the check, fixed, the demo re-made from empty. A second trap: a random draw skipped for a player already on the roster shifted the fixed sequence and renamed everyone after them on a rerun — every draw is now made whether or not the row exists. | `scripts/test-inner-west.mjs` (the brief's size, the committee, the grounds and slots, the weekend, the clinic, the roster; each login signs in by password and lands on a Home that names the club at 375px; SHOTS saves them); the seed run from empty, then again unchanged (the same counts, no new accounts) |
| **Big Club Mode Phase 1: done by its own definition** (11 Nov; 0254, applied to dev) | **Done** (item 12, the definition of done). `scripts/test-definition-of-done.mjs` on Inner West FC with its eleven logins: each role does its job and nothing more (eight club-wide readers and the role grant, probed as every role); the U9–U12 coordinator reaches the U10s and not the U13s, a team manager their squad and not the next, a coach their squad and not the other U10; the Treasurer reads no medical record (Grace adds Amara's asthma note for the check) and the who-owes list carries none; an incident filed by the U10 Blue coach is told to exactly the Welfare officer and the President and seen by nobody else; a parent and an adult player send no club message, preview none, post in neither Club Notices nor the U8s Age Group; a U8 game shows no result and no live score until the club turns MiniRoos scores on; a role granted and revoked and a squad renamed back are each in the log with who and when, and the Treasurer reads none of it; every Home at 375px light and dark (the parent of two sees Amara and Jonah on one Home; the Over-35s player only Over-35 A); 21 admin screens at laptop width. Everything it writes it takes back and proves it. **"Message the club" to 2,000:** `scripts/scale/message-the-club.mjs` on the local big dataset — the tap returns in 34 ms, nothing is pushed until the worker comes, four passes of 500 then 499, the message `sending` until the last and `sent` after, 1,999 told once each, never the sender, a pass too many queues nobody twice; rolled back. **Found by it, fixed:** 0254 — 0240's `ensure_system_channel` made a new age group's channel open in a club already in club mode (Inner West's forty squads were made after the switch: all fourteen age-group channels were open to parents); now hosts-only from birth, a club born in club mode gets "Club Notices", and the open ones were closed once. Also: the demo's games were all away (`was_home` alternated with the loop that made two games per squad) — half the squads now play at home each Saturday; the demo parent was made a team manager by the seed's manager picker — never now. Phase 2 (kit loans, a supporter view, a documents library, presentation-day tickets, newsletter templates, notice translation, AGM papers) is planned in `BUILD_PLAN.md` item 11: each behind a switch, sized, leaning on what exists, nothing built. | test-rls 207 (club mode: a new age group's channel is notices, a club born in club mode gets Club Notices, an open club's age group stays open — rolled back; locally on dev's rows and on dev); `test-definition-of-done` (green on dev; the screens in `.shots/dod-*`); `scale/message-the-club` (local); `test-inner-west` after the reseed; test-rls 205 made order-proof (it read "the first duty" from a second call that could order two same-instant duties the other way; 0256 also orders a game's duties by the squad's own order of titles) |
| **Registration brief, gap 1: pay now, or once accepted** (11 Nov; 0262, applied to dev) | **Done.** `programs.pay_timing` — `now` charges on submit, `after_approval` asks once the club accepts (the default; a trial or a selective squad should never take money it may have to give back). **Pay now:** straight after the public form the family taps Pay now; `/api/register/pay` proves the request's secret, makes the account their mobile will sign into (the one approval would have made — a member of nothing, so nothing granted), raises a stand-in fee of the registration's own and a Stripe Checkout on the club's connected account, and writes the payment against the REQUEST (`payments.registration_request_id`) — the player does not exist until the club approves. Approval moves the payment onto the program's fee and the child and closes the stand-in; **a decline refunds in full without anyone tapping** (`refunds` rows now take no player or registration; `lib/stripe/refund.ts` issues them, shared with the Treasurer's tap); a paid request that lapses asks the Treasurer for its refund. The public card says "paid on registration"; the form shows Pay now with the fee and, back from Stripe, "Paid and sent"; the program's screen chooses the timing. | test-rls 214 (the default, the public page, a parent cannot change it, the owner can, a lapsed paid request's refund — rolled back; locally on dev's rows); `scripts/test-pay-now.mjs` (STRIPE_E2E, real test mode through `stripe listen`: two children paid on Checkout with the test card before the club looks, the webhook marking each against its request with no player; an account for the mobile, a member of nothing; a second charge refused; approval attaches the payment and who-owes shows nothing owing; a decline issues the refund at once, `re_…`, and the webhook marks the payment refunded; the form at 375px light and dark; the billing restored, the stand-in merchant closed) |
| **Registration brief, gap 2: the photo** (11–12 Nov; 0263, applied to dev) | **Done.** A passport-style photo with every registration — the rules on the form (face in full view, no hat or sunglasses, plain background, taken in the last six months), cropped to 600×800 and resized in the browser, sent after the request with its secret (`/api/register/photo`, service role) into the private bucket at `<club>/pending/<request>`, where `app_private.may_see_photo` lets the club's coaches, owner and Registrar see it and nobody else (a parent, the Treasurer, a stranger: no); the queue shows it to the club beside the answers. Approval moves it to `<club>/<player>/registration.<ext>` and onto the card (`players.photo_url`; 0146's rules, plus the referee of today's game through `may_see_card`); a decline deletes it. **`academies.photo_required`** (Settings → Club, off by default): the public page says so, the form will not go on without one, and approving a request without one is refused (422) until the family adds it from their registration page. `registration_queue` re-made from 0162's shape plus `photo_path` (its first draft had come from 0122 and would have dropped the PlayFootball columns — a table-returning function is dropped, re-made and re-granted, from the LAST definition). test-rls 215; `test-registration-photo` (the API's refusals, the storage policy per person, the queue, the card page, the setting, the form end to end at 375px light/dark). |
| **Registration brief, gap 3: the Active & Creative Kids voucher** (12 Nov; 0264, applied to dev) | **Done.** NSW's $50 voucher, built on 0193's vouchers: a family's voucher is a `vouchers` row of kind `government`, $50, used once anywhere (a unique index on the number), carrying the number and the child's name and date of birth as on the voucher, with one redemption on the fee — so the quote, who-owes, the reminders and the checkout take it off the way they take any voucher off. **Settings → Club: "We're a registered Active & Creative Kids provider"** (`academies.active_kids_provider`, off by default) behind the `active_kids` switch; the public page says whether the club takes one (`public_programs.academy.active_kids` = provider AND the feature). **The family:** on Payments, "Use an Active & Creative Kids voucher" on a child's fee — the number, the child's name and date of birth prefilled as the club has them — `apply_active_kids_voucher` (the child's family, or the club's staff and Treasurer; one voucher per fee; $50 or what is left). **Pay-now registrations (0262):** the voucher is entered on the Pay now card before the charge — `/api/register/pay` takes it off (a $120 fee charges $70), a fee of $50 or less is `covered` with no Stripe at all, the voucher sits on the request's stand-in fee and **approval moves it onto the program fee and the child** with the payment; a **decline or a lapse gives it back** (trigger `on_registration_voucher_back` deletes the row; the number is free). **The Treasurer:** Admin → Payments, "Vouchers to redeem in Service NSW" (`active_kids_to_redeem`: the number, the child, the family, the fee, waiting on a pending registration), a Redeemed tick (`mark_active_kids_redeemed`, refused while the registration waits). **Squadroom never contacts Service NSW.** Found on the way: the pay-now stand-in fee (0262) was a live `payment_requests` row until approval, so every member's Payments list showed it as a bill — it is archived from creation now. test-rls 216; `test-active-kids` (Inner West: the setting, the family's form, the rules, the Treasurer's list and tick, the switch off, 375px light/dark); `test-pay-now` §5 (Stripe: $70 charged, covered at $50, approval moves the voucher, a decline gives it back, the stand-in in nobody's list). |
| **Registration brief, gap 4: the family dashboard** (12 Nov; 0265, applied to dev) | **Done.** Settings → **My registrations** (`/settings/registrations`, a row on Settings): every registration and where it stands — **Submitted · Approved · Waitlisted (with its place) · Rejected · Withdrawn**, and Lapsed for a request the family let expire — from the signed-in sign-up (`program_registrations`) and from the public form (`registration_requests`, theirs by the account, or by the mobile or email the form asked for until the club approves and links the account), with the club's note and the same Withdraw button as Sign up (0145); **People** — the children and the adult who plays, with Edit (My family) and Sign up; **Payments & receipts** — paid, clearing and refunded, each with a **Receipt** (`/receipts/{payment}`: what, for whom, paid by, paid to the club, the voucher off, Stripe's id, the receipt number, "Squadroom holds none of it", Save or print). `my_registrations()` and `payment_receipt()` are security definer and name their caller; a receipt is the payer's, the child's family's and the club's staff and Treasurer's, nobody else's. This is also gap 9's on-screen receipt; the push and the email (Resend) remain there. test-rls 217; `test-my-registrations` (Inner West's family: the four states and a stranger kept out, people, the receipt, who may open it, 375px light/dark). |
| **Registration brief, gap 5: Find a club** (12 Nov; 0266, applied to dev) | **Done.** **`/clubs`**, a public page in Squadroom's own black and white: a family searches by club name or suburb; each card is the club's crest or initials in its colour, its suburb, its open programs (birth years, closing date), and two doors — Register (`/{slug}/register`) and About the club. `public_find_clubs(p_query)` (on the stranger's allow-list): clubs — never a league — with something open to register for and the `find_a_club` switch on, by name or suburb; nothing about anyone, no cookie, no tracking. **`academies.suburb`**, set on Settings → Club under Find a club (the section and the listing both go with the switch). **A league's public page lists its clubs** (`public_competition_clubs`, a Clubs strip on `/c/{slug}`, each a door to the club's page; not the embed). `/clubs` is a BARE route (no sign-in offered) and an APP_ROOT (never read as a club's slug). test-rls 218; `test-find-a-club` (the suburb saved, found by name and suburb, the empty state, no cookie, the switch off, 375px light/dark). |
| **Registration brief, gap 6: Register as** (12 Nov; 0267, applied to dev) | **Done.** The public form's first step asks **Register as: Player · Coach · Team manager · Volunteer · Referee**. A role is an adult's own registration for no program (`registration_requests.program_id` is nullable; `register_as`): their name and date of birth (18+, `check_role_registration`), their **Working With Children Check number and expiry** (required for a coach, manager or referee; optional for a volunteer; an expired one refused), a word on where they would like to help, the photo where the club asks, the consents. **The queue** shows the role chip, the WWCC and a tick — "I checked the WWCC register — cleared" (`confirm_wwcc_check`, the club's coaches and Registrar) — and **Accept waits on it** for a coach, manager or referee, and on a squad for a manager. **Approval** (`/api/register/approve`) records the clearance in `staff_clearances` (cleared, the expiry, verified by the approver) **before** the hat — 0120 refuses a coach's hat and squad row without a current one — then gives the role: the coach's hat and squad (`joinTeam`), the manager's `club_roles` team_manager on the squad, the volunteer's `club_roles` volunteer, the referee's row in the pool (claimed); a role's photo moves to `<club>/staff/<profile>/`, readable by the person, the staff and the Registrar (`may_see_photo`); the consents are recorded against the person. No player row, no program registration. The family dashboard names the role where there is no program. test-rls 219; `test-register-as` (the four roles end to end, the refusals, the tick, 375px light/dark). Also: the registration suites now clear `registration_attempts` on dev first — the public form's twenty-an-hour throttle had started refusing the suites' own registrations. |
| **Registration brief, gap 7: the club's review** (12 Nov; 0268, applied to dev) | **Done.** Admin → Registrations: **filters** (a name or mobile; a program, or the roles), **Needs info** — a sentence back to the family (`request_registration_info`; the request stays pending, the row says *Asked for info* then *Replied*); the family sees the question on the page they registered from (the claim poll carries it) and on My registrations, and answers it there (`/api/register/reply`, with the request's secret) — the answer lands on the queue; **the jersey number in the same step as the squad** (the field appears when a squad is picked, with the lowest free number of that squad's season as the hint; `/api/register/approve` checks the season's pool **before** writing anything — a taken number is a sentence, not a half-approved family — then assigns it, one per player per season); **Deregister** on an accepted row of the Decided tab (R-15's `withdraw_registration`, by the club, with a reason the family sees; the row then says *Accepted, then deregistered*), no Reject after approval. Bulk approve was already there. `registration_queue` carries the question, the answer, the registration and its status. test-rls 220; `test-club-review` (NRIFA: the filters, the question and the answer both ways, 7 then 7 again then 8, deregister, 375px light/dark). |
| **Registration brief, gap 8: save and resume** (12 Nov; 0269, applied to dev) | **Done.** A half-filled registration kept beyond the browser. **Signed in:** the draft follows the account as they type (`registration_drafts`, one per person per club, RLS: theirs alone, fourteen days) and is there on any phone they are signed in on — the newer of the browser's and the account's wins; removed when the registration is sent. **No account yet:** "Finish on another phone? Save and get a code" — a six-letter code (no 0/O or 1/I) under which the draft is kept through `/api/register/draft` (service role, the form's own rate limit; a stranger reads none of the table); "Pick up where I left off" on any phone takes the code, lower case or not, and brings back the program, the child, the date of birth and everything else; a wrong code is a sentence; a code lasts fourteen days and is cleared on send. `public_programs` now carries the club's id. test-rls 221; `test-save-resume` (both paths across two browser contexts, 375px light/dark). |
| **Registration brief, gaps 9 and 10: receipts, and the card fee** (12 Nov; 0270, applied to dev) | **Done.** **Receipts:** the on-screen receipt came with gap 4; now a payment that lands raises **a push to the payer** — "Receipt: $122.39 to NRIFA" — that opens it, and a refund another (kind `receipt`, a trigger on `payments`, never a client); **the emailed copy** goes from the webhook through Resend when the key exists (`lib/mail/receipt.ts`; nothing until NEEDS JOEY #19). `my_payment_requests` carries each paid row's payment, so Payments → Paid links to its receipt. **The card fee:** `academies.card_fee_passthrough` (Settings → Club, **default off**, behind the `card_fee_passthrough` switch) adds Stripe's standard Australian card rate — 1.7% + A$0.30 a payment, `app_private.card_fee_cents`, one place — to what the family pays, **as its own line shown before paying** (the quote, the Payments row "Card processing fee $2.39 … you pay $122.39", the Pay now card) and as its own line on Checkout; `payments.card_fee_cents` keeps it apart from the fee; the receipt shows both and the total; one total, the fee inside it (CLAUDE.md). A family never pays Squadroom anything either way. test-rls 222; `test-card-fee` (the setting, the quote, the Payments line, the push, the receipt, the Paid link, the switch off, 375px light/dark); `test-pay-now` §6 (Stripe asks for $122.39 as two lines; the row and the receipt keep them apart; the push). |
| **Registration brief: the tests, and "all into one checkout"** (12 Nov) | **Done.** The brief's own test list, each proven by a suite: *a family registers two kids + a parent as coach in one checkout* — `/api/register/pay` now takes several registrations from one phone into ONE Checkout (a line per child, a payments row per registration sharing the session, the card fee once; one family, one club at a time), and the sent screen offers "Pay for Leo and Zoe in one go" when a second child was sent from the same phone; the parent's coach registration has nothing to pay and is approved after the WWCC tick, keeping the parent hat (`test-pay-now` §7). *Pay-now reject auto-refunds* (`test-pay-now` §3, §5). *Voucher deducted and listed for redemption* (`test-active-kids`, `test-pay-now` §5). *Photo private until approved* (`test-registration-photo`). *Approve → team + jersey in one step* (`test-club-review`). *Draft resumes on another device* (`test-save-resume`). *Under-13 never gets an account* — unchanged by any of this: the public form registers a child as a parent's and makes the parent's account, never the child's (0214's rule, `test-adults-only` / `player_logins`). The Pay button names the figure with its cents, as the card above it does. |
| **Full run after the registration brief: 176 suites, 19 not passing → fixed** (12 Nov; 0271, applied to dev) | **Done.** **A real regression, since 0261 (Team Creator, Part C):** it re-wrote `app_private.new_join_code()` — the generator `join_links.code` has used as its column DEFAULT since 0089 — for competition entries, with an alphabet the join-link shape check refuses, no longer definer, and EXECUTE revoked from authenticated. A column default runs as whoever inserts, so **every coach's join link since Part C was refused** ("permission denied for function new_join_code"); seven suites went red (adult-player, claim-child, first-run, join-codes, join-flow, role-requests, required-email, self-onboarding) and none had been run since. **0271** is one generator again: the 0089 alphabet, free in both pools, definer, callable by authenticated; **test-rls 223** inserts a join link as the coach and checks the code's shape. **The rest were the suites, not the product:** `test-coach-scope` wanted the old "Join requests" row (it is "Requests" since role requests); `test-adults-only` asserted no player anywhere has a login — Inner West FC's hundred seniors do, legitimately — so it now asserts it of under-18s; `test-navigation` did not know `/messages/[messageId]` is opened from a push (0243), so routes a notification opens are listed with their migration; `test-text-size` read the two-step code's *email* as a page; `test-pay-now` said "skipped" in words the runner did not read as *by hand*; `test-register-flow` pressed the first `aria-pressed` button, which since 0267 is a Register-as option, not a program; `test-team-creator` left the captain's and the mate's roster rows in the SPL; `test-results` and `test-share-cards` left their "🏁 Full time" posts in the U8 chat (the post carries no event id); `test-trials` found Leo and Zoe "not told" because some suite had moved them off U8 SPL and back (team_since past team_told_at) — the demo guard now watches `team_since`/`team_told_at` so the next run names the suite. `competitions-list` passed alone (a slow Home under the full run). Twelve leftover full-time posts and the two children's told-at were repaired by hand on dev. Re-run of the twenty: all pass. Lesson in memory: a same-named helper re-created by a later feature replaces it for every caller — and `local-db/run.mjs --from` wants the zero-padded version. |
| **Sign-up and account creation — Joey's brief of 12 Nov** (13 Nov; 0272, applied to dev) | **Built, as written.** **The landing** off a coach's link, QR or code (`/join/<token>`, no session): the club's crest, "Join U8 SPL at NRIFA Football Academy", **Create account** — or "I already have an account → Sign in" — both carrying the page as `next`. **Create account** (`/signup`): one card on Squadroom's near-black, labels above, * for required — First · Middle (optional) · Last · Email · Mobile (+61 unless another code is typed) · Password (min 8, an eye, no confirm, no other rule) — one button, "By creating an account you agree to our Terms and Privacy Policy" under it (`/terms` is the placeholder page, `/privacy` was there). **The code**: six digits to the email (`email_codes`, salted hash; ten minutes; five tries; resend after 30 s; five an hour an address, sixty an IP); a demo address's code is shown on the screen. **No access until confirmed**, by construction: the password never leaves the browser until the code proves the address, so an unconfirmed account has no password at all (`/api/account/create`, `/api/account/code`, `/api/account/confirm`; `lib/account/*`). **Straight back**: `next` is honoured by the create screen, the code step and sign-in — the join request opens signed in and asks only the children (name and birthday, as before), the help offered, the news box; the coach approves and the membership rows are theirs, nothing minted (`join_requests.profile_id` from the start; `/api/join/request` refuses without a session; `/api/join/claim` answers the account's own request). The public registration form's "You" step asks a stranger to create an account (both doors come back to the form with the draft kept) and fills a member's name, mobile and email from the account; `/api/register/request` takes the signed-in person and refuses without one; approvals reuse the account. **Signing in**: email + password; "Email me a code instead"; "Forgot password" (code, then the new password). **Existing accounts**: `profiles.first_name/middle_name/last_name`, split on the last space, `full_name` kept in step by a trigger whichever is written; the odd ones flagged (`name_check_needed`) — the person sees a note on Settings, the club a "Check name" chip on Admin → Members with first/last to fix (`set_my_name`, `names_to_check`, `set_member_name`). **"Set a password next time"**: an account with a real sign-in address and no password meets one screen above the app on its next sign-in, "Not now" once (`defer_password`), then no Not now. **Found on the way:** Supabase gives an account made without a password a *random hash* — `auth.users` cannot say whether a person set one — so `user_settings.password_set_at` is the truth, written by everything that sets a password (the routes, `mark_password_set` from the two screens, `demo-passwords.mjs`, `_auth.mjs`); the demo accounts are marked by the migration, and Joey's own account by hand on dev (he signs in with a password — DEMO.md). A phone-joined parent who signs up with the address they gave their club **gets that account** (the real address becomes the sign-in, the password lands on it; no duplicate); a mobile already on an account is never taken over by whoever types it. The two claim routes now mint for the account's own sign-in address (0214's hazard closed). Kids unchanged: no date of birth on sign-up; under-13s refused a login by the database as before. **Proof:** test-rls 224; `scripts/test-sign-up.mjs` — the brief's list, each in a real browser at 375px light/dark (no access before confirming; wrong, expired and five-wrong-tries refused; forgot-password; names split, flagged and fixed; the terms line on every path; coach's link → account → code → that team's join request; existing account → sign in → the same place, by password and by code; under-13 refused; the password screen and its one "Not now"; the phone-joined adoption). **The suites moved with it:** every suite that joined or registered without an account now makes one through `scripts/_account.mjs` (join-flow, join-codes, claim-child, adult-player, role-requests, required-email, club-review, registration-photo, public-registration, program-questions, circular-26-02, register-as, register-flow, pay-now); `_auth.mjs` gives a test-made owner a password so the new screen does not stand in front of a suite. Dev's `password_min_length` is 8 (`configure-auth-limits.mjs`); **production's is Joey's to set** (NEEDS JOEY, with #19 Resend — a real address gets no code until then — and #26 leaked-password protection). Not done, deliberately: a text code once Twilio is set up (#24) — the route is one branch away. The Team Creator's "join a teammate's code" still makes the account on the person's behalf (0261); it is not one of the brief's three ways in and is noted for a later pass. |
| **"Feels instant" — Joey's brief of 11 Nov** (13 Nov; 0273–0275, applied to dev) | **Built; the numbers are `SCALE.md` §6.** Measured first on a throttled **Fast 4G** profile with a 4× slower CPU (`THROTTLE=fast4g scripts/time-screens.mjs`, which now reports *first content* and *settled*; and the new `scripts/time-taps.mjs` for the tap-to-screen time of an RSVP, a sent message and a goal). **What changed:** a chat and a game are loaded from the browser in one call each (`channel_screen`, `game_screen`) through the screen cache, so they paint at once the second time and never cross the Pacific — Netlify will not move this plan's functions to Sydney (NEEDS JOEY #27), so the pages moved instead; Home's sections, the Chat list rows and the Admin hub share the same cache with one request per key, a five-second "fresh" rule and a quiet refetch on returning to the tab; Home prefetches the four tabs and the next game, a chat row in view warms its chat, the page head preconnects to the database; the sent bubble stays (it used to vanish until the broadcast), a reaction rolls back with a word, a goal moves the score on the tap and tells the hero (2 ms, from 12.7 s), approving a join or a registration and marking a fee, a referee run or a voucher paid show at once and come back with the reason if refused; skeletons in each screen's own shape; `two_step_status` once a minute per tab (it was three a screen), the competitions card one call (it was thirteen), the Admin hub one (it was four). **Numbers:** warm first content 220–260 ms on every main screen (Admin 450 ms); cold first content 1.2–1.4 s on this profile against the 1 s target — the database answers in 30–60 ms, the rest is the JavaScript on a slow CPU, noted with the next steps (a smaller first chunk; one `game_context` call for the game page's 24 requests); every tap 2–21 ms. **Also:** suites that leave the demo changed were traced to the timer running alongside them, not to the suites — never measure during a run (memory). The before numbers for the two server-rendered pages are caveated in §6 (a local server frame, no Pacific). |
| **Team Creator — a captain enters a team of their own** (Part C item 3, the last of Part C; 11 Nov; 0261, applied to dev) | **Done.** On the entry request the public page already takes: ticked "I'm a captain entering my own team" (no club), how many players (5–30) and who pays (split between the players, or the captain pays the organiser). `request_competition_entry` grows three answers (refused where the organiser's `team_creator` switch is off); `decide_entry_request`, on accepting a captain's request, makes the team in the organiser's own organisation (age group Open), gives the entry a six-character join code (no 0/O/1/I), and returns it; the entry fee is raised as for any entry. `/c/{slug}/team/{code}` is the door: the team's name, how full it is, the share — nobody's name; a name, a mobile, an email and a date of birth; **adults only** (under-18s play through a club); `/api/competitions/join-team` finds or makes the account by the mobile and `join_captain_team` puts them on the organiser's books as a player (a hat added, never taken), on the squad with their own player record (made first, for 0239's guards), on the season squad the sheet reads, and in the team's chat; the first joiner whose mobile or email is the request's is the **captain** — the team's manager, shown the code to share. "Split" raises the share once as one fee per player on the team (`payment_requests`, per player, due in a fortnight), paid in the app; "captain" leaves the entry fee for the captain to pay the organiser, who marks it as for any club. The organiser's Clubs tab marks the request "captain's team · 8 players · split the fee" and, once accepted, lists each captain's team with its code, how full it is and a link to copy (`captain_teams`); the team's page in the organiser's organisation shows "Your team's code" (`team_join_code`); `public_switches` carries `team_creator`. Switch `team_creator`. | test-rls 213 (a league of NRIFA's own, open to entries with a $240 fee: the route's request as a captain, eight, split; accepted into a team with a code; the door names the team and the $30 share; the parent whose mobile is on the request joins as an adult and is the captain — player's hat beside the parent's, on the squad and season squad, team manager, the $30 fee per player raised once; a child refused "adults"; the switch off refuses a captain's request and shuts the door — rolled back; locally on dev's rows); `scripts/test-team-creator.mjs` (a throwaway SPL league: the enter page's tick at 375px, the share worked out; the organiser accepts on the Clubs tab and the code appears with its link; the captain joins by the link with her mobile and is the captain with $30 to pay; Mo joins by the code; a child refused; the team's page carries the code in dark; the switch off hides the tick and shuts the door; the league, the team and both new accounts deleted) |
| **The ladder breakdown — tap a row to see every point** (Part C item 6; 11 Nov; 0260, applied to dev) | **Done.** `app_private.ladder_breakdown` does the sum the way `app_private.ladder` does (games final or forfeit with a score, the division's points for a win, a draw and a loss, the adjustments) game by game — so the row and the breakdown are the same number by construction: each game with the round, the opponent, home or away, the score, won/drew/lost, the points, and `forfeit` named; the adjustments with their reasons and dates; totals (from games, from adjustments, the points on the ladder). Three doors: `competition_ladder_breakdown` for the participants, `public_ladder_breakdown(slug, entry)` for a published competition whose division shows scores and a ladder (teams and scores, nobody's name; on 0185's allow-list with why), and `public_switches(slug)` so the public page knows the organiser's switch before it draws a tap. Switch `ladder_breakdown` (the organiser's): off, both readers answer null and neither ladder has a tap. UI: `components/ladder-breakdown.tsx`, one sheet for the league's Ladder tab and the public match centre (the team name becomes the tap; the games, the adjustments, "From games 3 · adjustments −3 · 0 points on the ladder"). | test-rls 212 (a league of NRIFA's own: a win, a loss by forfeit, a −3 with its reason; the breakdown's total equals the ladder row; a stranger gets nothing before publishing; the public door answers once published and carries no player id or name; the organiser's switch off closes both doors — rolled back; locally on dev's rows); `scripts/test-ladder-breakdown.mjs` (a throwaway SPL cup: the numbers agree with the row, the other club reads it, an outsider does not; the league's Ladder tab tap at 375px; published, the public centre signed out in light and dark; the switch off leaves both ladders without a tap; everything deleted) |
| **The registrations as a spreadsheet, answers and all** (Part C item 5; 11 Nov; 0259, applied to dev) | **Done.** `registrations_export(p_academy, p_program)` — one row per registration request: program and season, status and the days asked and decided, the child (name, birthday, gender, registering themselves), the guardian (name, phone, email), PlayFootball's ids and whether confirmed, the squad the child landed on, the consents, the answers as asked, and the program's questions alongside; for the club's staff and its Registrar. `GET /api/export/registrations?academyId=…[&programId=…]` turns it into a CSV with a column per question headed by its label (a union across the programs in the file, in each program's order; two programs sharing a question id share a column), answers as a person would write them (Yes/No, lists joined, blanks for the unasked), consents as "code_of_conduct 2026-11-11". Admin → Registrations gets "Download the spreadsheet". Switch `registrations_csv`. | test-rls 211 (a parent refused; the owner reads the request with its answers, consents and the program's questions; one program at a time — rolled back); `scripts/test-registrations-csv.mjs` (NRIFA, a throwaway camp with three questions and two requests and a second program with one: the club's file has a column per question and the right cells — a comma in a name and quotes in an answer survive, an unanswered question is blank, the other program's row has no answer to a question it never asked; one program's file, named for it; a parent 403, signed out 401; the link on the screen at 375px light and dark; everything deleted) |
| **Blue cards — the sin bin, where the league uses it** (Part C item 4; 11 Nov; 0258, applied to dev) | **Done.** The kind was in `match_event_kind` and the discipline report counted blues; what was missing was the league's say-so and the clock. `competition_discipline_rules` gains `blue_cards` (off until the league turns it on) and `blue_minutes` (ten by default, 2–30); `app_private.discipline_rules` carries both (its return type grew, so dropped and made again); `record_match_event` refuses a blue where the league does not use them (the rule off, or the organiser's `blue_cards` switch off) and refuses one without the minute it was shown, and logs the minute back on. The Discipline tab's rules editor gets the toggle and the minutes ("blue cards: a 10-minute sin bin" in the summary); the match sheet offers Blue only where the league uses it, with the minutes in the option, will not add one without the minute, and reads "23' 🟦 Blue Mila Kowalski back 33'". Switch `blue_cards` (the organiser's). | test-rls 210 (a league of NRIFA's own with the U8s' sheet in: refused while off, refused without a minute once on, recorded at 23', the report counts it and carries the rule, the organiser's switch off refuses again — rolled back; locally on dev's rows); `scripts/test-blue-cards.mjs` (a throwaway SPL league as test-discipline builds one: refused and not on the sheet; the rules turned on from the Discipline tab at 375px; the sheet offers Blue, Add waits for the minute, the line reads back 33', the report; the switch off takes it off the sheet and the database refuses; light and dark; everything deleted) |
| **Bans, by the club or the league** (Part C item 2; 11 Nov; 0257, applied to dev) | **Done.** `bans`: a person with an account, a child on the roster, or a name alone (a spectator — a record, nothing to enforce), banned from a day to a day or until lifted, with a reason the person reads and a note they do not. A ban belongs to an organisation: the club's holds in the club's chats, events and squads; the league's (its organiser) in the league's rooms and on every team sheet in its competitions. **Enforced where the write happens:** a trigger on `event_rsvps` (every path), `can_post_in_channel` says no AND a trigger on `messages` refuses, `ineligibility` names the ban first so the league's sheet refuses the player and says why, and a trigger on `event_lineup_players` keeps them off a club's side. Who may: the club's staff, President and Welfare officer; the league's staff, competition manager and discipline officer; never yourself; one running ban per person. `ban_person`, `lift_ban`, `bans_list`; the person (or a child's guardians) told on both, kind `ban`; the log has `ban.issued` and `ban.lifted`. UI: `components/bans.tsx` on Admin → Welfare and on the league's Discipline tab (a member from the directory, a player from the roster, or a name; why; until; a note; lift with a note; the lapsed and lifted of the last ninety days folded away). Switch `bans`. | test-rls 209 (a parent cannot ban; the owner bans the U8 parent and Leo; no RSVP and no post; Leo ineligible for the league's sheet and refused from the lineup; a spectator by name; the parent reads their own and their child's, not the spectator's; lifted, they answer again; log 4, told 2 — rolled back; locally on dev's rows); `scripts/test-bans.mjs` (NRIFA, a throwaway squad: Sam answers and posts; the Head bans him from the Welfare screen at 375px light and dark, the date through the sheet; his answer refused "no answer while banned until 18 Nov — …", the gate false and the table refusing, his own ban readable, told; a banned child refused from the side; lifted on screen with a note, he answers again and is told; the log; the demo as it was) |
| **Role requests with the club's approval** (Joey, 11 Nov; 0255–0256, applied to dev) | **Done.** Any member taps **Request a role** in Settings (coach, team manager, volunteer, referee, or a committee seat: President, Secretary, Registrar, Treasurer, Welfare officer), picks the squads or the area, adds a note; someone joining by a link can ask on the join form (the club's squads by name, the link's ticked) and the request is filed once they are approved. `role_requests` sits **pending and opens nothing** — no team row, no hat, no club role; one pending request per kind per person; withdrawable. **Who decides** (`may_decide_role_request`): owners, admins, the President and the Secretary; a coordinator only coach, manager and volunteer requests whose every squad is in their own age groups or stream; **a committee seat only the owner or the President**; nobody their own. **A coach, manager, referee, a volunteer with a children's squad, and every seat but Treasurer need a current WWCC** (`has_current_clearance`) — without it approval is refused with "waiting on WWCC", and the list says so with a link to Checks. Approval grants exactly what was asked: the coach's hat and a coach's place on each squad; a team manager's club role per squad; a volunteer's club role (0255 adds `volunteer` to the club roles — it opens nothing, it tells the Volunteer coordinator who said yes); a row on the club's referee list; the seat (the Welfare officer appointed as 0241 does). **The person is told either way** ("You're in: coach of U8 Red" / "Your request to be Treasurer — Not approved — <note>"), the people who may decide are told of each new one, and the **activity log** has made, approved, declined and withdrawn, in plain words on Admin → Activity. **The list:** Admin → Requests (renamed from Join requests; role requests above joins) and on **Club HQ** itself for the owner, the President and coordinators, with Approve / Decline and a note; "Needs a decision" counts them. Switch `role_requests`. **The known risk, fixed:** approving a join wrote the membership's `role` over an existing one, and 0237's sync trigger reads a write to `role` as swapping the old strongest hat for the new one — a coach who was also a parent, approved for a second child, stopped being the coach; and the squad row was overwritten with a parent's. `lib/membership.ts` (`addHat`: an existing member gets only the union of hats; `joinTeam`: never lower on a squad than they are) now serves all three routes that did this: join approval, registration approval and Add a contact. | test-rls 208 (a parent asks to coach U12, for the Treasurer's seat and to volunteer with a U8 squad; pending gives no coach and no availability; the U8 coordinator cannot decide the U12 coach or the seat, and the U8 volunteer waits on WWCC; the owner is refused the coach without a check, records one, approves; the owner seats the Treasurer; the coordinator then approves the volunteer; logged and told — rolled back; locally and on dev); `scripts/test-role-requests.mjs` (Inner West: Grace asks from the Settings sheet at 375px; twice refused; pending opens nothing; she cannot approve herself or read the list; the coordinator sees only the U10 volunteer, cannot approve the U8 coach or the seat, and the volunteer waits on WWCC; the Secretary cannot seat a Treasurer; Club HQ on the President's Home in light and dark, and the coordinator's with the one that is theirs; the check recorded, the volunteer approved; Admin → Requests: "check on record", Approve with a note, "Grace Okoro is now coach of U8 Red", she reads the squad's availability; the seat declined with a note; told three times; the log three asked, two approved, one declined; Settings in dark; **Dev Sharma, coach of U10 Blue and a parent, joins again by U10 Blue's link with a second child and stays the coach of the club and the squad**, and his offer to volunteer from the join page arrives as a pending request; the demo as it was); the regression suites for every changed route |

### Deploys

| Date | What | Outcome |
|---|---|---|
| 30 Dec 2026 (Wed), about 3:10 am Sydney | **All 37 hiro items and Joey's 30 Dec decisions** at `dd79d74`: team management 17–20, 22–24 (0600–0606), the club side 3–7, 14 (0346–0379), the Register at 375px, the sweep's fixes, a family link taken away takes what it made (0607), Coach Pro's seven days and cancel on a team that goes (0608), a knock today by the club's day (0609), a move's count of parents (0610), the four small fixes. | Full suite in pieces around four database outages: 238 suites, all green except one accepted assertion (security-attack, Sam's leftover chat seat in demo club Inner West, awaiting Joey's word to delete). 398 migrations replay from empty; 415 database checks. Build and secret scan clean. `check-live` failed twice straight after the deploy (the Home had not drawn inside its 20 s wait), green on the third run with the Home in 4.3 s; `check-real-nrifa` green. |
| 29 Dec 2026 (Tue), about 7:30 pm Sydney | **The look** at `389b98f`: tokens, typefaces, icons, the white side-menu desk for five kinds of person, the coach and organiser Homes of the 23 Dec designs, the KPI row (0550), the desk wired to events, highlights, Analysis Pro, the teen Home and a coach's league position (0551). | Full suite in two halves (the first stopped at the demo snapshot when the database became unreachable, 5:29–6:34 pm): 227 suites; 210 green as run, 17 green after suite corrections for capital headings (1,026 assertions re-run, no app file changed). 382 migrations applied; 386 database checks. Build and secret scan clean; `check-live` green after its own name check was made case-blind; `check-real-nrifa` green. |
| 29 Dec 2026 (Tue), about 4:10 pm Sydney | **Four agent branches merged** at `2d7ef29`: club admin (hiro 10–13, 15, 16, 36; 0367–0385, 0486–0487), Coach Pro's features (hiro 21, 28–35; 0400, 0462–0484), money and sign-in (billing dormant, Analysis Pro not on sale, passkeys, Apple/Google hidden; 0520–0530), people and events (three ways in, host an event, player accounts 13+ off by default, highlights; 0560–0581), and 0582 (a refusal's advice restored). All behind switches except the three ways in and events, which are core. | Full suite: 226 suites, 7,065 assertions; 204 suites green in the run, the other 22 green on a second run (17 unchanged, 5 after fixes: one migration, four suite corrections). 380 migrations replay from empty; 385 database checks. Build and secret scan clean; `check-live` green; `check-real-nrifa` green. |
| 29 Dec 2026 (Tue), about 12:45 pm Sydney | **Everything finished since 7 Dec** at `97b924a`: hiro 1 (clubs ↔ competitions, 0340–0341), hiro 2 (live today by ground, 0343), Coach Pro itself (0450–0451, test mode), the match board and time on field (hiro 25–26, 0453–0458), the line-up planner (hiro 27, 0459–0461), Code of Conduct and deposits (hiro 9, 0364–0366), trials to offers (hiro 8, 0361–0363), and the Club desk (0338, the first design: the left rail). Every one is off until a club adds it; the desk shows at 1024px and wider for the people who run a club or league | Full suite green on 22 Dec on this commit (197 suites in two halves, 160 then 37, all passing; a Supabase timeout cut the run twice; pay-now and stripe-e2e are by hand). Desk checks: the real Open-Meteo call, the desk as Treasurer, Secretary, Registrar, Welfare officer and President, the two-step wall at 1440, the production build and secret scan. `check-live` green; `check-real-nrifa` green. The tree did not change between the run and the deploy |
| 7 Dec 2026 (Mon), about 12:20 pm Sydney | **Joey's four decisions of 7 Dec** at `410fab5`: the demo/real split (the app itself is unchanged by it; data and suites), /support, /privacy and /terms with a contact form (0336), Block a person in chat (0337), the push key reader for Apple, and 2 Dec's undeployed work (a club's invite by email, 0334; the native tap listener; Settings' two-step wording) | Full suite green first (187 suites, 4,772 assertions; rls re-run after an API error page). `check-live` green; /support, /privacy, /terms, /nrifa, /demo-academy and /c/demo-spring-gala answer 200 on the live site |
| 2 Dec 2026 (Wed), about 11:15 am Sydney | **Five small fixes** (Joey, 2 Dec) at `744477f`: the division table on the squad page in the lean app and one line that opens on a parent's Home; More names its organisation first; a claim-founded club once asked for two-step stays asked (0333); Settings → Club reads "Not required yet" for an exempt club. Full suite before it: 184 suites, 4,684 assertions, all passing (second run; the first had two suites still expecting the old behaviour). `check-live` green. |
| 2 Dec 2026 (Wed), about 1:25 am Sydney | **The lean app, on for everyone** (Joey, 1 Dec: "Lean app ON for everyone now… deploy"): the simplicity rebuild of 30 Nov (four tabs, three-block Home, More, Add features, the tournament wizard, team links, claims, one-tap scores) plus 1 Dec's decisions — one list of features in the database (0321), two-step not switched off by a direct write (0322), the claimed-club two-step exemption (0324), follower pushes with no account (0327–0328), the wizard reordered with nothing public before Publish, youngest first and the nightly sweep (0330–0332), and the routes the lean app had lost (role requests, the two-step reminder, a coach's registrations and Programs, a committee seat's money) | **DEPLOYED** — `npm run deploy:prod` at `ef8d4a9`. Full suite first: 184 suites, 4,668 assertions, all passing (third run; the two before had test faults only). `check-live` green: Home, sign-in, probe, the match centre, the stylesheet, the President's Home at 375px (the lean Home, 421 characters). |
| 30 Nov 2026 (Mon), about 12:40 pm Sydney | Everything since 26 Nov: **the security pass** (0293 → 0297 were already on the database; this puts out the route fixes — the team-join takeover, two-step codes shown only to a demo sign-in, code guessing counted once, the two-step wall on contacts, payouts, refunds and entry fees, the link-preview and export hardening, the retired sign-in-link route, the baseline CSP; `docs/SECURITY_REVIEW.md`) and **the usability pass** (0298 → 0300, 0304 → 0306: the league organiser's Home, Fixtures and Admin, Owner Admin and "Waiting on you", the Settings menu, "Going to all training", money and plain words, chat order, the Team tab opening on your own squads). Joey said "deploy" on Monday morning | **DEPLOYED** — `npm run deploy:prod` at `6929022`. Full suite first: 179 suites, 4,121 assertions, one not passing — `push-wake` "woke -1 times", the test counting a rolling ten-minute list by length; it now counts new call ids and passes alone (three runs). `check-live` green: Home, sign-in, probe, the match centre, the stylesheet, the President's Home at 375px. Checked on the live site: `/api/auth/send-link` answers 410, the CSP header is sent. The suite was not run a second time in full after the test fix. |
| 26 Nov 2026 (Thu), 10:55 pm Sydney | The security fix and what followed the 25 Nov deploy: **Next.js 16.4.3 → 16.4.6** (seven moderate advisories), **Home seeds its layout from a cached answer** (the regression the 25 Nov deploy carried: only the two default sections showed when the layout was cached), 0291 (no answer to a called-off game) and 0292 (a new season keeps who runs it) were already on the database | **Deployed** — commit e2ecbb1 by `npm run deploy:prod` at Joey's word, after a full suite of 178 suites, 4,045 assertions, all passing. Bundle scan clean. check-live: / and /signin 200, the public match centre renders from the database, styled, the President's Home fits 375px. Joey's standing OK from this date: deploy after any fix once the suite is green (never at weekends). The upgrade's telemetry report and config flag were skipped, as told. |
| 25 Nov 2026 (Wed), 2:24 pm Sydney | Everything since 11 Nov: 0257 → 0290 — the two-week simulation campaign and what it fixed (0276–0286: the draw, results, finals, the rollover, past seasons and head to head, one answer a child, off means off, a squad is not deleted, squad chat photos), PlayFootball first (0284), NRIFA and the SPL as separate organisations, league setup in thirty minutes (0287), the Treasurer's money routes (0288), a manager's past seasons (0289), scripts may delete squads (0290), the game page follows fresh answers, lint clean; the demo's SPL Season 4 | **Deployed** — commit c3af2e6 by `npm run deploy:prod` (Joey's call, 24 Nov: the simulation clean at seed 8; a few test-housekeeping items open). Bundle scan clean. check-live: / and /signin 200, probe round trips ≈ 680 ms (us-east-2), the public match centre renders SPL Season 4, the President's Home fits 375px. |
| 11 Nov 2026 (Wed), about 8:45 pm Sydney | Everything since 9 Nov: 0230 → 0256 — two-step by text, the organiser groups, Big Club Mode Phase 1 (streams and roles, Message the club, the layers of talk, trials, grounds and slots, game day, volunteers, safety, Club health, imports with undo, claiming a child), the Inner West FC demo, the definition of done, role requests with approval, the no-demotion fix. Joey asked for it once the two tokens were rotated (NEEDS JOEY #25) | **DEPLOYED, twice.** Both new tokens checked read-only first (the management API lists only squadroom-dev; the Netlify audit passes). `npm run deploy:prod` built with the env files hidden, scanned clean (no env file, none of 9 secret values, no tools-only assignment) and uploaded — **and the site came up unstyled**: `deploy --no-build` after a separate build published the raw `.next` (netlify.toml's publish dir), not the `.netlify/static` the Next runtime fills during a build, so the HTML named `/_next/static/...` files that were never uploaded (every page 200 by curl, a browser saw bare icons). Found by the new `scripts/check-live.mjs` (a real session on the live Home), not by the status codes. Fixed in `scripts/deploy.mjs` within fifteen minutes: the upload is now the one-step `netlify deploy --prod --build --context production` with the env files hidden for that build too, the first build's scan still gates it, and the uploaded build is scanned again after; redeployed, 118 static files this time. `check-live`: `/`, `/signin`, `/api/probe` (DB round trips 250–700 ms from us-east-2), the public match centre from the database, the page styled, the Inner West President's Home with persona `owner` in 3.4 s at 375px. **Not a full run** before this deploy (the last green full run was 9 Nov, #23): the gate was tsc clean, the RLS suite's 208 checks on dev, the Phase 1 and role-requests suites and the suites of every changed route today; Joey asked for the deploy without waiting. |
| 9 Nov 2026 (Mon), 3 pm Sydney | Everything since 3/4 Nov: 0208 → 0229 — a coach runs their squad not the club, club colours and Appearance, both sides of a game, a child counted once, a competition's Notices, every account has an email, a teenager's login, Home's jobs asking once, an announcement about a day, a tap counted once, late pushes not sent, referees paid by bank or cash, offers to returning players, a place waiting on Home, the game in pictures, two steps means two steps, helpers wanted, a bank payment clears, pay later by a day, the division table from the league's file, and the migration-day grant. Milestone: the migrations the token had held back since 4 Nov, proven locally first, applied and tested on dev | **DEPLOYED** — `npx netlify-cli deploy --prod --build` with the token from `.env.local` and `NEXT_PUBLIC_SITE_URL` forced to the live address; build 1 m 4 s; 108 files, 4 functions, 3 edge functions (deploy `6af14e89…`). Before it: full runs #21–#23 (see the day summary); #23 143 suites, 3,026 assertions, green bar `push-wake`'s shared-window timing, hardened and green twice on re-run. After it: `/`, `/signin`, `/nrifa`, `/c/nrifa-spring-gala`, `/for-clubs`, `/join`, `/nrifa/register`, `/status`, `/platform`, `/privacy` all 200; the webhook refuses an unsigned POST (400); no `localhost` in any page's HTML; `smoke-demo` against the live site **0 blocking, 5 worth knowing** (no referees in the SPL pool, nobody appointed, Stripe not connected on the live site — NEEDS JOEY #14 — no push devices). Demo refreshed and passwords set after. |
| 3 Nov 2026 (Tue), deployed in the first minutes of Wed 4 Nov Sydney time | Everything since the last deploy (27 Oct): 0147 → 0207 — M9 league mode, M3, M4, M5 (bar photos), G-01/G-03/G-05/G-08, R-18/R-19, L-29, X-12 Matchdays, the sponsor slots, the Stripe half, referee payouts parked. Joey asked for it with the Netlify token on 3 Nov | **DEPLOYED** — `npx netlify-cli deploy --prod --build` with the token from `.env.local` and `NEXT_PUBLIC_SITE_URL` forced to the live address (a local build would otherwise bake `localhost:3000` from `.env.local`). Build 51 s; 104 files, 4 functions, 3 edge functions. Before it: full run **#12** (121 suites, 2362 assertions; failures were the dead Supabase token (rls), the by-hand Stripe suite mis-read as a crash, and withdrawals expecting the no-key answer — the last two fixed) and **#13** (121 suites, **2382 assertions, green bar test-rls, which cannot run without a working `SUPABASE_ACCESS_TOKEN`** — NEEDS JOEY #12; RLS last ran green in run #11 and 0207 adds no policy); `test-stripe-e2e` green by hand. After it: `/`, `/signin`, `/nrifa`, `/c/nrifa-spring-gala`, `/for-clubs`, `/join`, `/nrifa/register`, `/status` all 200; the new payment routes answer; the removed referee route is 404; no `localhost` in the HTML; `smoke-demo` against the live site: **0 blocking, 8 worth knowing** (no referees in the SPL pool for the demo; Stripe not connected on the live site — NEEDS JOEY #14; no push devices). Demo data refreshed around today first (`refresh-demo`, `demo-passwords`). |
| 3 Nov 2026 (Tue) | Milestones complete under the new rule: **M9 League mode** (bar Stripe), **M3 WhatsApp feel**, **M4 the Dribl side**, **M5 match centre and stats** (bar photos and sponsor slots), plus G-01, G-05, R-19, L-29 and the money polish (0168 → 0204); full runs #7, #9, #10 green | **NOT DEPLOYED — no `NETLIFY_AUTH_TOKEN` in `.env.local`** (NEEDS JOEY #7). Deploys the first weekday the token exists and the full run is green. |
| 1 Nov 2026 (Sun, weekly slot) | Everything from 0147 to 0167: M9 league mode, R-18, the two fixes | **NOT DEPLOYED — no Netlify token** (NEEDS JOEY #7). Next slot Sunday 8 Nov. |
| 30 Oct 2026 | One-off deploy Joey authorised: the live site is missing the Next.js security fix (16.3.3 → 16.4.3) | **BLOCKED — no Netlify credentials on this machine.** See NEEDS JOEY #7. Probing `squadroom-dev.netlify.app` showed it is **at least three days stale** (`age: 255224`): `/nrifa/register` and `/api/share/weekend`, which have existed for days, answer 404 there. So nothing auto-deploys from GitHub, and production is on the vulnerable Next. **Resolved by the 3/4 Nov deploy above (Next 16.4.3 is live).** |

**Session log.** 3 Nov 2026, evening → 4 Nov just after midnight: stopped
after the deploy and its checks, with the build order's next items either
needing Joey (a Supabase access token for any migration, NEEDS JOEY #12)
or done. Carrying on with what needs no migration (the 375px pass on the
changed payment screens) in the same session.

### NEEDS JOEY (added overnight)

**9. Is the SPL sanctioned by Football NSW, and is NRIFA a "Club" under
the FA regulations?** `SQUADI_INTEL.md` §1 says Circular 26-02 binds FA,
member federations, districts, clubs and registered players, and is
silent on independent academies and unsanctioned competitions. R-18 is
built so it works either way — "requires PlayFootball registration" is a
per-program switch — but which programs you switch it on for is your call,
and the answer to this question decides it.

**10. Where M10 Differentiators sits.** Added from `SQUADI_INTEL.md` §6C
straight after M9's core, as the intel recommends. Say if you want it
after M7 or M8 instead; nothing else moves.

**11. Pricing (§6E) is left for you,** as asked. Your rule — paid by clubs,
academies and leagues, never parents; no billing or plans built yet — is in
CLAUDE.md.

**12. — DONE 9 Nov: the token arrived, checked read-only, and every
migration it had held back is on dev and deployed (see the day summary).
The original note:** (3 Nov, afternoon) The Supabase personal access token
has stopped working. `SUPABASE_ACCESS_TOKEN` in `.env.local` (an `sbp_…` token) now
gets `401 Invalid access token` from the management API — from
`scripts/_sql.mjs`, `npx supabase projects list` and a plain
`GET /v1/profile`. It worked at 20:30; the file is intact (checked line by
line, nothing printed). Until a new one exists: no migrations can be
applied, `test-rls` cannot run (it exits 1), and `test-match-day-list`
skips its cron check. To fix (free, ~1 minute): Supabase dashboard → your
avatar → **Account → Access tokens → Generate new token**, name it
"squadroom laptop", and replace the `SUPABASE_ACCESS_TOKEN=` line in
`.env.local`. Then tell me; `npm run test:all` re-runs the RLS suite.
Waiting on it (4 Nov): **0208** (a coach cannot start a competition) and
**0209** (a club's second colour, a person's Appearance in their profile,
`public_brand` for league colours on the public match centre) — test-rls
checks 111–113 are written for them. And **0210** (`fixture_sides`: the other
side's crest on a game's hero). And **0211** (a child with two guardians
counted once in the coach's tally and the availability grid). And (5 Nov,
late) **0212–0213** (a competition's Notices; test-rls 115–123), **0214**
(every account has an email; 124–129) and **0215** (a teenager's login with
a parent's yes; 130–133). **6 Nov: all of them are tested** — applied to a
local Postgres on top of a read-only copy of the demo, every RLS check
passes (`scripts/local-db/`). Token day is a `npm run db:migrate` (which
will also apply 0044a, a no-op on dev, and 0216, Home's jobs asking once)
and a full run, not a gamble. Joey, 6 Nov: the token comes this weekend.
**7 Nov, added and tested the same way:** 0217 (an announcement about a
day), 0218 (a score tap counted once), 0219 (a push or text twelve hours
late is not sent), 0220 (referees paid by bank or cash), 0221–0222 (R-20,
next season's places offered to returning players; test-rls 135–140), and
(8 Nov) 0223 (a game's photos; 141–145), 0224 (two-step means two
steps; 146–149), 0225 (helpers wanted; 150–154), 0226 (a bank payment
clears; 155–157), (9 Nov) 0227 (pay later, by a day; 158–160) and 0228
(the division table from a league's file; 161–163) — all 163 RLS checks
pass locally. After `db:migrate`, regenerate the types and
run the suites that say they are waiting: test-notices,
test-required-email, test-branding, test-game-page, test-announcement-day,
test-returning-offers, test-match-photos, test-two-step (its 2b),
test-helpers, test-bank-payment, test-pay-later, test-division-table.

**Full run #20** (Sun 8 Nov, 8 pm): 140 suites, 2,763 assertions, on the
dev server with everything above. Two not passing: `rls` (the token) and
`share-cards`, whose weekend check expected both of its 9:30 games on a
Sunday evening, after the list had rightly let them go — fixed to follow
the clock. All else green, the demo guard quiet.

**9 Nov (Mon), the token arrived.** A read-only call to the management
API answered 200 with squadroom-dev the only project visible; `npm run
db:migrate` then applied 0044a and 0208–0228 to squadroom-dev in one go,
all 22 clean, in numbered order, each in its own transaction. The types
were regenerated from the real schema (114 tables, 304 functions) and the
app type-checks against them.

**Full run #21** (143 suites, 3,007 assertions) was the first time the
sections that had waited for the token ran against the real database, and
it found six things, every one now fixed and re-run green:
- `brand`: its premise — since 0209 a person's Appearance lives in their
  profile and wins over the phone's copy, so "Black & white" is set on the
  profile, as Settings does, and put back.
- `branding` — **a real gap:** tap Black & white, tap Dark, reload at once,
  and the reload landed before the second save reached the profile; the
  profile's older copy then overrode the phone's newer one. A choice is
  now marked *pending* on the phone until its write lands; a pending choice
  is never overridden, and the controller finishes the sync when a tab
  closed too soon.
- `finals-and-modes`: a league broadcast is one notice in the competition's
  Notices since 0213, not a message per club — the suite asks which world
  it is in.
- `notices` — **a real bug:** the league's owner opened their Notices and
  got no composer. The page asks `public.can_post_in_channel` and the
  answer was *permission denied*: the public wrapper never had EXECUTE for
  `authenticated` (chat's own policies use the `app_private` one). **0229**
  grants it; applied locally and to dev. Two more while there: a club's
  coach read "From The league" (the organiser's row is withheld from them;
  the competition carries the name), and the suite typed its second notice
  while the composer was still busy with the first.
- `required-email` — **a real bug, in development builds only:** the email
  gate guarded itself with a ref against asking twice, and React's
  development double-effect left the first run's answer to a cancelled
  closure — the gate never showed in `next dev`; production ran the effect
  once and was fine. The ref is gone; the sessionStorage memo does that job.
  And because the gate now works, every phone-joined demo account was
  about to be asked for an email on every screen: `refresh-demo` gives
  each a demo address (`@squadroom-demo.test`, confirmed); real accounts
  are never touched.
- `screens`: Settings' "Confirmed" pill, live for the first time, was text
  and ground in the same green (1.03:1); it has its own background now.

Also seen, not from this work: a hydration warning on Admin → a squad's
page in development, and a few 404s for resources there. Not yet looked
at. Full run #22 followed — see the deploy below.

**13. — decided.** Referee payouts through Stripe are **parked** (Joey, 3
Nov, evening): no Stripe payouts and no bank files for referees; tracking
only — who refereed, the fee owed, the treasurer marks the run paid. The
"Pay through Stripe" button, the referee's "Connect Stripe" and both routes
were removed the same evening; `referees.stripe_account_id`,
`referee_payment_items.stripe_transfer_id` and `paid_method = 'stripe'`
stay in the database until a migration day (NEEDS JOEY #12 first). Noted
as parked in BUILD_PLAN under L-07.

**14. Stripe on the live site, and NRIFA's real onboarding — two small
things only you can do.**
- The test key and webhook secret are on the laptop only. If you want the
  live demo to take test payments, say so and I will add
  `STRIPE_SECRET_KEY` to Netlify and register the live webhook endpoint
  with Stripe (it gives the secret). Nothing is charged in test mode.
- NRIFA's Stripe account is an Express one and only a person can finish
  its onboarding (see the evening summary). Admin → Payments → **Set up
  payments** opens Stripe's test-mode pages: "Use test phone number" →
  Submit → "Use test code", then test data through the rest. Two minutes.
  Until then the suite stands in with a test-mode account it makes and
  closes itself.

**15. — decided.** No Squadi export is possible; Dribl only (Joey, 4
Nov). F-06 will not be built; the spec says so.

**16. The Sydney Premier League's real logo.** The demo's SPL logo is a
stand-in I drew (a green shield with a gold rim and a ball,
`scripts/fixtures/spl-demo-logo.svg`) so the league's branding could be
shown and tested. If the league has a logo file, upload it in the app as
SPL's owner: switch to the league → Settings → Club settings → **Change
logo**. `refresh-demo` only fills a club with no logo, so it will not put
the stand-in back.

**17. Appearance — one reading to confirm.** "4 basic designs: Club
colours, Black & white, Light, Dark, plus Match my phone" is built as two
choices: *Club colours* or *Black & white*, and *Match my phone*, *Light*
or *Dark* — so the four designs are the two colour choices in light and in
dark, and Match my phone is the default for the second choice. If you meant
four separate looks in one list (with Light and Dark being something other
than those), say how they should differ and I will change the screen.

**18. — decided (Joey, 6 Nov): the scale test runs on the free local
database on this laptop, no billed branch. Done 7 Nov — `docs/SCALE.md`,
and the launch plan is #21.** What was asked: It needs the token (#12) anyway. Before I
start: (a) **Supabase branching is a paid feature** — it needs the Pro plan
(about $25 a month) and each branch is billed for as long as it exists:
$0.01344 an hour on the smallest compute (about $10 a month if left
running), not covered by the plan's compute credit, plus its disk and
egress. A timing test worth trusting wants a bigger compute size than the
smallest, which costs more an hour — a day's test is a few dollars, a
forgotten branch is a monthly bill (Supabase's "Manage Branching usage"
page, checked 5 Nov). Your standing rule is no spending without your
say-so. (b) A
branch is its own database with its own project ref, and CLAUDE.md says
*only ever touch squadroom-dev* — I read the brief as you allowing a branch
OF squadroom-dev for this, and nothing else; say if that is wrong. The free
alternative is the same dataset in a local Supabase (`supabase start`,
Docker) on this laptop: the query plans, indexes and RLS fixes carry over
exactly, but the timings are a laptop's, not Sydney's, so the plan
recommendation would lean on Supabase's published numbers instead. Which
do you want? **(6 Nov) A third way, free and already working:** an
embedded Postgres on this laptop, no Docker (`scripts/local-db/`, all 216
migrations apply). It can hold the big dataset and give real query plans
and RLS costs — what the EXPLAIN-and-index half needs — but not Sydney's
network timings. I will start the dataset and the plans there; the hosted
branch is only needed for the timings, if you want them.

**19. A Resend account and a sending domain — for December (league
notices and required email, 5 Nov).** League notices are also emailed, and
every account's email is confirmed with a one-tap link — both through
Resend, and both do nothing, quietly, until there is a key: notices still
arrive in the app and by push, and an email is saved, just not confirmed.
To turn it on (Resend's free tier, no money): make a Resend account, add
the domain you will send from and put the DNS records it gives you on it
(SPF/DKIM), make an API key, and put `RESEND_API_KEY=` and
`MAIL_FROM="Squadroom <notices@your-domain>"` in `.env.local` and on
Netlify. Each league should also fill in its contact email (Club settings
→ Contact email): it becomes the reply-to. Then, once: everyone with an
unconfirmed address needs a link sent — I will do that the day the key
lands. Separately, Supabase's own mailer (used by /signup) only reaches a
few addresses an hour; pointing Supabase Auth's SMTP at Resend fixes that
too.

**20. Accounts for players aged 13 and over — your 5 Nov brief reverses
"nobody under 18 gets an account"; three things to confirm.** Built as you
wrote it (0215, unapplied): under 13 never; from 13 only with their own
email and a guardian's approval, and the database refuses every other
route. But the old rule was also a regulatory decision, and these are now
open: (a) **Australia's under-16 social media minimum age** (in force since
10 Dec 2025) — whether a team app with group chat is an "age-restricted
social media platform" or falls under the messaging/education exemptions
is a legal question; until it is answered I would keep player logins 16+
or chat-off for 13–15 (one line in `app_private.is_thirteen` and a
channel rule; say the word). (b) **The privacy notice** (#4) must now speak
to a 13-year-old, and the Children's Online Privacy Code applies to child
users, which there were none of. (c) **Junior referees** can already claim
a login (0161) and declare themselves under 18, with no parent involved —
should that route need a guardian's approval too? Also: anyone can make an
account at /signup and nothing asks their age; that was true before and is
unchanged.

**21. — decided (Joey, 9 Nov): Supabase Pro on the Small compute, as
recommended. No action now; it comes back under NEEDS JOEY for December
(buying the plan, and point-in-time recovery, before the first real club).
The original note:** The Supabase plan for launch — your call, with the
numbers in `docs/SCALE.md` §5. At 10,000 parents the database is not the
constraint: every family opening the app in the same minute is about two
cloud vCPUs busy for that minute. My recommendation: the **Pro plan on the
Small compute** at launch, watching Saturday morning's CPU and moving to
Medium if it sits above ~60 %; and **point-in-time recovery** (seven days)
before the first real club, so a bad day loses minutes, not a day — Pro's
daily backups alone could lose up to a day of chat and answers. Both cost
money; the current prices are on supabase.com/pricing, and nothing is
bought without you.

**22. — decided (Joey, 9 Nov) and BUILT (0231, see the build table):
compulsory for owners, admins and league staff; optional for coaches and
parents. One thing left for you: the demo's NRIFA and the SPL are
grandfathered (every existing organisation is), so your demo sign-ins work
as before. Settings → Club settings → "Require two-step sign-in" switches
a club on, one way; do it when you and the SPL's admin have an
authenticator app ready, because every owner and admin without one meets
the set-up wall on their next open. The original note:** When does two-step
sign-in become compulsory for owners and admins? A date, when you are
ready (8 Nov). S-07 asks for it to be mandatory.
0224 (written, tested locally, applied with the others on token day) makes
the database honour it for everyone who has turned it on: a password alone
gets no staff, coaching, league or platform powers. It does not yet force
anyone to turn it on, because on the day it does, every club owner without
it is locked out of their own admin until they enrol (two minutes with an
authenticator app). My suggestion: announce it to clubs with a date a few
weeks out, and keep the Admin hub's "turn it on" card until then; the switch
is then a one-line migration.

**23. — decided (Joey, 9 Nov): A — the club collects the whole fee, and
the league sees what each club owes it, the way entry fees work.** Built
after the migration-day deploy (see the build table). The original note:**
B-09, the league–club fee split, cannot be built as written — which way
instead? (8 Nov) The spec says one checkout, two transfers: the
league's share to the league's Stripe account, the club's to the club's.
Stripe refuses that: a family's payment is a *direct charge* on the club's
account (your 30 Oct rule — Squadroom is never in the flow of funds), and
Stripe will not move money from one connected account to another ("Cannot
create transfers between connected accounts" — the same wall the referee
payouts hit on 3 Nov). Three ways round it:
- **A. The club collects it all and owes the league its share**
  (recommended). The family sees and pays one total to the club, as now;
  Squadroom records the league's share of each registration and shows the
  league what each club owes it, ticked off when the club pays — the way
  entry fees already work (L-02). No new money path, nothing for Stripe to
  refuse, refunds stay with the club.
- **B. Two payments in one flow.** The family pays the league's part on
  the league's account and the club's part on the club's: two card
  payments, one after the other. Honest, but a family pays twice, and a
  half-finished pair is a support call.
- **C. Squadroom takes the money and pays both out** (destination charges).
  It works with Stripe, but it puts Squadroom in the flow of funds and on
  the hook for disputes — the opposite of the 30 Oct rule.
Say A, B or C (or "not yet"). Nothing is built until you do.

**24. Twilio Verify on the live site (9 Nov, written up 10 Nov).** The
three `TWILIO_*` lines in `.env.local` are empty, so the texted two-step
code is never sent anywhere (demo and placeholder accounts show it on
screen; a real owner who turns two-step on gets the emailed code, which
waits on Resend, #19). When you have them: fill `TWILIO_ACCOUNT_SID`,
`TWILIO_AUTH_TOKEN` and `TWILIO_VERIFY_SERVICE_SID` in `.env.local` and run
`node scripts/deploy.mjs --sync-env` so Netlify has them (secret, production
context) before the next deploy.

**25. Rotate two tokens — the 9 Nov deploy carried `.env.local` (10 Nov).**
**DONE 11 Nov:** Joey rotated both; checked read-only; deployed (Deploys).
The 9 Nov deploy bundled `.env.local` into `.netlify/functions-internal`
(Next's standalone output copies the project's env files; the Netlify
runtime ships them), so every secret on this laptop went up with the app,
including the two only our tools use. Fixed on our side on 10 Nov
(`scripts/deploy.mjs` + `scripts/check-bundle-secrets.mjs`, CLAUDE.md
"Deploy hygiene"): the build now runs with the env files hidden, the bundle
is scanned for any env file, any local secret value and any tools-only
assignment, and nothing uploads on a hit; the runtime variables now live in
Netlify's environment (secret, production context). Please:

1. **Rotate `SUPABASE_ACCESS_TOKEN`** (Supabase → Account → Access tokens:
   revoke the current one, make a new one) and put it in `.env.local`.
2. **Rotate `NETLIFY_AUTH_TOKEN`** (Netlify → User settings → Applications →
   Personal access tokens: delete the current one, make a new one) and put
   it in `.env.local`.
3. Your call, same reason: the runtime secrets were in that bundle too —
   `SUPABASE_SERVICE_ROLE_KEY` (Supabase → Project settings → API keys),
   `ANTHROPIC_API_KEY`, the Stripe **test** keys, `PUSH_WAKE_SECRET`,
   `VAPID_PRIVATE_KEY`. The bundle was only ever readable by someone with
   access to the Netlify account, not by the public. If you rotate any of
   them, put the new value in `.env.local` and run
   `node scripts/deploy.mjs --sync-env` so Netlify has it too
   (`PUSH_WAKE_SECRET` also needs `node scripts/configure-push-wake.mjs`).
4. One question: is `STRIPE_WEBHOOK_SECRET` in `.env.local` the secret of the
   dashboard endpoint for `squadroom-dev.netlify.app`, or the local
   `stripe listen` one? The live site has been using whatever is in the
   file; if it is the listener's, live webhooks have been failing their
   signature check.

**1. Stripe test key — DONE 3 Nov.** Joey pasted the key into chat rather
than the file; it is in `.env.local` now and nowhere else, but a key that
has been in a chat window is a key worth rolling one day (Developers → API
keys → Roll key, then replace the line). Everything it blocked is proven —
see the evening summary.

**7. Netlify token — DONE 3 Nov.** In `.env.local`; the deploy is in the
Deploys table. The old steps, for the record:
The site is
linked (`.netlify/state.json` has the id) but there is no login or token
here, and `netlify login` needs a browser. Steps:
1. Netlify → your avatar → **User settings → Applications → Personal
   access tokens → New access token**. Name it "squadroom laptop".
2. Put it in `.env.local` on its own line: `NETLIFY_AUTH_TOKEN=nfp_…`
3. Tell me. I will run the full tests, deploy with
   `npx netlify-cli deploy --prod --build`, verify `/nrifa` and the share
   cards answer on the live site, and note it here.
Until then the live site stays on Next 16.3.3 with the `next/og` RCE. The
cards are signed-in only, so the exposure is to a signed-in parent, not
the open internet — but that is the one thing the rule says deploys at
once.

**8. Club settings picks the wrong organisation for an owner of several.**
`app/settings/academy` takes "the first academy by name", and for you that
is a stray organisation called **"NRIFA"** (slug `nrifa-1`) with no
squads — probably made with `/start` during a demo — not NRIFA Football
Academy. **Fixed everywhere on 4 Nov:** the club settings page first, then
the seven other pages that still took the first organisation by name (the
Admin hub, Admin → Payments, Members, Invites, the roster importer, Scan,
the family's Payments) and the two client screens that fell back to it
(Teams, Directory) — all follow the organisation the browser is showing,
proven by `test-org-follows` (21). One question stays: may I delete
`nrifa-1`? It is harmless now, just clutter in your switcher.

**6. File-upload questions on the public form — a decision, not a build.**
The brief lists "file upload" among the question types. The register page
is public, so this is an upload from somebody with no account: it needs a
size cap, a type allow-list (PDF, JPEG, PNG?), a private bucket with a
policy, a rate limit per IP, and a decision about retention — a stranger's
file we never approved is still a file we hold. Say yes and pick the caps
and I will build it; or say "after approval only" and families upload
from inside the app once they are in, which needs none of the above.

---

## Project sweep — 29 Oct 2026, before building (Joey asked for one)

Asked the **database** rather than the files wherever that was possible,
and then **called** what it reported. A grep tells you what a migration
said; the catalog tells you what is true.

### Fixed tonight

| | What | Where |
|---|---|---|
| **Critical** | `next` 16.3.3 — remote code execution in `next/og ImageResponse`, the path the share cards render through, reachable by any signed-in parent | → 16.4.3. Share cards 15/15 on the new build, still 401 to strangers |
| **High** | `mirror_fixture` — security definer, no guard, **executable by anon**. Its upsert sets `cancelled_at` from the fixture's status, so a stranger with a fixture id could **un-cancel a called-off game** and fire "back on" pushes to every family | 0132 revokes it from every client role. test-rls 45 |
| **High** | `resolve_finals` — writes finals seedings from the ladder, callable by any signed-in user or anon, and first caller's seeding sticks | 0132 requires the organiser. test-rls 44 |
| Medium | `call_off_day` null reason: `null not in (…)` is null, no raise, families get a cancellation with no reason | 0132 checks null by name |
| Medium | **Why the above were open:** Supabase's default ACL grants EXECUTE on every new `public` function to anon and authenticated | 0132 flips the default to closed for everything created from now on |
| Medium | `claim_notifications` never incremented `attempts` through the RPC (the only way the app calls it), so the retry cap never engaged | 0131, found during the tidy-up. test-push-wake 8/8 |
| Low | `xlsx` 0.18.5: prototype pollution + ReDoS, no npm fix (SheetJS left npm) | → their 0.20.3 tarball. Parsing holds. **Audit: 0 vulnerabilities** |
| Low | `npm run lint` reported **23,988** problems — 24,000 of them in `.next-test/` and `.netlify/` build output, and 900 in the test scripts' `cond ? ok() : bad()` idiom | Ignored both; 54 now, and the 20 real ones are visible |
| Low | `test-rls.sql` was run by hand, which is how "after every migration" gets skipped | `scripts/test-rls.mjs` wraps it, so `test:all` runs it |

### Checked and clean

- **Typecheck** clean, before and after the upgrade.
- **Secrets:** nothing in git history on any branch — the token pasted into chat never reached the repo. `.env.local` never committed.
- **Every table** in `public` has RLS enabled. **Every** security-definer function sets `search_path`. **No** RLS helper lives in `public`.
- **FOR ALL policies:** ten tables carry one beside a SELECT policy, the shape that leaked private events in 0056. Compared every pair's predicate: each write rule is a subset of its read rule (staff ⊆ member, team coach ⊆ team member), so none widens reads today. Fragile — a future edit to a write policy silently widens reads — but not a bug now. Listed below.
- **Anon-callable functions:** called every one with no session. All refuse or return nothing except the two fixed above and the ones meant to be public (`public_match_centre`, `public_programs`, `peek_competition_invite`).
- **API routes:** every handler either checks a session, verifies a secret or signature, or is token-credentialed by design (`calendar/[token]`). The two contacts routes 401 and go through `member_directory`, so `directory_visibility` still decides who sees a number. `ics/[eventId]` uses the cookie client, so RLS and `private_to` decide, with a 404 for a stranger.
- No `console.log` in app code. No TODO/FIXME anywhere.

### Improvements seen, NOT done (the plan does not change)

1. **The 20 lint errors** are all React Compiler rules from eslint-config-next 16: 17× "setState synchronously in an effect" (the sync-prop-to-state pattern, in a dozen client components) and 3× "impure call during render" (`Date.now()` deciding whether a game is inside 24 hours, in `event-detail.tsx`, and in `composer.tsx`). Benign today; the `Date.now()` ones are the hydration-mismatch class. Worth a pass when M3 touches those screens.
2. **Split the ten FOR ALL policies** into insert/update/delete, as 0056 did for events, so the read rule cannot be widened by accident.
3. **Revoke anon from the rest of `public`** in one sweep, re-granting only the intentionally public set. 0132 closes the default for *new* functions; this would close the old ones that happen to be safe only because their bodies check `auth.uid()`. Needs a full `test:all` run to prove nothing public broke — do it the hour the rate limit is clear.
4. **A rate-limit-aware `test:all`.** 34 suites each mint a magic link; two full runs in an hour exhaust the project's auth limit and the second run reads as 34 failures. Either a shared sign-in cached across suites, or the runner pausing when it sees the limit.
5. `home` on :3100 answers **200** to a stranger (it renders the sign-in page in place) where the spec implies a redirect. Not a leak — nothing is fetched — but worth deciding.

---

## Found while tidying: the push queue never counts an attempt

**Real, reproducible, and nothing to do with tonight's changes.** Logged here
rather than fixed, because the fix is a migration and I am stopping for the
go-ahead first.

`claim_notifications` is meant to increment `attempts` in the same statement
it claims a row, so "a crash mid-send cannot leave a row to be retried
forever" — its own comment says so. It does that when called as **plain
SQL**. It does **not** when called through **PostgREST** (`supabase.rpc`),
which is the only way the product ever calls it: `lib/push/drain.ts` uses
`supabase.rpc('claim_notifications')`.

Measured, same row, same database, 0 push subscriptions in the project:

| How it was called | Rows returned | `attempts` after |
|---|---|---|
| `select * from claim_notifications(200)` as SQL | 0 | **incremented** |
| `supabase.rpc('claim_notifications', …)` | 0 | **still 0** |

Ruled out on the way: clock skew (the row was scheduled a minute in the
past), a stale deployed function (the live definition was read back with
`pg_get_functiondef` and matches), and a wrong project.

**Why it matters.** The retry cap is `attempts < 5`. A counter that never
increments is a cap that never engages, so a row that cannot be delivered is
re-claimed every five minutes for ever. Today the queue is small and there
are **0 registered devices**, so nothing is visibly wrong; at 300 academies
this is the queue silting up, which CLAUDE.md already names as the thing to
avoid.

**Likely shape of the fix**, to confirm before building: make the function
`plpgsql` with the claim as its own statement and the select as a second,
rather than relying on a data-modifying CTE surviving however PostgREST
plans the call. Then assert it with a test that calls it **the way the
product does** — through the RPC — because a test that ran the SQL directly
would have passed throughout.

**`test-push-wake` was right to fail** and gets a second, smaller fix: its
check 1 ("the database called out") fails during a full run and passes
alone, because the wake trigger is debounced to one call per 15s and another
suite's notification had already spent the window. Same family of mistake as
the global-count rule in CLAUDE.md — scope it to this probe's own call.

---

## NEEDS JOEY

### 1. Stripe test key — blocks 8 items, free, ~3 minutes

`STRIPE_SECRET_KEY` exists in `.env.local` but is **empty**, so every money
path is written and untestable. A *test* key costs nothing and charges
nobody; this does not go against "don't spend money on API keys".

1. Go to <https://dashboard.stripe.com/register> and make an account (no
   business details or bank account needed for test mode).
2. Make sure the **Test mode** toggle, top right, is ON.
3. Go to Developers → API keys.
4. Copy the **Secret key** — it starts `sk_test_`.
5. Open `/Users/j.lameri/Projects/squadroom/.env.local` and put it on the
   existing line, so it reads `STRIPE_SECRET_KEY=sk_test_...`
6. Tell me it's in. Don't paste the key into chat.

Blocks: B-01's card step, B-02 instalments and term fees, B-03 sibling
discount and promo codes, B-04 refunds and overdue reminders, B-05 finance
export, R-04 several children in one checkout, R-13 trials pay link, R-15
withdraw with partial refund, and league fees in M9.

Test card once it's in: `4242 4242 4242 4242`, any future expiry, any CVC.

### 2. Dribl club-admin export access — blocks F-04

Until your NRIFA login can reach Events → Export, the weekly routine stays
on fixturefeed. Everything on our side is built and tested against a real
export. Ask whoever administers the NRIFA Dribl account for club-admin
rights, then drop one export into `/admin/import` and we can retire
fixturefeed the same day.

### 3. A demo on a real phone — nothing else can prove this

Especially **chat**. Every message now arrives by a different path than it
did a week ago (broadcast rather than `postgres_changes`, X-18). It measures
40 of 40 delivered in a script, which is not the same as working in your
hand on patchy reception at a ground. Send a few messages between two
phones.

### 4. Child-friendly privacy notice + legal review — S-05, due 10 Dec 2026

Export and erase are built and return a manifest. What is outstanding is a
privacy notice written for children and a lawyer's read of it. This has a
real deadline (the Children's Online Privacy Code) and I cannot write the
legal review.

### 5. Xcode and CocoaPods first (free), then the Apple Developer account — blocks M7, and M7 blocks contacts

The Capacitor shell has never been compiled, and on 2 Nov I checked why it
cannot be here: this Mac has only the Command Line Tools — no Xcode, no
CocoaPods, no JDK. A **simulator build needs no paid account**, so the free
tools alone would let me generate the iOS project, build it and run it in a
simulator in one session:

1. Install Xcode from the Mac App Store (~7 GB), open it once, then
   `sudo xcode-select -s /Applications/Xcode.app`.
2. `brew install cocoapods`.
3. Tell me. I will run `npx cap add ios`, sync, build for the simulator and
   write up what works.

The Apple Developer Program (US$99/year — flagged rather than assumed, per
the spending rule) is needed only after that, for a real phone, APNs and
TestFlight. Both on-device contact matching (C-10) and reliable iPhone push
wait on the build, so this gates more than it looks like it does.
`native/README.md` has the review notes and deep-link steps ready.

---

## 29 Oct 2026 — Step 0: tidy up

### Tests no longer depend on a healthy `next dev`

**The problem, measured rather than assumed.** `next dev` does not fail
cleanly. It compiles a route on first request, and when something wedges it
the port stays **open** while the server stops answering — so `fetch`
connects and waits. A suite does not fail, it *stalls*, and a run left going
overnight is still sitting on the first screen in the morning with nothing
written down. A dead port is a good failure; a listening port that never
replies is the bad one, and it is the one `next dev` actually produces.

- **`scripts/_base-url.mjs`** resolves the target once: `BASE_URL` (or the
  older `SITE`) wins outright and is never probed — a deploy preview is not
  ours to second-guess; otherwise :3000 if it answers a HEAD request inside
  **10 seconds**; otherwise :3100. Any status counts as alive, including 404
  and 500: we are asking whether a server is answering, not whether a page is
  right, and refusing to run against a 500 on `/` would hide the twelve URLs
  the suite actually wants behind one.
- It never throws. "Could not work out which port" is not a product failure,
  so when neither port answers it returns the test port anyway and lets the
  suite's own first request report it — with the URL in the message, which is
  what somebody reading the log needs.
- **`npm run serve:test`** builds and serves on :3100. A build either
  succeeds or fails; it does not half-compile a route at request time, so
  :3100 cannot wedge the way :3000 does.
- It builds into **`.next-test`** (`DIST_DIR` in `next.config.ts`), not
  `.next`. They would otherwise share a directory, and building into a wedged
  dev server's own state mid-request turns a stalled test run into a broken
  checkout as well. Now the fallback never has to ask whether dev is healthy
  first. `.next-test/` is gitignored.
- Seven suites rewired: `shots`, `test-screens`, `test-join-flow`,
  `test-join-codes`, `test-contacts`, `test-public-registration`,
  `test-share-cards`.

Verified: with a dev server up, resolution costs 0.17s and picks :3000; an
explicit `BASE_URL` short-circuits the probe and has its trailing slash
stripped, so `${BASE}/calendar` cannot become `//calendar`.

### Spec corrected against the code

`docs/SQUADROOM_SPEC.md` was audited on 23 Oct against migrations 0001–0075
and 69 commits. It is now 0001–**0130** and **137** commits, and five
statuses were wrong:

| Was | Is |
|---|---|
| S-01 "WRITTEN, NOT APPLIED — the Supabase connection is down" | **DONE.** `db:migrate --dry` reports all 130 applied, 0076 among them |
| Risk 1 "the repo has no git remote, CONFIRMED" | Resolved — private `origin`, 137 commits pushed |
| Risk 4 "Supabase and Netlify MCP are down, migrations cannot be applied" | Resolved — `npm run db:migrate` goes through the management API, restricted to squadroom-dev by `scripts/_project.mjs` |
| R-05 "Kit sizes still to do" | Contradicted the same row's own text, which said done in 0123/0124. Removed |
| S-06 "Player accounts (13+) — MISSING" | **Superseded, will not be built.** Nobody under 18 gets an account; enforced by 0078's two triggers and `test-adults-only.mjs` |
| `test-rls.sql` "23 assertions" | 43 |

Also recorded: an **ID collision**. The 29 Oct brief calls on-device contact
matching "C-09", but C-09 is already *one search for the whole club* (0130,
built). Contacts is filed as **C-10** so every ID points at one thing.

### What this did not touch

No feature code, no migrations, no schema. `.next-test` is a new build
directory and `next.config.ts` gained one line reading an env var that
defaults to the old behaviour.
