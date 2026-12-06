# Demo walkthrough

Everything below is live at **https://squadroom-dev.netlify.app** against real
data in squadroom-dev. Checked end to end by `scripts/smoke-demo.mjs`, which
reports 0 blocking issues.

Run `node --env-file=.env.local scripts/smoke-demo.mjs` before any demo. It
walks every screen as a coach, as a parent and as nobody at all, and tells you
what is thin before a club does.

---

## Demo and real (7 Dec 2026)

The live site holds both, side by side:

- **Demo Academy** (`/demo-academy`) is the club every demo family, team,
  chat and season lives in. Until 7 Dec it was called NRIFA Football Academy.
  It still wears NRIFA's crest and blue.
- **Demo Premier League** is the demo league (was "Sydney Premier League").
  Its seasons keep their names (SPL Season 3, SPL Season 4), and the demo
  club's teams in them are "Demo U8 SPL", "Demo U10", "Demo U12".
- **NRIFA Football Academy** (`/nrifa`) is the real club: empty, owned by
  you, with the crest and colour, for real families. No demo account is in
  it, and nothing in this walkthrough happens there.

`node --env-file=.env.local scripts/check-real-nrifa.mjs` checks that the
real club holds no demo account. The suite runner makes the same check
after every suite. `scripts/split-demo-from-nrifa.mjs` is what made the
split, and is safe to run again.

Demo in **Demo Academy**. If your crest menu is showing NRIFA Football
Academy, tap it and switch first.

---

## Signing in

| Who | Email | Password |
|---|---|---|
| You — **owner of Demo Academy and of the real NRIFA Football Academy** (tap the crest to switch), and nothing at the league. Demo Academy is entered in the Demo Premier League, so there you see the league as a club head — its notices, the Clubs chat, fixtures, results, ladders, fees owed — never its admin tools | `joeylameri@outlook.com` | yours |
| **Head of academy** — Demo Academy's owner, nothing else (Joey, 9 Nov) | `head@squadroom-demo.test` | `squadroom-demo` |
| **League organiser** — **owns the Demo Premier League** (the organiser organisation is the organiser group, 0246), with the SPL's own staff beside them | `organiser@squadroom-demo.test` | `squadroom-demo` |
| Marcus Obi — coach only, no admin rights | `p61400000002@squadroom.invalid` | `squadroom-demo` |
| Sam Whitfield — parent of Leo and Zoe | `p61400000011@squadroom.invalid` | `squadroom-demo` |

The seeded families have `@squadroom.invalid` addresses on purpose — `.invalid`
is reserved so it can never resolve, which is right for a parent who signs up
with a phone number and a dead end for a demo. `scripts/demo-passwords.mjs`
gives them passwords instead; the sign-in screen defaults to a password rather
than a link. **Dev only.**

**Sign-up and sign-in codes in the demo (0272, the sign-up brief).** Any
`@squadroom-demo.test` address is a demo account: the six-digit code for
creating an account, signing in by code or resetting a password is **shown
on the screen** instead of emailed (nothing is ever sent to a demo
address), so a demo is never waiting on an inbox. Real addresses need
Resend (NEEDS JOEY #19). The demo accounts above all have a password, so
none is asked to set one.

**Two-step sign-in in the demo (0232).** Demo Academy and the SPL do not require
it yet (the switch is in Club settings, one way). Where an organisation does,
its owners and admins are asked for a six-digit code; a real account is
texted it, and a demo or placeholder account — which can receive nothing —
has the code **shown on the wall itself**, so the demo is never locked out.
Tick "Trust this device for 30 days" and that browser is not asked again.

Open a second browser profile or a private window to hold two sessions at
once. Showing the coach and the parent side by side is the demo.

---

## The ten minutes that sell it

### 1. The coach's morning — sign in as yourself
The home screen is the three things you are here to do, what needs you, and
the next fixtures — a screen and a half at most. Nothing to navigate to; the
chats are one tap away on the Chat tab.

### 2. Two organisations, two owners — and one account that sits in both
Demo Academy (an academy, yours) and Demo Premier League (a
league, the League organiser's). Since 16 Nov your crest menu shows Demo Academy
only: the SPL reaches you as a club head, through Demo Academy's entry — Home's
competitions, the league's Notices, the Clubs chat, fixtures, results,
ladders and the entry fees owed — with none of the league's admin tools.
Sign in as `organiser@squadroom-demo.test` for the league's side, or as
`head@squadroom-demo.test` to see a second person who sits in both worlds.

> Dribl has no equivalent. A league secretary whose own child plays needs two
> logins there; here one account wears whatever hats it holds, and the
> switcher (tap the crest) lists every organisation a person is in.

### 3. Chat — the WhatsApp half
**Chat → U8 SPL.** Messages with sender names and roles, two polls with real
votes, a fixture card with RSVPs inside the thread. Try the search icon:
"kit", "training".

Worth saying out loud: **phone numbers are hidden** (WhatsApp shows every
member's number to every member), **parent-to-parent DMs are off by default**,
and **an adult cannot be alone in a private chat with a child** — the database
pulls a guardian in, and children have no accounts at all.

### 4. Fixtures and training — **Fixtures** tab
67 events in the next 60 days: league games, gala day games and 78 training
sessions across three squads.

**Tap "Add weekly training."** Pick Tuesday and Thursday, a time, three
months. It says how many sessions before you press the button.

### 5. Take the register — open any session that has already started
**Everyone's here**, then mark the exceptions. The RSVP sits greyed beside each
name, so "said yes, did not come" is one line.

Then **Admin → Teams and players → U8 SPL → Attendance this term**: 17
players, 91% average, worst first. That is what the register is for.

> Dribl does not do training attendance at all.

### 6. Registration — **Admin → Programs and registrations**
Four programs: a camp, trials, weekly development, and a tour kept as a draft
so you can show that families cannot see drafts.

**Open January Holiday Camp.** Four places, seven applied — three were
**waitlisted by the database**, in the order they applied, because two parents
can tap Register in the same instant and only the database sees both.

Approve one. The team picker is on the approve button: approving without
assigning a squad leaves a family approved and still seeing nothing.

### 7. Run a competition — **Competitions**
- **Spring Gala Day** — 45 games, 6 fields, one day, live ladders in three divisions.
- **SPL Season 4** — 90 games, 10 Sunday rounds from 29 Nov 2026, three divisions (U8s, U10s, U12s Championship), the same eighteen teams, published at `/c/spl-season-4`. Season 3 finished on 20 Nov and stays readable as last season (the season switcher, Fixtures' past seasons, head to head). `scripts/demo-spl-season-4.mjs` made it from Season 3 as the organiser would, and is safe to run again.
- **U7s Come & Try** — six teams, **no draw yet**. Open it and press *Build the
  draw*. Choose **One day** or **A round a week**.

### 8. The public page — **Spring Gala Day → Clubs tab**
The code is already published: **https://squadroom-dev.netlify.app/c/demo-spring-gala**

Open it in a private window. No login. Fixtures, results, three ladders and
**Squads** with named players and shirt numbers.

Three controls worth naming: the academy chooses off / "Leo W." / full names
(**Settings → Club settings**), any family can be left off and that always
wins, and each player's own academy decides — running a gala day never
publishes a visiting club's children.

### 9. How a family gets in — **Admin → Teams → U8 SPL**
The join **code** is first and largest, above the link and the QR, because it
is the only one that works without a device in your hand.

| Squad | Code |
|---|---|
| U8 SPL | `YNS8YN` |
| U10 | `RPBSSG` |

Open **https://squadroom-dev.netlify.app/join** in a private window and type
one. Six boxes, no account needed. It lands **pending** — a short code is not
a shortcut past the coach.

### 10. The parent's side — sign in as Sam Whitfield
One list — **Needs you** — with the fees, the agreements, "10 to answer" and
the team chat, one orange card for the most urgent, then the next two
fixtures with **a row per child**: Leo and Zoe answered separately. Two bills
on **Payments**. **Sign up** shows the three open programs, and the camp says
which child is waitlisted and at what position.

**Settings → "Send it to your child"** is the link a 14-year-old opens: their
next game, kit colour and arrive-by time, no account, nothing to log into.
Children do not get accounts in Squadroom at all.

### 10b. A game, as a match preview — as Sam, **Fixtures → the next SPL game**

The top of the page is the game: both crests (the other side's initials
until 0210 is applied), "In 9 days" and the kick-off, on Demo Academy's colour.
**Preview** starts with Leo and Zoe's Going / Maybe / Out, then the ground
and its map, both sides' last five and their two rows of the ladder — tap
**Full ladder**. A played game (Spring Gala, Round 3) opens on the **Match
sheet** with "Full time 1–3". Every time is Sydney's, whatever the phone
says.

### 11. What a stranger sees — open **https://squadroom-dev.netlify.app/demo-academy** in a private window
The club's front door: crest, colour, the three open programs with the price
and the places left, **Register**, and the public draw. Nothing about a
person. An unknown slug says "not found" with a 200 — no enumeration oracle.

Tap **Register**. Three steps — who's playing, details and agreements, review
and send. Fill in a child, press Continue, type your name, then **reload the
page**: it reopens on step 2 with everything still there. The review step
says the fee and that nothing is charged now — a family pays once a human has
said yes.

### 12. The parent's own records — sign in as Sam, **Settings → My family**
Leo and Zoe: squad and number, kit sizes (editable), medical and emergency
details (editable), the agreements with **Withdraw** on each, PlayFootball
status, and a **Player card** — photo in a private bucket only this family and
the club's coaches can open, never published anywhere.

### 13. The club's season — **Admin**
- **New season**: preview, then every squad rolls up an age group with its
  families, chat and numbers; the "not yet re-registered" list with a weekly
  nudge.
- **Programs → SPL Squad Trials → Trialled**: offer a trialist a squad place
  for N days. The family sees it at the top of **Sign up** and on
  `/offer/…`; accepting is pre-approved and goes straight to the fee.
- **Collect payments**: two CSVs (every fee per child with Stripe ids; totals
  by program, squad and family) and **Refunds** — worked out when a family
  withdraws before or after the program's cut-off, issued here.
- **Registrations → Select**: tick many, one squad for all, Accept N.

---

## Inner West FC — the 10-minute demo (Big Club Mode)

A fictional big club, made by `node --env-file=.env.local scripts/seed-inner-west.mjs`
(idempotent; dev only): 40 squads across MiniRoos, Juniors, Girls, NPL, Seniors
and Over-35s; 800 players, 100 of them adults who are their own members; a
thousand parents; a full committee; two drawn grounds with every squad's
training slot; last Saturday's results and next Saturday's games; a Winter
Skills Clinic mid-way; a Saturday roster with gaps. Nothing in it is a real
club, badge or colour. `scripts/test-inner-west.mjs` checks it is all there
and signs in as each login.

Every login below uses the password **squadroom-demo**. Each shows one role's
Home; tap the crest (top left) if a login is in more than one organisation.

| Who | Sign in as | What to show |
|---|---|---|
| President | iw.president@squadroom-demo.test | Club HQ: needs a decision, this weekend, money; Admin → Club health, Game day, Activity |
| Secretary | iw.secretary@squadroom-demo.test | Message the club; the Committee room; Roles |
| Registrar | iw.registrar@squadroom-demo.test | Programs → Winter Skills Clinic (50 in, 8 waiting); PlayFootball not done |
| Treasurer | iw.treasurer@squadroom-demo.test | Who owes (the clinic's 14 unpaid); Collect payments — and never a medical record |
| U9–U12 coordinator | iw.coordinator@squadroom-demo.test | Their age groups' squads and coaches; the coordinator's Home |
| Team manager (U12 Red) | iw.manager@squadroom-demo.test | The squad's Duties (one swap asked for), Saturday's team sheet reminder, the managers' room |
| Coach (U10 Blue) | iw.coach@squadroom-demo.test | The squad, the register, the ticker on Saturday's game — a MiniRoos game keeps no score |
| Parent of two | iw.parent@squadroom-demo.test | Amara in U8 Red (MiniRoos) and Jonah in U13 Black (Juniors): two squads, two chats, one Home; a duty to swap; the clinic to pay |
| Over-35s player | iw.player@squadroom-demo.test | An adult who is their own member: their squad, their games, no guardian |
| Welfare officer | iw.welfare@squadroom-demo.test | Welfare: reports, incidents, the contact every family sees in Settings |
| Volunteer coordinator | iw.volunteers@squadroom-demo.test | Rosters: Saturday at Hawthorne with 8 of 9 spots open, the squads' duties, the ask |

### The ten minutes

1. **Sign in as the President.** Home is Club HQ. Open **Admin → Club health**:
   families joined per squad, squads with nobody in front of them, checks
   running out, PlayFootball not done. Then **Admin → Game day**: Saturday
   across the club by ground — called off, live, results, squads short.
2. **Admin → Roles.** The committee with a scope each: the U9–U12
   coordinator, twenty team managers, the Welfare officer. Then
   **Admin → Activity**: who changed what, when.
3. **Admin → Venues.** Hawthorne Reserve: the pitches drawn, Pitch 2 cut in
   half for the MiniRoos, the week of training slots, and **Close ground**
   for a wet Saturday — every session called off, every family told, in one
   tap (say it; do not tap it in a demo).
4. **Sign in as the parent of two.** One Home, two children in two streams:
   the next games, who has not answered, the clinic fee to pay, the duty
   with a swap asked for. Open Saturday's U8 game: the ground's canteen and
   BBQ jobs beside the squad's own, and "I can help". In **Settings → Help
   the club**, "Request a role": ask to coach U8 Red — it goes to the
   committee and changes nothing until they say yes. Back as the President,
   the request is on Club HQ with "waiting on WWCC" until her check is
   recorded under Checks; then Approve.
5. **Open the U8 game page's Match sheet tab.** MiniRoos keep no score — the
   line says so; the U13 game next door shows last week's 3–1.
6. **Sign in as the coach of U10 Blue.** The register, the ticker, "Report an
   incident or injury" on the Match sheet tab — it goes to the Welfare
   officer and the President only.
7. **Sign in as the Volunteer coordinator.** **Admin → Rosters**: Saturday at
   Hawthorne, 1 of 9 spots filled, the game days with no day set up yet,
   the squads' duties short or swapped. "Ask the club" sends one message.
8. **Sign in as the Registrar.** **Programs → Winter Skills Clinic**: 50 in,
   8 waiting, the places left; approve one. The Treasurer's view of the same
   program is the money, and never the children's medical notes.
9. **Settings → Features** as the President: every switch on; turn one off
   and show the screen that disappears — nothing greys out.
10. **Settings → Club settings**: club mode, the MiniRoos scores switch (off,
    the default; the U8 game keeps no score), the Welfare officer's contact
    every family sees.

## If somebody asks

**"Does it replace Dribl?"** No, and deliberately. Football NSW mandates Dribl
for registration, eligibility and match sheets — that is governance, and the
failure mode is a child being ineligible on a Saturday. Squadroom reads from
it (`Admin → Import a draw`, or `/scan` from a screenshot) and does everything
Dribl does badly or not at all.

**"Can we move our roster over?"** `Admin → Import a roster`. A spreadsheet,
mapped column by column with your confirmation. Re-importing a corrected file
matches on name, gender and date of birth instead of doubling the squad.
Parent numbers are never imported — families join with a code.

**"What does it cost?"** Free for parents and coaches. Squadroom charges
clubs, never parents: there is no application-fee column and no code path that
could add one.

---

### 14. A club in its own colours — sign in as Joey, **Settings → Club settings**

1. **Club logo and colours** is at the top. Demo Academy's crest is its logo; tap
   **Change logo** and pick any PNG, JPG or SVG — the colours in it are
   suggested at once ("From your logo"), **Use these** puts them on the two
   phones underneath (light and dark), and nothing changes for anyone until
   **Save colours**. Pick yellow to see the note: the header stays yellow
   with black text, buttons and links use a deeper shade on white screens.
2. Sign in as the **League organiser** (`organiser@squadroom-demo.test`):
   the bar turns the league's green with its logo. (That logo is a stand-in
   until the league sends theirs — NEEDS JOEY #16.) Your own account is
   Demo Academy's only, so the SPL is not in your crest menu.
3. As Sam: **Settings → Appearance** — Club colours or Black & white, and
   Match my phone, Light or Dark. It changes at once, for Sam only.
4. Sign-in and **/for-clubs** stay Squadroom's black and white, whatever the
   club; **/demo-academy** is always in Demo Academy's colours, whoever opens it.

Until migration 0209 is applied (NEEDS JOEY #12) the second colour is not
saved and Appearance lives on the phone rather than in the profile.

## Known gaps — say them before you are asked

| | |
|---|---|
| **Taking a payment** | Works end to end on Stripe test mode on the laptop (3 Nov, `test-stripe-e2e`). **On the live site** the Stripe keys are not on Netlify yet and Demo Academy's Stripe onboarding has not been clicked through, so a parent sees the bill and the screen says the club is still setting up, rather than offering a dead button (NIGHT_LOG, NEEDS JOEY #14). |
| **Push on a phone** | Works, but needs the PWA installed on a device. No notifications in a desktop browser. |
| **Live chat delivery** | Fixed (X-18): messages arrive by broadcast, 40 of 40 in the measurement. Still worth two phones in your hands at a ground before a club sees it. |
| **Native iOS app** | Needs an Apple Developer account. The Capacitor shell is written and has never been compiled. |
| **Match sheets, referees, discipline** | League mode (M9) — being built now so the SPL can run a season without Dribl. Until then, Dribl's. |
| **Refunds, instalments, vouchers, one checkout for several children** | All proven on Stripe test mode on 3 Nov, including the webhook marking each row. Live, they wait on the same two steps as "Taking a payment". |
| **Referee payouts through Stripe** | Parked (Joey, 3 Nov): Stripe will not move money between two connected accounts. Squadroom tracks who refereed and what is owed; the treasurer pays by bank transfer and marks the run paid. |
