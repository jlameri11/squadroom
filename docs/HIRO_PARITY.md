# hiro and Squadroom, feature by feature

For Joey. Started 20 Dec 2026. hiro (hirosport.com.au) is a club platform a
step ahead on coaching and club admin. It runs one club. Squadroom runs the
whole game: club, league and tournament connected, any parent follows any
team with no account, a club sets itself up in minutes, parents never pay,
and a parent has three tabs.

Everything below is off until a club adds it (More → Add features). Coach
Pro features also need Coach Pro on the team. Devices (a watch app, Android
Auto) are left out on purpose.

**Status** is one of: **behind** (hiro has it, we do not yet), **level** (we
match it), **ahead** (we do more). Updated as each item lands, in the order
Joey set on 20 Dec: items 1–2, then Coach Pro match day (25–29), then 8–11,
then the club website (36), then team management (17–24), then the rest.

Count on 20 Dec, before any of the work: 0 ahead, 4 level, 33 behind.
Now: 3 ahead, 9 level, 25 behind.

| # | hiro's feature | Status | Squadroom today | Where | Switch | Suite |
|---|---|---|---|---|---|---|
| 1 | Club connected to its competitions | ahead (hiro runs one club) | Each team shows every league and tournament it plays in, one tap to that division's table (the imported table where the league is run elsewhere), on Teams, a squad's page and Fixtures; parents get their child's team. An organiser's Teams lists every club entered with Message (its head, one tap) and Message all (the Clubs room). One club never sees another's people | Club: Teams, a squad's page, Fixtures (`app/teams/plays-in.tsx`). League: Teams (`app/teams/clubs-entered.tsx`). 0340–0341 | `competition_links` | `test-hiro-01-competition-links` |
| 2 | League-wide live scores, public | ahead (every ground, no account) | A public page per league or tournament: every game today by ground, then field, in kick-off order, each with both clubs, the score and a state (not started, LIVE with the minute or half, half time, full time, called off). Scores arrive by themselves within about 12 seconds of being entered, from the tournament's one-tap score, the league's match sheet or a club's ticker on a league game. A Today entry on the match centre; a follower's header shows the same score. Teams and scores only, never a player | `/c/{slug}/live` and the Today entry on `/c/{slug}` (`app/c/[slug]/live-today.tsx`). 0343 `public_live_today` | `live_today` | `test-hiro-02-live-today` |
| 3 | Self-serve start | level (to be timed) | Sign-up → create club → checklist; not yet timed under 10 minutes | | none | |
| 4 | Works alongside Dribl | level (to be tidied) | File import with checked mapping and undo; 'we run it elsewhere' for leagues. Not yet one screen | | `imports` | |
| 5 | Notices with Seen by and nudge | behind (league nudge) | Club → families done with re-ping; league → clubs has Seen by, no nudge | | `notice_nudge` | |
| 6 | Unified member record | behind | Each path sets up guardians, team and chat; import does not; availability on none | | none | |
| 7 | Member profile | behind | Card with number, stats, concussion flag; no position, captain, status, injured flag, seasons | | `player_profile` | |
| 8 | Trials → offers | level | A trial with a short form on the club's public page (current club and team, preferred position, the Code of Conduct); trialists land on the trial's list. Tick many, or a whole pencilled team, then one action with one confirm: invite to a session, confirm, tell them kindly it is a no, or make offers (three taps for a group). Each sends a message in the app that never names a child and the club's own email — six templates the club can reword, preview with its crest and colour, and reset. The family opens the offer from a link made for their account alone, signs the Code of Conduct, and pays the deposit that holds the place; the membership (registration, team, team chat, balance owing) is made when the deposit is paid or recorded, or at once where there is none. Decline with an optional reason, offer the place to the next child in one tap, expiry on the club's day, a one-tap reminder, and a board of offered, accepted, deposit paid, declined, expired. PlayFootball first still holds | A trial's screen under More → Programs (`app/admin/programs/[programId]/trialists.tsx`); Settings → Club → Trial and offer emails; `/offer/{id}`. 0361–0363 | `offers` | `test-hiro-08-offers` |
| 9 | Code of conduct and deposits | level | The club writes its Code of Conduct in the app (one for everyone, or separate ones for parents, players and coaches), in versions; a signature keeps the version it signed. Signed with a typed name on every way of registering, and the database refuses the registration without it: the public form, PlayFootball's Step 2, a program joined in the app, an accepted offer, a join by link that adds a child. The club sees who has and has not signed; a family reads what it signed. A program's fee can carry a deposit (an amount or a percentage): one total with its split, the deposit paid first through the fee's own checkout on the club's own Stripe account, the balance an ordinary amount owing with its due date, reminders and instalments; told apart on Home, the payments list, the Treasurer's list, the receipt, refunds and the finance export; recorded by hand where a club has no card payments; "non-refundable" in the club's words before paying | Settings → Club → Code of Conduct; a program's screen (Fee and deposit, who signed); the registration form; Settings → Family; Payments. 0364–0366 | `conduct_deposits` | `test-hiro-09-conduct-deposits` |
| 10 | Kit ordering | behind | Sizes and a kit list; no ordering, payment or supplier file | | `kit_orders` | |
| 11 | Xero export | behind | Finance CSV; not Xero's format; no casual-staff pay | | `xero_export` | |
| 12 | Compliance dashboard | level (to be gathered) | WWCC and certificates tracked with reminders; no one dashboard | | `compliance` | |
| 13 | Season rollover wizard | level (to be tidied) | Rollover with preview and moves; not yet one screen | | `rollover_wizard` | |
| 14 | Club-wide rosters | level | Helpers, duties and the Rosters screen | | `rosters` | |
| 15 | Squad-wide view | behind | Game day and Club health; not fixtures, rosters, attendance and suspensions together | | `squad_view` | |
| 16 | Season analysis | behind | Pieces only; no committee screen or summary | | `season_analysis` | |
| 17 | Team chat by audience | behind | Team, coaches and staff rooms; no players-only or parents-only | | `chat_groups` | |
| 18 | Attendance with reasons and tags | behind | Attendance with a note; no reasons, tags or history | | `attendance_reasons` | |
| 19 | Club-branded notifications | behind | Change and call-off pushes to the team; not branded | | `branded_alerts` | |
| 20 | Player of the Match voting | behind | Coach picks or adults vote; players do not vote; not on the profile | | `potm_voting` | |
| 21 | Season leaderboards | behind | Team stats and league scorers; no club boards | | `leaderboards` | |
| 22 | Match video and clips | behind | Video link or upload per game; clip links | | `match_video`, `video_clips` | |
| 23 | Match kit per fixture | behind | Not built | | `match_kit` | |
| 24 | Official duties | behind | Referee appointments on the league sheet; no spotter | | `official_duties` | |
| 25 | Live match board | ahead (the board's score reaches the league's public page and followers with no account) | A full-screen board for the squad's coach or manager: the pitch with the shape (the common ones for 5, 7, 9 and 11 a side, or free placement), who is on with their minutes and the longest on marked, the bench longest off first; players move by dragging or by two taps; one bar under the thumb — Goal us (who? assist? in three taps), Goal them (one tap), Card (either side), Sub, Undo; a clock worked out from the rows (halves or quarters, added time, extra time, penalties, a stopped clock) that reads the same after a reload or on another phone; with no signal every action is kept on the phone, shown at once and sent once, in order. Every action is one row of the game's one stream, so the squad's live score, the chat, the league's public live page, a follower's header and the result agree. At full time: "Save the result" in one tap (result, goals and assists on the game), a timeline card to share with no names, and a link for the squad | Game page → Match board (`app/calendar/[eventId]/board`). 0453–0455, 0458: `match_board`, `board_setup`, `board_event`, `board_undo`, `board_save_result`, `board_share_timeline`, `public_club_live_today` | `match_board` (Coach Pro) | `test-hiro-25-match-board` |
| 26 | Time on field | level | Worked out by itself from the match board: who started, every substitution, a sending-off, each period, a stopped clock; breaks do not count and added time does. Live on the board (each chip's minutes, and a Minutes list with time on, time off and share of the game), right with no signal. Saved on the game at full time; a number the coach corrects afterwards is kept and marked edited. On the squad's page, for the people who run the team: minutes this season per player, the share of the minutes they were there for, and a fair-play line for who has had least. A family's own child's minutes stay on the child's card as before; the list is never shown to families | Match board → Minutes (`components/match-board/minutes-list.tsx`); a squad's page → Minutes this season (`components/match-board/team-minutes.tsx`). 0456–0458: `app_private.board_minutes`, `board_minutes`, `team_minutes`, `event_player_stats.minutes_source` | `match_board` (Coach Pro) | `test-hiro-26-time-on-field` |
| 27 | Line-up planner | level | A private planner for the squad's coach or manager, days ahead, on the same pitch the match board uses: everybody who said Going is already in, players move by dragging or two taps into the side, onto the bench or out, with each player's private status beside them (a family's answer and why, a suspension with the games left, a head knock, a ban, PlayFootball pending) and their minutes this season with who has had least. Several versions a game, one published. A not-selected player can carry a private reason and note that only staff ever see. A suspended, banned or uncleared-concussion player cannot be put in the side. On Publish the coach chooses for this game: tell the selected families, just make the side visible, or keep it private; tell each not-selected family privately with a kind line the coach can edit (and a few words for one family), or say nothing; tell a suspended child's family in neutral words, or say nothing. Never the team chat, never a child's name in a notification, never the reason. The side goes onto the team sheet families already read (a not-selected child is simply not listed) and the match board opens with it. Three taps from the game to published | Game page → Line-up planner (`app/calendar/[eventId]/planner`); a family's private note on the game's Match sheet tab. 0459–0461: `lineup_planner`, `save_lineup_plan`, `publish_lineup_plan`, `unpublish_lineup_plan`, `my_lineup_notes` | `lineup_planner` (Coach Pro) | `test-hiro-27-lineup-planner` |
| 28 | Safety gates on a result | behind | League sheets serve suspensions; club results run no gates | | `safety_gates` (Coach Pro) | |
| 29 | Concussion stand-down | behind | Concussion recorded and cleared by the club; no return date | | `concussion_standdown` (Coach Pro) | |
| 30 | Coaching playbook | behind | Not built | | `playbook` (Coach Pro) | |
| 31 | Individual Development Plans | behind | Notes and ratings; no plans | | `idp` (Coach Pro) | |
| 32 | Fitness testing | behind | Not built | | `fitness_testing` (Coach Pro) | |
| 33 | Training load (RPE) | behind | Not built | | `training_load` (Coach Pro) | |
| 34 | Career record | behind | Not built per player | | `career_record` (Coach Pro) | |
| 35 | Coach development dashboard | behind | Not built | | `coach_dashboard` (Coach Pro) | |
| 36 | Club website | behind | A public club page with Register; no news, teams, ladders, sponsors or own domain | | `club_site` | |
| 37 | Club-named app in the stores | behind (plan only) | A plan only (docs/WHITE_LABEL.md), by Joey's choice | | none | |

Devices (watch, Android Auto): not built, on purpose.

## Where we're ahead

- **A club's teams are one tap from every league and tournament they play in** (item 1). hiro runs one club; here the league, the tournament and the club are the same system, so the table a parent opens is the league's own, and the organiser messages a club's head from the list of clubs entered.
- **Every score from every ground, live, for anyone, with no account** (item 2). A league or tournament has one public page of today's games by ground; a grandparent opens the link and watches the scores change. hiro shows a club's own games to its own members.
- **The coach's sideline board is the league's live score** (item 25). A goal tapped on a coach's match board is the same row the league's public page, a follower with no account and the squad's families read, so nobody types a score twice and nothing is counted twice. hiro's board feeds its own club's members. And it works with no signal: actions are kept on the phone and sent in order when it returns.

## Money and sign-in (master brief, 22 Dec 2026, Agent 3)

Not rows of hiro's feature list, so not counted in the table above.

| hiro has | Squadroom | Status | Where | Suite |
|---|---|---|---|---|
| Sign in with Google and Apple | The same, matched to an existing account by verified email so nobody gets a second one; offered only once the providers are set up | **built, switched off, never run against Apple or Google** (needs Joey's clicks, `docs/SIGN_IN.md`) | `/signin`, `/auth/landed`, `/auth/finish` | `test-sign-in-rules` (71), `test-sign-in` |
| Passkeys; Face ID / Touch ID / fingerprint in the app | Passkeys on the web (Face ID, Touch ID or a fingerprint is how the device unlocks one); in the phone app the same passkey | **level on the web; the phone app is built and unverified** (Associated Domains, a real device) | Settings → Sign-in & security → Passkeys; "Sign in with a passkey" | the same |
| "Email me a code instead" | On Sign in for every account with an address; on the two-step wall beside a texted code | level | `/signin`, the two-step wall | the same |
| Parent-paid analysis | Analysis Pro for one child, when the team has no Coach Pro: minutes, goals, assists, cards, a game's timeline, a parent's own game log (typed or live), even at a club not on Squadroom; free where the club bought Coach Pro; no double paying | **built, not on sale; web proven, Apple and Google built server-side and never met a real receipt** (`docs/ANALYSIS_PRO.md`) | More → Analysis Pro (`/analysis`) | `test-analysis-pro-rules` (93), `test-analysis-pro` |
| (how the club pays) | Per active team, monthly or yearly, card or BECS, a 30-day free start with no card, tax invoices, cancel any time; overdue never touches a family | **built, dormant** (`billing_live` false; `docs/BILLING.md`) | More → Billing; `/platform/billing` | `test-billing-rules` (87), `test-billing-club` |

Ahead of hiro here: a club that falls behind on its bill loses only its own set-up screens, never its families' chat, fixtures, availability, safeguarding reports or payments to the club; and a parent who paid for a child is refunded automatically the day the club buys the same thing for the team.
