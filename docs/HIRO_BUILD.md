# Compete with hiro: the build brief and its ledger

Joey, 20 Dec 2026. This file is the brief every builder works from and the
record of what is done. The feature-by-feature answer for a reader is
`docs/HIRO_PARITY.md`.

## Joey's brief, verbatim

> COMPETE WITH HIRO (Joey, 20 Dec). Competitor: hiro (hirosport.com.au), a club platform a step ahead on coaching and club admin. Our point of difference: hiro runs one club; Squadroom runs THE WHOLE GAME — club, league and tournament connected, any parent follows any team with no account, set up yourself in minutes, parents never pay, three tabs for parents. Match everything hiro offers except devices (no watch, no Android Auto), and make every claim below true in the app.
>
> RULES
> - Every new or upgraded feature sits behind a feature switch, OFF by default. A club that turns nothing on sees exactly today's lean app. Check it.
> - Coaching and development features form "Coach Pro", a paid add-on per team (Stripe subscription in test mode, price as a setting, placeholder for now). Locked features show one line and an "Add Coach Pro" button, never a wall.
> - Plain words, 375px first, 3 taps or fewer for every main job.
> - Work in the order below. Commit and push after each item. Deploy each part once the full suite is green. Don't stop to ask.
>
> PART 0 — THE DIFFERENCE (make the homepage true)
> 1. Club ↔ competitions: a club's Teams and Fixtures show every league and tournament its teams play in, with one tap to the table. An organiser sees every club entered and can message their heads.
> 2. League-wide live scores: a public page per league/tournament with every game today by ground, live, no account.
> 3. Self-serve start: a new club goes from sign-up to first team and join link in under 10 minutes with no help. Time it and fix anything slower.
> 4. Works alongside Dribl: tidy the Dribl-export import into one screen (upload, check, done) and keep the "we run it elsewhere" mode for leagues on Dribl.
> 5. Notices with "Seen by" and one-tap nudge work for club → families and league → clubs.
>
> PART 1 — MEMBERS & COMMITTEE
> 6. Unified member record: registering once sets up parents, family link, team, team chat and availability on every path (registration, offer, join link, claim, import).
> 7. Member profile: jersey number, position, captain/vice-captain, attendance %, development status, informational injured flag, history across seasons.
> 8. Trials → offers: trial form; bulk invite/confirm/decline with editable club-branded email templates; turn a group into offers in one action; family accepts by secure link, signs code of conduct (required), pays a deposit; accepting makes them a member.
> 9. Code-of-conduct sign-off and deposits on every registration.
> 10. Kit ordering inside registration and offers: sizes per item, paid with the fee, club order list, supplier CSV ready for Libero Apparel.
> 11. Xero export: payments, refunds, fees, referee and casual-staff pay by date range in Xero's import format.
> 12. Compliance dashboard: WWCC and coaching licences, expiring and missing flagged, reminders sent.
> 13. Season rollover wizard: players moved into next season's teams automatically, reviewed and confirmed on one screen.
> 14. Club-wide volunteer and duty rosters in one place.
> 15. Squad-wide view: all teams' fixtures, rosters, attendance and suspensions together.
> 16. Season analysis for the committee: participation, attendance, results, ladder positions, finals-chance outlook per team, with a plain-English AI summary (staff only).
>
> PART 2 — TEAM MANAGEMENT
> 17. Team chat: players only, parents only, or both. Plus coaches-only chat and staff-only notes.
> 18. Attendance with reasons and staff-only tags, per-player history.
> 19. Club-branded notifications for weather calls, ground changes and reminders, only to those affected.
> 20. Player of the Match voting by players and parents, kept on the profile.
> 21. Season leaderboards: golden boot, assists, minutes, live.
> 22. Match video and highlight clips (upgrade the existing game video).
> 23. Match kit per fixture (field and keeper), shown on fixture, reminders and team sheet.
> 24. Official duties: concussion spotter rostered, appointed club referee shown to team management.
>
> PART 3 — COACH PRO: MATCH DAY
> 25. Live match board: formation, who's on and longest on, drag-and-drop subs and swaps, one-tap goals/assists/cards for either side with minute and half, smart clock (halves, extra time, penalties, undo), offline. Every action is a match event; score live to parents, followers and the club website; shareable timeline after.
> 26. Automatic time-on-field per player.
> 27. Private line-up planner; not selected / suspended marked privately; coach controls how families are told.
> 28. Publishing a result runs safety gates: concussion check, suspension counts reduced.
> 29. Concussion stand-down: can't be selected until the return date.
>
> PART 4 — COACH PRO: DEVELOPMENT
> 30. Coaching playbook: formations, set pieces, sessions and drills, reused weekly, shared pre-match; a playbook formation loads onto the match board.
> 31. Individual Development Plans: versioned, locked when agreed, visible to the family.
> 32. Fitness testing battery (beep, Yo-Yo, 2km, Cooper, sprints, agility) charted against squad and age-group percentiles.
> 33. Training load: RPE 1–10 after sessions, load per player and squad, warnings.
> 34. Career record across seasons: minutes, goals, assists, Player of the Match.
> 35. Coach development dashboard: attendance, testing, RPE, IDPs in one view.
>
> PART 5 — CLUB WEBSITE (in-app, /[slug])
> 36. The club's public site on /[slug] and its own domain (setup steps for the club): Home with live match centre and news, Teams, Fixtures & results, Ladders, News (simple staff posts), Sponsors, About, Register. Crest and colours, auto-updated, fast on a phone, no separate login.
>
> PART 6 — PLAN ONLY
> 37. docs/WHITE_LABEL.md: what a club-named app in both stores takes (Apple's template-app rules, account ownership, cost and time per club) and a recommendation. Don't build.
>
> PROVE IT
> - A suite per item; screenshots at 375px in .shots/hiro/.
> - docs/HIRO_PARITY.md: every hiro feature, our equivalent, where it is, its switch, plus a section "Where we're ahead".
> - The lean app with nothing switched on looks identical to before. Show before/after.

The homepage whose claims must be true is `design/home-v2.dc.html`.

## The order (Joey, 20 Dec, later the same day)

> Priority: hiro parity comes before anything else, including the events prompt (queue that for after). Reorder the build so we're level on what hiro shows first:
> 1. Part 0 items 1–2 (club ↔ competitions, live today) — our difference, quick.
> 2. Part 3 (match board, time on field, line-up planner, safety gates, concussion stand-down) — hiro's headline feature.
> 3. Part 1 items 8–11 (offers, conduct + deposits, kit ordering, Xero).
> 4. Part 5 (club website with news).
> 5. Part 2 (team management upgrades).
> 6. Then the rest of Part 1, Part 4, then Part 0 items 3–5, then Part 6.
> Deploy each item once green so we're level on each thing as it lands. Update docs/HIRO_PARITY.md after each with "level / ahead / behind" per hiro feature, so Joey can see the gap closing. Don't stop to ask.

So: 1, 2, Coach Pro itself, 25, 26, 27, 28, 29, 8, 9, 10, 11, 36, 17–24,
6, 7, 12–16, 30–35, 3, 4, 5, 37. The Club desk (a separate brief of the
same day) runs beside it. An "events prompt" is queued for after; it has not
been given to a builder.

`docs/HIRO_PARITY.md` has a row per item already. A builder UPDATES its row
(Status: level or ahead, what we have now, where, the suite) and the count
line above the table; it does not add a second row.

## How each item is built (rules for a builder)

CLAUDE.md binds everything. On top of it:

1. **Switch, off by default.** A new or upgraded feature gets the key listed
   for it below. Add it to `FeatureKey` and `EXTRAS` in `lib/features.ts`
   (a name of a few words, one short line, `for: 'club' | 'league'` where it
   belongs to one), to `ALL_EXTRAS` in `scripts/_extras.mjs`, to the
   `features_off` key array if an old screen reads it, and a row in
   `docs/SIMPLICITY.md`. Gate the screen with `<WhenOn>` / `useFeatures().on`
   **and** the database function with `app_private.feature_on(academy, 'key')`.
   With the switch off nothing of the feature renders: no row, tab, button,
   or extra request on a screen the lean app already has.
2. **Coach Pro** (items 25–35; built 20 Dec, `docs/COACH_PRO.md`): the
   club's switch AND the team's Coach Pro. Screen: wrap the feature in
   `<WhenPro teamId={team.id} feature="match_board">…</WhenPro>`
   (`components/coach-pro-lock.tsx`): nothing with the switch off, the
   feature when both are on, ONE line and an "Add Coach Pro" button when
   only the switch is — never a wall (`staffOnly` hides the lock from
   people who may not buy). Database: every function behind it asks
   `app_private.pro_feature_on(team, 'match_board')` (= `feature_on(academy,
   key)` and `app_private.coach_pro_on(team)`). A suite switches a team's
   Coach Pro on with `lendCoachPro(admin, teamId)` from
   `scripts/_coach-pro.mjs` (and the club's switch with `_extras.mjs`).
   The ten keys are already in `FeatureKey`, `EXTRAS` (`pro: true`) and
   `ALL_EXTRAS`: a builder does NOT add them again. Core never charged to
   parents; Coach Pro is bought by the club or a coach, on Squadroom's own
   Stripe account in TEST mode, on a code path that can never touch a
   family's invoice.
3. **Extend, do not duplicate.** `docs/HIRO_BUILD.md` § "What already
   exists" says what is there. Upgrade the existing tables, RPCs and screens.
4. **Database.** Plain SQL migrations in `supabase/migrations`, only the
   numbers allotted to the item, each with a new descriptive name. Replays
   from empty (`node scripts/local-db/run.mjs`); applied with
   `node --env-file=.env.local scripts/migrate.mjs`; then `npm run types`,
   `npx tsc --noEmit -p .`, `node --env-file=.env.local scripts/test-rls.mjs`
   green, with new assertions in `scripts/test-rls.sql` for every new table
   and every new definer function. Authorisation in the database. Helpers in
   `app_private`. Every table carries `academy_id` with composite foreign
   keys. Being in a competition together never shows a club another club's
   people.
5. **Never:** charge Core to parents; leave a child alone with an adult in a
   private chat; send contacts off the device; name a child on a share card,
   push or public page; fetch from Dribl, PlayFootball or Service NSW; spend
   money on an API key (no paid API call in any test; an AI feature must work
   with a written, rule-made answer when no key is set and never calls the
   API from a suite); print or commit a secret; touch any Supabase project
   but squadroom-dev; real money in Stripe (test mode only).
6. **Demo only.** Suites and seeds work in the demo organisations by id
   (`scripts/_orgs.mjs`), sign in as demo accounts (`head@squadroom-demo.test`
   owns Demo Academy; `organiser@squadroom-demo.test` runs Demo Premier
   League; coach `p61400000002@squadroom.invalid`; parent
   `p61400000011@squadroom.invalid`), never as joeylameri@outlook.com, never
   read or write the real NRIFA club (`REAL_NRIFA`), pin the club in a
   browser (`localStorage 'squadroom.org'`), and leave the demo as found.
7. **Look.** AppBar, Screen, `.card`, `.sect`, `.eyebrow`, `.pill`, Sheet.
   Pages thin. Plain words. 375px first, light and dark. No `font-size: Npx`
   (test-text-size). Every main job in 3 taps or fewer from the tab it lives
   on; the suite counts the taps.
8. **Proof.** A suite `scripts/test-hiro-NN-<slug>.mjs` per item that proves
   the item's sentences one by one, including: switch off → nothing shown
   and the database refuses; switch on → it works; another club and a
   stranger see nothing they should not. Screenshots at 375px, light and
   dark, to `.shots/hiro/NN-<name>-<light|dark>.png`; LOOK at them. Read
   `~/.claude/projects/-Users-j-lameri/memory/squadroom-script-gotchas.md`
   before writing a suite.
9. **Lean unchanged.** `node --env-file=.env.local scripts/hiro-lean-shots.mjs after`
   then `compare`: no screen's words may change because of the item.
10. **Paper.** A row in `docs/HIRO_PARITY.md` (hiro's feature, ours, where it
    is, its switch, the suite), a few lines in CLAUDE.md under Working notes
    when a decision was made, and this file's ledger ticked.
11. **Commit** only your own files by path (others are working in the same
    tree: never `git add -A`, `git stash`, `git reset` or check out a file
    you did not write), message in the house style, trailer
    `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`, then push.
    Do not run `npm run test:all` (the lead does) and do not deploy.
    The dev server is on :3000; do not start, stop or build over it.

## Switch keys and migration numbers

| # | Item | Switch key | Migrations |
|---|---|---|---|
| desk | Club desk (desktop) | none (layout, ≥1024px, staff only) | 0338–0339 |
| 1 | Club ↔ competitions | `competition_links` | 0340–0342 |
| 2 | Live today, by ground | `live_today` (league) | 0343–0345 |
| 3 | Self-serve start | none: it is the road in for a club that does not exist yet | 0346–0348 |
| 4 | Import in one screen | `imports` (existing) | 0349–0351 |
| 5 | Seen by and nudge | `notice_nudge` | 0352–0354 |
| 6 | Unified member record | none: no screen; what each path writes | 0355–0357 |
| 7 | Member profile | `player_profile` | 0358–0360 |
| 8 | Trials → offers | `offers` | 0361–0363 |
| 9 | Conduct and deposits | `conduct_deposits` | 0364–0366 |
| 10 | Kit ordering | `kit_orders` | 0367–0369 |
| 11 | Xero export | `xero_export` | 0370–0372 |
| 12 | Compliance dashboard | `compliance` | 0373–0375 |
| 13 | Rollover wizard | `rollover_wizard` | 0376–0378 |
| 14 | Club-wide rosters | `rosters` (existing) | 0379–0381 |
| 15 | Squad-wide view | `squad_view` | 0382–0384 |
| 16 | Season analysis | `season_analysis` | 0385–0387 |
| 17 | Chat groups | `chat_groups` | 0600 |
| 18 | Attendance reasons | `attendance_reasons` | 0601 |
| 19 | Branded alerts | `branded_alerts` | 0602 |
| 20 | PotM voting | `potm_voting` | 0603 |
| 21 | Leaderboards | `leaderboards` | 0400–0402 |
| 22 | Video and clips | `match_video` (existing) + `video_clips` | 0604 |
| 23 | Match kit | `match_kit` | 0605 |
| 24 | Official duties | `official_duties` | 0606 |
| pro | Coach Pro itself | none: it is the add-on | 0450–0452 |
| 25 | Match board | `match_board` (Pro) | 0453–0455 |
| 26 | Time on field | `match_board` (Pro) | 0456–0458 |
| 27 | Line-up planner | `lineup_planner` (Pro) | 0459–0461 |
| 28 | Safety gates | `safety_gates` (Pro) | 0462–0464 |
| 29 | Concussion stand-down | `concussion_standdown` (Pro) | 0465–0467 |
| 30 | Playbook | `playbook` (Pro) | 0468–0470 |
| 31 | Development plans | `idp` (Pro) | 0471–0473 |
| 32 | Fitness testing | `fitness_testing` (Pro) | 0474–0476 |
| 33 | Training load | `training_load` (Pro) | 0477–0479 |
| 34 | Career record | `career_record` (Pro) | 0480–0482 |
| 35 | Coach dashboard | `coach_dashboard` (Pro) | 0483–0485 |
| 36 | Club website | `club_site` | 0486–0489 |
| 37 | White label plan | none: a document | none |

## Ledger

| # | Done | Commit | Suite | Notes |
|---|---|---|---|---|
| 1 | done 20 Dec | see git log | `test-hiro-01-competition-links` (69) | 0340 `team_competitions`, `competition_clubs_entered`; 0341 `league_games.links`. Club: Teams, squad page, Fixtures. League: Teams tab → Clubs, Message. One switch, two rows in Add features (club / league). |
| 2 | done 20 Dec | see git log | `test-hiro-02-live-today` (65) | 0343 `public_live_today(slug)` (anon, definer; null unless published, managed and the organiser added `live_today`), `public_switches.live_today`. `/c/{slug}/live` and a Today entry on the match centre, asked again every 12 s while a game is on (60 s while games are to come, 5 min when done, never while hidden). Scores from `fixture_tallies`, `match_events` and a club's ticker on the fixture's mirror; never a player. No `for:` on the switch: a club that runs a tournament can add it too. 0344–0345 unused. |
| pro | done 20 Dec | see git log | `test-hiro-00-coach-pro` (100; +15 by hand with `STRIPE_E2E=1`) | 0450 `platform_settings` (price: a PLACEHOLDER, A$10 a team a month, set on /platform), `team_coach_pro` + history, `app_private.coach_pro_on(team)`, `app_private.pro_feature_on(team, key)`, `coach_pro`, `coach_pro_state`, `may_add_coach_pro`, `comp_coach_pro`, `coach_pro_record`; 0451 the tables say nobody; 0452 unused. Routes `app/api/coach-pro/{status,checkout,confirm,cancel,webhook}`, test keys only. `<WhenPro>` / `<CoachProLock>`, More → Coach Pro. The ten Pro keys are in the lists; nothing is gated on them yet. NEEDS JOEY: the price, the webhook secret, going live (`docs/COACH_PRO.md`). **30 Dec (0608, on 0521):** a failed card gives seven days' grace enforced by the gate from a stored day, with one line and "Update card" for the people who manage the team (`/api/coach-pro/card`); a team that ends or is deleted has its subscription cancelled at Stripe at once (`billing_jobs`, `/api/coach-pro/team-gone`, the daily sweep). `test-coach-pro-grace` (57; 70 by hand with `STRIPE_E2E=1`). |
| 25 | done 20 Dec | see git log | `test-hiro-25-match-board` (102) | ONE STREAM: the board writes `event_ticker` (0203), never a second table. 0453 the row's new columns (`period`, `stoppage`, `detail`, `source`) and kinds, `match_boards` (the set-up before kick-off), `match_board(event)`, `board_setup(event, jsonb)`, `board_event(event, client_id, kind, at, period, minute, stoppage, player, assist, note, detail)`, `board_undo(event, client_id)`; `event_live` and `undo_last_tick` keep to the ticker's eight kinds. 0454 `board_save_result(event)` (through `set_event_result`), `board_share_timeline(event)` (no names), `app_private.live_games` shared by `public_live_today` and the new `public_club_live_today(slug)` for item 36 (null until `club_site`). 0455 `app_private.board_readable(event, player)`: the ONE gate for what a family may read of the board (Analysis Pro widens it there). 0458 two search paths. Screen `app/calendar/[eventId]/board/` (`use-board.ts`, `lib/match-board/derive.ts`, `journal.ts`), entry `board-entry.tsx`, card `app/api/share/timeline/[eventId]`. The board's chat lines name no child (they are pushed); the free ticker's still do, as before. |
| 26 | done 20 Dec | see git log | `test-hiro-26-time-on-field` (38) | 0456 `event_player_stats.minutes_source` (typed / board / edited, kept by a trigger), `app_private.board_minutes(event, now)` (the sum, the truth) and `board_minutes(event)` for the coach, `board_save_result` now writes minutes too (never over an edit; nothing where the board held no side). 0457 `team_minutes(team)` (staff only). 0458 search paths. The phone's sum is `derive()`; the suite fails on a millisecond between the two. Screens: Minutes on the board, "Minutes this season" on the squad's page (`<WhenPro staffOnly>`). Families: the card's own rule, unchanged (the card's function already returns a child's minutes; its screen does not print them). |
| 9 | done 20 Dec | see git log | `test-hiro-09-conduct-deposits` (137) | 0364 the Code of Conduct: `consent_documents.audience` + `live_at` (a document from the editor is live through `live_at`, never `published_at`, so no older tick-box reader lists it), `consent_acceptances.signed_name`, `publish_conduct`, `retire_conduct`, `conduct_documents`, `conduct_to_sign`, `sign_conduct`, `my_conduct`, `conduct_signatures`, and the refusing triggers on `registration_requests`, `program_registrations`, `join_requests`. 0365 deposits: `payment_requests.deposit_cents` / `deposit_bps` / `deposit_non_refundable`, `payments.part` / `method`; the deposit is part 1 of `quote_payment`'s schedule; `set_program_deposit`, `record_payment_by_hand`, `unrecord_payment_by_hand`, `refund_by_hand`. 0366 `public_programs` and `needs_you`. Built before 8 (its foundation). NEEDS JOEY: by-hand recording is new ground (below). |
| 8 | done 20 Dec | see git log | `test-hiro-08-offers` (125) | 0361 `trialist_steps`, `club_email_templates`, `offer_links` (all closed to browsers), `email_templates`, `save_email_template`, `reset_email_template`, `set_trial_form`. 0362 `accept_offer(offer, token)`, `decline_offer(offer, reason)`, `open_offer_link`, `my_offers` with the fee's split, the membership in `app_private.complete_offer`, made by a trigger on `payments` when the deposit is paid. 0363 `trial_bulk`, `trialists`. Routes `app/api/offers/{bulk,preview,accepted}`; emails rendered in `lib/mail/club-templates.ts`, sent by `lib/mail/club-email.ts`. The brief names `lib/signed-links.ts` for the link; that file signs storage URLs, so the link is `offer_links` (a hashed secret for one offer and one account). |
| 27 | done 22 Dec | see git log | `test-hiro-27-lineup-planner` (57) | 0459 `lineup_plans`, `lineup_plan_players` (the private reason and note), `lineup_family_notes` (the words a family was sent; no reason column) — all three closed to every browser; `app_private.planner_event_row`, `suspension_now`, `standdown_now`, `selection_refusal`, `player_private_status`; `lineup_planner(event)`, `save_lineup_plan(event, plan, jsonb)`, `delete_lineup_plan(plan)`. 0460 `publish_lineup_plan(plan, options jsonb)` (into `event_lineups` and `board_setup`), `unpublish_lineup_plan(event)`, `my_lineup_notes(event)`. 0461 the tables say nobody. Screen `app/calendar/[eventId]/planner/`, entry and family note `planner-entry.tsx`, the shared chip `components/match-board/pitch.tsx`. Items 28–29 hook in by replacing `app_private.suspension_now` (a club's own suspension) and `app_private.standdown_now` (the return date). |
| 3 | done 29 Dec, proven on dev | see git log (`agent/club-admin`) | `test-hiro-03-self-serve-start` (26) | 0346 `start_first_team(club, name, age group)` (the founding owner, on a password alone, only while the club has no team: one team and its join link; again returns the same), `start_timing(club)`, `academies.first_link_at`. `/start/team`. The two-step wall now stands on `/start/setup` (`components/two-step-wall.tsx`). 0347–0348 unused. |
| 4 | done 29 Dec, proven on dev | see git log (`agent/club-admin`) | `test-hiro-04-import-one-screen` (34) | No migration (0349–0351 unused): `components/import-steps.tsx` on the three importers; the wizard's "we run it elsewhere" (`app/competitions/new`). |
| 5 | done 29 Dec, proven on dev | see git log (`agent/club-admin`) | `test-hiro-05-notice-nudge` (33) | 0352 `notice_nudges` (closed to browsers); `notice_clubs_seen(channel, messages)`, `nudge_notice_clubs(message)`; `app_private.notice_nudge_competition`, `notice_clubs`. The nudge is kind `announcement_repeat` (the kind list is untouched). 0353–0354 unused. |
| 6 | done 29 Dec, proven on dev | see git log (`agent/club-admin`) | `test-hiro-06-member-record` (29) | 0355 `app_private.settle_family(player)` and its triggers on `players`, `player_guardians`, `academy_members`; `family_invites` (closed to browsers), `import_guardians(club, rows, batch)`, `app_private.honour_family_invites` with triggers on `account_emails`, `profiles` and `auth.users`; `member_record_gaps(club)`. A one-off backfill puts already-linked members into their child's squad. 0356–0357 unused. **30 Dec, 0607:** `via_family` on the two membership tables; a link deleted (or a child moved) takes back the squad place, club membership and chat seats it made, unless another link or the person's own standing keeps them (`app_private.unsettle_family`, `claim_membership`); no backfill. |
| 7 | done 29 Dec, proven on dev | see git log (`agent/club-admin`) | `test-hiro-07-player-profile` (46) | 0358 `player_profiles` (closed to browsers); `player_profile(player)`, `set_player_profile(player, data)`, `set_player_injury(player, injured, note, back_about)`, `squad_profiles(team)`; `app_private.profile_standing`. 0359–0360 unused. |
| 14 | done 29 Dec, proven on dev | see git log (`agent/club-admin`) | `test-hiro-14-club-rosters` (33) | 0379 `club_rosters(club, from, to)` (staff and the 'volunteers' area; nothing stored). `app/admin/rosters/all-rosters.tsx`, `lib/rosters.ts`. 0380–0381 unused. |
| 10 | done 22 Dec, proven on dev 29 Dec | see git log (`agent/club-admin`) | `test-hiro-10-kit-orders` (129) | 0367 `kit_items`, `kit_order_lines`, `kit_order_batches` (all closed to browsers), `programs.kit_order`, `registration_requests.kit`; `app_private.kit_cents` inside `quote_payment` and `fee_base_cents` (one total; `my_payment_requests`, `payment_register`, `needs_you` re-made with it); `kit_for`, `set_kit_order`, `my_kit_lines`; the refusing triggers on `registration_requests`, `program_registrations`, `offers`. 0368 `kit_catalogue`, `save_kit_item`, `archive_kit_item`, `set_program_kit`, `kit_orders`, `kit_mark_sent`, `kit_supplier_rows`; `public_programs` now wraps 0366's (kept as `app_private.public_programs_0366`) and adds each program's `kit`. 0369 unused. Route `app/api/export/kit`; `lib/kit.ts` (`SUPPLIER_COLUMNS`), `lib/csv.ts`; `docs/KIT_ORDERS.md`. NEEDS JOEY: Libero Apparel's exact column layout. |
| 11 | done 22 Dec, proven on dev 29 Dec | see git log (`agent/club-admin`) | `test-hiro-11-xero-export` (82) | 0370 `xero_settings`, `casual_staff_pay` (both closed to browsers); `xero_mapping`, `save_xero_settings`, `staff_pay`, `save_staff_pay`, `mark_staff_pay`, `xero_rows(club, from, to)` (the money role; fees / bank / bills as plain rows), `app_private.xero_gate`, `xero_fee_kind`. The CSV shaping is `lib/xero.ts` (`xeroFiles`, the three column lists, `XERO_FILES`), shared by the screen's preview and `app/api/export/xero`. For clubs and leagues (no `for:`). 0371–0372 unused. NEEDS JOEY: confirm the three layouts against Xero's current templates with a small test import (`docs/XERO_EXPORT.md`). |
| 12 | done 22 Dec, proven on dev 29 Dec | see git log (`agent/club-admin`) | `test-hiro-12-compliance` (65) | 0373 `compliance_reminders` (closed to browsers); `compliance_dashboard(club)`, `compliance_remind(club, person, what)`, `compliance_remind_all(club, what, states)`, `compliance_export(club)`; `app_private.may_see_compliance` (owners, admins, the 'club' area, the Welfare officer), `compliance_people` (who needs a check: staff hats, team coaches, `club_roles`), `compliance_send`, `compliance_words`. Reminders reuse the queue's own kinds (`wwcc_expiring`, `accreditation_expiring`): the kind CHECK constraint is not touched. `clearance_board`, `record_clearance`, the crons and `app/admin/clearances` are unchanged. 0374–0375 unused. |
| 13 | done 22 Dec, proven on dev 29 Dec | see git log (`agent/club-admin`) | `test-hiro-13-rollover-wizard` (65) | 0376 `season_rollovers` (the plan, the snapshot, who, when; closed to browsers); `rollover_wizard(club, from, to)` (the proposal: squads, players with `flags` and `reason`, `unplaced`, `last`), `confirm_rollover(club, from, to, plan, tell)` (calls `roll_over_season` — still the ONE writer — then places `plan.extra`, tells families once with kind `team_published`), `undo_rollover(rollover)`; `app_private.rollover_gate`, `rollover_blocked`. `roll_over_season`, `preview_season_plan`, `move_players` and `app/admin/season` are unchanged. 0377–0378 unused. |
| 15 | done 22 Dec, proven on dev 29 Dec | see git log (`agent/club-admin`) | `test-hiro-15-squad-view` (33) | 0382 `squad_view(club)` (definer; staff, the 'club' area and the 'teams' area; `names` true only for owners and admins — everyone else gets counts). No new table. The under-strength rule is Game day's (`saturday_view`). 0383–0384 unused. |
| 16 | done 22 Dec, proven on dev 29 Dec | see git log (`agent/club-admin`) | `test-hiro-16-season-analysis` (56) | 0385 `season_analysis(club, places)` (definer; staff and the 'club' area; squads and numbers, no person), `app_private.finals_outlook(competition, division, entry, assumed)` (the arithmetic), `season_ai_take(club)` + `season_ai_rewrites` (five a club a day, closed to browsers), `app_private.may_see_season`. The words: `lib/season-summary.ts` (`seasonSummary`, `outlookWords`, `rewriteFacts`; no imports, no API). The optional rewrite: `POST /api/season-analysis/rewrite` (raw fetch like `app/api/scan`; model `claude-opus-5-5`; only with `ANTHROPIC_API_KEY`). NOT VERIFIED: the model call itself has never been made — no suite may call it and the builder did not (Joey: no money on API keys). 0386–0387 unused. |
| 36 | done 22 Dec, proven on dev 29 Dec | see git log (`agent/club-admin`) | `test-hiro-36-club-site` (150) | 0486 `club_site_settings`, `club_news`, `club_domains` (all closed to browsers), the public `club-news` bucket; `club_site_admin`, `save_club_site`, `save_club_news`, `publish_club_news`, `club_news_feed`, `add_club_domain`, `remove_club_domain`, `record_club_domain_check` (service role); `app_private.may_edit_club_site`, `club_site_gate`, `public_words` (no email, no phone). 0487 the five anon reads, each in `anon_callable`: `public_club_site`, `public_club_fixtures`, `public_club_ladders`, `public_club_news`, `public_club_by_domain` (+ 0454's `public_club_live_today`). `proxy.ts` gains host routing and a second matcher; `lib/routes.ts` knows the site's sections and `/news`. Route `app/api/club-site/domain-check` (DNS lookup; never Netlify's API). Events hook: `public.public_club_events(text)` if it exists. 0488–0489 unused. NEEDS JOEY: add each domain alias in Netlify (`docs/CLUB_SITE.md`); whether a club's general contact address may be shown. |
| 28 | done 22 Dec | see git log | `test-hiro-28-safety-gates` (39) | 0462 `result_safety_checks` (closed to browsers), the gate as triggers on `events` (score) and `match_boards` (result saved) — the whistle (`live_tick`) and the file (`apply_imported_results`) are recognised by the call stack and HELD, never refused; `safety_check(event)`, `answer_safety_check(event, jsonb)`, `club_suspensions(team)`, `lift_club_suspension(id, note)`; `suspensions.competition_id` nullable + `scope` ('league' / 'club') + `from_club_event_id`; `app_private.suspension_now` replaced (the planner picks a club suspension up); `app_private.add_notification_kinds(text[])` (appends to the kind check). test-hiro-25/26 and test-rls's board block hold the gates off. 0463–0464 unused. |
| 29 | done 22 Dec | see git log | `test-hiro-29-concussion-standdown` (35) | 0465–0466 `academies.standdown_days` (default 21), `concussion_standdowns` (read by the child's family and the club's coaches; written by functions), `app_private.standdown_now` replaced (returns `until`), refusals as triggers on `event_lineup_players`, `match_boards` and `event_ticker` (a sub coming on), `player_standdown(player)`, `team_standdowns(team)`, `tick_standdown_step(concussion, step, done)`, `set_standdown_return(concussion, date)`, `set_standdown_days(academy, days)`, `queue_standdown_reminders()` (cron, 21:10 UTC); `match_board` re-created with `players[].standdown`. 0466 corrects `match_board` (it marked everybody). NEEDS JOEY: the default and the wording. 0467 unused. |
| 30 | done 22 Dec | see git log | `test-hiro-30-playbook` (39) | 0468 `playbook_items` and `event_playbook` (both closed to browsers; what a family reads is `event_playbook.snapshot`, a copy), `playbook(team)`, `save_playbook_item(team, item, kind, name, data, club)`, `copy_playbook_item(team, starter, item)`, `delete_playbook_item(team, item)`, `attach_playbook(event, items[], share)`, `event_playbook(event)`; starters in `app_private.playbook_starters(format)`. The board loads a formation through its own `board_setup` (client side, so it is kept offline like any set-up). 0469–0470 unused. |
| 31 | done 22 Dec | see git log | `test-hiro-31-development-plans` (27) | 0471 `development_plans` (a row a version; closed to browsers; locked by trigger once agreed), reviews are `player_reports` rows (`plan_id`, `goal_progress`, `next_review_on`), `development_plans(player)`, `save_development_plan(player, jsonb)`, `share_development_plan(plan)`, `answer_development_plan(plan, agree, comment)`, `review_development_plan(plan, body, progress, next_review)`, `discard_development_plan(plan)`. THE FAMILY-READ HELPER: `app_private.family_may_read(player, feature)` (Agent 3 widens it with `analysis_pro_for`); staff's is `app_private.staff_may_develop(player, feature)`. 0472–0473 unused. |
| 32 | done 22 Dec | see git log | `test-hiro-32-fitness-testing` (25) | 0474 `fitness_sessions`, `fitness_results` (closed to browsers), `fitness_team(team)`, `save_fitness_session(team, session, held_on, tests[], results, note)`, `delete_fitness_session(session)`, `player_fitness(player)` (staff, or the family through `family_may_read`); percentiles in `app_private.fitness_standing` (null under 5). No outside norms. 0475–0476 unused. |
| 33 | done 22 Dec | see git log | `test-hiro-33-training-load` (27) | 0477 `training_loads` (closed to browsers), `log_rpe(event, player, rpe)` — THE ONE DOOR for one answer, for Agent 5's teen Home too (logged as 'player' when `players.profile_id` is the caller) —, `log_squad_rpe(event, entries)`, `event_rpe(event)`, `player_load(player)`, `team_load(team)`, `my_rpe_prompts()`. Flags: ratio ≥ 1.5 a spike, ≤ 0.5 a big drop, nothing in 14 days; 0478: a first week with nothing before it is 'starting', never a spike. 0479 unused. |
| 21 | done 22 Dec | see git log | `test-hiro-21-leaderboards` (24) | 0400 `academies.leaderboards_audience` (staff / team) and `leaderboards_min_age` (default 10), `team_leaderboard(team)`, `club_leaderboards(academy)`, `set_leaderboards(academy, audience, min_age)`, `my_leaderboards(academy)`. Free club switch (key added at the end of the lists). Nothing stored: `event_player_stats` plus the goals of a game not saved yet (`event_ticker`). 0401–0402 unused. |
| 34 | done 22 Dec | see git log | `test-hiro-34-career-record` (14) | 0480 `player_career(player)` (staff, or the family through `family_may_read`); nothing stored — `event_player_stats` by the game's squad and that squad's season; cards from the league sheet for a league game, the board or the result check for a club game. 0481–0482 unused. |
| 35 | done 22 Dec | see git log | `test-hiro-35-coach-dashboard` (22) | 0483 `coach_dashboard(team)`: reads only, each column from its own feature's tables and helpers and only where that feature is on for the team. A club suspension is lifted from its chip (0462's function). 0484 corrects the stand-down flag (0483 flagged everybody). 0485 unused. |
| 17 | done 29 Dec | see git log | `test-hiro-17-chat-rooms` (28) | 0600 `channels.audience` gains 'parents' and 'staff' (People's 0571 has 'players'); one room of each kind a squad (unique index); `team_rooms(team)`, `open_team_room(team, audience)`, `close_team_room(team, audience)` (archives, never deletes); members kept by a trigger on `team_members`; in a players' room only players and coaches write. Numbered 0600, not the table's 0388: it depends on 0571. The players' room with two cleared coaches is proved in test-rls 6000 (the demo has one coach who is not Joey). |
| 18 | done 29 Dec | see git log | `test-hiro-18-attendance-reasons` (30) | 0601 `attendance_details` (closed to browsers), `attendance_details(event)`, `set_attendance_detail(event, player, reason, note, tags[])`, `player_attendance(player)` (staff with tags; the family and a 13+ player's own login without). 0099's register and `take_register` are untouched. |
| 19 | done 29 Dec | see git log | `test-hiro-19-club-alerts` (27) | 0602 kind `club_alert` (through `add_notification_kinds`), `club_alerts` (closed to browsers), a trigger on `notification_queue` that puts the club's name on five kinds while the switch is on, `club_alert_targets(academy)`, `preview_club_alert(academy, scope)`, `send_club_alert(academy, kind, scope, body)`. Left on purpose (29 Dec): the crest as the push's own icon — `claim_notifications` does not return the payload, so it means re-making the shared push function's return type, `lib/push/drain.ts` and `public/sw.js`; not small. |
| 20 | done 29 Dec | see git log | `test-hiro-20-squad-vote` (33) | 0603 kind `potm_vote`; a trigger on `potm_votes` refuses a vote for yourself (a teen's login is found through `app_private.teen_player`, never `players.profile_id` alone); `potm_vote(event)`, `open_squad_vote(event)`, `close_squad_vote(event, player)`, `player_potm(player)`. Votes are cast through 0202's own `vote_player_of_match`; with the switch on, the old family-vote line on the stats card steps aside. |
| 22 | done 29 Dec | see git log | `test-hiro-22-video-moments` (28) | 0604 `event_videos` gains `kickoff_ms`, `second_half_ms`, `marks`; `video_moments(video)`, `set_video_timeline`, `mark_video`, `unmark_video`. No second clip store: a clip is People's 0580 highlight (`make_highlight`, `may_make_highlight`), and the highlight maker reads `game`, `video` and `at` from the address. Not proved in a browser: seeking an uploaded file (the suite's video is a link). |
| 23 | done 29 Dec | see git log | `test-hiro-23-match-kit` (24) | 0605 `teams.kit_alt`, `kit_keeper` (beside 0121's `kit_home`, `kit_away`), `events.kit_field`, `kit_field_words`, `kit_keeper_words`, `kit_note`; `event_kit(event)`, `set_match_kit(event, …)`, `set_team_kits(team, …)`; a trigger on `notification_queue` adds the kit to `event_reminder` and `selected`. |
| 24 | done 29 Dec | see git log | `test-hiro-24-official-duties` (29) | 0606 kind `official_duty`, `event_officials` (closed to browsers), `event_officials(event)`, `set_event_official(event, role, profile, name)`, `my_official_duties(academy)`, `decline_official_duty(event, role)`. A league game's referee is read from 0161's `referee_appointments`, not copied. Not proved: a league-appointed referee in a browser (the suite's game is the club's own). |

## What already exists (survey, 20 Dec 2026)

Gates: UI `<WhenOn feature>` (`components/when-on.tsx`) / `useFeatures().on`; database `app_private.feature_on(academy, key)` → `academy_extras` through `app_private.lean_feature` (0307, 0321). No list of valid keys in SQL (a regex only). `set_extra(academy, feature, on)` is the switch.

1. Partly. `home_competitions` (0274) only on the old Home; `app/competitions`; `app/admin/teams/[teamId]/division-table.tsx`. Lean `app/teams/teams-tab.tsx` and `app/calendar/fixtures-screen.tsx` show no "plays in → table". Organiser side done: Clubs room (0234–0235, `clubs_standing`, `group_people`), `open_competition_direct`, `competition-people.tsx` (`competition_people`). Suites: test-club-heads, test-organiser-group, test-competitions-list, test-league-comms.
2. Partly. `app/c/[slug]` (`public_match_centre`, `public_fixture`, …; ISR 60s), follow with no account (`team_followers`, `follower_pushes`, 0317, 0327–0328), `fixture_tallies` live only in the followed team's header. No "today by ground", no page-wide live. Suites: test-league-public, test-tournament-link, test-follower-push.
3. Exists as a checklist: `app/signup` → `app/start` (`create_academy`) → `app/start/setup/setup-checklist.tsx` (`setup_progress`, 0287); join links `app/admin/teams/[teamId]/join-link-panel.tsx`. No single straight road to "first team and its link". Suites: test-self-onboarding, test-first-run, test-sign-up, test-join-codes.
4. Exists. `app/admin/import/import-client.tsx`, `import-diff.tsx`, `lib/import/columns.ts`; RPCs `preview_imported_events`, `create_imported_events`, `apply_imported_results`, `store_imported_games`, undo `import_batches` (0247); players and PlayFootball imports beside it; league draw `app/competitions/[competitionId]/import/league-import.tsx` (`import_league_draw`). "We run it elsewhere" = `competitions.mode = 'comms_only'` (0050), offered by `app/competitions/new/classic-form.tsx`, probably not by the lean four-step wizard. Suites: test-import, test-import-diff, test-import-parsing.ts, test-league-import, test-results-import.
5. Club → families done: `club_messages` (0243), `send_club_message`, `mark_club_message_seen`, `reping_club_message`, `app/admin/message/message-club.tsx`. Notices channels show "Seen by N of M" (`message-bubble.tsx`). League → clubs: competition Notices (0213, `notices_standing`, `notice_reads`, a count never names); no nudge. Suites: test-message-club, test-notices, test-league-comms, test-nudge.
6. Paths: join (`app/api/join/request`, `approve`), registration (`app/api/register/request`, `approve`), offer (`accept_offer`, 0140/0142/0221), claim (`claim_playfootball_child` 0284, `claim_player_login` 0215, legacy claim routes), import (`import_players`: players and numbers only, no guardians). Chat membership by triggers (0027/0098). No path sets availability; "going to all training" is 0304. Suites: test-join-flow, test-register-flow, test-claim-child, test-import-players, test-trial-offers, test-many-hats.
7. Partly. `app/card/[playerId]/player-card.tsx` (`player_card`, 0146), `squad_numbers` (0085), `player_season_stats` (0202, all-time), `attendance_summary` (0099, per team). Missing: player-level position, captain / vice, development status, injured flag, per-season history. Suites: test-player-card, test-stats, test-attendance.
8. Partly. Trials `app/admin/programs/[programId]/trial-grading.tsx` (`trial_board`, `rate_trial_player`, `place_trial_player`, `publish_teams`), offers `offer-control.tsx` (`make_offer`), `app/offer/[offerId]` (`accept_offer`, `decline_offer`, `trial_offers` 0140–0142), `offer_returning_places` (0221). Mail only in `lib/mail/`. Missing: editable templates, bulk confirm/decline, deposits, conduct on accept. Suites: test-trials, test-trial-offers, test-returning-offers.
9. Consents: `consent_kind` has `code_of_conduct` (0084), `consent_documents` (versioned), `consent_acceptances`, ticked in `app/[slug]/register/register-form.tsx`. No screen where a club writes its documents. No deposit anywhere (`payment_requests`, instalments 0102, pay later 0227). Suites: test-registration, test-public-registration.
10. Partly. `players.shirt_size`/`shorts_size` (0123), `app/admin/kit/kit-screen.tsx` (`kit_list`), `kit-sizes.tsx`; gate `kit`. No catalogue, orders, payment or CSV. Suite: test-kit.
11. Partly. `app/api/export/finance/route.ts` (`finance_export`, 0143), referee pay tracker (0163/0220, `referee_pay`), `refunds` (0288). No Xero format, no casual-staff pay. Suites: test-finance-export, test-referee-payments.
12. Exists. `staff_clearances` (0120, 0169–0170), `staff_accreditations` (0253), reminders by cron (`queue_clearance_warnings`, `queue_accreditation_warnings`), `app/admin/clearances/`. Suites: test-clearances, test-safety.
13. Exists. `app/admin/season/season-screen.tsx` (`rollover_report`, `preview_season_plan`, `roll_over_season`, `preview_player_moves`, `move_players`, 0139/0197/0221/0292). Suites: test-season-rollover, test-regrading.
14. Exists. Helpers 0225, duties 0252 (`app/admin/rosters/rosters-screen.tsx`, `volunteer_gaps`, `create_ground_day`), volunteer role 0255; gate `rosters`. Suites: test-helpers, test-volunteers.
15. Exists in parts. `app/admin/saturday` (`saturday_view`, `game_day`), `app/admin/health` (`club_health`), `academy_results` (0204). Suites: test-game-day.
16. Partly. `club_health`, `academy_results`, `team_season_stats`, league CSV reports. AI is called by raw fetch with `ANTHROPIC_API_KEY` in `app/api/scan/route.ts` and `app/api/translate/route.ts`.
17. `channel_type`: team, age_group, coaches, academy_wide, direct, custom, notices, clubs, referees, stream, committee, managers. No players-only or parents-only. Private notes: `player_reports` kind `note` (0196). Suites: test-chat, test-coaches-channel, test-minor-dms.
18. `event_attendance` (0099: present/absent/late/excused + note), RSVP reasons (0111–0116), `app/calendar/[eventId]/register.tsx` (offline). No reason list, tags or per-player history screen. Suites: test-attendance, test-labels-and-reasons.
19. `events_notify_change` (0064), call off a day or ground (0101/0156, `app/calendar/call-off-day.tsx`), `notification_queue` → `lib/push/drain.ts`, followers `follower_pushes`. Suites: test-call-off-day, test-cancellations, test-notifications.
20. Exists, ungated: `event_player_stats.potm`, `potm_votes` (0202), `set_player_of_match`, `open_potm_vote`, `vote_player_of_match` (one vote per adult), `app/calendar/[eventId]/stats.tsx`. Suites: test-stats.
21. `event_player_stats` (typed in), `team_season_stats`, league `match_events` (0151) and `top_scorers` (0160). No club-wide boards. Suites: test-stats, test-match-sheets.
22. `event_videos` (0206; link or upload, bucket `match-videos`), `player_clips` (0196, links), `app/calendar/[eventId]/video.tsx`; gate `match_video`. Suite: test-matchdays.
23. Not built. `teams.kit_home`/`kit_away` (0121) are unread columns.
24. Partly. Referee appointments (0161), club-allocated referee (0191), shown on the league sheet only. No spotter. Suites: test-referees, test-concussion.
25. Club ticker `event_ticker` (0203/0218), `app/calendar/[eventId]/live.tsx` (offline via `lib/offline/*`); tournaments `fixture_tallies` (0317); line-up `lineup.tsx` (formation free text). Suites: test-live, test-no-signal, test-lineup.
26. `event_player_stats.minutes` typed in.
27. `event_lineups`/`event_lineup_players` (0125: starting/bench/out, "tell the left-out families"); league sheet eligibility (0153/0154, 0257, 0168, 0284). The club line-up does not check suspensions or concussion. Suites: test-lineup, test-sheet-rules.
28. `set_event_result` (0118/0210), league sheets and `serve_suspensions`, `suspensions`, `competition_discipline_rules` (0153/0154/0190). Suites: test-discipline, test-club-results.
29. `player_concussions` (0168), `components/concussion.tsx`; cleared only by the club; no dated stand-down. Suite: test-concussion.
30. Not built.
31. Partly. `player_reports` (0196), `app/card/[playerId]/development.tsx`; gate `development`. No goal-based plans. Suite: test-development.
32. Not built.
33. Not built (nearest: post-game mood pulse, 0204).
34. Partly. `team_lineage`/`team_history` (0279); nothing per player across seasons.
35. `app/simple/home/coach-home.tsx` only.
36. Partly. `app/[slug]/academy-page.tsx` (`public_academy`, `public_brand`), `/[slug]/register`, sponsors only on `/c/{slug}` (0205). No news, no per-club domain (`lib/site.ts`, `proxy.ts`).

Paid extras: nothing built. Stripe is Connect direct charges only (`lib/stripe/`, `app/api/payments/*`, webhook), no subscriptions, nothing on the platform's own account, no table of what a person bought.

Suites: `scripts/test-all.mjs` runs every `scripts/test-*.mjs` in name order; pass = exit 0, at least one ✓, no ✗; lends every feature (`_extras.mjs` `lendAll`); checks the demo is as found between suites. House pattern: `test-kit.mjs` (data), `test-blocking.mjs` or `test-simple-home.mjs` (browser, puppeteer-core, cookie `sb-<ref>-auth-token`).

## Two briefs of the same day that run beside this one

### Club desk (Joey, 20 Dec) — builder running; design in `design/club-desk.dc.html`

> CLUB DESK (desktop layout). On screens 1024px and wider, owners, admins, committee and organisers get a desktop layout; phones stay exactly as they are. Match the "Club desk" design (Squadroom Website canvas, Desk artboard):
> 1. Left rail in the club's colours with crest: This week, Chat, Teams & people, Fixtures, Registrations, Money, Competitions, More. Counts on items that need action. A Coach Pro card at the bottom if not switched on.
> 2. Top: a "Do anything" bar (⌘K): type a task in plain words ("message U12 parents", "add a team", "who owes?") and it opens the right screen pre-filled, or runs it after one confirm. Plus a "+ New" button and the person's avatar.
> 3. Greeting with today's date and one line: how many things need you.
> 4. This week: a 7-day board (Mon–Sun), today outlined, each training, game and event as a chip coloured by type, showing time, place and "in/expected". Click a chip to open it.
> 5. Club pulse: four bars: answered this week, on PlayFootball, fees paid, coaches' checks current.
> 6. Where your teams play: a card per league/tournament with ladder position, gap to top, next game; gala days show teams entered and how many families follow.
> 7. Right column, Needs you: each item with its action button in place (Approve all, Send a reminder, Nudge the ones who haven't answered, Enter results). Weather warning when rain is likely at a ground this weekend, with Close the ground. Latest club chats.
> 8. Organisers get the league version: this weekend by ground, results to enter, referees missing, clubs entered.
> Run the suite, screenshots at 1440 and 1024 in .shots/desk/, deploy once green, commit and push. Don't stop to ask.

### Analysis Pro, two ways to buy (Joey, 20 Dec) — queued to start when the match board (25–26) lands; migrations 0490–0495

> ANALYSIS PRO, two ways to buy (Joey, 20 Dec). Parents still never pay for anything core; Analysis Pro is the only optional upgrade.
> 1. CLUB: Analysis Pro per team (this is "Coach Pro"), added to the club's Squadroom bill. Every coach and family in that team gets it, free to them.
> 2. PARENT: Analysis Pro per child (monthly or per season, price as a setting) when their child's team doesn't have it. Unlocks for that child: minutes, goals/assists/cards, match timeline, highlights, development plan view, season and career record, and parent-run match logging from the sideline (like the original Analysis Pro app). Works even if the child's club isn't on Squadroom.
> 3. Payments for parents: Apple In-App Purchase in the iPhone app, Google Play Billing in the Android app, Stripe on the web. One entitlement per child, shared across all three. Restore purchases supported.
> 4. No double paying: if the club adds Analysis Pro for the team, the parent's subscription is cancelled automatically and refunded pro rata (web) or they're told how to cancel (Apple/Google), with a message.
> 5. Paywall is one calm line plus "Upgrade" on the locked screen, never a pop-up; nothing core is ever locked.
> 6. Platform admin shows Analysis Pro revenue split: clubs vs parents vs store fees.
> 7. docs/APP_STORE.md: note the in-app purchase products to create in App Store Connect and Google Play Console, for Joey.
> Suites for each path (club, parent web, entitlement sharing, auto-cancel). Deploy once green, commit and push. Don't stop to ask.

An "events prompt" Joey mentioned is queued for after the hiro work; its text has not been received.

### Look + player accounts 13+ + player highlights (Joey, 20 Dec) — queued; migrations 0500–0519

"Do after the sign-in work": no sign-in brief has been received in this
session, so this waits behind the hiro order and starts when the tree is
quiet (Part A restyles every screen and would collide with every builder).
The desk's second design is saved as `design/club-desk-v2.dc.html` (top
tabs, a matchday strip on the club's colour, To do / Club health /
Scoreboard). Existing ground for Part B: `player_logins` (0215: 13 and over,
their own email and a guardian's approval).

> LOOK + PLAYER ACCOUNTS 13+ + PLAYER HIGHLIGHTS (Joey, 20 Dec). Do after the sign-in work. Commit and push after each part, deploy each once green (weekdays). Don't stop to ask.
>
> PART A — SQUADROOM LOOK (visual only, every screen, phone and desktop, all roles, light and dark). Must not be mistaken for hiro (dark navy/black + gold, rounded cards, soft rounded font, left sidebar).
> 1. Colour: Squadroom has no colour of its own — black #0B0B0C, white, paper #FAFAF8, greys. The club's colour is the ONLY accent, with automatic readable text on top. No gold anywhere. Orange only for "needs you" counts.
> 2. Type: Barlow Condensed 700 capitals for headings, scores, times and big numbers (scoreboard feel); Inter for the rest.
> 3. Shape: 4–6px corners, thin 1px rules not shadows, a 4px top rule on key panels; square-ish solid buttons.
> 4. Signatures: the matchday strip (week as day tiles on a club-colour band), scoreboard rows for every game, fixture cards like match tickets. Club desk follows design/club-desk-v2.dc.html.
> 5. One thin-stroke icon set, no emoji. Motion 150ms, off with reduce-motion. Dark mode true black, contrast checked for every club colour.
> 6. All of it as design tokens + docs/DESIGN.md.
> Before/after screenshots (Home, Fixtures, Chat, Teams, a game, tournament wizard, desk; owner, coach, parent; light and dark; 375 and 1440) in .shots/look/.
>
> PART B — PLAYER ACCOUNTS 13+ (replaces "children never have accounts": under-13s still never do). Club switch "Player accounts (13+)", OFF by default.
> 1. Who: only players 13+ by date of birth on record; the club switch must be on AND a linked parent approves. Either can revoke. At 18 it becomes a normal adult account.
> 2. How: parent taps "Give Leo his own login", enters the teen's email or mobile; teen gets an invite, sets a password (or Google/Apple), lands on their own Home.
> 3. A teen can: see their fixtures and training, answer Going/Out (parent sees and can change it), use team chat, vote Player of the Match, log training effort (RPE), see their own stats, development plan and highlights, follow teams, and CREATE HIGHLIGHTS (Part C).
> 4. A teen cannot: pay, register, change their details, see medical notes or anyone's contact details, see club admin, or be in a private chat with any adult (guardian rule stays); teen-to-teen private messages off too. No ads, no tracking.
> 5. Parent keeps full control and sees everything the teen sees and answers.
> 6. Players-only team chats always include at least two staff with Working With Children Checks.
>
> PART C — PLAYER HIGHLIGHTS (for teens 13+ and for parents of younger players)
> 1. Make a highlight: from the game's match video (trim start/end) or by uploading a clip from the phone (max 60 seconds, size capped, compressed on upload). Tag the game, minute and what it is (goal, assist, save, skill, defending), add a short note.
> 2. Who sees it: the player, their parents, and the team's coaches/staff only. Never public, never other families, unless a coach chooses "Share with the team".
> 3. Coach review: coaches get a "Highlights to review" list on their Home (and the desk). They can watch, react, leave feedback, and add it to the player's development plan. Feedback is visible to the player AND their parents; no private coach–player thread.
> 4. Coach can hide or remove any clip; anyone can report one; the welfare officer sees reports.
> 5. Highlights build the player's season reel and career record (Analysis Pro adds the full reel and stats; basic highlights free when the club has Match video on).
> 6. Under-13s: the parent makes the highlight for them; same review flow.
> 7. Update /privacy and /terms drafts for 13–17 accounts and player-made video (consent, storage, deletion), marked FOR LAWYER REVIEW. Note the App Store age rating in docs/APP_STORE.md.
> Suites: under-13 refused, no parent approval refused, switch off refused, teen can't open a private chat with an adult or see contact details, clip visible only to player/parents/staff, coach feedback visible to parents, coach can remove, turns adult at 18. Screenshots at 375px in .shots/teen/ and .shots/highlights/.
