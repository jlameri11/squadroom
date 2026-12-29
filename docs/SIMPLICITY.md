# Simplicity — every feature, its switch, who sees it, the taps

Kept because Joey asked for it (10 Nov 2026) and because "simplicity beats
features every time" (Big Club Mode). Since 1 Dec 2026 every feature outside the core is
OFF until a club adds it (More → Add features), the demo clubs included; the
suites lend themselves the features they test (`scripts/_extras.mjs`).

## The simplicity rebuild (Joey, 30 Nov 2026) — the lean app

Joey tried the app on his phone: setting up a tournament took too long, the
screens were hard to navigate, and the whole app was too busy, even for
parents. **The core is Registrations, Teams, Upcoming fixtures and Chat;
everything else gets out of the way.** Built on the usability pass of 29 Nov.

**It is the app, for everyone, since 1 Dec 2026** (Joey: "Lean app ON for
everyone now… Keep ?simple=off as a per-phone escape hatch for a while").
A phone that opens any page with `?simple=off` gets the five tabs and the long
Home back until it opens one with `?simple=on` (`lib/simple.ts`). The hatch
changes the layout only: what a club has is one list — a feature outside the
core is there once added — on the screen and in the database's own gates
(0321). Screenshots, before and after side by side: `.shots/simple/pair-*.png`.

### What the lean app is

- **Tabs, four at most** (`components/app-shell.tsx`, `lib/lean.ts`): owner or
  admin Home · Fixtures · Teams · Chat; coach or manager Home · Fixtures ·
  My team · Chat; parent Home · Fixtures · Chat; league organiser Home ·
  Fixtures · Teams · Chat. **More** is in the top corner of every screen
  without a back arrow. The twelve hats of the full app are each one of these
  four people (`leanRoleOf`).
- **Home, three blocks at most, about one screen** (`app/simple/home/`, one
  request, `simple_home`, 0310): owner — Registrations (approve in place),
  Teams (+ Add team), Next fixtures; coach — the next game or training with
  who is coming, Take attendance, Post to team; parent — each child's next
  game or training with Going / Out, then To do only if something is owed or
  needs signing; organiser — This weekend, Results to enter, Teams entered.
  No "Needs you" list, no checklist, no editor, one banner at most. Measured
  at 375×812: owner 760px, coach 461px, parent 622px, organiser 769–839px.
- **More** (`app/more/`): one list of names with no line under them — YOU,
  CLUB (or LEAGUE), SAFETY, FEATURES. It is also what the old Admin and
  Settings addresses show in the lean app.
- **Safeguarding is never a switch**: Report a concern for everyone, Working
  With Children Checks and Welfare reports for the people who run the club,
  all under More → SAFETY.
- **Add features** (More → Add features; 0307, `academy_extras`, `set_extra`,
  `extras_on`): every feature outside the core is **off until added, one tap
  each**. NRIFA and the SPL have added nothing, so they see what a new club
  sees. The list (`EXTRAS` in `lib/features.ts`) — a club is offered: kit
  list, sponsors, rosters, programs, club health, activity log, discipline,
  past seasons, head to head, grounds and pitches, import a file, game day,
  game photos, game video, Player of the Match, player notes, polls, send
  later, scan a draw, Active Kids vouchers, card fee, Find a club, role
  requests, coaching certificates. A league is offered: sponsors, activity
  log, discipline, referees, referee payments, past seasons, head to head,
  grounds, import a file, polls, send later, captains enter a team, clubs
  move a game, ladder breakdown, respect marks. Some of the full app's
  switches ride with a lean one (Rosters brings helpers and duty rotation;
  Discipline brings bans and blue cards; Grounds brings training slots).
  **For now the lean list only hides things on screen** — the database's own
  `feature_on` still reads the old list, because the live app shares the
  database. That flips, in one migration, the day the lean app becomes the app.
- **Fixtures**: what is coming up — no second tab, no club-wide results strip,
  one row of chips, the next twelve with "Show more". **Chat**: the chats in
  use; empty rooms folded under "N more". **The squad page** (a coach's My
  team): bring them in, the players, the rest one line that opens.

Page heights at 375px, before → after (the same person, the same day):

| Screen | Before | After |
|---|---|---|
| Owner's Home | 1,525px | 760px |
| Owner's Fixtures | 5,979px | 1,146px |
| Coach's Home | 979px | 461px |
| Coach's Fixtures | 10,550px | 1,223px (their own squads first) |
| Coach's squad page | 6,336px | 2,607px |
| Organiser's Fixtures | 5,414px | 1,538px (the next match days, then Show more) |
| Parent's Home | 935px | 622px |
| Parent's Fixtures | 2,541px | 1,665px (the next twelve, then Show more) |
| Organiser's Home | 1,238px | 769–839px |

### Tournament in four steps (replaces the old tournament setup in the lean app; a league season keeps its own)

`/competitions/new` in the lean app (`app/competitions/new/wizard/`, one
database function, `tournament_wizard`, 0313–0314, 0330). One question a
screen, Back / Next, a progress bar, the draft saved on the phone as it is
typed.

**The order (Joey, 1 Dec 2026): Dates → Teams → Venue → Preview → Publish →
Share links. "No link goes out before the draw exists."**

1. **Dates** — tap the day or days, start and finish, the name pre-filled.
2. **Teams** — tap the age groups (U6–U16, Girls, Open); type or paste the
   names; groups are made automatically (five or fewer one group, then groups
   of about four, within one of each other) and a team moves by drag or by
   tap; Groups then finals (default), Everyone plays everyone, Knockout; game
   length by age (U6–U7 15 min, U8–U9 20, U10–U12 and Girls 25, U13+ and
   Open 30), − / + to change.
3. **Venue** — a saved ground or a typed address, and the number of fields.
4. **Preview** — the draw built by itself (the existing generator and
   finals), shown by field and by team, with one sentence and three one-tap
   fixes if it does not fit, and **one Publish button**.

Then **Publish**, and only then the **Share links**: a link per division and,
per team, Joey's sentence ready to send ("Rovers is in the U10s, Group A at
NRIFA Gala Day, 14 Dec. Tap to see your games and add your team: …") with
Copy, Share and a QR code — where Publish lands, and "Share links" on the
tournament afterwards. Referees, fees, rules and seeding are offered after
publishing, never before.

**Nothing is public before Publish** (0330). A draft has no public address
and is not published: the database first hears of it at Preview, the address
is made by Publish in the statement that keeps the draw, and until then
`/c/{slug}` says "Nothing here", the public functions answer nothing, the
wizard shows no link and the links page says they come once the draw is
published.

**The youngest play first** (0330). The divisions are put in age order by
the database — U6 before U7 … before U18, then names with no age in the order
entered, then Open and the seniors — and drawn in that order; the draw is no
longer rearranged to finish sooner. The organiser can ask for that instead
with one tap on the preview: **Youngest first / Earliest finish**. Game
lengths are as they were, and editable.

**Drafts are tidied nightly** (0331–0332). A draft the wizard made, never
published, with no game, untouched for 14 days (`wizard_touched_at`, set on
every save, preview and publish) is removed with its teams by
`app_private.sweep_wizard_drafts`, on pg_cron at 17:40 UTC (4:40 am in
Sydney in summer). `select * from app_private.wizard_drafts_to_sweep()` is
the dry run: the same list the job removes.

**The proof case — U8 / U10 / U12 with 6, 8 and 10 teams on 4 fields, at
375px:** 15 things for a person to do (a tap to the month, a date, three
chips, three pastes, three Nexts, an address, two taps for the extra fields,
Publish — one Next fewer than before; the count moves by one with how many
months ahead the day is) giving 39 games, no team or field in two places at
once, two semi-finals and a final per division. **With the youngest first the
day runs 9:00 am to 3:25 pm — 25 minutes past a 3:00 finish**, and the
preview says so before Publish (U8s 9:00–10:00 and their final at 11:00;
U10s' final 12:30; U12s' final 3:00). Game lengths were not changed to hide
it. "Earliest finish" brings the same 39 games back to 9:00 am – 2:20 pm (the
U8s then play from noon); a fifth field ends youngest-first at 2:25 pm. The
script does it in 15–22 seconds; **a person's time is an estimate, not a
measurement: one to two minutes with the names ready to paste.** The old
Setup tab needs roughly 110–125 actions over five screens for the same result
(counted by reading it, not by doing it).
`scripts/test-tournament-wizard.mjs`, 109 checks; test-rls 290–292, 340–345.

**From the link** (`app/c/[slug]/team-link.tsx`, 0317–0318):

- **A parent, no account**: opens the link, taps **Follow** — the team's next
  game, games, results and its group's ladder, and Add to calendar (a public
  calendar file: club names, field and times only). Kept on the phone only;
  nothing about the reader is stored. "Get notifications" is a sign-in and,
  for now, no more than that.
- **A coach**: **This is my team** → sign in or sign up → the claim **waits
  for the organiser**, who approves with one tap → the coach lands on the team
  with **Add players** and **Invite parents**. A public link never hands a
  team to whoever taps first.
- **On the day**: one tap a goal, **Full time** to finish; it works with no
  signal and sends when the signal is back; ladders and finals fill in by
  themselves (they always did — `fixtures_resolve_finals`). A running score is
  kept beside the fixture (`fixture_tallies`), never on it.

`scripts/test-tournament-link.mjs`, 87 checks (the first eight: no link
resolves before Publish, and the same link opens on the team after it).

### Each role's top ten jobs: taps before and after

Counted from Home with the app open, up to and including the tap that does
the job; typing is not counted. **How each number was got is said**: *driven*
means a suite does it in a browser (`test-role-nav` for the old app,
`test-simple-home`, `test-simple-shell`, `test-tournament-wizard`,
`test-tournament-link` for the lean one); *read* means counted from the
screens' code and not driven. Target: three or fewer.

**Owner or admin**

| # | Job | Before | After |
|---|---|---|---|
| 1 | Approve a family asking to join | 2 (driven) | **1** — Approve on Home's row (driven) |
| 2 | Open a program registration to decide it | 2–3 (read) | **1** to the item, 2 to decide (driven to the item) |
| 3 | Add a team | 3 — Admin, Teams and players, + Add team (read) | **1** — + Add team on Home (driven) |
| 4 | See the next fixtures | 1 — Fixtures tab | **0** — on Home |
| 5 | Open a squad | 3 — Admin, Teams and players, the squad (read) | **1** — its chip on Home (driven) |
| 6 | Bring a squad's families in (join link) | 4 (read) | **2** — the squad, Create join link (read) |
| 7 | Message the whole club | 2 (driven) | 2 — More, Message the club (read) |
| 8 | Chase payments | 2 (driven) | 2 — More, Collect payments (read) |
| 9 | Set up a tournament | 3 to start, then about 110–125 actions (read) | **2** to start (More, New tournament), then 15 (driven) |
| 10 | Turn a feature on | 4 — Admin, Club set-up, Club settings, Features (read) | **3** — More, Add features, Add (driven) |

**Coach or manager**

| # | Job | Before | After |
|---|---|---|---|
| 1 | See who is coming to the next game or training | 1, then scroll (driven) | **0** — the counts are on Home; 1 for the names (driven) |
| 2 | Take attendance | 2 (driven) | 2 (driven) |
| 3 | Post to the team | 2 (driven) | 2 (driven) |
| 4 | Open my squad | 3 — Admin, Teams and players, the squad (read) | **1** — My team tab (driven) |
| 5 | Bring families in (join link) | 4 (read) | **2** — My team, Create join link (read) |
| 6 | Add players | 4 (read) | **2** — My team, + (read) |
| 7 | Open a player | 4, after a long scroll (read) | **2** — My team, Open (read) |
| 8 | See the fixtures | 1 | 1 |
| 9 | Open the team chat | 2 | 2 — Chat, the chat |
| 10 | Report a concern | 4 — Settings, Help, Report a concern (read) | **2** — More, Report a concern (driven to the row) |

**Parent**

| # | Job | Before | After |
|---|---|---|---|
| 1 | Say Going | 1 on Home's card, 2 through Needs you (driven) | **1** (driven) |
| 2 | Say Out | 2 — Out, the reason | 2 |
| 3 | Pay a fee | 2 (driven) | 2 — the To do row, Pay (driven to the row) |
| 4 | Sign a form | 2–3 (read) | 2 — the To do row, sign (read) |
| 5 | Open the team chat | 2 (driven) | 2 — Chat, the chat |
| 6 | See all fixtures | 1 | 1 |
| 7 | Say Going to all training | 2 — Fixtures, Going to all | 2 |
| 8 | Change my child's details | 3 — Settings, My family, the child (read) | 3 — More, My family, the child (read) |
| 9 | Find another parent's number | 2 — Team tab, the person | 3 — More, People, the person (read) — **one more than before**: the Team tab is gone for parents, at Joey's word |
| 10 | Report a concern | 4 (read) | **2** — More, Report a concern (driven to the row) |

**League organiser**

| # | Job | Before | After |
|---|---|---|---|
| 1 | See this weekend's games | 1 | **0** — on Home |
| 2 | Enter a result | 2 and two typed numbers (read) | **1** to the score, then Save (driven); in a tournament one tap a goal and Full time (driven) |
| 3 | Enter a team | 2 — Admin, + Enter a team (read) | **1** — + Enter a team on Home (driven) |
| 4 | See the teams entered | 2 (read) | **0** on Home by division; 1 for the names — Teams tab (driven) |
| 5 | Set up a tournament | 2 to start, then about 110–125 actions (read) | **2** to start, then 15 (driven) |
| 6 | Share a division's link | not there as such (the match centre's address, copied by hand) | 2 from the tournament — Share links, Copy (driven) |
| 7 | Approve a coach claiming a team | by typed invite only | **1** — Approve on the tournament (driven) |
| 8 | Change the draw or call off a day | 2 (driven) | 2 — Fixtures, Change the draw (read) |
| 9 | Tell every club (Notices) | 2 (read) | 2 — More, Notices (read) |
| 10 | Appoint a referee | 2 (driven) | 3 — More, Referees, the game, **once Referees is added** (More → Add features); off by default at Joey's word |

**Not at three or fewer, or worse than before — said plainly:** a parent
finding another parent's number is 3 (was 2); appointing a referee is 3 and
needs the feature added first; calling off a day is still 3 for a club
(Fixtures, Add or call off, Call off a day). Everything else is three or
fewer.

### What Joey decided (1 Dec 2026) on the lean app's open questions

1. **Turn it on for everyone?** Decided 1 Dec 2026: yes. Lean is the default
   on every phone, `?simple=off` is a per-phone hatch "for a while", the
   database's gates follow the one list (0321), and the suites run against
   the lean app.
2. **A claimed team's organiser sees the claimer's name and email.** Decided
   1 Dec 2026: keep both visible.
3. **DECIDED 1 Dec 2026, built (0324): a club founded by claiming one team
   is not asked for the two-step code** while it has one active team and one
   owner/admin; a second team or a second owner/admin and it is asked like
   any club, once, at the next open. The origin is `academies.founded_by_claim`
   (set only by the claim); the rule is `app_private.two_step_applies`, which
   the lock and the wall both ask. Every other new club is unchanged.
   **2 Dec 2026 (0333): once asked, it stays asked** even if the club shrinks
   back to one team and one admin (`academies.two_step_asked_at`), and
   Settings → Club reads "Not required yet" for a club still exempt.
4. **Decided 1 Dec 2026 — followers get phone pushes with no account: game
   time or field changes, called off, results. Account sign-in stays
   optional.** Built (0327–0328): "Get notifications" on a followed team asks
   the browser for permission and keeps that browser's push address against
   the TEAM (`team_followers` — no person, no name; read by nobody) through
   two functions a stranger may call (`follow_team_push`,
   `unfollow_team_push`), only for a published competition with team links
   on, only an https address at a real push service, 500 browsers a team, 20
   teams a browser. A change to a followed team's game queues one short line
   per browser (`follower_pushes`; team names only, never the game's notes; a
   day called off is one line, not one a game); the existing sender drains it
   (`lib/push/followers.ts`, same wake-up, same web push) and removes a
   browser the push service says is gone. A phone that is also a signed-in
   member's is told once. "Stop notifications", or un-following, removes it;
   so does the competition ending or being deleted. An iPhone in Safari is
   told "Add to Home Screen first" (and that then opens on the team); the
   sign-in link stays, small. `scripts/test-follower-push.mjs`, test-rls
   330–335. Not yet seen on a real phone, and it reaches phones only after
   the next deploy (the sender is Netlify's).
5. **Decided 1 Dec 2026 — tournament order: Dates → Teams → Venue → Preview →
   Publish → Share links; no link goes out before the draw exists; a nightly
   tidy-up removes unpublished drafts untouched for 14 days.** Built
   (0330–0332): a draft has no public address until Publish, the links are
   shown only after it, and the sweep runs every night.
6. **Decided 1 Dec 2026 — youngest age groups play first by default; game
   lengths stay as they are, editable.** Built (0330): the draw is in age
   order, with "Earliest finish" one tap away on the preview. U12 games are
   still 25 minutes by default. What it costs: the proof case on four fields
   now ends at 3:25 pm, 25 minutes past 3:00 (it was 2:20 pm when the draw
   chose the order) — a fifth field, a 3:30 finish or "Earliest finish" each
   fix it, and the preview offers them.
7. **Program registrations are not approved in one tap on Home.** Left to
   Claude ("answer the 7th yourself with the simplest option", 1 Dec 2026):
   it stays as it is. A program registration needs a squad or a place chosen,
   so one tap could only guess; the row opens the registration, where
   approving is the next tap. Nothing new was built.

---

## The brief (Joey, 10 Nov 2026), verbatim

> FEATURE SWITCHES (Joey, 10 Nov) — keep building everything as briefed (Parts A, B, C, registration). We'll filter after testing.
>
> 1. Every feature that isn't core gets an on/off switch in Settings → Features (club or league level), with a one-line description. Built and tested, but easy to hide later.
>    CORE (no switch): chat + notices, fixtures + availability, team sheets + match sheets, registration + payments, roles, safeguarding, branding, offline scores, "Message the club".
>    SWITCHABLE: everything else — e.g. Player of the Match, sponsors, Fixture Flowing, player stats + development notes, referee self-appointment, referee pay tracker, training-ground slots, trial ratings, team duty rotation, Team Creator, blue cards, ladder breakdown, Find a club, card-fee pass-through, Active Kids vouchers, scheduled messages, digest.
> 2. When a switch is off, nothing about that feature appears anywhere (no empty tabs, buttons or settings rows).
> 3. For now, leave them all ON in the demo so we can test everything.
> 4. Keep docs/SIMPLICITY.md: every feature, its switch, which roles see it, taps for each role's top 3 jobs. After the Season 4 simulation and real testing, Joey decides which switches default OFF.
> Commit and push hourly.

## How the switches work (built 10 Nov 2026, 0242)

- `academy_features (academy_id, feature, enabled, changed_by, changed_at)`,
  one row per switched-off feature (absent = on, so a new feature is on
  everywhere until someone turns it off; the demo stays on). The keys are the
  table below's **Switch** column.
- `app_private.feature_on(p_academy, p_feature)` for the database (a function
  behind a switched-off feature refuses with a plain message); `useFeatures()`
  for the screens (a tab, button, card or settings row behind a switched-off
  feature is not rendered — not greyed, not empty).
- Settings → **Features**: owners, admins, President and Secretary (a league's
  staff for a league); each switch with its one line; the activity log
  records every flip.
- A feature built from now arrives with its switch and its row below.
- **Gated so far (10 Nov):** kit, sponsors, helpers, match_photos,
  match_video, development, digest, referee_pay, fixture_flowing,
  referee_self_appoint, scheduled_messages, scan. Still to gate among what
  exists: player_of_match (the pick lives on the game's stats), polls (the
  composer's poll form), respect_marks (the match sheet and the referee's
  report), kit's order list. The "to come" rows are gated as they are built.

## Core (no switch)

Chat and notices · fixtures and availability · team sheets and match sheets ·
registration and payments · roles · safeguarding · branding · offline scores ·
"Message the club".

## Switchable features

| Feature | Switch | Who sees it when on | Where |
|---|---|---|---|
| Registrations spreadsheet (0259) | `registrations_csv` | the club's staff and its Registrar | Admin → Registrations → "Download the spreadsheet" (`/api/export/registrations?academyId=…[&programId=…]`: one row per request, the child, guardian, program, status, PlayFootball ids, squad, consents, and a column per question headed by its label) |
| Bans (0257) | `bans` | the club's staff, President and Welfare officer; the league's staff, competition manager and discipline officer; the banned person sees their own | Admin → Welfare → Bans (ban a member, a player or a name; a reason, until a date or until lifted; lift with a note); the league's Discipline tab → Bans; the refusals themselves ("no answer while banned until 18 Nov — …") |
| Role requests (0256) | `role_requests` | every member asks; owners, admins, President, Secretary decide (coordinators inside their age groups; committee seats the owner or President only) | Settings → "Request a role" (a sheet: the role, the squads, a note; your requests with their state); Admin → Requests (Approve / Decline with a note, "waiting on WWCC"); Club HQ's "Needs a decision" counts them |
| Player of the Match | `player_of_match` | the squad's coach picks; the squad's families see | the game page, the team chat |
| Sponsors | `sponsors` | staff manage; everyone sees on the match centre and share cards | Admin → Sponsors, `/c/{slug}` |
| Fixture Flowing | `fixture_flowing` | the league; home clubs in the window | the competition's Run tab |
| Player stats and development notes | `development` | the squad's coaches and club staff write; a family reads what is shared | the player card |
| Referee self-appointment | `referee_self_appoint` | the league's referees | the referee's own screens |
| Referee pay tracker | `referee_pay` | the league's treasurer | the competition's Referees tab |
| Training-ground slots (0250) | `training_slots` | coaches and staff put a squad's weekly training on a pitch; everyone sees the slot | Add training (a pitch instead of a typed ground), the team page's Training line, the ground's week on Admin → Venues |
| Trial ratings and grading (0249) | `trial_ratings` | the coaches at a trial rate; owners, admins and coordinators place and publish | the trial program's screen (Grading: ratings, notes, a squad per player, Publish teams) |
| Team duty rotation (0252) | `duty_roster` | the squad's coach or manager rosters; families see their turn and ask for swaps | the team page (Duties), the game page (Duties), Admin → Rosters |
| Team Creator (0261) | `team_creator` | anyone on the public enter page may tick "I'm a captain"; the organiser accepts; adults join by the code | `/c/{slug}/enter` (the captain's tick: how many players, who pays); the organiser's Clubs tab (the request marked captain's team; after acceptance the code and the join link to copy); `/c/{slug}/team/{code}` (name, mobile, email, date of birth — adults only; the first with the request's mobile or email is the captain); the team's page in the organiser's organisation ("Your team's code"); split pays as one fee per player in the app, captain pays the organiser who marks it |
| Registration photo (0263) | club setting `photo_required` (Settings → Club; off = the photo is optional on the form) | families on the public form; the club's coaches, owner and Registrar until approval, then whoever may see the card | `/{slug}/register` step 2 (the rules, Add a photo, cropped on the phone); Admin → Registrations (the open request's photo); the card |
| Blue cards (sin bin) (0258) | `blue_cards` | a league that turns them on in its discipline rules (with the minutes off); the teams, the referee and the organiser record them | the match sheet's events (🟦 Blue with the minute shown and "back 33'"; refused without a minute, and anywhere the league does not use them); the Discipline tab's rules and report |
| Ladder breakdown (0260) | `ladder_breakdown` | anyone who sees the ladder: the competition's participants on its Ladder tab, anyone on the public match centre | tap a ladder row: a sheet with every game (score, result, the points the division gives, forfeits named), the league's adjustments with their reasons, and the sum the row shows; off, the rows are not tappable and both readers answer null |
| Find a club (0266) | `find_a_club` | the public; the club chooses to be listed and gives its suburb | `/clubs` (search by name or suburb; each card → Register and About the club); Settings → Club → Find a club (the suburb); a league's `/c/{slug}` lists its clubs |
| Card-fee pass-through (0270) | `card_fee_passthrough` | families, before paying; the club turns the setting on in Settings → Club (off by default there too) | the Payments row ("Card processing fee $2.39 … you pay $122.39"), the Pay now card, Checkout's own line, the receipt |
| Active & Creative Kids vouchers (0264) | `active_kids` | families on a child's fee (Payments) and on a pay-now registration's Pay now card, once the club says it is a provider in Settings → Club; the club's staff and its Treasurer redeem | Payments → "Use an Active & Creative Kids voucher" (the number, the child as on the voucher; $50 off); `/{slug}/register` after sending (the Pay now card); Admin → Payments → "Vouchers to redeem in Service NSW" with a Redeemed tick |
| Scheduled messages | `scheduled_messages` | anyone who may post | the composer's "Send later" |
| Digest | `digest` | everyone, in Settings | Settings → Notifications |
| Helpers wanted (G-07) | `helpers` | the squad's coach asks; families help | the game page; a ground's day with its own jobs seen from every game there, and Admin → Rosters (0252) |
| Game photos (M5) | `match_photos` | the squad's coach adds; the squad sees | the game page |
| Kit list | `kit` | staff | Admin → Kit list |
| Coaching accreditation (0253) | `accreditations` | owners and admins record; the person and the club are reminded | Admin → Checks (Coaching accreditation) |
| Game day (0251) | `game_day` | owners, admins, President, Secretary, coordinators | Admin → Game day (every game today by ground, with call-offs, live, results, squads short, nobody in charge, referees and sheets missing) |
| Club health (0247) | `club_health` | owners, admins, President, Secretary | Admin → Club health (families joined per squad, squads with nobody in front of them, checks running out, PlayFootball not done) |
| Game video (Matchdays) | `match_video` | the squad's coach adds; the squad sees | Fixtures → Matchdays |
| Respect marks (W-01) | `respect_marks` | managers and referees mark; the league's dashboard | the match page |
| Polls | `polls` | hosts post; members vote | the composer |
| Scan a draw (screenshots) | `scan` | coaches and families | Admin → Import, Settings |
| Leagues on your teams / Clubs and their heads (hiro 1, 0340–0341) | `competition_links` | a club: staff and coaches for every team, a parent for their child's team. A league: the people who run it | club: Teams, a squad's page and Fixtures ("Plays in": each league and tournament, one tap to that division's table; the imported table at `/teams/table/{team}`). League: the Teams tab (every club entered, Message its head, Message all). Off: nothing drawn, nothing asked, both functions answer with nothing |
| Live scores page (hiro 2, 0343) | `live_today` | set by whoever runs the organisation; read by anyone, no account | `/c/{slug}/live`: every game today by ground and field with its score and state, kept live; a Today entry on the public match centre while there are games today. Off: no entry, the page says "Nothing here", `public_live_today` answers null and the match centre makes no extra request |
| Trial offers (hiro 8, 0361–0363) | `offers` | coaches and the people who run the club's teams act on a trial; the owner and admins reword the emails; a family answers its own offer | a trial's screen: the Trialists list (tick many or a pencilled team → invite, confirm, unsuccessful, make offers; the offer board, reminder, next child); Settings → Club → Trial and offer emails; the offer page gains the link, the deposit and a reason. Off: none of it is drawn, `trialists` answers null, `trial_bulk` and the template functions refuse, and an offer is made and accepted as it always was |
| Code of conduct and deposits (hiro 9, 0364–0366) | `conduct_deposits` | the owner and admins write the Code of Conduct; the money role sets a deposit and records one by hand; every family signs and pays | Settings → Club → Code of Conduct; a program's screen (Fee and deposit, who signed); a signing box on the registration form, a program joined in the app, an offer and a join that adds a child; Settings → Family (what was signed); the deposit's split on the form, Payments, Home's To do, the receipt, the Treasurer's list and the finance export. Off: nothing is asked or drawn, the database's requirements are dormant, a fee is quoted and exported as before |
| Kit ordering (hiro 10, 0367–0368) | `kit_orders` | the owner, admins and the Registrar set the kit and read the orders (who has paid only for those who may see the money); every family chooses for its own children | More → Kit orders (the Kit screen gains Orders and Items beside Sizes); a kit picker on the registration form, a program joined in the app and an offer; "Includes kit" on a Payments row; the supplier's file. Off: none of it is drawn, the public page carries no kit, the catalogue and order functions answer null or refuse, nothing is required of a registration, and a fee is quoted as before (kit already chosen on a fee stays on its total) |
| Coach Pro itself (hiro "pro", 0450) | none: it is the add-on, per team | bought by the owner, an admin, or that team's coach or manager; never a parent | More → Coach Pro, shown only once the club has added a Coach Pro feature (a club that added nothing has the same More as before and asks the server nothing). In place of a locked feature: one line and "Add Coach Pro" |
| The match board and time on the field (hiro 25–26, 0453–0458) | `match_board` (Coach Pro) | the club adds it in Add features; it shows for the coaches and managers of teams with Coach Pro | A game's page gets one row under the hero, "Match board · Open" (`/calendar/{id}/board`): formation, subs, goals, cards and the clock, kept with no signal; the squad's page gets "Minutes this season". Off: no row, no line, no request, the database refuses; on without Coach Pro: one line and "Add Coach Pro" to those who may add it, nothing to a family. The free ticker on Match sheet is unchanged for everyone |
| The line-up planner (hiro 27, 0459–0461) | `lineup_planner` (Coach Pro) | the club adds it in Add features; it shows for teams with Coach Pro | with the switch off: no row on the game page, no request, and the database refuses; the free team sheet (Pick the side, Publish, "Not this week") is exactly as it was |
| The other eight Coach Pro features (hiro 28–35; to build) | `safety_gates`, `concussion_standdown`, `playbook`, `idp`, `fitness_testing`, `training_load`, `career_record`, `coach_dashboard` | the club adds each in Add features (marked "Coach Pro"); it then shows for teams with Coach Pro | listed in Add features and on More → Coach Pro now; nothing is gated on them until each item is built |
| Xero export (hiro 11, 0370) | `xero_export` | the money role only: owners, admins, the President, the Secretary, the Treasurer (a league's the same) | More → Xero export: the days, the range's totals, where each kind of money goes (account code, tax type, tracking), three files in Xero's import templates with a preview, and the casual-staff pay record. Off: no row in More, the address draws nothing, every function answers null or refuses, the file route refuses |
| Compliance dashboard (hiro 12, 0373) | `compliance` | owners, admins, the President, the Secretary and the Welfare officer | More → Compliance: the counts by state (each a filter), a team filter, every person with roles and teams, Remind and "Remind all missing", the association's export; Coaching certificates as a second tab where the club has them. Off: no row in More, the address draws nothing, the functions answer null or refuse. Working With Children Checks (More → Safety) is never behind a switch and is exactly as it was either way |
| Rollover wizard (hiro 13, 0376) | `rollover_wizard` | the club's owners and admins | More → New season wizard: the two seasons, the exceptions first, next season's squads with who is in each, a Change sheet per child, ONE confirm, and Undo on the last rollover. Off: no row in More, the address draws nothing, the three functions answer null or refuse; the New season screen (`/admin/season`) is what a club has, as before |
| Squad-wide view (hiro 15, 0382) | `squad_view` | owners, admins, the President, the Secretary and coordinators (names of suspended or stood-down children: owners and admins only) | More → All squads: a card a squad with its next game, roster and gaps, attendance this month and who cannot play; a filter by age group; one tap into a squad. Off: no row in More, the address draws nothing, `squad_view` answers null |
| Season analysis (hiro 16, 0385) | `season_analysis` | owners, admins, the President and the Secretary | More → Season analysis: the club's totals, a card a squad (taking part, attendance, results, ladder and finals outlook with its working), how the outlook is worked out, the season in words by rule, and — only where the server has a key — "Rewrite with AI". Off: no row in More, the address draws nothing, `season_analysis` answers null and `season_ai_take` refuses |
| Club website (hiro 36, 0486–0487) | `club_site` | anyone reads the site; owners, admins, the President and the Secretary write it; every member reads Club news in the app | `/{slug}` becomes the club's website (Home, Teams, Fixtures, Ladders, News, Sponsors, About, Register) and the sections under it exist; More → Club website (About, News, your own domain); More → Club news. Off: `/{slug}` is the front door word for word as before, the sections are "not found", every public read answers null, a verified domain routes to nobody, and neither row is in More |
| Player profiles (hiro 7, 0358) | `player_profile` | the player's family and the club's coaches; the development status is the coaches' alone | the player's card gains Profile: position, the armband, attendance, an informational injured flag, the seasons |
| Nudge clubs on notices (hiro 5, 0352) | `notice_nudge` | the league that posted the notice | under a competition's notice: how many entered clubs have opened it, which have not, and one tap to nudge their heads |
| The other eight Coach Pro features (hiro 28–35; built 22–29 Dec, 0462–0484) | `safety_gates`, `concussion_standdown`, `playbook`, `idp`, `fitness_testing`, `training_load`, `career_record`, `coach_dashboard` | the club adds each in Add features (marked "Coach Pro"); it then shows for teams with Coach Pro — the squad's coach, and the child's own family where the feature has a family side | a game's page (Safety check, Game plan, Effort), a squad's page (Standing down, Coach dashboard, Playbook, Fitness testing, Training load), the child's card (stand-down, development plan, fitness, load, career record), one quiet card on a parent's Home (effort). Off: nothing drawn, nothing asked, every function refuses; on without Coach Pro: one line and "Add Coach Pro" for staff, nothing for a family |
| Leaderboards (hiro 21, 0400) | `leaderboards` | the club's staff and each squad's coach; a squad's own families only where the club chooses (Leaderboards → Who sees a leaderboard); none for age groups under 10 unless the club changes it | a squad's page (Golden boot, Assists, Minutes; "live" while a game is on), `/admin/leaderboards` by age group with the two settings, a line on a parent's Home to `/teams/leaderboard/{team}`. Off: nothing drawn, nothing asked, the functions refuse |
| Player accounts (13+) (the master brief, Agent 5; 0570–0571) | `player_accounts` | the club adds it; a parent then gives their own 13–17 child a login and approves it; the parent or the club ends it | A parent's card for a child of 13 to 17 gains "Give … their own login"; the teenager gets their own Home (Coming up with Going / Out, effort after training, their season), the team chat and a trimmed More; the club gets More → Player logins. Off: no card section, no request, and the database refuses the invitation, the approval, the membership and the squad place; taking it off ends every login |
| Player highlights (the master brief, Agent 5; 0580) | `match_video` (existing) | made by a parent for their child, a player of 13+ for themselves, or the squad's coach; seen by the player, their parents and the team's staff, and by the team only when a coach shares it | More → Highlights (make one from the game's video or a clip of up to 60 seconds; the coach's feedback); a coach's Home gets one row, "Highlights to review", only while a clip is waiting. Off: no row, no request, the database and the bucket refuse |
| Three ways in, and hosting an event (the master brief, Agent 5; 0560–0563) | none: core | everyone | Not switches. Somebody in no club lands on three choices (`/join/start`); a parent's Home gains one quiet line, "Add a club or team". Hosting an event lives under Fixtures → "Add or call off" and in More; a club that has hosted none sees no Events block anywhere (the readers answer an empty list and the components draw nothing) |
| Chat rooms by audience (hiro 17, 0600) | `chat_groups` | the squad's coach opens and closes a room; the squad's parents, players and coaches are in the ones meant for them | A squad's page gains "Chat rooms": Parents only, Players only, Coaches only, each opened by a tap and then in Chat like any room. The players' room says what it needs (two coaches with a current Working With Children Check) until the squad has them. Off: only the team chat, as before |
| Attendance reasons (hiro 18, 0601) | `attendance_reasons` | the squad's coach writes; the child's own family reads marks and reasons, never a tag | Under the register, one quiet button, "Reasons and tags": why each absence, and the staff's tags. The player's card gains "Attendance" (the share, the reasons, each session). Off: the register and the card are exactly as before |
| Club alerts (hiro 19, 0602) | `branded_alerts` | the club's staff (any squad, or a ground on a day); a coach (their own squad) | More → Club alerts: what it is, who it affects, what to say, with "Goes to N people" before it sends; a squad's page gains "Send this squad an alert". While it is on, change, call-off and reminder notifications start with the club's name. Off: no screen, and notifications read as before |
| Squad vote (hiro 20, 0603) | `potm_voting` | the squad's coach opens and closes; the squad's parents and players with their own login vote | A game's Match sheet gains one card, "Squad vote": the squad to choose from for a voter, the count for the coach only. The player's card gains "Player of the Match". Off: the coach's pick and the old family-vote tick box, as before |
| Video moments (hiro 22, 0604) | `video_clips` (with `match_video`) | the squad's coach marks; the squad's people watch; a clip is made by whoever may make a highlight for that player | Under a game's video: "Moments" — the day's goals and cards on the video's clock once the coach says where kick-off is, the coach's own marks, and "Clip", which opens the highlight maker at that moment. Off: the video alone, as before |
| Match kit (hiro 23, 0605) | `match_kit` | the squad's coach or manager sets it; the squad's families read it | A game's Preview gains "Kit" (which kit, the keeper's, a note), its Match sheet a line, and the reminder the words "Kit: …". Off: nothing about kit on a game |
| Official duties (hiro 24, 0606) | `official_duties` | team management (the squad's coach, the club's staff); the person rostered sees their own duty | A game's Preview gains "Officials" for team management: the concussion spotter, rostered from the squad's adults, and the referee. The spotter gets a line on Home and "Your duty" on the game, with "I can't do it". A family sees none of it. Off: nothing |

(The table grows with every feature built; "to build" rows are the brief's.)

**The Club desk (20 Dec 2026) is a layout, not a feature.** At 1024px and wider the people who run a club or a league see the same screens beside a rail, with "This week" as a board (`app/desk/`, `components/desk/`, `lib/desk/`); it adds no switch, hides nothing a phone has, and under 1024px — or for a coach or a parent at any width — nothing changes. A feature's rail item, + New row and "Do anything" answer appear only when its switch is on. `scripts/test-desk.mjs`.

## Taps for each role's top three jobs (CLAUDE.md "Product direction"; proven by `scripts/test-role-nav.mjs`)

| Role | Job | Taps from Home |
|---|---|---|
| Parent | RSVP · team chat · pay | 1 (a row in Needs you) + 1 on the page |
| Coach | post · availability/squad · attendance | 1 (a tile) + 1 on the page |
| Owner / club admin | approve registrations · chase payments · message everyone | 1 (a tile) + 1 on the page |
| League organiser | change the draw / call off a day · appoint referees · resolve results | 1 (a tile) + 1 on the page |
| President (0237) | needs a decision · this weekend · money | 1 (a tile) + 1 on the page |
| Treasurer (0237) | who owes · collected · refunds | 1 (a tile) + 1 on the page |
| Registrar (0237) | registrations · PlayFootball not done · offers | 1 (a tile) + 1 on the page |
| Coordinator (0237) | my teams · this weekend · the coaches' room | 1 (a tile) + 1 on the page |
| Team manager (0237) | availability · team sheet · team chat | 1 (a tile) + 1 on the page |
| Welfare officer (0237) | reports · concerns · checks | 1 (a tile) + 1 on the page |
| Volunteer coordinator (0237) | this weekend's gaps · rosters · ask for help | 1 (a tile) + 1 on the page |
| Adult player (0238) | answer · team chat · pay | 1 (a row in Needs you) + 1 on the page |
