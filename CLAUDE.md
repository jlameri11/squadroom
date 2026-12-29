@AGENTS.md

# Squadroom

Multi-tenant group chat, fixtures and RSVPs for youth football academies.
NRIFA (Sydney) is the first customer; the product is multi-academy from day
one and is meant to reach hundreds of academies.

## Rules

- **Squadroom is separate from Fixturefeed. Never use Fixturefeed's code,
  Dribl's API/match centre, Dribl ids or any Dribl data in Squadroom. All
  fixtures, teams, players and results come from leagues, academies and
  coaches entering them in Squadroom, or from a league exporting its own data
  to us. Squadroom must be able to run a whole competition (starting with the
  SPL) without Dribl.**
  - How this squares with the importer, which must not be read as a loophole:
    the importer only ever reads **a file a club or league exports from its
    own account and hands to us**. Squadroom never reaches into Dribl — no
    API, no scraping the public Match Centre, no Fixturefeed code. A league
    that switches to us stops producing those files and nothing downstream
    cares.
  - `events.external_ref` and `teams.external_ref` hold **whatever a league
    calls a game or a squad in the file it gave us**, which is what makes a
    re-import update a moved game instead of duplicating a season. They are
    not a dependency on Dribl: a league running in Squadroom populates them
    itself, and a league that never exports anything leaves them null.
  - **DECIDED 29 Oct 2026, by Joey, and not to be relitigated:** the importer
    and the `external_ref` columns **stay**. Importing a file that a club or
    league exports **from its own account** and gives us is allowed.
    **Never fetch anything from Dribl directly** — no API, no Match Centre,
    no scraping, no Fixturefeed code. The line is the handover: a human
    exports their own data and hands it over. We never reach across.

- **Pricing, Joey's rule (30 Oct 2026, refined 3 Nov 2026): core Squadroom
  is paid by clubs, academies and leagues, and is never charged to
  parents.** Optional paid extras — Analysis Pro is the first — can be
  bought by any individual account (a coach, a parent), on their own
  behalf, through the website first (Stripe); pricing is Joey's. Do not
  build Squadroom billing or plans for the core yet (`SQUADI_INTEL.md` §6E
  is open); B-06 stays unbuilt until Joey prices it. A parent's payment to
  their club goes to the club in full; there is no code path that could
  add our fee to it (see 0065, below). An extra's purchase is a separate
  product on a separate code path, never a line on a club's invoice to a
  family.

- **PlayFootball and Circular 26-02 (FA, 1 Oct 2026).** For any affiliated
  club, program or competition the order is **PlayFootball first, Squadroom
  second**: a program can require official registration, and Squadroom
  blocks approval until a human at the club has confirmed it. We capture
  the FFA number and FIFA ID, import the club's own PlayFootball **export**
  to tick statuses off, and remind the club to disclose every fee in
  PlayFootball. **Never log in to PlayFootball and never scrape it** — the
  only thing that crosses is a file a club admin downloads from their own
  account. R-18 is the build; R-14 is the status.
  - **PlayFootball first, Squadi-style but smoother (Joey, 16 Nov 2026;
    0284).** A club (`academies.requires_playfootball`, Settings → Club) or a
    program (`requires_official_rego`) that requires it shows a **Step 1
    screen before anything else** — "Register in PlayFootball → come back
    here", a button to the club's PlayFootball page (`playfootball_url`, a
    `playfootball.com.au` address, else their club search) and "I've done
    it", remembered per phone (`components/playfootball-first.tsx`). Step 2
    is short: an account, the child **claimed from the club's latest
    PlayFootball import** (`playfootball_rows`, kept by
    `import_official_status`) by name + birthday + **FFA number together**
    (`claim_playfootball_child` — all three, so the list is no oracle), then
    only what the import does not have: emergency contact, consents, kit
    size. Never re-ask what the import has. A child not in the import is
    **let in as PlayFootball pending** — approval no longer waits (the 0162
    gate sets `pending` instead of refusing); **the team sheet is the gate**
    (`ineligibility`), cleared by the next import. The family is chased
    weekly (`queue_official_rego_reminders`, game or no game) and the
    Registrar reminded weekly to import while anyone is pending
    (`queue_playfootball_import_reminders`, 06:25 Sydney). The club's fees
    read as **club extras** (`fee_kind`), never a second registration fee;
    the registration fee is PlayFootball's. Clubs that do not require it see
    none of this. The Registrar (not a coach) reads and confirms the queue
    since 0284. `scripts/test-playfootball-first.mjs`.

- **Design rules** (from what users say they hate about Squadi and Dribl,
  `SQUADI_INTEL.md` §6D; check each on every new screen):
  - Everything works on the phone. No "do it on the website". No screen is
    desktop-only, and nothing is hidden behind a hover.
  - One flow for families. A profile is clearly the **child's**, not the
    parent's; a parent edits their own child's photo and details.
  - A notification opens the exact item, never a home screen.
  - Ladder audit: tap a ladder row to see how every point was earned,
    adjustments included, with reasons.
  - A sanity check before publishing a generated draw: empty slots,
    travel, double headers; and the draw rule (Joey, 15 Nov 2026): **a
    club with several squads on at once is fine** (different teams,
    different coaches — NRIFA plays four games at 9:10). HARD: the same
    coach or team manager is never drawn into two games that overlap,
    counting half an hour's travel between grounds (`staff_clash`, 0276;
    the generator, the pitch fit and a reschedule all keep it). SOFT: a
    family with children at two grounds at once is a warning on the draw
    check, kept down where possible — never a refusal.
  - Ask for selected photos only, never "all photos".
  - Support: fast human replies, a match-day hotline, staged rollouts
    (pilot one division first), and never blaming an organiser publicly.
  - Transparent, published pricing. A family sees one clear total, never
    stacked fees.

- **Deployment, Joey's rule (replaced 2 Nov 2026; the weekly Sunday slot
  is gone).** Production deploys **only when a major milestone is complete
  and the full tests pass**, and **never on a Saturday or Sunday** (match
  days). **Exception: an urgent security fix deploys immediately.** Every
  deploy is noted in `docs/NIGHT_LOG.md` (Deploys table) with the date and
  what it includes; a deploy that could not happen is logged there too with
  why. If `NETLIFY_AUTH_TOKEN` is missing from `.env.local`, it goes under
  NEEDS JOEY and the milestone's deploy waits.
  - Pushing to GitHub is not deploying. The remote is a backup; production
    moves only by the rule above.
  - **Deploy hygiene (Joey, 10 Nov 2026).** The 9 Nov deploy bundled
    `.env.local` into `.netlify/functions-internal` — Next's standalone
    output copies the project's env files for the server to read at runtime
    and the Netlify runtime ships them — so every secret on the laptop,
    including the tools-only `SUPABASE_ACCESS_TOKEN` and
    `NETLIFY_AUTH_TOKEN`, went up with the app. **Deploy only through
    `npm run deploy` (build + scan, uploads nothing) and `npm run
    deploy:prod` (`scripts/deploy.mjs`).** It hides every env file for the
    build so the only variables are Netlify's, scans the bundle for any env
    file, any local secret value and any tools-only assignment
    (`scripts/check-bundle-secrets.mjs`), and refuses to upload on a hit.
    The app's runtime variables live in Netlify's environment settings
    (`node scripts/deploy.mjs --sync-env` copies the allow-list from
    `.env.local`, with `NEXT_PUBLIC_SITE_URL` set to the site, never
    localhost); tools-only secrets are never set there and never in a
    build. Never run `netlify deploy --build` by hand. **The upload is the
    one-step `deploy --prod --build` inside the script** (11 Nov 2026):
    `deploy --no-build` after a separate build published the raw `.next`,
    not the runtime's `.netlify/static`, and the live site came up with
    no stylesheet while every status code read 200. **After every deploy
    run `node --env-file=.env.local scripts/check-live.mjs`** — it opens
    the live Home with a real session and checks the page is styled; a
    curl of the HTML proves nothing about the assets.

- **Session logging (Joey, 2 Nov 2026).** Whenever a session stops, record
  in `docs/NIGHT_LOG.md` **when it stopped and why**: finished, waiting on
  Joey, an error, or the usage limit. An overnight run also leaves a morning
  summary at the top of the file.

## Product direction (Joey, 2 Nov 2026)

1. **Customers: academies, clubs AND leagues.** Academies and clubs are the
   main business. Leagues (starting with the SPL) are the shop window that
   brings academies in. Parents never pay.
2. **Navigation is easy for four roles:** parent, coach, owner / club admin,
   league organiser.
   - **The same 5 tabs for everyone.** Each role's Home shows only its
     priorities:
     - **parent:** the kids' next games · "needs you" (RSVP / payment / form)
       · the latest announcement
     - **coach:** the next event · non-responders · unread chat
     - **owner:** registrations waiting · who owes · today across all teams
     - **league organiser:** this weekend · missing team sheets · unfilled
       referees · disputes
   - **Hide, don't grey out,** what a role doesn't need.
   - **One-tap switch** for people with several roles.
   - **Each role's top 3 jobs are reachable in 2 taps or fewer** from Home,
     and an automated test per role proves it (`scripts/test-role-nav.mjs`):
     - **parent:** RSVP · team chat · pay
     - **coach:** post · availability / squad · attendance
     - **owner:** approve registrations · chase payments · message everyone
     - **league organiser:** change the draw / call off a day · appoint
       referees · resolve results
   - Every role gets a 375px light/dark walkthrough when its Home changes.
3. **Deploys:** see the Deployment rule above — milestone complete + full
   tests green, never Sat/Sun, security fixes at once, every deploy logged.
4. **Session logging:** see the Session logging rule above.

## Decisions already made — do not relitigate

- **Client-first architecture.** All authorisation lives in the database, not
  in server components or route handlers. This is what keeps a Capacitor
  native build viable later: the same API, subject to the same rules.
  - **Discipline that makes the Capacitor build cheap: pages stay THIN.** A
    `page.tsx` fetches and passes props; every piece of UI lives in a
    client component that takes those props. Capacitor cannot run server
    components, so anything rendered directly inside one has to be rewritten
    for native. Keep that surface to a handful of thin wrappers.
  - The service-role routes can NEVER ship inside a Capacitor bundle - that
    is a file on someone's phone, and the key bypasses every policy. There
    will always be a server: Netlify now, or Supabase Edge Functions later.
- **Shared schema, isolated by RLS.** Never schema-per-tenant. Every table
  carries `academy_id`; child tables use composite foreign keys against
  `(id, academy_id)` so a cross-tenant row cannot be written.
- **RLS helpers live in `app_private`**, which PostgREST does not expose.
  Never define one in `public` — that publishes it as a REST endpoint.
  Policies call them as `(select fn(...))` for per-statement evaluation.
- **Region is ap-southeast-2 (Sydney), permanently.** Australian children's
  data. A Supabase project's region cannot be changed after creation.
- **One deployment serves every academy.** Branding is data
  (`academies.primary_colour`, `logo_url`), never a per-tenant build.
- **Squadroom does academy registration and runs its own competitions. Only
  OFFICIAL registration is Dribl's.** A player must be registered in
  PlayFootball to be eligible, and that is governance, not software — the
  failure mode is a child being ineligible on a Saturday. So Squadroom never
  does official registration; R-14 tracks its status and no more. Everything
  else is ours: enrolment, details, consents, fees, squads, draws, results,
  discipline. And **Squadroom must be able to run a whole competition without
  Dribl** (M9), starting with the SPL.
  - Replaced the old wording on 29 Oct 2026. It used to read "Dribl is the
    source of truth for registration and fixtures; Squadroom is the
    communication layer", which is no longer true of either half and was
    leading a bullet whose own sub-points contradicted it.
  - What still stands from it, unchanged: don't replace Dribl where Football
    NSW mandates it, don't ask a coach to type a draw twice, build an
    importer rather than an integration, and never scrape the Match Centre.
  - Dribl has no public API. **Corrected 29 Oct 2026:** the old note here said
    "no ICS feed (checked Aug 2026; calendar sync moved behind a paid tier)",
    which is out of date — **Dribl shipped Google/Outlook calendar sync on 19
    Oct 2026** (v4.1.7, matches only). It changes nothing about our approach,
    because sync out of Dribl into a parent's calendar is not a way to get
    data into Squadroom, and we do not fetch from Dribl anyway. Our own feed
    still wins on merit: it carries training, socials and tournaments, per
    family, not just matches.
  - The only way data comes in is unchanged: the club-admin export, which a
    human runs on their own account — Events → filter → Export → Events →
    download a spreadsheet.
  - So: build an importer, not an integration. Do NOT scrape the public Match
    Centre - fragile and almost certainly against their terms.
  - **Built at `/admin/import`, with no fixed column mapping at all.** It
    reads whatever headers are in the file, SUGGESTS a mapping, and a human
    confirms it before a row is written. That honours "never guess the
    mapping" without needing a sample file, and survives Dribl renaming a
    column — or a league secretary's own spreadsheet.
  - Suggestion scoring is GLOBAL, not field-by-field in list order. The first
    version walked fields in order, so `title` (matching "match") claimed a
    column called "Match Id" on a prefix before `external_ref` could claim it
    on an exact match — and that column is what stops a re-import duplicating
    a season.
  - `events.external_ref` is unique per academy and makes re-import safe: a
    moved game moves, it does not appear twice. With no id column in the file
    it falls back to team + kick-off, because one team cannot play twice at
    the same moment.
  - Dates are read DAY first. Australian d/m/y and American m/d/y are
    indistinguishable for the first twelve days of every month, so the
    preview shows the reading and a human can catch it.
  - Never `toISOString()` a spreadsheet date. A local midnight in Sydney
    becomes the previous day in UTC, which moves every Saturday game to
    Friday.
  - **The other clubs' games in a file are the division table, never
    events** (F-05, 0228). A row where neither side is ours is kept in
    `imported_games` for `division_table`, and is not imported into any
    calendar. The division is the connected set of teams around our
    squad's league name (`teams.external_ref`), not a guess from names.
  - Do NOT try to replace Dribl for association competition. Football NSW
    mandates registration there for eligibility, insurance and age
    verification - that is governance, not software, and the failure mode is
    a child being ineligible on a Saturday.
- **Self-run competitions are entirely ours, and that is the second product.**
  Tournaments, gala days, trials and camps are in nobody's mandate. NRIFA
  already runs a full one in Excel: 21 teams, 3 groups, 63 games across 4
  fields, ladders on 3/1/0 with GD then GF, cross-group finals seeding.
  Tournament Mode replaces that spreadsheet.
  - The 21 team names are other academies. Running a tournament in Squadroom
    puts ~20 academies' coaches and parents in the product in one day, which
    is the acquisition channel - visiting coaches get real access to their
    own team's fixtures and results.
  - Schema gap to close before there is data: `competition_teams` points at
    OUR teams, but a tournament is mostly teams that are not ours. Entries
    need to accept an external named club too.
  - The hard parts are not the UI: round-robin generation constrained by
    fields and slots, clash avoidance, byes for odd groups, who may enter a
    score, and head-to-head tie-breaks (the spreadsheet punts those to a
    human on the day).
- **NRIFA brand**, taken from the crest SVG, not eyeballed:
  navy `#202842`, mid navy `#3D4A6D`, gold `#EFBD5B`, white.
  Crest lives at `public/brand/nrifa-crest.svg`.
- **A competition SPANS tenants; an academy does not own it.** SPL Season 3
  is run by a league, entered by many clubs, each bringing their own coaches
  and parents. `competitions.organiser_id` is the running organisation;
  `competition_clubs` are the entered organisations; `competition_entries`
  are teams in a division, and `team_id` is NULLABLE so a club that has not
  signed up is just a name on the draw.
  - **The rule that must never be blurred: being in a competition together
    lets you see the DRAW, not each other's PEOPLE.** No policy on members,
    players or the directory mentions competitions, and none ever should.
    Proven by the cross-club isolation test.
  - **One exception, at Joey's word (5 Nov 2026): a competition's Notices**
    (0212–0213). The league speaks to everyone in its competition — the
    entered clubs' owners, admins and coaches, the families of the entered
    teams, its referees — in one read-only channel, to Everyone or to Club
    staff only. What the rule protected is kept, and must stay kept:
    membership is worked out from the competition (`notices_standing`),
    never stored as channel_members rows, so nobody in it can list, mention,
    react to or see "typing" from anybody else; no replies; the league gets
    "Seen by N of M", a count, never names; club-staff notices, their
    pushes and their files are invisible to families by policy. Anything
    new that reads messages as its definer must apply `audience` itself
    (channel_messages had to, test-rls 116). A league never sees another
    club's families' email addresses (0214).
  - **The second exception, at Joey's word (9 Nov 2026): the organiser
    groups** (0234–0235, L-30, D-7). A competition's "Clubs" room is the
    league's staff and the head (owner or admin) of every entered club,
    two-way; "<League> Referees" is the organiser's staff and its referees;
    a league member and a head may open a direct chat
    (`open_competition_direct`), never with a family or coach, never head
    to head. Membership is computed (`clubs_standing`, `referees_standing`,
    `group_people`), never stored — the 0213 trigger refuses member rows
    for every computed room — so entering or leaving a competition moves
    people in and out by itself. Anything that lists a channel's people or
    recipients must go through `channel_recipients` / `group_people`, not
    `channel_members`, or a computed room is empty to it (pushes do; read
    receipts and @mentions deliberately do not). Read state for the three
    computed kinds lives in `notice_reads`. `public.competition_contacts`
    is 0048's older list for the invite page and the export; the People
    card's function is `competition_people`.
  - `fixtures` belong to the competition, so a moved game moves once for
    everyone. A trigger mirrors each fixture into an ordinary `events` row
    per involved club, so RSVPs, reminders and channel cards work unchanged.
  - `events.competition_id` is the ONE relationship that crosses the tenant
    boundary, and so it is the one plain (non-composite) foreign key in the
    schema. The composite pattern asserts same-tenant, which is false here.
  - Ladders are computed, not stored: 3/1/0, GD then GF. Head-to-head is
    deliberately NOT applied - it needs a mini-league between tied teams, and
    guessing is worse than showing them level for the organiser to rule on,
    which is what the spreadsheet does today.
- **`academies` means ORGANISATION.** Academy, one-team club, school or
  league, separated by `type`. The name was kept because renaming would touch
  every policy, helper and FK for no behavioural gain.
- **A competition is the container above events**, not a parent event.
  `competitions` (SPL Season 3, Spring Gala Day) + `competition_teams`
  (which of our teams is in which division) + `events.competition_id`.
  A container has no kick-off time, no venue and nobody RSVPs to it, so
  making one row serve both meanings would put a nullable starts_at on every
  fixture. The same shape covers a months-long season and a one-day gala.
  - Division names ("U8s Championship", "Premier") belong to the organiser,
    not to us. Free text on purpose - do not build a divisions table.
- **Safeguarding defaults are the restrictive ones.** Parent-to-parent DMs
  off, parent phone numbers staff-only. Both are per-academy settings.
- **Every account has an email, and a child's login needs a parent's yes**
  (Joey, 5 Nov 2026; 0214–0215).
  - The email lives in `account_emails`, beside the sign-in address, never in
    it: a phone-joined parent signs in through a placeholder made from their
    number, the claim routes find them by it, and replacing it mints an empty
    account. Asked when joining (beside the mobile), at registration, and once
    on the next open of an account without one (`EmailGate`: no skipping).
    Any address; never matched to PlayFootball. Confirmed by a one-tap link.
    Readable by its person and their own organisation's owners and admins
    (`member_emails`), nobody else; a league never sees another club's.
  - "Send me news and offers from Squadroom" is separate, unticked, never
    required, stored with its time, every change kept (`news_consents`).
    Club and league notices never need it.
  - Children: under 13, never an account — the parent manages them. 13 and
    over: their own email AND a guardian's approval (`player_logins`:
    invited → waiting → approved), and no other route; the database refuses a
    player membership, link or squad place without it. This replaces S-06's
    "nobody under 18 has an account" (0078). 0076 still brings guardians into
    any private chat with a child.
- **One account for everyone (Joey's sign-up brief, 12 Nov 2026; 0272).**
  This replaced "parents never see a signup screen". Every way in — a
  coach's link, QR or code, a club's own sign-up, a public registration —
  goes through **Create account**: first, middle (optional) and last name,
  email, mobile (+61 unless another code is typed), a password of at least
  8 with a show/hide eye and no other rule, the terms line under the one
  button; then a **six-digit code to the email** (`email_codes`: ten
  minutes, five tries, a resend after thirty seconds, five an hour). Nothing
  opens before the code: the password stays in the browser and is set only
  when the code proves the address (`/api/account/confirm`), so an account
  nobody confirmed signs nobody in whatever the mailer settings. Then
  straight back to where they started (`next`). Signing in: email and
  password, "Email me a code instead", "Forgot password" (reset by code);
  owners, admins and league staff still get the two-step code after it.
  - **Coach approval still decides membership.** A join request is made
    signed in and carries its account (`join_requests.profile_id`); the
    coach approves and the membership rows are written — nothing is minted,
    no secret travels. The claim routes stay for requests made before the
    brief and now mint for the account's own sign-in address, read from the
    account, never guessed from a phone (0214's hazard).
  - **Names are three parts.** `profiles.first_name`, `middle_name`,
    `last_name`; `full_name` is kept in step by a trigger whichever is
    written, so the 131 migrations and 44 files that read it are untouched.
    Existing names were split on the last space and the odd ones flagged
    (`name_check_needed`) for the club to check on Admin → Members.
  - **Whether a person has set a password is `user_settings.password_set_at`,
    never `auth.users`.** Supabase gives an account made without a password
    a random hash nobody knows, which looks exactly like a real one.
    Everything that sets a password records it (the account routes,
    `mark_password_set` from the screens, the demo seed, `_auth.mjs`).
    An account with a real sign-in address and none is asked to set one on
    its next sign-in, above every page; "Not now" once (`defer_password`).
  - A phone-joined parent who signs up with the address they gave their
    club (`account_emails`) gets THAT account — proving the address claims
    it, the real address becomes the sign-in — and never a duplicate; a
    mobile already on an account is never taken over by whoever types it.
  - A suite makes its people through `scripts/_account.mjs`
    (`createAccount`: a demo address, whose code comes back in the response)
    and posts with the session it gets; the public request routes refuse
    without one.
  - Still true: never let a bearer token post messages before approval binds
    it to an identity — in a product about children, "who sent this" must
    have a real answer; and session minting is server-side with the
    service role, the one sanctioned exception to client-first, with its
    own tests. Under-13s never get an account (0215, unchanged).
- **Contacts are picked, never synced.** There is no bulk address-book
  upload and there must never be one. A coach's phone holds people with no
  relationship to the academy; putting them on our servers is a Privacy Act
  problem and exactly the kind of thing that ends a product built around
  other people's children. The OS picker returns only what the coach chose,
  and nothing is sent until they confirm on a review screen.
  - `lib/adapters/contacts.ts` — web uses the Contact Picker API, which is
    **Chrome-on-Android only**. Safari has no equivalent. `isSupported()`
    must be checked before the button is rendered; iPhone falls back to
    pasting numbers until the Capacitor plugin lands in phase 8.
  - `normalisePhone` returns '' rather than guessing. A half-parsed number
    silently invites a stranger into a channel full of children.
- **SMS is reserved for one case: a match cancelled or moved inside 24
  hours.** Everything routine - announcements, new messages, RSVP nudges,
  24h reminders - is in-app and web push. Recurring SMS fallback was costed
  at roughly $4k/week at 300 academies and cut for that reason.
  - Because of this, the iOS web-push hole matters more: notifications only
    work once a parent installs the PWA. That is an argument for bringing
    the Capacitor phase forward if the NRIFA pilot shows poor reach.
- **Push is sent by a Netlify function, woken by the database.** The sending
  needs the service-role key, which can never ship inside a Capacitor bundle,
  so it stays server-side permanently. What changed is who starts it.
  - `netlify/functions/push-now.mts` is called by a pg_net trigger the moment
    something is enqueued, authorised by `PUSH_WAKE_SECRET`. A parent gets a
    message in about a second.
  - `netlify/functions/send-push.mts` runs every five minutes as a SAFETY
    NET, for the times the wake-up never lands. Both share `lib/push/drain.ts`
    — Netlify will not let a scheduled function be invoked over HTTP, which
    is why they cannot be one file.
  - It used to be one function on `* * * * *`: 43,200 invocations a month,
    almost all finding an empty queue, and it had eaten roughly half the
    Netlify allowance before the product had a single real user. Measure
    what a cron costs before choosing its interval.
  - The trigger is statement-level and debounced to one call per 15s, so an
    announcement to 300 parents wakes it once. It skips notifications
    scheduled for later, or a nightly reminder sweep would wake it for
    nothing.
  - After changing the site URL or rotating the secret, run
    `node scripts/configure-push-wake.mjs`. The database stores the endpoint
    in `app_private.config`, which nothing but the service role can reach.
  - Notifications are ENQUEUED by a database trigger, never by the client. A
    client that forgets - or a native app, or a script - would silently stop
    notifying anyone.
  - A 404 or 410 from a push endpoint means the browser discarded the
    subscription. Retire it rather than retrying, or the queue silts up.
  - Quiet hours DELAY a message rather than dropping it. They do not apply to
    announcements or event reminders - those are what the exception is for.
- **Calling a game off notifies everyone who can see it, and cannot be muted.**
  `cancelled_at` used to be set with nothing sent at all — the fixture went
  grey and a family who did not open the app drove to the ground. The trigger
  is `events_notify_change`.
  - It goes to the whole team, NOT to those who RSVP'd. Reminders follow the
    register, which is right for "your kid has a game tomorrow"; the family
    least likely to have answered is the one most likely to turn up anyway.
  - Quiet hours do not apply, and there is deliberately **no setting to turn
    it off**. Everything else in the product can be muted because everything
    else is someone else's business. An opt-out here would only ever be
    discovered on a wet Saturday.
  - Inside 24 hours it sets `escalate_sms`, which is the one case Twilio was
    kept for. The flag is set by the trigger and never by a client — a text
    costs money and arrives whether or not anyone wanted it.
  - The reason is part of the message. "Wet weather" and "forfeit" are
    different things to somebody already loading the car.
- **Never assert on a global count of `notification_queue`.** pg_cron queues
  reminders for other events every five minutes, so a test that counts every
  `event_reminder` row is measuring the whole database. `test-reminders`
  passed for months that way and then failed the day another test created a
  fixture twelve hours out. Scope to `payload->event_id`.
- **Twilio is not needed to build or pilot.** Add it for late-change alerts,
  or when onboarding an academy whose owner does not know every family.
- **Screenshots are read by a model; nothing else about them is.** `/scan`
  sends a fixture screenshot to Anthropic and gets back local date and clock
  time strings exactly as printed. It is never asked for a UTC timestamp - it
  would produce one, confidently, an hour out across a daylight-saving
  boundary. `create_scanned_events` applies the academy's timezone in
  Postgres, resolves a missing year, and fixes a finish time that crosses
  midnight.
  - **`events.private_to` is a fourth visibility rule** on a table that had
    three. A parent's scan is theirs alone. It must be honoured in all four
    readers: the `events_select` policy, `app_private.can_read_event`,
    `my_upcoming_events`, and `calendar_feed_events`. Miss one and a family's
    schedule appears in someone else's list.
  - **A FOR ALL policy is also a SELECT policy.** `events_write` was FOR ALL,
    and permissive policies OR together, so its "staff may touch any event"
    clause silently beat the private_to filter and a coach read every private
    event. Split into events_insert / events_update / events_delete. Never
    write FOR ALL on a table whose read rule is narrower than its write rule.
  - Asking to share with a team is a request, not a grant: the function
    re-checks coaching rights and quietly makes it private otherwise.
  - Images live in a private `scans` bucket for seven days, then
    `netlify/functions/purge-scans.mts` deletes the file and blanks the path.
    The scan row and its `raw` response outlive the picture, because when a
    parent says the time came out wrong that is the only way to tell whether
    the model misread it or our own date handling did.
  - The consent line is on the upload screen, above the button. Buried
    honesty is not honesty.
  - Needs `ANTHROPIC_API_KEY`. Without it the page says the feature is off
    rather than failing halfway through an upload.
  - **This is the first feature where a user can spend the owner's money.**
    Ten images per upload, twenty per person per rolling 24 hours, and a
    $20/month hard cap at Anthropic. The per-person limit is a trigger on
    `event_scans`, not a check in the route — the client holds a real
    session and can insert directly, so a limit in a route handler is one a
    determined person walks around.
  - The hard cap is the budget protection; the per-person cap exists so the
    hard cap is never what stops us. When a provider cap trips it fails for
    everyone at once, including the coach posting Saturday's draw.
  - About 2 US cents a screenshot (~3,000 image tokens at 2200px, plus
    instructions and the reply). Downsizing further would save money and
    cost accuracy, and a fixture read an hour wrong is worse than none.
- **Payments use Stripe Connect Express with DIRECT charges** — the charge is
  created ON the academy's connected account, so money lands in their balance,
  their name is on the parent's statement, and Squadroom is never in the flow
  of funds. Destination charges would route it through us and make us liable
  for every dispute about a kit order in a suburb we have never been to.
  - **The webhook is the only thing that may mark a payment paid.** There is
    no insert or update policy on `payments` for anyone, including owners. A
    browser returning to `/payments?paid=1` is a claim; Stripe's signed event
    is a fact. Proven by test: neither a parent nor the owner can write a row.
  - Signature verification on the raw body is the whole security model of the
    webhook. Parsing first and re-serialising changes the bytes and it will
    never verify.
  - **The amount is read from the database, never the request body.** Taking
    a price from the client is how somebody pays 50c for a $50 gala day.
  - `checkout.session.completed` does NOT mean paid — check `payment_status`.
    BECS direct debit completes the session days before the money arrives.
  - **A bank debit clearing is `processing`** (B-08, 0226): completed with
    the payment unpaid sets it, `async_payment_succeeded` pays it,
    `async_payment_failed` fails it, an expiry cannot undo it. It is owed by
    nobody (Home, who-owes, reminders, the quote, the checkout, vouchers,
    withdrawals all treat it as settled) and paid by nobody (the family sees
    "Clearing", the club "bank payment clearing"). Anything new that reads
    `payments.status` treats it as neither — `status = 'paid'` alone is a
    bug. Checkout offers BECS only when `academy_billing.becs_enabled`,
    which is read back from Stripe's capability, never set by hand.
  - **A promise is not a payment** (B-08, 0227). "Pay later by a day" is a
    `payment_promises` row the family makes through `promise_to_pay`; it
    changes the chasing (the 0193 sweep holds until the day, nudges the day
    before, then resumes) and what the club sees beside the name — never
    what is owed. Nothing reads it as money.
  - Amounts are integer cents, never a float. Dollars typed in the UI are
    `Math.round(x * 100)`: 49.9 * 100 is 4989.999999999999.
  - **Squadroom charges CLUBS, never parents.** Revenue is `academies.plan`;
    a parent's payment goes to their club and we take nothing from it. There
    is deliberately no application-fee column and no code path that could add
    one — 0065 removed `platform_fee_bps` rather than leaving it at zero,
    because a dormant skimming mechanism is one somebody switches on later in
    a hurry, and the first anyone hears of it is a parent seeing $45.90 where
    the coach wrote $45. Changing this must be a migration and a conversation.
  - Platform billing and academy collections never share a code path — a bug
    that crosses them charges the wrong party.
  - **Proven on Stripe test mode, 3 Nov 2026** (`scripts/test-stripe-e2e.mjs`,
    run by hand with `STRIPE_E2E=1` and `stripe listen` up): a fee, a
    family of two in one checkout with the sibling ladder, a voucher and
    instalments, a refund, a league entry fee, a referee's account. What
    that taught:
    - A club's account is an **Accounts v2 Express** account (`dashboard:
      'express'`, `fees_collector: 'application_express'`, `losses_collector:
      'application'`): Stripe no longer lets a new platform make the old
      `type: 'express'`. **Stripe owns requirement collection for Express:**
      once the onboarding link exists the API refuses its identity, people
      and terms, and the hosted test-mode pages sit behind a captcha no
      script passes. Only a person finishes one. The suite proves the route,
      then moves money on a test-mode account the API can activate
      (`scripts/_stripe-test-accounts.mjs`), and closes what it made.
    - Accounts v2 raise no `account.updated`; status is read back on demand
      (`lib/stripe/billing.ts`) and on `capability.updated`.
    - **Checkout is cards only.** Stripe's AU defaults add Klarna, Zip and
      Link to a junior club's fee page; Checkout also pre-ticks "Save with
      Link", which demands a phone number. One line per checkout route.
    - **Refunds arrive as `refund.created/updated`.** The Charge no longer
      lists its refunds on current API versions, so matching through
      `charge.refunds` silently matched nothing. `charge.refunded` is kept
      only for a charge refunded in full from the club's own dashboard.
    - **Stripe will not transfer between two connected accounts** ("Cannot
      create transfers between connected accounts"), so a league cannot pay
      a referee's Stripe account from its own. **Referee payouts are PARKED
      (Joey, 3 Nov 2026): tracking only** — who refereed, the fee owed, the
      treasurer marks the run paid. No Stripe payouts, no bank files; the
      routes and the referee's "Connect Stripe" were removed. Do not
      rebuild them without Joey.
  - **Proven again inside the simulation, 19 Nov 2026** (`scripts/simulation/
    scenarios-stripe.mjs`, PY0–PY4 in round 10; alone with `node scripts/
    simulation/step.mjs --plan extra --round 10 --step PY`): a program fee, a
    levy in instalments with a declined card first, a refund, a league entry
    fee — on stand-in accounts, through the real routes and webhook, with the
    app built for the local stack. Test keys only: the group refuses anything
    but `sk_test_`. What that taught:
    - Stripe Checkout now draws its whole form inside its own frame with its
      own field ids (`#payment-numberInput` …); the driver there is current,
      `test-stripe-e2e.mjs`'s `#cardNumber` selectors are not.
    - `.env.local`'s STRIPE_WEBHOOK_SECRET is the deployed site's endpoint
      secret (Joey, 24 Nov 2026) — it is what `deploy.mjs --sync-env` gives
      Netlify. Local webhook tests use the Stripe CLI's secret and only that:
      give the server under test `STRIPE_WEBHOOK_SECRET=$(stripe listen
      --print-secret)` in its environment (the simulation's rebuild script
      does); never put the CLI's secret in the file.
    - The Treasurer (the money role, 0236) issues refunds and pays entry fees
      since 0288 — a route that checks `academy_members.role` alone shuts out
      the club roles; ask `i_may_run_club(academy, area)` as the policies do.
  - **The Active & Creative Kids voucher never reaches Service NSW** (0264,
    the registration brief). A family's voucher is a `vouchers` row of kind
    `government` worth $50, used once anywhere, with the number and the
    child's details as on the voucher, and one redemption on the fee — the
    same path every voucher takes off a fee. The club must say it is a
    provider (Settings → Club) and the `active_kids` switch must be on; the
    Treasurer redeems each number by hand in the Service NSW provider portal
    from Admin → Payments and ticks it. No call, no file, no link to Service
    NSW, ever. A voucher on a pay-now registration moves with the payment on
    approval and is given back on a decline.
  - **The card-fee pass-through is the club's choice, off by default, and
    never Squadroom's money** (0270, the registration brief). When a club
    turns it on (Settings → Club, behind the `card_fee_passthrough` switch)
    Stripe's standard Australian card rate — 1.7% + A$0.30 a payment, worked
    out in one place, `app_private.card_fee_cents` — is added to what the
    family pays as its own line on Checkout and shown before they pay (the
    quote, the Payments row, the Pay now card); `payments.card_fee_cents`
    keeps it apart from the fee, and the receipt shows both. The family
    still sees one total, the fee inside it. It goes to the club's account
    like the rest; there is still no application fee and no code path that
    could add one.
  - `profiles.phone` is a DOMAIN, not text. A set-returning function
    declaring `text` fails with "structure of query does not match function
    result type", which names neither the column nor the type.

## Phases

0. Foundations — schema, RLS, seed, isolation tests **(done)**
1. Auth + onboarding: phone OTP, invite chain, `/join/<token>`
2. Admin console: teams, members, bulk invite
3. Chat: channels, realtime, hosts, posting modes, reactions
4. Events, RSVPs, event cards in chat, reminders
5. Polls (simple + availability), directory
6. PWA + push + super-admin console **(push done)**
7. Tournament Mode — self-run competitions, ladders, run sheets, visiting clubs
8. Payments — Stripe Connect Express **(built; needs Stripe keys)**
9. Capacitor native wrap — shell + adapters + APNs/FCM done; the iOS build
   itself needs Xcode and an Apple Developer account. See `native/README.md`

- **The native shell loads the deployed site, it does not bundle it.** The
  product is server components reading cookies and cannot be statically
  exported without rewriting every page, and the point of the phase is
  notifications on iPhone, not a re-architecture. `capacitor.config.ts` reads
  `CAP_SERVER_URL`.
  - What makes it an app rather than a bookmark — and the answer if Apple
    asks under guideline 4.2 — is APNs push, the system contact picker and
    the camera. If review pushes back, the fallback is to bundle the shell
    and move pages to client-side fetching, which "pages stay THIN" already
    prepares for.
- **iOS push talks to APNs directly. No Firebase.** Google owns Android push
  so FCM is unavoidable there, but adding a Google project to solve an Apple
  problem would be paying twice — an iPhone-only pilot needs no Google
  account anywhere. `lib/push/apns.ts`, `lib/push/fcm.ts`.
  - APNs is HTTP/2 only (`fetch` will not do) and the ES256 JWT signature
    must be raw r||s, not DER: `dsaEncoding: 'ieee-p1363'`. The symptom
    otherwise is a 403 `InvalidProviderToken` that suggests nothing.
  - Sandbox and production have different device tokens as well as different
    hosts. A debug build from Xcode is sandbox; TestFlight is production.
  - A transport with no credentials configured is SKIPPED, never failed.
    Marking it failed would retire a parent's subscription for the sin of
    being on the other platform.

## Working notes

- Migrations are SQL files in `supabase/migrations`, never dashboard changes.
- Run `scripts/test-rls.sql` after every migration. It is idempotent.
- **The lean app is the app** (the simplicity rebuild, Joey 30 Nov 2026; on
  for everyone since 1 Dec 2026; `docs/SIMPLICITY.md`). `?simple=off` on any
  page is a per-phone hatch back to the five tabs and the long Home, kept
  "for a while" (`lib/simple.ts`: `useSimple()`); it changes the layout only.
  Build for the lean app: four tabs at most by role (`lib/lean.ts`,
  `leanRoleOf`), a Home of three blocks (`app/simple/home/`, `simple_home`),
  More (`app/more/`) for everything that is not a tab, and **every feature
  outside the core off until added** — one list, `academy_extras` (0307),
  read by the screens (`useFeatures().on(key)`, `extras_on` / `set_extra`)
  and by the database's own gate (`app_private.feature_on`, 0321; the old
  switches ride with a lean feature through `app_private.lean_feature`, kept
  in step with `RIDES_WITH` in `lib/features.ts`). A new non-core screen is
  wrapped in `WhenOn` / `on()` with a key in `EXTRAS`. The demo clubs have
  added nothing, so a suite about a feature needs it there: `npm run
  test:all` lends every feature for the run, a suite on its own uses
  `scripts/_extras.mjs` (`lendAll`, or `bare` for the lean defaults).
  Safeguarding is never
  a switch. A server-drawn screen uses `FullOnly` / `LeanOnly` / `LeanFold`
  (`components/lean.tsx`). A tournament in the lean app is the four-step
  wizard (`tournament_wizard`, 0313–0314, reordered 1 Dec 2026 in 0330–0332:
  Dates · Teams · Venue · Preview, then Publish, then the share links —
  **nothing public exists before Publish**; the youngest play first unless
  the organiser picks Earliest finish; unpublished drafts untouched for 14
  days are swept nightly; it refuses any competition it did not make); its
  shared link is `lib/share/tournament-link.ts`; **a claim
  from a public link waits for the organiser** (`entry_claims`, 0317) and **a
  running score lives in `fixture_tallies`, never on the fixture** (a
  half-time score on a semi-final would send the wrong team through).
- **A club's teams beside what they play in; a league's clubs beside their
  heads (hiro item 1, 20 Dec 2026; 0340–0341; switch `competition_links`).**
  One switch with two rows in Add features (`for: 'club'` "Leagues on your
  teams", `for: 'league'` "Clubs and their heads"). The club's side is one
  call, `team_competitions`, shared by Teams, a squad's page and Fixtures
  (`app/teams/plays-in.tsx`); a tap lands on
  `/competitions/{id}?tab=ladder&division=…` (the page now reads
  `division`), on the draw where a division has no ladder, or on
  `/teams/table/{team}` for the imported table of a league run elsewhere.
  The league's side is `competition_clubs_entered` on the organiser's Teams
  tab (`app/teams/clubs-entered.tsx`); whether it is on rides in
  `league_games.links`, so the bare tab asks nothing new. Both functions
  return names of teams, competitions, clubs and heads only, and the heads
  only to the league: the draw, never another club's people.
  `scripts/test-hiro-01-competition-links.mjs`.
- **Every game today, by ground, live, for anyone (hiro item 2, 20 Dec
  2026; 0343; switch `live_today`, the organiser's).** One public function,
  `public_live_today(slug)` (anon, in `anon_callable`): today's games in the
  organiser's timezone with a score and a state each, and null unless the
  competition is published, is not run elsewhere (`comms_only`) and the
  organiser added the switch. `/c/{slug}/live` and a Today entry on the
  match centre (`app/c/[slug]/live-today.tsx`, pace in `lib/live-today.ts`).
  **Live is the same read asked again, not a socket**: every 12 s while a
  game is on or within ten minutes of kick-off, 60 s while games are only
  to come, 5 min when the day is done, never while the tab is hidden; no
  table is opened to a stranger. A running score is the HIGHEST of the
  three places one is kept — `fixture_tallies`, the goals in `match_events`
  (an own goal counts for the other side), a club's `event_ticker` on the
  fixture's mirror (`events.fixture_id`; a friendly has none and is never
  read). The minute is shown only in the first half (nobody taps the
  restart). A game whose time has passed with no result says "Result to
  come" and shows no half-kept score. Never a player: the function reads
  none. A followed team's header takes its live score from the same read
  when the switch is on, so the two cannot disagree. The switch has no
  `for:` — a club that runs a tournament adds it too.
  `scripts/test-hiro-02-live-today.mjs`.
- **The Code of Conduct is signed by name, and a deposit is part 1 of a fee
  (hiro item 9, 20 Dec 2026; 0364–0366; switch `conduct_deposits`).** A club
  writes its Code of Conduct in Settings → Club (`publish_conduct`: one for
  everyone, or for parents, players, coaches; every save is a new version,
  the old one retired, signatures keep their version). **A document from the
  editor is live through `consent_documents.live_at`, never `published_at`**,
  so none of 0084's tick-box readers (`public_programs.consents`,
  `check_registration`, `outstanding_consents`, `my_family`, `set_consent`)
  ever lists it; ask `app_private.conduct_document(club, audience)`, which is
  null with the switch off. The signature is `consent_acceptances.signed_name`
  (`sign_conduct`), and **the database refuses a registration without it**:
  triggers on `registration_requests` (the public form, PlayFootball's Step
  2, a coach registering), `program_registrations` (a program joined in the
  app, an accepted offer) and `join_requests` (a join that adds a child). The
  club's server approving a checked request, and staff adding someone else's
  child by hand, are not the family registering and are let through (shown as
  not signed in `conduct_signatures`). **The deposit model: one fee, one
  total, and the deposit is part 1 of `quote_payment`'s schedule** (an amount
  or a percentage of what THIS family owes; `app_private.deposit_cents`, 0
  with the switch off). The balance is the rest of the same fee in its own
  instalments from its own `due_on` — so the checkout, webhook, card fee, pay
  later, reminders, who-owes and refunds are the fees' own, unchanged, and
  nothing is ever a second fee. `payments.part` ('deposit' / 'balance') is
  set by a trigger; `my_payment_requests` and `payment_register` give a fee
  with a deposit ONE row with status `deposit_paid` between unpaid and paid —
  a new reader of `payments.status` on such a fee must go through the quote.
  On a fee with a deposit the club's quote is the family's (the sibling
  discount follows the paying adult). **By hand** (new ground, Joey to
  confirm): `record_payment_by_hand` lets the money role record the next part
  of a fee THAT CARRIES A DEPOSIT as received in cash or by transfer
  (`payments.method = 'by_hand'`, who recorded it); nobody can write
  `payments` directly, and Stripe's webhook is still the only thing that
  marks a card payment paid. "Non-refundable" is the club's words, shown
  before paying; a refund is still the one refund path and the Treasurer's
  decision. `scripts/test-hiro-09-conduct-deposits.mjs`.
- **Trial offers: one action for a group, the club's own emails, and a place
  held by its deposit (hiro item 8, 20 Dec 2026; 0361–0363; switch
  `offers`).** A trial's screen gains the Trialists list
  (`trialists`, `app/admin/programs/[programId]/trialists.tsx`): tick many or
  a pencilled team, then `trial_bulk` through `POST /api/offers/bulk` —
  invite, confirm, decline, offer, remind. The database does the action and
  queues the message in the app, **which never names a child** (it is a
  push); the route adds the club's email. **Template storage: only a club's
  reworded emails are rows (`club_email_templates`); the standard wording and
  every rendering live in `lib/mail/club-templates.ts`** (import-free, so a
  suite renders one directly), a subject never takes a child's name
  (`save_email_template` refuses it, `fillTemplate` would not fill it), and
  with no mail key the action completes and the answer says `email:
  'not_set_up'`. **How acceptance is bound to an account:** the email's link
  is `/offer/{id}?k=<secret>`, a row in `offer_links` (the HASH, one offer,
  one account, the offer's expiry; `lib/mail/club-email.ts` mints it — the
  brief's `lib/signed-links.ts` signs storage URLs and was not the tool). It
  opens nothing by itself: the page sends a signed-out visitor through
  sign-in and back, `open_offer_link` / `accept_offer(offer, token)` refuse
  another account, a used link and an expired one, and accepting still asks
  "are you this child's parent". **`accept_offer` is still the one way an
  offer becomes a membership** (`app_private.complete_offer` holds 0221's
  writing): with `offers` on and an unpaid deposit on the squad's fee it
  records the yes (`offers.accept_started_at`, state `awaiting_deposit`) and
  the membership is made by a trigger on `payments` the moment the deposit is
  paid (the webhook, or by hand); no deposit, or the switch off, and it is
  made at once as before. PlayFootball first still holds: pending, and no
  deposit asked. The three tables are closed to every browser.
  `scripts/test-hiro-08-offers.mjs` (it refuses to run with a mail key set).
- **Kit is chosen where a family registers and paid inside the fee's one
  total (hiro item 10, 22 Dec 2026; 0367–0368; switch `kit_orders`;
  `docs/KIT_ORDERS.md`).** The club's items are `kit_items`, a family's
  choice `kit_order_lines` (the price AS CHOSEN; before a public
  registration is approved the line belongs to the request, approval hands
  it to the player by a trigger, a decline removes it), an order sent to the
  supplier `kit_order_batches` — all three closed to every browser.
  **Kit is never a second fee:** `app_private.kit_cents(fee, player)` is
  added inside `quote_payment` (keys `fee_cents`, `kit_cents`, `kit`) and
  `app_private.fee_base_cents`, so the checkout, deposit, instalments, card
  fee, receipt, who-owes and reminders carry it unchanged; the three readers
  that work an amount out themselves were re-made with it
  (`my_payment_requests`, `payment_register`, `needs_you`) — **a new reader
  of `payment_requests.amount_cents` for one child must add `kit_cents`, or
  go through the quote.** The sibling discount is the fee's, never the
  kit's; a voucher comes off the total. `kit_cents` does not ask the switch
  (a club that removes the feature keeps the totals families chose), and a
  line cannot change once any part of that fee is paid or clearing for the
  child (`app_private.kit_locked`) or once it has gone to the supplier. A
  priced item is offered only where the program has a fee
  (`app_private.kit_offer`); a required item is enforced by triggers on
  `registration_requests`, `program_registrations` and `offers` (the same
  exemptions as the Code of Conduct: the club's server and staff adding
  somebody else's child). **`public_programs` is now a wrapper**: 0366's
  body lives on as `app_private.public_programs_0366` and the public
  function adds each ticked program's `kit` — byte for byte the old answer
  for a club without the switch; a later change to the public page's data
  edits the inner function or replaces both. A size chosen is written to
  `players.shirt_size` / `shorts_size` / `socks_size` when it is one of the
  roster's own words (0123's enums). The supplier's file is
  `SUPPLIER_COLUMNS` in `lib/kit.ts` (the export route and the screen both
  read it); Libero Apparel's real layout is not known yet (NEEDS JOEY). The
  pay-on-registration figure a family sees is the SERVER's
  (`POST /api/register/pay` with `quote: true` writes nothing).
  `scripts/test-hiro-10-kit-orders.mjs`; shared scaffolding for the
  club-admin suites is `scripts/_hiro-suite.mjs`.
- **The Treasurer's Xero files are three CSVs shaped in the app from one
  database answer (hiro item 11, 22 Dec 2026; 0370; switch `xero_export`;
  `docs/XERO_EXPORT.md`).** `xero_rows(club, from, to)` returns the money
  of a date range as plain rows in three lists — `fees` (what was asked,
  per child per fee, by the day the fee was raised; kit apart), `bank`
  (payments by the day paid, a passed-on card fee as its own line, an
  issued refund as a minus, a league's entry fees) and `bills` (a referee's
  share of a run marked paid; a casual-staff record) — and `lib/xero.ts`
  (`xeroFiles`, no imports) turns them into Xero's sales-invoices, bank
  statement and bills templates with the club's mapping (`xero_settings`:
  per KIND of money — `program:<kind>`, `team_fee`, `club_fee`, `kit`,
  `card_fee`, `entry_fee`, `referee_pay`, `staff_pay` — an account code, a
  tax type, a tracking option). The screen's preview and the download
  route call the same function, and a file with unmapped money is refused
  (409, naming the kind). **Nobody browsed to confirm Xero's templates:**
  the column lists are as known to the builder, the screen says which
  template each file follows and to try a small import first (NEEDS JOEY).
  Dates are day first. A new kind of money is a row in `KNOWN` there and a
  branch in `app_private.xero_fee_kind` or `xero_rows`. **Casual-staff pay
  (`casual_staff_pay`) is a record, never a payment** — who, the day, hours
  or sessions, a rate, the database's own sum, paid when; no bank details,
  no payout (as for referees, parked 3 Nov 2026). Both tables are closed to
  every browser; everything is the money role's
  (`app_private.xero_gate`). A file names people exactly as
  `finance_export` does: the paying adult as contact or payee, the player
  only inside a description. `scripts/test-hiro-11-xero-export.mjs`.
- **The compliance dashboard is a view over the checks, never a second
  record of them (hiro item 12, 22 Dec 2026; 0373; switch `compliance`).**
  Safeguarding is never behind a switch: `staff_clearances`,
  `clearance_board`, `record_clearance`, the two crons and the Checks
  screen are untouched, and test-rls 3731 fails if the board answers
  differently with the switch on. The dashboard (`compliance_dashboard`,
  `app/admin/compliance`) reads `app_private.compliance_people(club)` —
  everyone with a staff hat, each team's coach, every `club_roles` holder —
  and puts each in ONE state (`lib/compliance.ts`: barred, missing, expired,
  unverified, expiring_30, expiring_60, current; an expired check is
  expired whatever its outcome). **A reminder goes to the PERSON through
  `notification_queue` with the crons' own two kinds** (`wwcc_expiring`,
  `accreditation_expiring`, `payload.reminder = true`), so the kind CHECK
  constraint — which several builders would otherwise each re-create — is
  not touched; once a day a person and a subject at most, recorded in
  `compliance_reminders` (closed to every browser). Nobody whose check is in
  order is reminded, and a barred person is a conversation, not a
  notification. A check's NUMBER is in `compliance_export` (what an
  association asks for) and never in the dashboard's answer. Who: owners,
  admins, the 'club' area, the Welfare officer
  (`app_private.may_see_compliance`); a coach is not the committee.
  `scripts/test-hiro-12-compliance.mjs` writes no clearance row.
- **The rollover wizard proposes and records; `roll_over_season` is still
  the one writer (hiro item 13, 22 Dec 2026; 0376; switch
  `rollover_wizard`).** `rollover_wizard(club, from, to)` returns next
  season's squads (each up an age group, `bump_squad_name`) and every child
  with `to_key`, `flags` (playing_up, playing_down, unpaid,
  no_playfootball, ageing_out) and a `reason` in words; a child's age group
  in a season that is a year is `year − birth year`, and a season that is
  not a year ("2026/27") guesses no ages. Children on no squad are
  `unplaced`. The screen (`app/admin/rollover`) recounts the exceptions as
  children are moved — "no team" and "too many" are worked out there, from
  the plan as it stands. `confirm_rollover` takes `roll_over_season`'s own
  plan plus `extra` ({player: squad key} for the unplaced), keeps a
  snapshot in `season_rollovers` (closed to every browser), calls
  `roll_over_season` unchanged and tells each adult ONCE (kind
  `team_published`, no child named, `p_tell` false to keep it back).
  **`undo_rollover` is allowed until an event of the new squads has
  started, and only while nothing hangs on them that deleting would
  destroy** — a registration on a new program, a fee, a competition entry,
  a chat message (`app_private.rollover_blocked` says which, in a
  sentence). It moves back only children still where the rollover put
  them, re-activates the old squads, takes back the carried numbers, and
  empties the new squads (their unstarted events, their members) before
  deleting them — a squad is only ever deleted empty (0276's guard). A
  suite never rolls the demo's own season: it makes tagged squads in a
  season of their own. `scripts/test-hiro-13-rollover-wizard.mjs`.
- **Every squad on one screen is one read, and a child's flags are counts
  to anyone but an owner or admin (hiro item 15, 22 Dec 2026; 0382; switch
  `squad_view`).** `squad_view(club)` gives a row a squad: the next match,
  the roster with `gaps` (no_coach, no_manager, under_strength — Game
  day's own rule, 4 a side to U7, 7 to U9, 9 to U11, 11 above), attendance
  this calendar month in the club's timezone (present or late over the
  marks actually made; `rate` null where nobody marked a register — never
  a made-up number), and who cannot play: `suspensions` still active with
  games left, and `player_concussions` not cleared. It opens to staff, the
  'club' area and the 'teams' area; **`suspended_names` and
  `stood_down_names` are null unless the caller is an owner or admin**, and
  the screen (`app/admin/squads`) says so. A coach, a parent and the
  Treasurer get nothing. No table; nothing existing was changed.
  `scripts/test-hiro-15-squad-view.mjs`.
- **The season analysis is numbers first, an outlook that is arithmetic,
  and words made by rule (hiro item 16, 22 Dec 2026; 0385; switch
  `season_analysis`).** `season_analysis(club, places)` returns a row a
  squad — roster, games and sessions, attendance over the marks actually
  made (`rate` null with none), results from the squad's own scores or the
  league's final score for its entry (null where
  `app_private.scores_shown` says the age group keeps none), and for each
  entry in a competition that keeps a table `app_private.finals_outlook`:
  **made** (fewer than N other teams can still reach its points),
  **in_place**, **can** (with `needs_wins` to reach the last place's
  CURRENT points), **cannot** (N teams already have more than its best
  possible total), **missed** — never a probability, and level on points
  counts as reachable (tie-breaks are not guessed). N is the number of
  ladder positions the division's drawn finals are seeded from
  (`fixtures.home_source` / `away_source` like `P:…`); with no finals drawn
  it is `p_places` (default 4), `places_from: 'assumed'`, said on the
  screen and changeable there. The answer holds squads and numbers only —
  no child's or adult's name (test-rls 3851). **The summary in words is
  `lib/season-summary.ts` (`seasonSummary`, `outlookWords`): by rule, no
  imports, no API, always available.** "Rewrite with AI" is optional:
  `POST /api/season-analysis/rewrite` reads the numbers through the
  caller's own session, takes one of five a club a day from the DATABASE
  (`season_ai_take`) before spending anything, sends `rewriteFacts` (squad
  names and numbers) by raw fetch as `app/api/scan` does, and returns
  nothing on a refusal or an error; the screen shows the button only when
  `GET` says a key is set, and labels the answer "Written by AI". **No
  suite calls the POST** (the browser run aborts it if anything tries), so
  the model call is unproven until Joey taps it once.
  `scripts/test-hiro-16-season-analysis.mjs`.
- **A club's website is `/{slug}` with the switch on, and what a stranger
  reads holds no person (hiro item 36, 22 Dec 2026; 0486–0487; switch
  `club_site`; `docs/CLUB_SITE.md`).** `app/[slug]/page.tsx` asks
  `public_club_site(slug)` first: null (no switch) and it renders the front
  door exactly as before; otherwise `SiteHome`, and the sections are
  `app/[slug]/{teams,fixtures,ladders,news,sponsors,about}` — server pages
  with NO cookies (`site/load.ts`), `revalidate = 60`, a canonical address
  and Open Graph tags from `siteMeta`. Six functions a stranger may call
  (all in `anon_callable`): `public_club_site`, `public_club_fixtures`,
  `public_club_ladders`, `public_club_news`, `public_club_by_domain`, and
  0454's `public_club_live_today` (asked again at the league page's pace by
  `site/site-live.tsx`). **They read no player, guardian, member or
  profile**; only fixtures of PUBLISHED, managed competitions (never a
  club's own training or friendlies), a score only where the division's
  `scores_public`, and training TIMES only if the club ticked
  `show_training`. Typed words go through `app_private.public_words`, which
  refuses an email address or a phone number (the brief: never anyone's
  contact details). A news picture lives in the public `club-news` bucket
  (the club's own folder) and **cannot be published until staff vouch for
  it** (`photo_ok_by` / `photo_ok_at`; a CHECK on `club_news` holds even
  against a direct write); `publish_club_news(id, false)` takes a post down
  and is never refused to the people who run the club. Who writes:
  `app_private.may_edit_club_site` (staff and the 'club' area). **Own
  domain:** `club_domains` (domain → club, `verified_at`); the club adds a
  CNAME (or an A record for a bare domain) and presses Check —
  `/api/club-site/domain-check` asks DNS and writes the verdict through the
  service role (`squadroom-test-dns` cookie on localhost for suites); only a
  verified domain of a club with the switch routes
  (`public_club_by_domain`). `proxy.ts` now ALSO runs for every page request
  on a host that is not Squadroom's own (a second matcher with `missing:
  host`; own hosts still skip it) and follows `lib/club-domain.ts`
  (`decideForClubDomain`: `/` and the sections rewrite to the club's pages,
  Register and anything that needs an account redirect to Squadroom's own
  address). **Netlify must be told by hand** — the alias is added in its
  dashboard by Joey; the app never calls Netlify's API. A new top-level app
  route still goes in `APP_ROOTS` (`news` was added); a new site section
  goes in `CLUB_SITE_SECTIONS` (`lib/routes.ts`) and `CLUB_SITE_PATHS`
  (`lib/club-domain.ts`). Public events: `public_club_site` carries
  `events` when a `public.public_club_events(text)` exists, and Home draws
  it. `scripts/test-hiro-36-club-site.mjs`.
- **Coach Pro is a paid add-on per team, on its own code path, in Stripe
  TEST mode** (hiro "pro", 20 Dec 2026; 0450–0451; `docs/COACH_PRO.md`). The
  coaching and development features (`PRO_FEATURES` in `lib/features.ts`:
  ten keys, `pro: true` in `EXTRAS`) each need the club's switch AND the
  team's Coach Pro. A builder gates a feature in the database with
  `app_private.pro_feature_on(team, key)` (= `feature_on` and
  `app_private.coach_pro_on(team)`) and on the screen with `<WhenPro teamId
  feature>` (`components/coach-pro-lock.tsx`): nothing with the switch off,
  the feature with both, ONE line and "Add Coach Pro" otherwise — never a
  wall, and "Ask your club" with no button for someone who may not buy
  (`may_add_coach_pro`: owner, admin, that team's coach or manager; never a
  parent). `useCoachPro` (`lib/coach-pro.ts`) asks the server nothing for a
  club that added no Pro feature. It is bought from Squadroom on Squadroom's
  OWN Stripe account (Checkout, `mode: 'subscription'`, no `stripeAccount`)
  through `app/api/coach-pro/*` and `lib/coach-pro-server.ts`, which share
  no code with `lib/stripe` or `app/api/payments` and never name a payment
  request: it cannot become a line on a family's invoice. **Every Stripe
  call there goes through `coachProStripe()`, which refuses any key that is
  not `sk_test_`** ("Coach Pro is not on sale yet"); going live is a code
  change and a conversation. The price is a setting
  (`platform_settings.coach_pro_price_cents`, edited on `/platform`), a
  PLACEHOLDER of A$10 a team a month until Joey prices it; no component
  holds a price. A team's state (`team_coach_pro`, closed to every browser)
  is written only by `coach_pro_record` (service role, from the
  subscription READ BACK from Stripe, by the confirm route on return and by
  the webhook) and `comp_coach_pro` (a platform admin; the service role for
  suites: `scripts/_coach-pro.mjs` `lendCoachPro`). The webhook is its own
  endpoint with its own secret, `STRIPE_COACH_PRO_WEBHOOK_SECRET` (platform
  events; the clubs' Connect secret is never read there). `past_due` is
  off; a paid month has three days' grace.
  `scripts/test-hiro-00-coach-pro.mjs` (the real Checkout by hand,
  `STRIPE_E2E=1`).
- **The match board writes the ONE stream (hiro items 25–26, 20 Dec 2026;
  0453–0458; switch `match_board`, Coach Pro).** Every action on the board
  (`app/calendar/[eventId]/board/`) is a row of `event_ticker`, the table
  the free ticker writes — never a second table. A goal is a `goal_for`
  row, so `event_live`, `app_private.live_score`, `public_live_today`, a
  follower's header and the result read the board with no change and
  nothing is counted twice. The board adds `period`, `stoppage`, `detail`
  and `source`, and kinds the ticker never writes (period_start,
  period_end, pause, resume, blue, sub, swap, formation, pen_for,
  pen_against); an own goal is a goal row with `detail.own_goal`. **A new
  reader of `event_ticker` for families filters to
  `app_private.ticker_kinds()`** (a substitution is not a family's line)
  and a new counter of goals counts the two goal kinds only. `created_at`
  is WHEN IT HAPPENED by the phone that tapped it: the clock and every
  player's minutes are a sum over those times, so they survive a reload, a
  locked phone and another coach's phone. Writes go through `board_event`
  (a `client_id` made on the phone: sent twice is one row), `board_undo`
  (the last standing row only; soft), `board_setup` (before kick-off; only
  the keys given change — the line-up planner and a playbook formation
  hand theirs over here) and `board_save_result` (the result through
  `set_event_result`, so whatever hangs on publishing a result is met;
  goals, assists and minutes into `event_player_stats`). The coach's
  functions gate through `app_private.board_event_row` (the squad's coach
  or manager, the club's switch AND the team's Coach Pro); **what a family
  may read of the board asks `app_private.board_readable(event, player)`
  and nothing else** — today the same answer, and the one place "or this
  child has Analysis Pro" goes. The board's chat lines name no child (a
  chat line is pushed); the squad's in-app timeline does, as the ticker
  always has. On the phone the board is `derive()`
  (`lib/match-board/derive.ts`, no imports) over the database's last
  answer (kept on disk) plus this phone's journal
  (`lib/match-board/journal.ts`) and the outbox; **`app_private.board_minutes`
  is the same sum in SQL and is the truth** — a rule changed in one is
  changed in the other, and `test-hiro-26-time-on-field` fails on a
  millisecond's difference. Minutes saved at full time are marked
  (`event_player_stats.minutes_source`: board, typed, edited) and a
  coach's correction is never written over. A phone that has had a game's
  board opens it from disk without asking the switches (a reload with no
  signal must not be blank); the database's refusal takes the kept copy
  away. The board's bar is portalled into the place `TabBar` leaves on
  that route (`[data-board-bar]`), so the offline bar sits above it.
  `public_club_live_today(slug)` is for the club website (item 36): null
  until `club_site`. `scripts/test-hiro-25-match-board.mjs`,
  `scripts/test-hiro-26-time-on-field.mjs`.
- **A planned side is private until the coach publishes it, and the coach
  chooses who is told (hiro item 27, 22 Dec 2026; 0459–0461; switch
  `lineup_planner`, Coach Pro).** The planner
  (`app/calendar/[eventId]/planner/`) keeps a plan in `lineup_plans`, a
  not-selected player's private reason and note in `lineup_plan_players`,
  and the words a family was actually sent in `lineup_family_notes`. **All
  three are closed to every browser** (RLS on, a restrictive nobody policy,
  no grant) and reached only through `lineup_planner`, `save_lineup_plan`,
  `publish_lineup_plan`, `unpublish_lineup_plan`, `delete_lineup_plan` (the
  squad's coach or manager, the switch AND Coach Pro:
  `app_private.planner_event_row`) and `my_lineup_notes` (a family, its own
  child). **The one function a family may call reads a table with no reason
  column**, so a reason cannot leak by a later edit to it; a new
  family-readable function must never read `lineup_plan_players`. Publishing
  writes the existing `event_lineups` (0125) — **only the selected side: a
  not-selected child is not listed**, where the free sheet lists "Not this
  week" — and hands the side to the match board through `board_setup`. The
  coach's choices per game are `p_options`: `squad` tell / show / private,
  `not_selected` tell / silent (a line the coach may edit, and words for one
  family), `suspended` tell / silent (neutral words, "unavailable for
  selection"). The planner's notifications name no child and carry no
  reason, and nothing goes in the team chat; a family who said no, a banned
  or a concussed child's family is never sent a "not selected" line. **Who
  cannot be selected is one function, `app_private.selection_refusal(event,
  player)`**, built on `app_private.suspension_now` (a suspension in the
  game's own competition) and `app_private.standdown_now` (an uncleared
  concussion): items 28 and 29 replace those two to add a club's own
  suspension and the stand-down's return date, and nothing else changes.
  The planner refuses an uncleared concussion and an applicable suspension;
  the free `set_lineup` checks neither, as before. A game link opens a tab
  with `#sheet`, not `?tab=`. The pitch's chip and lines are
  `components/match-board/pitch.tsx`, shared with the board.
  `scripts/test-hiro-27-lineup-planner.mjs`.
- **The Club desk (Joey, 20 Dec 2026; 0338).** On a screen **1024px and
  wider**, the people who run a club (owner, admin, committee: lean role
  `owner`) or a league (`organiser`) get a desktop layout; a coach or a
  parent at any width, and everyone under 1024px, gets the app exactly as it
  is. `lib/desk/use-desk.ts` decides (matchMedia + `useLeanRole`; the
  server's frame is always the phone's). The frame is
  `components/desk/desk-mount.tsx` in the root layout → `desk-chrome.tsx`:
  the rail on `--bar` (the club's colour where the reader wears club
  colours), the "Do anything" bar, + New, the person. Every rule of its CSS
  is inside `@media (min-width: 1024px)` AND `html[data-desk]`, which the
  frame sets only while mounted; its code is a plain `import()` made only
  on the desk, so a phone asks for nothing and downloads nothing. The
  app's own screens render beside the rail in a 45rem column; "This week"
  at `/` is `app/desk/` (`desk_club` / `desk_league`: SECURITY INVOKER, a
  number the caller may not see is NULL and drawn as a dash — never made
  up). **"Do anything" is a deterministic matcher, `lib/desk/commands.ts`**:
  intents with synonyms plus the club's own team and ground names; no model,
  no key, nothing typed leaves the browser (Joey: no money on API keys). A
  new job for the bar is a row in `INTENTS` and a line in
  `scripts/test-desk-commands.mjs`. It lands on existing screens through
  `?do=` / `?q=` (`lib/desk/do.ts`: `/teams?do=team`,
  `/calendar?do=training|call-off`, `/admin/payments?do=owes`,
  `/chat/{id}?do=write`, `/directory?q=`). **Anything that changes data
  asks once first** (`components/desk/desk-actions.tsx`) and calls what the
  app already calls: the join and register approve routes, a program's own
  update, `nudge_non_responders`, `close_ground`; the one new action is
  `remind_who_owes` (the money role; once a day a fee, a child and a person;
  a promised day is left alone). **Weather: Open-Meteo, free and keyless,
  through `app/api/weather`** — signed in only, an hour's cache, and the
  ONLY thing sent is a ground's map pin rounded to two decimals (about a
  kilometre): never a person, a team, a club or the reader's address. A
  ground with no pin (Grounds → Map pin) is never asked about; the card
  shows at 60% or more on the coming Saturday or Sunday at a ground with a
  game. Tests stub it with the `squadroom-test-forecast` cookie, honoured
  on localhost outside production only. The Coach Pro card in the rail
  follows `useCoachPro(org)` (`available && !on`). `scripts/test-desk.mjs`.
- **The look, and the desktop frame for everybody (Joey, 22 Dec 2026;
  `docs/DESIGN.md` is the manual and overrides the older brand notes above:
  the black is `#0B0B0C`, dark is true black, and there is no gold and no
  navy anywhere).** Squadroom has no colour of its own; the club's colour
  is the ONLY accent (`--bar`, `--club`, `--club-text`, `--highlight`, made
  readable by `lib/brand/colour.ts`; every club colour measured by
  `scripts/look-contrast.mjs`); **`--brand` (the solid button) is never the
  club's**. Barlow Condensed 700 capitals for headings, scores and times,
  Inter for the rest (next/font). 4–6px corners and hairlines are Tailwind's
  own tokens in `app/globals.css`, so `rounded-xl shadow` already follows.
  **No emoji in anything the app draws**: `components/icons.tsx` (`Icon`,
  `CardIcon`; `appLine` draws the mark of a line the database still stores
  with one). The desk of 20 Dec is now a WHITE side menu for five kinds
  (`lib/desk/use-desk.ts`: club, coach, league, family, player), its items
  one pure function (`lib/desk/menu.ts`: a screen that does not exist is
  absent, never a dead link); a coach and a parent at 1024px+ no longer get
  the phone layout. A family's and a coach's desktop Home read only what
  their phone Home reads (a coach's also asks `attendance_summary`). The
  KPI row under the club's and the league's band is `desk_kpis` (0550,
  SECURITY INVOKER): each number with the period before, NULL where the
  reader may not see — a dash on the screen — and a trend only when both
  periods measured something. The player's Home is a typed contract
  (`lib/desk/player.ts`) filled from `player_home` and `my_highlights`,
  with a staff-only preview at `/desk/preview/player`. The other branches'
  functions feed the desk since 29 Dec (the table in `docs/DESIGN.md`):
  `desk_events`, `highlights_to_review`, `team_minutes`,
  `analysis_pro_children`; where a coach's squad stands is
  `coach_team_places` (0551, invoker, the squad's coach only). `scripts/test-look.mjs`, `scripts/test-desk.mjs`,
  `scripts/look-shots.mjs`.
- **A stranger can call only the listed functions** (0185; five then, 17 on 30 Nov 2026, 19 on 1 Dec 2026 — `follow_team_push` and `unfollow_team_push` of 0327, a follower's phone with no account, the newest): the ones in
  `app_private.anon_callable`, each with a reason. Everything else in
  `public` has no anon grant, and test-rls 92 fails the day one appears.
  A new public-facing function is added to that table in the same
  migration, or it is not public. `create or replace` keeps a function's
  old ACL — revoke explicitly. test-rls 93 also fails if a security-definer
  function a member can call never names its caller.
- **Tests sign in through `scripts/_auth.mjs`**, which caches sessions in
  `.cache/` across suites so a full `npm run test:all` does not trip the
  auth rate limit. The dev project's limits were raised to 1000 per five
  minutes by `scripts/configure-auth-limits.mjs` (dev only; production
  keeps Supabase's defaults). `scripts/_sql.mjs` runs a read-only query
  against the catalog, which is how the sweep asked what is TRUE rather
  than what a migration said.
- **Going live with email and texts is keys only** (`docs/GO_LIVE.md`, 2 Dec
  2026). Every email goes through `lib/mail/resend.ts` (no key: nothing sent,
  and the screen says so or offers the other way); the two-step text through
  Twilio Verify in `lib/two-step/deliver.ts`. `scripts/check-go-live.mjs`
  asks both services about the keys and sends nothing unless told
  (`--email`, `--text` — the text costs money, Joey only). A league's invite
  to a club is emailed by `POST /api/competitions/invite-email` (0334: three
  an invite, counted by the server). A coach's team link and "Add families
  by phone" send nothing, by design.
- **Blocking a person in chat (0337, 7 Dec 2026; Apple asks for it).**
  `user_blocks` (own rows only; made through `block_person`). Hiding is
  done in the database, in one place each: `channel_messages`,
  `my_channels`, `search_chat`, `enqueue_message_notification`, all through
  `app_private.block_hides(channel, viewer, sender)`. A new function that
  reads `messages` for a person must ask it too. Never hidden: the club's
  staff in any chat that is not a one-to-one (`app_private.staff_in_channel`),
  anything from staff in the chats they run, a league's rooms. The private
  line closes both ways in `open_direct_channel` and the
  `messages_refuse_blocked_direct` trigger (keyed on `dm_key`, so a guardian
  brought into a child's chat is never refused). Reports are untouched. UI:
  `components/block-person.tsx`, Settings → Sign-in & security → Blocked
  people. `scripts/test-blocking.mjs`.
- **The iPhone project is `ios/`** (Capacitor 8, Swift packages; made 2 Dec
  2026, never compiled until Xcode is installed). `npm run ios:prepare`
  redraws the icon and launch image from `brand/`, syncs and runs
  `scripts/native/ios-check.mjs`. Hand edits a fresh `cap add ios` would
  lose are listed in `native/README.md`. A tapped native push opens its page
  through `components/native-push-taps.tsx`. Listing text and privacy
  answers: `docs/APP_STORE.md`. NRIFA's first week: `docs/SOFT_START.md`.
- **Apple's push key** (`docs/APPLE_SETUP.md`, 7 Dec 2026): never pasted by
  hand. `node scripts/native/apns-key.mjs <AuthKey_….p8> --team <Team ID>`
  writes the four `APNS_*` lines to `.env.local` and asks Apple if they are
  good (a made-up device; nothing is sent); `--check` asks again.
  `APNS_PRIVATE_KEY` is the .p8 in base64 on one line; `lib/push/apns.ts`
  (`apnsKeyFromEnv`) also reads a PEM with `\n`. Not yet seen working with a
  real key.
- **/support, /privacy and /terms are public pages** (7 Dec 2026; in `BARE`
  and `APP_ROOTS` in `lib/routes.ts`), linked by `LegalLinks`
  (`components/legal/legal-footer.tsx`) under every account screen and on
  Settings → Help. The App Store URLs are the site's base + those paths.
  /support's form posts to `app/api/support/route.ts` (0336,
  `contact_messages`: service-role insert only, a honeypot, three an hour
  a sender, sixty in all), listed for platform admins on `/platform`, and
  emailed to `SUPPORT_EMAIL` when that and a mail key are set. The privacy
  and terms copy has not been read by a lawyer and names no legal entity.
- **Two-step sign-in (S-07).** The app's half: enrol in Settings, a gate
  in the root layout (`components/two-step-gate.tsx`) that shows nothing
  until an AAL1 session with a verified factor types its six digits, a nag
  card for staff without it. The database's half is 0224 (written 8 Nov,
  unapplied until the token): someone who has turned it on gets no staff,
  coaching, league or platform powers on a password alone — the rule is in
  `app_private.two_step_ok()`, called by `academy_role_of`, `is_team_coach`,
  `league_roles_of` and `is_platform_admin`, so any new role check that
  reads `academy_members.role` itself bypasses it: go through the helpers.
  **Compulsory where the organisation requires it** (0231, Joey 9 Nov
  2026): `academies.two_step_required` — true for every organisation made
  from then, false for the ones before until an owner turns it on (one
  way). **The second step there is a six-digit code by text, not an app**
  (0232, Joey the same day: "too hard for volunteers"): owners, admins and
  league staff have their powers with AAL2 *or* a live row in
  `two_step_passes` for the token's `session_id` (`two_step_ok_for`). The
  pass is minted only by `two_step_pass` (service role), which only
  `/api/two-step/verify` calls, after Twilio Verify approved the texted
  code or our salted hash matched an emailed one; `/api/two-step/send`
  picks the mobile first, the email second, and shows the code on screen
  for a demo/placeholder account (never a real one). "Trust this device
  for 30 days": the pass runs 30 days and the device's hash is kept in
  `trusted_devices`, so a new sign-in on it is passed by
  `two_step_trust_this_session` with no code; unticked, twelve hours.
  `two-step-wall.tsx` is the screen; `two_step_status()` says whether to
  ask. **Whether it is asked at all is `app_private.two_step_applies(club)`**
  (0324, Joey 1 Dec 2026), which both of those call — never read
  `two_step_required` alone: a club founded by claiming one team
  (`academies.founded_by_claim`, set only by `finish_entry_claim`; a
  browser's write to it is ignored) is not asked while it has one active
  team and one owner/admin, and is asked like any club from its second.
  **Once asked it stays asked** (0333, Joey 2 Dec 2026): the day it grew is
  `academies.two_step_asked_at`, written by a trigger on teams, members and
  league roles and by nothing a browser sends; shrinking back changes
  nothing. Settings → Club prints `two_step_state(club)`: 'off', 'waiting'
  ("Not required yet") or 'required'.
  An authenticator app is optional (Settings; 0224's gate) and nobody
  is told to get one. Coaches keep their own choice; families are
  untouched. A test that signs a NEW owner up either passes them
  (`passTwoStep` in `_auth.mjs`, the server's word) or enrols an app
  (`enrolTwoStep`); one that makes a club by hand marks it
  `two_step_required: false`; Joey's real account is never enrolled by a
  test. TOTP codes are accepted once per thirty-second period. A text
  costs money: a demo number is never sent to Twilio, and the live site
  texts nothing until the Twilio variables are in Netlify's environment.
  The role helpers are PL/pgSQL on purpose (SQL ones are re-planned on
  every call; 0224 measured 44 µs vs 6 µs a staff check).
- **One membership, many hats** (Big Club Mode Part A, 10 Nov 2026;
  0236–0241). `academy_members.roles` is the set of base hats (owner, admin,
  coach, parent, player — several at once); `role` is the STRONGEST of them,
  kept by a trigger, so a function that still reads `role` sees what it
  always saw; a write to `role` alone swaps that hat and keeps the rest.
  Ask the helpers, never the column: `holds_role`, `member_roles_of`,
  `is_academy_staff`, `is_academy_coach`, `is_team_coach` (true for a
  team's manager and the coordinator over it), `may_run_club(area)` for the
  committee roles in `club_roles` (President, Secretary, Registrar,
  Treasurer, coordinator of a stream or age group, team manager, Welfare
  officer, Volunteer coordinator — scoped, so they are a table, not hats).
  A Treasurer is not staff and never reads a medical record; a Registrar
  never the money. Home takes a hat (`home_jobs(p_academy, p_persona)`).
  Adults: a player 18+ by date of birth is their own member — no guardian;
  anything that finds a child through `player_guardians` must also find
  `players.profile_id = auth.uid()` (`is_guardian_of` does). A team's
  category is `age_category(age_group)`; gender is `team_gender`'s five
  words. The Welfare officer is `safeguarding_officers` + the club role;
  reports reach them and the President only. A trigger function that calls
  an `app_private` helper is `security definer`, or every app write fails
  (0238). The activity log is written by triggers; `log_activity` skips an
  organisation that is being deleted.
- **Every control can be read aloud and hit with a thumb** (X-10, 4 Nov
  2026): an icon button carries `aria-label`, a field has a `<label>` or
  `aria-label` (a placeholder is not a label), an image has `alt`, a
  text-styled button gets the `.tap` class (32px of hit area in place), and
  the tab bar marks the current tab. `scripts/test-a11y.mjs` walks the
  main screens as four people and fails on any of these.
- **Text follows the phone's text size** (X-10 Dynamic Type, 4 Nov 2026).
  Every text size is rem — Tailwind's sizes, or `text-[0.6875rem]`, never
  `text-[11px]` — and a box that holds text is sized in rem too. Nothing
  sets a font size on `html` or `:root`: Chrome on Android (the
  `text-scale` meta tag in the root layout) scales the root itself, and
  Chrome's rule is that any root size, even a clamp, undoes it. On an
  iPhone `lib/text-size.ts` sets the root from Dynamic Type (16–32px).
  A row of equal buttons gets `flex-wrap` on the row and `min-w-fit` on
  the buttons so it breaks onto two lines instead of off the screen.
  `scripts/test-text-size.mjs` fails on a px text size; `test-a11y` fails
  on anything that no longer fits at 125% or 200%.
- **Squadroom's brand (Joey, 4 Nov 2026; `brand/README.md`): white on
  near-black `#101012`, monochrome greys, colour only where it means
  something** — orange `--accent` = needs you, green `--yes` = going, red
  `--no` = out or called off. No navy, no gold, no yellow ("maybe" is
  grey). Two tokens, two jobs: `--bar` is the brand's surface (app bar,
  sign-in, join, the public heroes) and is `#101012` in light AND dark;
  `--brand` is the primary action and FLIPS (near-black on a light page,
  white on a dark one). Text on any painted surface takes that surface's
  ink — `text-brand-ink`, `--yes-ink`, `--no-ink`, `--maybe-ink`,
  `--accent-ink`, `--bar-ink` — never `text-white` or `#fff`, which is
  invisible on a white button in dark mode. A colour Squadroom did not pick
  (a club's) gets its text from `inkOn()` in `lib/brand/colour.ts`. Icons
  come from `brand/` via `scripts/brand-icons.mjs` (favicon, apple-icon,
  PWA 192/512 + maskable, the notification badge, `public/brand/*.svg`);
  the logo is on sign-in and `/for-clubs`, the icon (the `-small` variant
  at 48px and under) on `/join`. `scripts/test-brand.mjs` measures every
  token pair for AA in both themes, compares the two dark blocks, and fails
  on white text on a flipping surface, the old SQ tile, gold or navy.
- **A game's time is the venue's, everywhere** (Joey, 4 Nov 2026). Format
  a kick-off, an arrival or a fixture's date through `lib/time.ts`
  (`kickOff`, `gameDay`, `gameDayShort`, `countdown`, or `timeZone:
  DEFAULT_TZ` in an Intl call) — never a bare `toLocaleTimeString()`, which
  uses the clock of whatever runs it: Netlify's server is UTC, so the first
  frame said 3:20 am for a 2:20 pm kick-off, and a phone in another
  timezone moved every game. The venue's timezone is the club's
  (`academies.timezone`); a venue in another state would need its own
  column. Dates that are not game times (a birthday, a due date, when a
  message was sent) stay the reader's. `scripts/test-game-page.mjs` fails
  on a game-time format without a timezone in the 20 screens that show one.
- **The game page is a match preview** (X-05, Joey 4 Nov 2026): a hero
  (`app/calendar/[eventId]/game-hero.tsx` — both crests, the countdown, the
  kick-off, the live score, the result, on `--bar`) and tabs Preview |
  Match sheet | Ladder, the Ladder only in a competition. Preview starts
  with availability. New things for a game go in the tab where a parent
  would look for them, not at the bottom of one long page.
- **A club's colours are a layer over the brand, never paint by hand**
  (G-10, Joey 4 Nov 2026). `lib/brand/colour.ts` turns a club's main and
  second colour into the same tokens (`--bar`, `--brand`, `--brand-text`,
  `--highlight`, each with its ink) for light and dark — black or white
  text by contrast, the colour deepened or lightened only where it would
  not read, the header never adjusted — and `clubThemeCss()` writes them as
  a stylesheet. In the app it is switched on by `<html data-club>`, which
  `lib/brand/theme-script.ts` (before the first frame) and
  `components/theme-controller.tsx` set ONLY where `usesClubTheme()` in
  `lib/routes.ts` says so and the person's Appearance is Club colours.
  Sign-in, the join flow, `/for-clubs`, status, privacy and `/platform` are
  Squadroom's and stay black and white; a club's public pages (`/{slug}`,
  register, `/c/{slug}`) scope THAT club's colours with `[data-club-scope]`
  and are never the reader's club. So: never `style={{ background:
  club.primary_colour }}` — use the tokens, and a new Squadroom-only route
  goes in `lib/routes.ts`. Orange, green and red are not in the layer and
  never will be. Appearance (Club colours / Black & white × Match my phone
  / Light / Dark) is `lib/brand/appearance.ts`: the phone's copy paints the
  first frame, the profile's (0209) follows the person; sign-out clears
  both. `scripts/test-branding.mjs` covers six club colours incl. yellow and
  white, who may change branding, and all of the above in a browser.
  **The newest choice wins, whichever copy holds it** (9 Nov 2026): a
  choice saved on the phone is marked *pending* until its profile write
  lands, a pending choice is never overridden by the profile's older one,
  and the controller finishes a sync a closed tab left behind.
- **Grants, and development's double effect** (9 Nov 2026, full run #21).
  A new `public` wrapper function has no EXECUTE for `authenticated` until a
  migration grants it; `create or replace` keeps an old ACL, a new function
  starts with none, and a page that reads "permission denied" as "no"
  (`can_post_in_channel`, 0229) hides a feature without an error. And an
  effect guarded by a ref against running twice runs its real work in the
  closure React cancels in development: the email gate never showed in
  `next dev`. Guard with the thing you store (the sessionStorage memo), not
  with a ref.
- **Auth users are paged; look one up through `scripts/_users.mjs`** (11 Nov
  2026). The admin API hands back a page at a time (1,000 at most, 50 by
  default), newest first, and the Inner West FC demo (`seed-inner-west.mjs`)
  put the dev project past a thousand accounts — so a script that read one
  page and `.find()`-ed a person would miss the demo's own families.
  `listAllUsers(admin)` pages through them all; every script that used
  `listUsers` goes through it. And never sign a test in by an address made
  up from a phone number: a magic link for an address nobody holds SIGNS UP
  a stranger (test-join-flow learnt this first); use the account's own
  email, and only a demo or placeholder one.
- **Four things the definition-of-done suite taught** (11 Nov 2026).
  `event_live` is the tally of a game's taps and `event_result` the stored
  result — a seeded score shows in the second, never the first. The
  activity log's timestamp is `at`, not `created_at`. A local script acting
  as an owner of a club that requires two-step (every new club, 0231) must
  put `aal: 'aal2'` in the JWT claims it sets, or `member_roles_of` hides
  the owner's hats and every gate says no — `scale/message-the-club.mjs`
  shows the shape. And a seed with a fixed random sequence must make every
  draw whether or not the row exists: one draw skipped for a player already
  on the roster renames everyone after them on the rerun
  (`seed-inner-west.mjs` learnt this with its adults).
- **Call supabase-js methods on the client, never detached** (10 Nov 2026).
  `const rpc = createClient().rpc as any; rpc('fn')` loses `this` and
  throws "Cannot read properties of undefined (reading 'rest')" before the
  screen renders. The org switcher did this from 24 Oct and was broken for
  everyone in two organisations — only Joey — and no suite had opened it.
  When the generated types lack a function, cast the RESULT (`data as
  unknown as T`), not the method. A screen that only exists in a rare state
  gets a suite that makes the state (`test-organiser-group` lends the
  league's owner a throwaway second organisation and removes it after).
- **Demo and real are separate organisations in the same database**
  (7 Dec 2026). `…0a0001` is **Demo Academy** (`/demo-academy`; it was
  called NRIFA Football Academy), `…0a0003` is **Demo Premier League**,
  and the real, empty **NRIFA Football Academy** (`/nrifa`, owned by Joey)
  is `REAL_NRIFA` in `scripts/_orgs.mjs`. A suite or seed works in the demo
  organisations only, by id (`DEMO_ACADEMY`), and never reads, signs in to
  or writes to the real club. `demoAccountsIn()` runs after every suite in
  `npm run test:all` and fails a suite that leaves a demo account there;
  `scripts/check-real-nrifa.mjs` is the same check by hand. The demo's
  competition teams are "Demo U8 SPL" etc.; the gala day is
  `/c/demo-spring-gala`. `scripts/simulation` and `scripts/scale` keep
  their own seeded "NRIFA" in their own local databases.
- **A suite leaves the demo exactly as it found it** (5 Nov 2026). The
  dev data IS the demo Joey shows people, and suites that passed their own
  checks had been calling off real games and tonight's trainings, parking
  the next game nine days out, deleting every DM in the club and leaving
  113 "Message deleted" bubbles in the U8 chat. Rules: make your own rows
  (a `TAG` in the title or body) and remove exactly those; when you must
  touch a real row, read every field first and write every field back;
  call off and cancel only on a ground or day nobody real uses; remove
  messages with `scripts/_purge-test-messages.mjs` (a deleted message's
  text lives in `deleted_message_archive`, so matching `messages.body`
  misses it). `npm run test:all` snapshots the demo between suites
  (`scripts/_demo-snapshot.mjs`) and fails a suite that leaves a game,
  club, squad, program, membership, chat or clearance changed, naming the
  row; `DEMO_GUARD=0` turns it off.
- **A tap made at a ground goes through `sendOrQueue`, and never asks the
  server who you are** (X-09, 5 Nov 2026). The register, the three RSVP
  paths and the live score taps write through `lib/offline/use-outbox.ts`.
  The first browser run with the signal cut found NOTHING was being kept:
  the outbox, and each RSVP screen, called `auth.getUser()`, which asks
  the auth server, so every write with no signal was refused or dropped.
  In any write path that must work offline, the signed-in person comes
  from `signedInHere()` (the phone's session, `lib/offline/owner.ts`) —
  never `getUser()`. A write never overtakes one already waiting; a try
  with no answer costs a write nothing; a send waits 6 s, then keeps it;
  a refused kept write is said by the bar above the tab bar. A screen that
  shows queued writes reads them from the outbox (`useQueued`), not from
  its own state, so two parts of a screen cannot disagree and a reload
  keeps them. A refresh that fails keeps what is on screen. Prove offline
  behaviour in a browser (`scripts/test-no-signal.mjs`:
  `page.setOfflineMode`, and request interception for bars that carry
  nothing) — the pure test of the queue passed the whole time it was
  broken.
- **A migration's name after the number must be new** (16 Nov 2026).
  `scripts/migrate.mjs` recognises an applied migration by its name with
  the number stripped (three tools wrote the ledger three ways), so a
  `0284_playfootball_first.sql` read as already applied because
  `0162_playfootball_first.sql` was — "Up to date" with nothing run, and
  test-rls failing on a table that did not exist. Check `ls
  supabase/migrations | grep <name>` before naming one.
- **Every migration must replay from empty, and is tried locally before
  it is committed** (6 Nov 2026). A Supabase branch — and the scale test —
  is built by replaying the migrations folder; a change made on the database
  by hand ('tournament' in event_type) or a migration edited after it ran
  (0121's apostrophe) breaks that replay without breaking dev. So: never
  change the database except through a migration, and before committing
  one, `node scripts/local-db/run.mjs` (all migrations into a local
  Postgres; opt-in `npm i --no-save embedded-postgres@17.11.0-beta.19`).
  To test policies on real data: `run.mjs --until <last applied>`, then
  `node --env-file=.env.local scripts/local-db/copy-dev.mjs` (read-only on
  squadroom-dev), then `run.mjs --keep --from <next> --rls`. Locally the
  migration user owns the extensions, which Supabase does not — the runner
  restores their EXECUTE after each migration; keep that in mind before
  trusting a grant failure seen only locally.
- **A server page never picks the organisation.** "The first academy by
  name" was wrong for everyone in more than one organisation (a league
  secretary whose child plays; Joey) and was found on seven pages on 4 Nov
  2026. The organisation the browser is showing lives in `lib/org.ts`; a
  screen that needs it before fetching uses `lib/use-current-org.ts` from a
  client loader, and the `page.tsx` stays a sign-in gate (the thin-page
  rule). `scripts/test-org-follows.mjs` opens nine pages with a throwaway
  organisation that sorts first and fails if any of them shows it.
- **The four-role Home** is `home_jobs` (0186) + `app/home-jobs.tsx`;
  `scripts/test-role-nav.mjs` proves the two-tap rule in a real browser.
  A new job for a role is a change to `home_jobs` and a row in that test.
  **Simplicity rules (Joey, 4 Nov 2026):** a parent's Home is at most a
  screen and a half at 375px and has ONE list (their three jobs are rows in
  Needs you, never a strip as well); one orange card at a time; no Channels
  list on Home (the Chat tab); the next two fixtures for a parent, three
  for a coach; announcements older than 14 days are not shown; "to answer"
  is one number everywhere — games and sessions in the next three weeks a
  child has not been answered for; plain words ("17 not answered", never
  "quiet"); the home editor is a button that says Edit, not ☰. A coach who
  is not staff sees on the Admin hub only what the database lets them do
  (`scripts/test-coach-scope.mjs`).
- **A game's photos come down at a family's word** (M5, 0223). Only the
  squad's coach adds them, after being shown who must not be photographed
  (0128 — we never claim to have looked at a picture); only the squad sees
  them, never the public match centre or a share card. Anyone in the squad
  can take one down AT ONCE, without a reason, and only a coach puts it
  back: a family should never have to argue for a picture of their child to
  come down. The bucket's read rule is the row's (`may_see_match_photo`),
  so "hidden" holds for the file too.
- **An open offer holds its place** (R-20, 0221). A place offered after a
  trial, or to a returning player at rollover, is counted against everyone
  else until it is answered or lapses — but never against another offer
  (first to answer, first in). Free places are counted in one place,
  `app_private.program_spots_left` / `places_held_by_offers`, and the 0083
  guard uses the same; a new screen or route that counts registrations by
  itself will sell a returning child's place to a newcomer. An offered
  place bends the program's birth years and dates (the club placed the
  child), never gender, and PlayFootball-first still holds (accepted as
  pending). A returning family's "no" takes the child off the squad.
- **"Feels instant" (Joey, 11 Nov 2026; built 13 Nov; 0273–0274).** Every
  main screen is the browser's: the server page is a session gate and a
  shell, and the screen comes from one function in Sydney through
  `lib/hooks/use-screen` — memory and IndexedDB, stale-while-revalidate,
  one request per key shared by whoever asks (Home starts its sections'
  requests with the SAME arguments the sections use, so the key matches;
  `home_jobs` was fetched twice for a month because it did not), a quiet
  refetch when the tab comes back after thirty seconds, and
  `prefetchScreen` for what a tap leads to (Home warms the four tabs and
  the next game; a chat row in view warms its chat). A chat is
  `channel_screen`, a game `game_screen` (definer, under the pages' old
  rules: the roster only for the game's coach), Home's competitions
  `home_competitions` and the Admin hub `admin_hub` (invoker: the caller's
  own policies). A new screen gets its own function, its own skeleton in
  its own shape (`data-skeleton`, which time-screens waits for) and goes
  through `useScreen` — never a server read across the Pacific. Netlify
  will not move this plan's functions to Sydney ("You cannot edit functions
  regions"; NEEDS JOEY #27), so only the API routes still cross it.
  - **A tap shows its result at once and rolls back with a sentence.**
    RSVP (Home, the game, a chat card), a sent message (the bubble stays,
    with the row's id; it used to vanish until the broadcast), a reaction
    (put back with a word if refused), a goal (`ahead` on the panel: the
    higher of the database's score and the taps since; the hero is told by
    a `squadroom:score` event), approving a join or a registration (the
    row goes, and returns with the reason), a fee or a referee run marked
    paid. A refusal is `plainRefusal` (lib/offline/outbox.ts): our own
    sentences are kept, Postgres's are not shown to a parent.
  - **Measure before touching it:** `THROTTLE=fast4g scripts/time-screens.mjs`
    (Fast 4G, CPU 4× slower; `SCREEN=` to pick) and `scripts/time-taps.mjs`
    (tap to screen change for RSVP, send, score), both against
    `npm run serve:test` — never alongside a suite run, which the demo
    guard then blames for the game the timer made. Targets: tap feedback
    under 100 ms, first content under 1 s cold and 300 ms warm
    (`docs/SCALE.md` §6).
- **Past seasons are always visitable; head to head on every game (Joey,
  15 Nov 2026; 0279).** A finished season is read-only and nothing in it is
  ever deleted: `end_season` closes a competition and every table of it
  (`fixtures`, sheets, events, appointments, entries, squads, adjustments,
  corrections, forfeits, changes) refuses writes and deletes until
  `reopen_season`; the competition itself cannot be deleted. The season
  switchers read `competition_seasons` (the app) and
  `public_competition_seasons` (the match centre, anon): a league's seasons
  are its competitions of the same type, newest first. A new season from the
  last is `new_season_from` (rules, fees, clubs and the rolled-over teams'
  entries copied; `previous_competition_id` kept). A team's history follows
  the rollover lineage both ways (`team_lineage`, `team_history`: position,
  W-D-L, goals, points, how the finals went); a family's Fixtures offers
  `my_seasons` / `season_fixtures`. Head to head (`head_to_head`,
  `public_head_to_head`, `public_fixture`, the public game page
  `/c/{slug}/game/{fixtureId}`) is **this season's only** (Joey, 15 Nov,
  0281): the two teams' meetings in the season the game belongs to, a
  summary (played, each side's wins, draws, goals) and the list, each a tap
  away; past seasons are never mixed in. A division that hides scores shows
  "played", and no player's name is in it.
- **RLS costs are per row SCANNED, not per row returned.** Measured on
  60,000 messages: filtered by channel it is an index scan at ~1ms; an
  unfiltered `select from messages` is a seq scan at ~836ms, because the
  policy function runs 60,000 times (`Rows Removed by Filter: 56483`).
  - The `(select fn(...))` wrapping only caches when the ARGUMENT is
    constant. `is_channel_member(channel_id)` varies per row, so it cannot
    be hoisted. That is why every read goes through an RPC that takes the
    channel id and filters on the index FIRST.
  - Never write an unfiltered select against messages, events or reactions.
    It will look fine on seed data and fall over on a real season.
- Measured headroom at one large club (250 members, 28 channels, 60k
  messages, 23MB): chat list 1.5-5ms, opening a channel 5.6ms, paging 5.2ms.
  The database is not the constraint at hundreds of users; Realtime
  concurrent connections are.
- Supabase Realtime uses `postgres_changes` behind a single
  `useChannelMessages` hook. It does not scale — it re-evaluates RLS per
  subscriber per change. Swap it for broadcast-from-trigger before onboarding
  roughly the twentieth academy. Keep the hook the only place that knows.
- Dev SMS uses Supabase test phone numbers. Real Twilio is prod only.
- **A result waits for its safety check, at the table (hiro item 28, 22 Dec 2026; 0462; switch `safety_gates`, Coach Pro).** With the switch and the team's Coach Pro a game's FIRST result needs `answer_safety_check(event, { head_knocks, cards, suspensions })` first (`result_safety_checks`, closed to every browser). **The gate is a trigger on `events` (and on `match_boards.result_saved_at`), not a line in `set_event_result`**, because a result has three roads: the form and the board are REFUSED ("Do the safety check first…": `needsSafetyCheck()` in `components/safety-check.tsx` opens the sheet and saves again); the free ticker's full time (`live_tick`) and a results file (`apply_imported_results`) are recognised by the call stack (`pg_context`) and are never refused — their score is HELD in the check's row and written when the check is answered. A new function that writes `events.our_score` is refused like a person unless its name is added to that trigger's list. A head knock becomes a `player_concussions` row; a sending-off in a club game needs the coach's answer (games 0–20; no rule is invented) and makes **a club's own suspension: `suspensions.scope = 'club'`, `competition_id` and `entry_id` null** (so `serve_suspensions`, which matches a fixture's competition and entries, can never serve it; a new reader of `suspensions` must not assume a competition). It is counted down by the next club game's check for a player who took no part, once. League fixtures' cards stay the league sheet's. `app_private.suspension_now` now returns either kind. **A new kind of notification is appended with `app_private.add_notification_kinds(array[...])`, never by rewriting the check** (another builder's kinds are lost on replay otherwise). A suite that saves a result on a team with Coach Pro holds the gates off (`holdOff` in `scripts/_coach-pro.mjs`). `scripts/test-hiro-28-safety-gates.mjs`.
- **A head knock stands a player down to a date (hiro item 29, 22 Dec 2026; 0465; switch `concussion_standdown`, Coach Pro).** A concussion recorded for a player whose team has it makes a `concussion_standdowns` row: `academies.standdown_days` (default 21, the club's to change, 7–120) from the day it happened. **Until the return date AND the club's clearance (0168's own path) the player cannot be selected**, and that is enforced at the tables — `event_lineup_players` (starting or bench; `out` is allowed), `match_boards.lineup`, a `sub` row of `event_ticker` — through `app_private.standdown_refusal`, plus the planner through `app_private.standdown_now` (which now returns `until`). `match_board` tells the board who is standing down (`players[].standdown`) so its default bench and "Fill the pitch" leave them out. Read by the club's coaches and the child's own family only. **The words are deliberate and Joey's to confirm** (`STANDDOWN_GUIDE` in `components/standdown.tsx`): the length is the club's own setting, not medical advice or an official rule; common community guidance for under-19s also asks for at least 14 days symptom-free; check your association's policy. A concussion recorded BEFORE the switch was on has no stand-down row (it behaves as 0168 always did). `scripts/test-hiro-29-concussion-standdown.mjs`.
- **The playbook is the coach's; a family reads a copy of what was shared for one game (hiro item 30, 22 Dec 2026; 0468; switch `playbook`, Coach Pro).** `playbook_items` (a squad's, or `team_id` null for the club's shared library, which only owners and admins write) holds formations, set pieces, drills and sessions as JSON: a diagram is `{ markers, strokes }` in 0–100 coordinates with our goal at the bottom (`components/playbook/diagram.tsx` draws and edits it; arrows are plain strokes drawn by dragging). **Both tables are closed to every browser, and the one function a family calls (`event_playbook`) reads `event_playbook.snapshot` — the copy made when the coach attached it — never a library row**, so a later edit or delete changes nothing a family was shown. A game takes a formation and set pieces (shared or kept); a training takes a session or drills (never shared), and `event_playbook` hands the coach last week's to reuse in one tap. A formation's shape is the match board's own (`FORMATIONS` / `slotsFor`, or `free` with a slot per player), so the board's Shape sheet loads one through its own `saveSetup` → `board_setup`. The starter set is `app_private.playbook_starters(format)`, in our own words. `scripts/test-hiro-30-playbook.mjs`.
- **A development plan locks when agreed, and a family's read of any Coach Pro feature is ONE helper (hiro item 31, 22 Dec 2026; 0471; switch `idp`, Coach Pro).** `development_plans` is a row a VERSION (draft → shared → agreed → superseded), closed to every browser. The coach drafts and shares; the family agrees or asks for a change (`answer_development_plan`); a 13+ player with their own login (`players.profile_id` AND a guardian) must agree too. **Agreed is locked by a trigger: nothing but "superseded" may ever change on it, not by the coach, the family or the service key** (the service key may delete, for erasure; a cascade may). Editing a shared plan makes it a draft again; `save_development_plan` after an agreement makes the next version, and the agreed one stays in force until that is agreed. **Built on 0196**: a review is a `player_reports` row (kind `report`, shared) with `plan_id`, `goal_progress` and `next_review_on`; a coach's private note is still kind `note`. **`app_private.family_may_read(player, feature)` is the one place a family's read of a Coach Pro feature is decided** (the child's own family AND the team has the feature) — plans, fitness results, training load and the career record all ask it, and it is where "or this child has Analysis Pro" goes; staff's side is `app_private.staff_may_develop(player, feature)`. The card's Pro sections are `app/card/[playerId]/pro-sections.tsx`, which asks the server nothing unless the club added one. `scripts/test-hiro-31-development-plans.mjs`.
- **Fitness percentiles are the club's own, with their N (hiro item 32, 22 Dec 2026; 0474; switch `fitness_testing`, Coach Pro).** `fitness_sessions` and `fitness_results` (closed to every browser); the battery and which way each test runs is `app_private.fitness_tests()`. A player's standing (`app_private.fitness_standing`) is the share of the OTHER players, by their latest result, theirs is as good as or better than — in the squad, and in the club's active teams of the same age group and season — and is null under five players. No outside norm is used anywhere. A family gets its own child's numbers and standing and nothing that names another child. The 2 km run is typed "9.45" (minutes.seconds) and kept in seconds. The chart is `components/fitness/chart.tsx`: one series, one ink, the values also in a table. `scripts/test-hiro-32-fitness-testing.mjs`.
- **Effort is logged through one door, and its flags are a guide (hiro item 33, 22 Dec 2026; 0477; switch `training_load`, Coach Pro).** `log_rpe(event, player, rpe)` is the one function a person calls for one answer — the player (their own login: logged as `player`), a parent (`family`) or the squad's coach (`coach`); `log_squad_rpe` is the coach's list. Load = RPE × minutes, where minutes are the session's length or, in a game, the player's `event_player_stats.minutes` when kept. Only a training or game that has started, within 14 days. `app_private.load_summary(player)`: the last 7 days against the weekly average of the last 28 — `spike` (≥ 1.5), `drop` (≤ 0.5), `nothing_logged` (14 days), and `starting` where there is nothing before this week to compare with (0478: a first week is never a spike) — always shown with "a guide, not medical advice" (`LOAD_GUIDE`). **The prompt is a card on Home (`my_rpe_prompts`, asked only when the switch is on), never a push.** `scripts/test-hiro-33-training-load.mjs`.
- **Leaderboards are the club's choice of audience, and the youngest have none (hiro item 21, 22 Dec 2026; 0400; switch `leaderboards`, free).** Nothing stored but two settings on `academies`: `leaderboards_audience` ('staff' by default, or 'team': a squad's own families see their own squad's board) and `leaderboards_min_age` (default 10, so U6–U9 have none — for staff too, who are told why: taking part, not who scored most). Numbers are `event_player_stats` plus the goals of a game whose stats are not saved yet (`event_ticker`), so a board moves live and nothing is counted twice at full time. Never anon, never another club, never another squad's families. `scripts/test-hiro-21-leaderboards.mjs`.
- **A career record is one read (hiro item 34, 22 Dec 2026; 0480; switch `career_record`, Coach Pro).** `player_career(player)`: a row a season and squad from `event_player_stats` by the game's squad and that squad's season — the player's row follows them through rollover, so nothing is copied — with cards from the league sheet for a league game and from the board or the result check for a club game (the greater, never the sum). Staff and the child's own family (`family_may_read`). `scripts/test-hiro-34-career-record.mjs`.
- **The coach dashboard only reads (hiro item 35, 22 Dec 2026; 0483; switch `coach_dashboard`, Coach Pro).** `coach_dashboard(team)` gives a row a player from what each feature already keeps, and a column only where that feature is on for the team (`has`); **a helper that answers null is still one row in a FROM clause — `(select … from app_private.fn(x) h where h is not null)`** (0466 and 0484 both fixed a flag that marked everybody); a new Coach Pro feature that wants a column adds it there and to `app/admin/teams/[teamId]/dashboard/dashboard-screen.tsx`. A squad's Coach Pro screens share one gate, `components/pro-team-gate.tsx` (`ProTeamGate`, `ProEntry`). `scripts/test-hiro-35-coach-dashboard.mjs`.
- **Squadroom bills clubs and academies, and it is DORMANT (master brief,
  22 Dec 2026, AGENT 3 a; 0520–0521; `docs/BILLING.md`).** This is the
  billing the Pricing rule above said not to build yet: Joey's brief of 22 Dec
  asked for it, behind `platform_settings.billing_live` (false). While it is
  false — and for every organisation outside the pilot (`billing_pilot`: the
  organisations billing is on for alone, which is how Joey tries it on one
  club and how a suite proves it on a demo club: `scripts/_billing.mjs`
  `pilotBilling`; **a suite never sets `billing_live`**) — nobody is billed,
  nothing is queued, shown or limited. Ask `app_private.billing_applies(org)`
  (on for it, and not free: clubs and academies pay; leagues, organisers and
  schools are free unless `org_billing.free` says otherwise). Per active
  team, monthly or yearly, card or BECS, on Squadroom's OWN Stripe account
  through `app/api/billing/*` and `lib/billing/*` — test keys only
  (`billingStripe()`), no `stripeAccount`, nothing shared with `lib/stripe`,
  `app/api/payments` or a payment request: **a parent never pays Squadroom
  for anything core and a club's bill can never be a line on a family's
  invoice.** Prices, the free start (30 days, no card), the legal name and
  the ABN are settings and PLACEHOLDERS until Joey sets them on
  `/platform/billing`, which answers `joeylameri@outlook.com` alone
  (`app_private.is_billing_admin`: a platform admin AND that sign-in
  address). A club's state (`org_billing`, closed to every browser) is
  written only by `billing_record` (service role, from the subscription and
  invoices READ BACK from Stripe: the confirm route, the webhook with its own
  secret `STRIPE_BILLING_WEBHOOK_SECRET`, the daily sweep). Owners and the
  Treasurer run it (`may_run_billing`; More → Billing; cancel any time).
  **Overdue never touches a family.** Reminders at 1, 7 and 14 days, seven
  days' notice from day 23, and from day 30 — only if that notice is seven
  days old — club SET-UP is read-only: one trigger function
  (`refuse_when_billing_read_only`) on seven tables (teams, programs,
  academy_extras, club_roles, venues, competitions, academies' settings),
  refusing only the people who run the club, with one sentence (`SQ402`).
  Never attach it to anything a family or a coach on the sideline writes
  (messages, events, RSVPs, attendance, reports, registrations, join
  requests, payments, players, members); `test-billing-rules` fails if the
  list grows that way. A screen knows a club is billed from a MARKER row
  `billing` in `academy_extras` (no new request; not a switch, not in
  `EXTRAS`, never read by the database). Tax invoices are our own page over
  Stripe's invoice (`taxInvoice()`), GST-inclusive, and say so while the ABN
  is a placeholder. **Coach Pro's billing changed with it (0521; this
  replaces "past_due is off" above):** seven days' grace on a failed card
  (`team_coach_pro.past_due_since`), a team that ends or is deleted queues
  its subscription's cancellation (`billing_jobs`, done by
  `lib/billing/jobs.ts` — the database cannot call Stripe), and an owner or
  Treasurer of a paying club adds Coach Pro as a line on the club's bill
  (`source = 'bill'`). `scripts/test-billing-rules.mjs`,
  `test-billing-club.mjs`; by hand `test-billing-local.mjs` (Joey's side,
  local database) and `test-billing-stripe.mjs` (Stripe test clocks).
- **Analysis Pro for one child, and it is NOT ON SALE (Joey, 20 Dec 2026 and
  the master brief, AGENT 3 b; 0523; `docs/ANALYSIS_PRO.md`).** Two ways to
  have it: the club's (a team's Coach Pro: free to that team's families) and
  the parent's (one child, monthly or per season, when the team has none).
  **Ask ONE helper and nothing else: `app_private.analysis_pro_for(player)`**
  = the team has Coach Pro OR the child has a live row in
  `child_analysis_pro`, whichever shop it came from (`source`: stripe, apple,
  google, comp — never asked by a reader, so web, iPhone and Android are one
  entitlement). 0455's `board_readable(event, player)` asks it for one child
  on that team (with no child named it is 0455's answer). So does 0471's
  `family_may_read(player, feature)` (0524): the two shared gates a family's
  read of a Coach Pro feature goes through, and the only two the helper is in
  — both still need the club's switch for that feature. What a family
  reads (`child_analysis`, `child_game_timeline`) checks two things: is this
  their child (`is_guardian_of`), and the helper — and names no other child.
  **Nothing core is locked and nothing that was free was narrowed**: every
  function and screen of it is new, and the paywall is `<AnalysisProLine>`
  (`components/analysis-pro-line.tsx`): one calm line and Upgrade, in the
  place the thing would be, never a sheet, dialog or overlay. A parent's
  purchase is on Squadroom's own account (`app/api/analysis-pro/*`,
  `lib/analysis-pro/*`; test keys only; cards only; no child's name sent to
  a shop) and shares nothing with a club's fees. Which child a receipt is
  for is the **intent** (`analysis_pro_intent` → `analysis_pro_intents`),
  carried through the shop (Stripe's metadata, Apple's `appAccountToken`,
  Google's obfuscated account id); an entitlement is written only by
  `analysis_pro_record` (service role) from a subscription READ BACK from
  Stripe, a signature verified offline to Apple's root
  (`lib/analysis-pro/apple-verify.ts`; the message's own root is never
  trusted) or Google's answer about a purchase token (only its SHA-256 is
  kept). In the apps Upgrade is the shop's own purchase, never a link to the
  website's checkout (`lib/adapters/purchases.ts`: an interface to a plugin
  that is NOT installed — Apple and Google are built server-side and have
  never met a real receipt). A shop holds one subscription a product, so the
  store products are "child slots" 1–4 (`docs/APP_STORE.md` §8). **No double
  paying**: a team getting Coach Pro (a trigger on `team_coach_pro`) queues
  each paying child's web subscription for a pro-rata refund and
  cancellation (`billing_jobs` `end_analysis_pro`, `lib/analysis-pro/jobs.ts`,
  `proRataRefund`: the unused seconds, rounded down) and tells a store buyer
  how to cancel; the messages say "your child", never a name (they are
  pushed). A family's own game log (`family_children`, `family_games`,
  `family_game_events`; typed or live on the match board's `derive()`) is
  for a child at any club or none, holds no club's data and is read by that
  account alone. On sale = `analysis_pro_live`, or a club's families in
  `analysis_pro_pilot` (Joey's, on `/platform/billing`; a suite uses
  `scripts/_analysis-pro.mjs` and never puts it on sale); More's row rides
  on the `analysis_pro` MARKER in `academy_extras` (as billing's does). A
  new kind of notification is added with
  `app_private.allow_notification_kind('x')` (0520), never by re-typing the
  list. `scripts/test-analysis-pro-rules.mjs`, `test-analysis-pro.mjs`; by
  hand `test-analysis-pro-stripe.mjs`.
- **Sign-in: passkeys, Apple and Google, and a code for everyone (master
  brief, 22 Dec 2026, AGENT 3 c; 0530; `docs/SIGN_IN.md`).** Four ways in
  beside the password, and ONE rule over all of them: **they are the first
  step — nothing here mints a two-step pass, trusts a device or raises a
  session**, so an owner, admin or league staff member meets the six-digit
  code afterwards exactly as before (`test-sign-in-rules` fails if a file of
  this path names one). **A passkey** (WebAuthn; Face ID, Touch ID or a
  fingerprint is how the device agrees to use it) is verified by our own
  code, `lib/sign-in/webauthn.ts` (no library, no app imports: the suite
  plays the authenticator): our challenge (spent BEFORE anything is checked,
  five minutes), our origin and name, the person VERIFIED by the device
  (always required), the signature by the public key kept in `passkeys`, a
  counter that does not go backwards; then a session minted on the server,
  as the emailed code's is. Added from Settings → Sign-in & security
  (`app/settings/passkeys.tsx`), used from "Sign in with a passkey"
  (`components/account/other-ways.tsx`). In the phone app Face ID sign-in IS
  the passkey (not a saved session unlocked by a face: that proves nothing
  to the server) and needs the Associated Domains click and
  `/.well-known/apple-app-site-association`: built, never run on a device.
  **Apple and Google** are Supabase Auth's, and their buttons are drawn only
  where the deployment says they are set up (`AUTH_APPLE_ENABLED`,
  `AUTH_GOOGLE_ENABLED` → `/api/auth/providers`): Google never without
  Apple, never inside the app's web view; switching a provider on is Joey's
  clicks, never a script's — nothing changes a Supabase project's auth
  settings. **Nobody gets a second account**: a provider's sign-in comes
  back through `/auth/callback` to `/auth/landed`, which (`oauthLanding`,
  `lib/sign-in/rules.ts`) ADOPTS a mobile-made account whose club-given
  address (`account_emails`) the provider has just proved (the address
  becomes its sign-in, as proving it by code does; the empty account the
  sign-in made is removed), ties the sign-in as an ALIAS (`sign_in_aliases`)
  to an account that reads and has proved that address, sends a newcomer to
  `/auth/finish` (names, a mobile, the terms; a mobile on somebody's account
  is never taken over) — where "I already have a Squadroom account" joins
  the sign-in to that account by its emailed code (Apple's hidden email
  matches nothing by itself). Only an account made by that very sign-in,
  minutes old and holding nothing is ever folded into another, and who made
  it is read from `app_metadata` (Supabase's), never from anything a person
  writes. **"Email me a code instead"** is on Sign in for every account with
  an address and now on the two-step wall beside a code that went by text
  (`POST /api/two-step/send {via:'email'}`; a demo account's code is still
  only shown). A person with a passkey or a provider is not asked to make up
  a password (`PasswordGate` asks `my_sign_in`). Children's rules are
  unchanged: a provider or a passkey signs an account in and joins nothing.
  `scripts/test-sign-in-rules.mjs`, `scripts/test-sign-in.mjs` (a passkey in
  Chrome with a virtual authenticator; provider-made accounts through the
  admin API — the round trip through Apple and Google themselves has never
  run).
- **Three ways in for somebody with no link (the master brief, Agent 5, 22
  Dec 2026; 0560).** A signed-in person in no club lands on `/join/start`
  (never the founder's `/start` unasked): "I have a link or code" (`/join`),
  "Find my club" (`/join/find`), "Just follow a team" (`/join/follow`); a
  parent's Home has one quiet line back to it, "Add a club or team". **A
  join link has ONE six-character code** (0089, 0271) — a second spelling of
  the same row, so it expires, is used up and is revoked with the link; it is
  printed under the QR. **A typed code is rate-limited where it is READ**:
  `/join/<code>` and the request route share one counter (`join_code_miss`,
  thirty wrong codes an hour an address), and past it a real code and a wrong
  one get the same answer (`attempts_over`, which looks without counting,
  beside 0294's `attempt_allowed`). **Find my club keeps 0266's rule: only a
  club that chose to be listed** (`find_a_club`) is found — what is relaxed is
  "has something open"; an unlisted club answers `ask_to_join` in the same
  words as a club that does not exist. "Ask to join" is a pending
  `join_requests` row with no link and no squad, decided by the same approve
  route: the person becomes a member of the club and is in NO team chat until
  the club puts them in a squad. `scripts/test-people-01-three-ways.mjs`.
- **A club or a league hosts an event; it is core, not a switch (Agent 5;
  0561–0563).** Its own tables (`club_events`, `club_event_audiences`,
  `club_event_tickets`, `club_event_bookings`, `club_event_updates`), not
  rows of `events`: an event is answered per adult with a head count, can be
  for the public, sells tickets and keeps a waiting list. **Written by
  functions only** (`save_club_event`, `rsvp_club_event`, `cancel_club_event`,
  `check_in_club_event` …); a guest reads their own booking and never a door
  code or a Stripe id (column grants). **What keeps a club that hosts nothing
  unchanged is that every reader answers an empty list** (`my_club_events`)
  and `components/events/coming-events.tsx` draws nothing for one — a new
  place that shows events must do the same, never an empty "Events" block.
  Who is invited is ONE function, `app_private.club_event_invitees`; the
  public is nobody in particular, and a league's "every club" audience is a
  COUNT to the host, never names. The waiting list moves up by itself,
  strictly in order; nothing is paid while waiting; a promoted paid place is
  held 24 hours, a first one 30 minutes (`sweep_club_events`, every ten
  minutes, also queues the day-before and two-hour reminders). **Paid is
  Stripe's word alone** (`club_event_booking_paid`, service role, from the
  signed webhook's `metadata.kind = 'event_booking'` branch); tickets are a
  direct charge on the club's account through `app/api/events/checkout`,
  cards only, no fee column. "Can't go" after paying refunds nothing by
  itself (the host chooses); cancelling marks every payment `refund_due` and
  `app/api/events/refund` issues them. The door is `check_in_club_event`
  through the outbox (idempotent). The desk reads `desk_events(academy)`;
  the club website reads `public_club_events(slug)`; a shared link is
  `/e/{id}`. `scripts/test-people-02-host-an-event.mjs`.
- **A teenager's login is not the player's owner (Agent 5; 0570–0571; switch
  `player_accounts`, off by default).** 0215's route stands (a parent
  invites, the teenager claims, the parent approves) with a secret link
  (`give_player_login` → `/join/teen/{token}` → `claim_player_invite`) so a
  mobile will do; nothing is ever texted. **From 0570 a 13–17 login is linked
  ONLY in `player_logins`, never in `players.profile_id`** (an adult's link,
  0239): `is_guardian_of`, My family, the medical record, the fee quote and
  the card therefore answer a teenager NO by default, and a new function
  built on "guardian of" or "own record" does too. What a teen CAN do is
  given by name through `app_private.teen_player(profile, academy)`
  (`player_home`, `player_answer`, `log_training_effort`, highlights). What
  they CANNOT has a floor each, keyed on `app_private.is_child_account`
  (any login row for a player under 18, ended ones included): no `payments`
  row, no registration or join request, no renaming, a restrictive policy on
  `player_medical`, no phone number from the directory or a contact card, no
  hat but `player`, and **no one-to-one or private group at all**
  (`channel_members_no_child_private`; 0294's guardians-in-every-chat still
  finds the parents, through `guardians_of`). A comparison with
  `teen_player()` needs `coalesce(… , false)`: it answers NULL for no login.
  Either the parent or the club ends a login (`end_player_login`,
  `club_end_player_login`), which removes the membership and deletes the
  account's `auth.sessions`; removing the switch ends them all. **At 18:**
  the teen rules stop by date of birth with nothing run; the adult link is
  written by `graduate_teen_logins` (nightly, and at once from
  `my_player_state`), after which `is_guardian_of` no longer answers a
  parent for that player. A players' chat is `channels.audience = 'players'`
  and exists, and takes messages, only with two staff in it holding a
  current Working With Children Check (the hook for hiro item 17).
  A teenager's effort goes into Agent 2's `training_loads` through its own
  helpers (`log_training_effort` → `load_event_row` + `write_rpe`, as
  'player'); `log_rpe` itself knows a player by `players.profile_id` and so
  does not know a teenager.
  `scripts/test-people-03-player-accounts.mjs`.
- **Player highlights (Agent 5; 0580; the club's `match_video`).** A trim
  (two times over a game's `event_videos` row; nothing copied) or an upload
  (private bucket `player-highlights`, 60 seconds, 30 MB). **Who sees one is
  `app_private.may_see_highlight` and nothing else** — the table's policy,
  the file's policy and every function ask it: the player (an adult, or a
  teenager's own login), their parents, the squad's coaches and the club's
  staff; the squad once a coach shares it; the Welfare officer once it is
  reported; a hidden one, the staff only. Only a coach writes feedback
  (`review_highlight`) and there is no reply: the parents read every word
  the child reads, and no coach–player thread exists. A report is a
  `conduct_reports` row (0169), so it reaches the Welfare officer the way
  every report does. The browser measures a clip's length and may compress
  it (`lib/highlights/clip.ts`: a 720p canvas recorded at 1.5 Mbit/s, no
  sound; nothing server-side, no paid service); the server enforces the
  declared length and the file's real size. The reel is behind
  `app_private.reel_on(player)`: the team's Coach Pro, or
  `app_private.analysis_pro_for(player)` the day that function exists.
  `scripts/test-people-04-player-highlights.mjs`.
- **Three things the people suites taught on the shared database (Agent 5,
  29 Dec 2026; 0573, 0581).** A trigger declared `UPDATE OF role` does not
  fire for an update that names only `roles` — and since 0237 the hats ARE
  the `roles` array (`addHat` writes it), so a refusal on memberships must
  name both columns (0573 found a 14-year-old's account could be given the
  coach's hat). **A sub-query written inside a policy runs under the
  reader's own row policy**: `not exists (select … from player_highlights)`
  in a storage policy read a row the reader could not see as "no row", and
  let a hidden clip's file through to the family that uploaded it — ask
  such a question through a definer helper (`highlight_file_claimed`).
  And storage deletes only an object the caller may also SELECT, quietly
  doing nothing otherwise: after a row is gone, something must still let
  its remover see the file (`staff_of_highlight_file`). Before re-creating
  a function, compare the database's body with the definition yours is
  based on (`.shots/cmp-fns.mjs` did it by name): 0571's contact card was
  first based on 0040 and would have dropped 0337's block rule.
- **A squad's rooms by audience are `custom` channels with an `audience`, filled by the database (hiro item 17, Dec 2026; 0600; switch `chat_groups`, free).** `channels.audience` is 'all', 'players' (People's 0571), 'parents' or 'staff'; a squad has at most one room of each (`channels_one_team_room`). The squad's coach opens one with `open_team_room(team, audience)` and closes it with `close_team_room` (archived, messages kept; reopening is the same channel). **Nobody adds people to a room by hand: `app_private.sync_team_room` makes its members what `team_members` says, and a trigger on `team_members` keeps it so.** A room is made as an ordinary chat, its coaches added, and only THEN given its audience, because 0571 refuses a players' chat that does not already hold two staff with a current Working With Children Check — so a players' room cannot be opened on a squad with fewer than two cleared coaches, and the card says how many it has. In a players' room the players and coaches write; a parent of a player under 18 is brought in by 0076's standing rule and reads. Staff-only notes about a player are still `player_reports` of kind 'note' on the card. Migrations for hiro Part 2 are numbered 0600–0606, not the 0388–0411 of the build table: they depend on 0453–0582 and a migration must replay from empty in number order. `scripts/test-hiro-17-chat-rooms.mjs`; test-rls 6000.
- **Why somebody missed a session is beside the register, not in it (hiro item 18, Dec 2026; 0601; switch `attendance_reasons`, free).** 0099's `event_attendance` and `take_register` are untouched (the register works offline through the outbox and must not grow a second shape). `attendance_details` (closed to every browser) holds a reason from a fixed list, a short note and up to six lower-case tags for a mark that already exists; `set_attendance_detail` refuses a player who is not on the register yet. **Tags are the staff's: `player_attendance(player)` returns them only to a coach — the family and a 13+ player's own login (through `app_private.teen_player`) get the marks and the reasons and no `tags` key at all.** `scripts/test-hiro-18-attendance-reasons.mjs`; test-rls 6010.
- **An alert goes only to the squads it affects, in the club's name, and names no child (hiro item 19, Dec 2026; 0602; switch `branded_alerts`, free).** `send_club_alert(academy, kind, scope, body)`: kind is weather, ground or reminder; scope is `{event_id}`, `{venue_id, on}` or `{team_id}`, turned into squads by `app_private.club_alert_teams` (the club's staff any squad; a coach only their own — a ground on a day crosses squads, so it is the staff's). The people are those squads' `team_members`, never the sender. **The body is refused if it holds a first name (three letters or more) of a player in those squads: it is shown on a lock screen.** A trigger on `notification_queue` puts the club's name at the front of the title and `payload.brand {name, logo_url}` on `club_alert`, `event_cancelled`, `event_changed`, `event_back_on` and `event_reminder` while the switch is on; a chat message is a person talking and is left alone. The crest is not yet the push's own icon. **Suites aim an alert at a squad of their own (`h.squad()` in scripts/_hiro.mjs): Joey's account coaches the demo's real squads.** `scripts/test-hiro-19-club-alerts.mjs`; test-rls 6020.
- **The squad's vote is 0202's vote with players in it and an ending (hiro item 20, Dec 2026; 0603; switch `potm_voting`, free).** Votes are still cast with `vote_player_of_match` into `potm_votes`; the coach opens with `open_squad_vote` (the squad's parents and players are told, no player named) and closes with `close_squad_vote`, which gives the most votes 0202's own award (`set_player_of_match`) — a tie comes back `{ ok: false, tie }` for the coach to settle. **Nobody votes for themselves: a trigger on `potm_votes` asks `app_private.voter_player`, which finds a 13–17 player's login through `app_private.teen_player` (never `players.profile_id` alone).** A voter is never shown the count; the coach's `tally` splits players' votes from parents'. `player_potm(player)` is the profile's list, for the family, the player and the coaches. With the switch on, the stats card's old family-vote line is hidden (one vote card, not two). `scripts/test-hiro-20-squad-vote.mjs`; test-rls 6030.
- **A game's moments sit on its video, and a clip is still People's highlight (hiro item 22, Dec 2026; 0604; switches `match_video` + `video_clips`, free).** `event_videos` gains `kickoff_ms`, `second_half_ms` and `marks` (the coach's own, at most sixty). `video_moments(video)` places the day's `event_ticker` taps on the video's clock once kick-off is set (eight seconds early, so the build-up is in it) beside the marks, and says in `clip_for` who the caller may make a highlight for — 0580's own `may_make_highlight`. **There is one clip store: "Clip" opens `/highlights/new?player=&game=&video=&at=` and the highlight maker starts there; nothing is cut or copied by this feature.** An uploaded video seeks in place (`#game-video-{id}`); a YouTube or Vimeo link opens at the time; any other link shows the time. `scripts/test-hiro-22-video-moments.mjs`; test-rls 6040.
- **A game's kit is words, and it rides on the reminder (hiro item 23, Dec 2026; 0605; switch `match_kit`, free).** A squad's kits are text on `teams` (`kit_home`, `kit_away` from 0121, `kit_alt`, `kit_keeper`); a game has `kit_field` (home / away / alt / other), words for "other", the keeper's and a note. One reader, `event_kit(event)`, for the fixture and the team sheet (null with the switch off). **The reminder is not re-made: a trigger on `notification_queue` adds the kit to the body of `event_reminder` and `selected` — joined with " · " to the app's own reminder line, as a sentence after a sentence — and nothing else.** Only a game has a kit. `scripts/test-hiro-23-match-kit.mjs`; test-rls 6050.
- **A game's officials are team management's to see (hiro item 24, Dec 2026; 0606; switch `official_duties`, free).** `event_officials` (closed to every browser): a concussion spotter — one of the squad's adults, never a child's login — and, for a game of the club's own, a referee by name; a league game's referee is read from 0161's `referee_appointments` and never copied. `event_officials(event)` answers the squad's coach and the club's staff and refuses a family, the spotter included: the rostered person reads only `my_official_duties(academy)` (their Home and the game) and can `decline_official_duty`, which tells the squad's coaches. The note to the spotter names no child. **Referee payments are not part of this and stay parked.** `scripts/test-hiro-24-official-duties.mjs`; test-rls 6060.

- **A new club's first team and its link are one step, allowed before two-step (hiro item 3, 29 Dec 2026; 0346; no switch).** `/start` → `/start/team` → the link on the screen. `start_first_team(club, name, age group)` reads the founder's OWN membership row plainly — the role helpers hide an owner's hat until two-step sign-in is done (0231), which is the wall this step comes before — and is safe on a password alone because of what it can touch: only the club's owner, only while the club has NO team (an empty club its founder made minutes ago); from the second team on it is Teams under the ordinary rules. Called again it returns the same team and a live link, never a second. A league has no squads and goes to its set-up list. The time is the database's: `academies.first_link_at` (with `created_at`; `start_timing`). **Found on the way: `/start/setup` is a bare page, so the two-step wall never stood there and a brand-new owner read "Setting up is for a club's owner or admin"** — `components/two-step-wall.tsx` now stands on that one bare path (`walled()`), and the list re-asks until it answers. A new bare page that needs an owner's powers has the same trap. `scripts/test-hiro-03-self-serve-start.mjs`.
- **Every importer is the same one screen in three steps (hiro item 4, 29 Dec 2026; no migration; switch `imports`).** `components/import-steps.tsx` (`ImportSteps kind step`) heads the draw, the roster and the PlayFootball importers: the switcher between the three only at step 1 (a link out while checking loses the work), then Upload · Check · Done. **The column mapping stays visible and changeable — it was never collapsed**: a mapping guessed and hidden is how a season lands on the wrong day (the importer's own note). "We run it elsewhere" (`competitions.mode = 'comms_only'`) is one tap from the lean wizard where the organisation has added `imports` (`data-run-elsewhere` → the classic form with that mode chosen; without the switch the wizard is unchanged); `tournament_wizard` itself still makes managed competitions only. `scripts/test-hiro-04-import-one-screen.mjs`.
- **A league sees which CLUBS opened a notice, never which people (hiro item 5, 29 Dec 2026; 0352; switch `notice_nudge`, the organiser's).** 0213's "Seen by N of M" is a count of people and stays one. `notice_clubs_seen(channel, messages)` adds, for the channel's host: how many entered clubs have opened a notice — somebody who runs or coaches at the club (`academy_members` owner, admin or coach) has a `notice_reads` row since it was posted — and the NAMES OF THE CLUBS that have not (the league entered them; a club's name is not a person). `nudge_notice_clubs(message)` queues one line to the heads (owners and admins) of each club that has not, once a day a notice and a club (`notice_nudges`, closed to every browser), kind `announcement_repeat`, **in words that are not the notice's** (a club-staff notice must not reach a lock screen). A club that has opened it is never nudged. Club → families was already level (`reping_club_message`, 0243) and is untouched. A suite's notice goes to a tagged competition with only the second demo club entered: the Demo Academy has a real person among its owners. `scripts/test-hiro-05-notice-nudge.mjs`.
- **The member record is made whole by the tables, not by each path (hiro item 6, 29 Dec 2026; 0355; no switch, no screen).** `app_private.settle_family(player)` runs from triggers on `players` (insert, squad change), `player_guardians` (insert) and `academy_members` (becoming active): a linked adult with NO membership row becomes a member as a parent (one the club REMOVED or only invited is left alone), an active member is put in the child's squad (`team_members`), and 0005/0245's trigger puts them in its chats. So a new joining path needs to write only the link and the squad — and must not assume a guardian is NOT a member. **Availability is never answered for a family**: "sets up availability" means the squad's sessions are in front of them to answer the moment the record is whole (0304's one tap). **Parents from a file** (`import_guardians`, a tick on the roster importer, owners, admins and the Registrar only): a line waits in `family_invites` (closed to every browser) and becomes a family link only when an account has PROVED that address — its confirmed sign-in address or a verified `account_emails` row (`app_private.proved_emails`); honoured by triggers on `auth.users` (the emailed code confirms an account AFTER its profile exists, so a trigger on `profiles` alone fires too early), `account_emails`, `profiles` and on joining the club. Nothing is minted, emailed or texted, and a mobile number never links anybody (0214). `member_record_gaps(club)` lists whose record is not whole. 0355 also backfilled already-linked members into their child's squad, once. `scripts/test-hiro-06-member-record.mjs`.
- **A player's profile: the coach's part, the family's flag, and seasons read from what each left behind (hiro item 7, 29 Dec 2026; 0358; switch `player_profile`).** One row a player in `player_profiles` (closed to every browser) and one read, `player_profile(player)`, for the family and the club's coaches (`app_private.profile_standing`: staff or the squad's coach is 'coach'; a guardian or an adult player is 'family'; a coach of another squad is nobody). **`development_status` is the coach's working note and is NOT IN a family's answer at all** — the key is left out, not nulled; a new reader for families must do the same. Captain and vice-captain are a squad's: `set_player_profile` takes the armband from whoever had it, and a trigger clears it when the player changes squad. **Injured is informational** (`set_player_injury`, the family or the coach; a note and "back about"): nothing reads it to refuse a selection, nobody is notified, and it is not the concussion stand-down (0168, 0465). Attendance is present-or-late over the register's own marks, null with none. **Seasons are not stored**: a row for each squad the player has a register mark at an event of, plus any season with only a squad number (0085, which rollover carries) — so history starts wherever registers were marked. The card's section is `app/card/[playerId]/profile-section.tsx`; the words are `lib/player-profile.ts`. `scripts/test-hiro-07-player-profile.mjs`.
- **Every roster in one place is one read over what helpers and duties already keep (hiro item 14, 29 Dec 2026; 0379; switch `rosters`).** `club_rosters(club, from, to)` (staff and the 'volunteers' area, as `volunteer_gaps`; eight weeks unless told, a year at most): every event in the range that has a job or a duty, with who is on each job and the family each duty is rostered to; `helpers` and `duty_families` since 1 January (done and coming); `families_yet_to_help`, a number. Nothing is stored and none of 0225/0252's functions changed. The Rosters screen draws it under the fortnight's gaps (`app/admin/rosters/all-rosters.tsx`); the spreadsheet is made in the browser from the same answer (`rosterRows` in `lib/rosters.ts`, written out by `lib/csv.ts`, dates day first), so the screen and the file cannot disagree. `scripts/test-hiro-14-club-rosters.mjs`.
- **A family link taken away takes what it made (Joey, 30 Dec 2026; 0607; a follow-up to 0355, no switch).** A membership knows when a link is what made it: `via_family` on `academy_members` and `team_members`, set only by `settle_family` and 0098's two triggers (all three re-created with the one column). When a `player_guardians` row is deleted — the app, 0127's take-my-data, a cascade from a deleted player — or the child changes squad, `app_private.unsettle_family(person, club)` takes the person's family-made place in any squad none of their children is in now (the squad's own trigger clears its chat seats), and, once their LAST link in the club is gone, a family-made club membership too — unless they are something else there: a hat other than parent, a `club_roles`, `league_roles` or `referees` row, a player themselves, or any squad place a link did not make. **The club membership goes as "removed, then deleted"**: `status = 'removed'` is what clears every chat seat in the club (0005; a plain delete clears none), and the row is then deleted so that no "removed" row stops 0355 settling them on a later link. **Held in its own right is never touched**: the marker is cleared the moment any other path writes the same row — a BEFORE INSERT trigger sees an insert that meets the row (`on conflict`), an update of a hat clears it, and the app's own writers that find the row and write nothing say so (`claim_membership`, service role, called by `addHat` and `joinTeam` in `lib/membership.ts`). A new server path that grants a membership without inserting must call it too. **Nothing made before 0607 is marked** (it cannot be told apart), so the rule is for links made from then on; a person the club removed is left as the club left them. **Because removal clears EVERY seat the person has in that club, a suite links a demo person only into a club where they hold nothing** (`test-family-view` picks one). `scripts/test-hiro-06-member-record.mjs` §8; test-rls 6070–6072.
- **Coach Pro's failed card says when it stops, and a team that goes stops being charged (Joey, 30 Dec 2026; 0608 on 0521; `docs/COACH_PRO.md`).** The grace is ONE stored day, `team_coach_pro.past_due_since`, and the gate (`app_private.coach_pro_on`, so `pro_feature_on`) reads it against the clock by itself: seven days (`app_private.coach_pro_grace()`) after the card first failed the team is off with no webhook, cron or screen arriving. A retry that fails inside the window does not restart it, a payment clears it, a later failure starts a new seven. **A new reader of "is Coach Pro on" asks `coach_pro_on`, never `team_coach_pro.status`** — `past_due` is on for a week and off after. The people who manage the team's Coach Pro read `source`, `failed_at` and `stops_at` on their rows of `coach_pro_state` (one line and "Update card" on More → Coach Pro, `failedCardLine` in `lib/coach-pro-rules.ts`); a parent's rows are empty; nothing is emailed or pushed. "Update card" is a setup-mode Checkout (`/api/coach-pro/card`) and the confirm route pays the open invoice with it. A team that ENDS (how teams go in the app) or is DELETED queues one `cancel_coach_pro` in `billing_jobs` per subscription in the same transaction (0521's triggers); `/api/coach-pro/team-gone` does that team's row at once from "End of season", the daily sweep does the rest; cancelled immediately, no refund, safe twice. **A dev server that has been up for hours can keep an old copy of a `lib/` module after an edit** (the narrowed `drainBillingJobs` ran unfiltered until the file changed again): when a route behaves like yesterday's code, log from it before believing the query. A suite ages the grace with `failedDaysAgo` (`scripts/_coach-pro.mjs`), never by waiting. `scripts/test-coach-pro-grace.mjs`; test-rls 6080–6082.
