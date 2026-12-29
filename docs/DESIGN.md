# The Squadroom look

Joey's brief of 22 Dec 2026 (`docs/MASTER_BRIEF.md`, Agent 4; the longer
wording is Part A of the 20 Dec brief in `docs/HIRO_BUILD.md`). This is the
manual: the tokens, the rules, the three signatures, and how a club's colour
is made readable. The stylesheet is the truth — `app/globals.css` — and
`scripts/test-look.mjs` fails when the two drift.

It must never be mistaken for hiro (dark navy and gold, big rounded cards, a
soft rounded face, a coloured left sidebar). So: black and white, the club's
own colour as the only accent, a condensed scoreboard face in capitals,
square corners, rules instead of shadows, a WHITE side menu.

## 1. Colour

**Squadroom has no colour of its own.** Black `#0B0B0C`, white, paper
`#FAFAF8`, warm greys. The club's colour is the **only accent**. Three
colours mean something and are never decoration, in every club:

| | light | dark | means |
|---|---|---|---|
| `--accent` (orange) | `#C2410C` | `#FF7A45` | needs you: a count, and only a count |
| `--yes` (green) | `#1C7A4C` | `#4FB587` | Going |
| `--no` (red) | `#8E3020` | `#E0826D` | Out, called off |

No gold anywhere, no navy, no yellow ("maybe" is grey). The one yellow in
the product is a yellow card (`--card-yellow`), because that is what it is.

### Tokens (`app/globals.css`, `:root`; the dark values in the two dark blocks, which must stay identical)

| Token | Light | Dark | Job |
|---|---|---|---|
| `--paper` | `#FAFAF8` | `#000000` | the page. Dark is true black |
| `--surface` | `#FFFFFF` | `#0E0E10` | a card, a panel, the menu |
| `--surface-2` | `#EFEDE8` | `#1C1C1F` | a chip, a pressed row, the current menu item |
| `--surface-3` | `#F5F4F0` | `#070708` | the faintest step |
| `--ink` | `#0B0B0C` | `#F5F3EE` | words |
| `--ink-2` | `#45433F` | `#B8B5AE` | secondary words |
| `--ink-3` | `#65625C` | `#99968F` | labels and hints (still 4.5:1 on `--surface-2`) |
| `--line`, `--line-2` | `#E3E0D9`, `#EEEBE5` | `#2A2A2E`, `#1C1C1F` | the 1px rules |
| `--edge` | `#8A8780` | `#6E6C67` | a rule that must be seen (3:1): a perforation, a control's edge |
| `--rule` | `#0B0B0C` | `#F5F3EE` | the 4px rule on a key panel |
| `--bar`, `--bar-ink`, `--bar-line` | `#0B0B0C`, white | same | the app bar and the matchday band: **the club's colour** in the app |
| `--bar-tile`, `--bar-chip` | | | a day tile on the band, a chip on a tile |
| `--brand`, `--brand-ink` | black, white | white, black | the solid button. **Never the club's** |
| `--club`, `--club-ink` | ink | ink | the club's colour as a fill (the Match chip, a crest tile, a ring) |
| `--club-text` (= `--brand-text`) | ink | ink | the club's colour as words (a match time, a link-like label) |
| `--highlight`, `--highlight-ink` | ink | ink | the club's second colour: the active tab, the bar on the current menu item, a ticket's top rule |
| `--radius-s`, `--radius`, `--radius-l` | 4, 5, 6px | | corners |
| `--motion` | 150ms | | every transition |
| `--shadow` | a 1px hairline | | kept as a name; never a blur |

Tailwind's own scale is set to the look in the same file (`@theme`):
`rounded-md`/`lg` 4px, `xl` 5px, `2xl`/`3xl` 6px; every `shadow-*` is the
hairline; the default transition is 150ms. So a screen that says
`rounded-xl shadow` already follows the look. Hand-written `rounded-[10px]`
and the like are brought to 5px, and a pill-shaped **button or link**
(`rounded-full`) is drawn square-ish; a status chip (a `span`) stays a pill
and a switch keeps its track (`data-round` opts a button out).

`lib/brand/tokens.ts` mirrors the values for what cannot read a CSS variable
(a share card, an email, the Settings preview of the other theme).

### How a club's colour is made readable (`lib/brand/colour.ts`)

One rule, applied the same way to every club, in light and in true-black
dark. `clubTheme(primary, secondary, mode)` writes the tokens; the app
switches them on with `<html data-club>` (never on Squadroom's own pages).

1. **The bar and the band are the club's colour exactly as chosen.** It is
   never adjusted. The words on it are white where white reaches 4.5:1,
   else Squadroom's black, else — in the narrow band of mid-tones where
   neither quite does — pure black, which always reaches 4.58:1 (`inkOn`).
2. **A tile on the band** is the colour moved 10% toward its own ink (a
   chip on a tile, 20%); where the words would then drop under 4.5:1 it is
   moved **away** from the ink instead, which only adds contrast
   (`shadeOn`).
3. **The colour on the page** — as a fill (`--club`) or a rule
   (`--highlight`) — is walked toward black in light, toward white in dark,
   in 2% steps, only as far as it takes to reach **3:1** against the paper
   AND a card (`reach`). As **words** (`--club-text`) the same walk goes to
   **4.5:1**. A colour that already reads is not touched.
4. **A bar that is nearly the page's own colour** (a white club in light, a
   black or navy one on true black: under 1.3:1) gets a hairline edge.
5. The owner is told when a colour moved, with the shade that is used
   (Settings → Club: `clubThemeNotes`).
6. Buttons stay black (white in dark). Orange, green and red are never in
   the layer.

`scripts/look-contrast.mjs` measures every place the layer paints, for
**every organisation's colours in the database** and a sweep of 799 colours
(36 hues × 3 saturations × 7 lightnesses, the greys, white, black, yellow,
second colours), in both themes: 20,904 pairs, and it fails under 4.5:1 for
text or 3:1 for a fill or a rule.

Do: `background: var(--bar)` with `color: var(--bar-ink)`; `var(--club)`
with `var(--club-ink)`; `color: var(--brand-text)` for an accent word.
Don't: `style={{ background: club.primary_colour }}`, `text-white` on a
token that flips, a hex in a screen (test-look counts them).

## 2. Type

- **Barlow Condensed 700, in capitals**: headings (`h1`, `h2`, `.display`),
  scores, times and big numbers (`.score`, `.display`; sizes `text-score`
  2.75rem, `text-hero` 3.5rem).
- **Inter** for everything read as prose, and for small labels (`.eyebrow`:
  0.6875rem, 600, tracked, capitals; `.tag`, `.typechip`, `.badge`).
- Both are files in the repository (`app/fonts`, latin, woff2, OFL), loaded
  by `next/font/local` in `app/layout.tsx`: no request to Google from a
  phone or from a build (a build that could not reach Google silently
  shipped Arial), `display: swap` with a metric-matched fallback, so nothing
  shifts when they arrive.
- Every size is rem (`scripts/test-text-size.mjs`); nothing sets a size on
  the root.

Do: `<h2 className="display text-xl">`. Don't: a sentence of prose in
capitals; a size in px; a third typeface.

## 3. Shape

- Corners 4–6px. Rules, not shadows: `.card` is a 1px ruled box.
- A **key panel** carries a 4px rule along its top: `.panel` (ink), or
  `.panel-club` / `data-club-rule` (the club's). Sheets carry it too.
- Buttons are square-ish and solid: `.btn` (black), `.btn-quiet` (ruled).
- Counts are a small square orange block (`.pill`): the only orange.

## 4. Signatures

### The match ticket (a fixture card)

![The match ticket](design/ticket.png)

A ruled box with the club's rule along the top, the answer torn off along a
perforation (a dashed `--edge` rule with a notch at each end). `.ticket`, and
the phone's Home cards wear it by their data attributes
(`data-home-event`, `data-home-next`) without a change to their markup.

### The scoreboard row (a game on one line)

![Scoreboard rows](design/scoreboard.png)

The time, the score or the ladder place in the condensed face at the left,
the two sides, the state at the right; rows separated by a rule
(`.scorerow` + `.score`). Fixtures on the phone are this already (`.row`
with a `.display` time); the desk's Scoreboard is its big version.

### The matchday strip (the week on the club's colour)

![The matchday strip](design/matchday.png)

The week as seven day tiles on a band of the club's colour, with the
one-line headline above it. Today's tile is white; a game is a solid chip in
the band's ink, a session a quiet one (`.matchday`, `.matchday-days`,
`.matchday-day[data-today]`, `.matchday-ev[data-kind="game"]`). On the desk
(1024px+) it is the top of "This week".

## 5. Icons

One set, `components/icons.tsx`: thin strokes (1.75) on a 24px grid, in the
colour of the text beside them (`<Icon name="trophy" />`; `label` when the
icon is the only thing speaking). The cards of the game are
`<CardIcon colour="yellow|red|blue" />`. **No emoji** anywhere the app
draws: an emoji is drawn by the phone, in the phone's colours. People's own
messages and reactions are theirs and are left alone. A line the app itself
wrote into a chat (the sideline ticker, a fixture or poll preview) is still
stored with its emoji — it is also the push notification's text — and is
drawn with the icon on screen (`appLine` / `AppMark`).

## 6. Motion

150ms (`--motion`, Tailwind's default duration). Under
`prefers-reduced-motion: reduce` every animation and transition is off.

## 7. Desktop (1024px and wider)

See "The desktop frame" at the end of this file (part b of the brief).
Phones keep their bottom tabs exactly as they are; nothing in this section
reaches a screen under 1024px.

## 8. Checks

| What | Where |
|---|---|
| Tokens present, no gold or navy, no emoji, fonts loaded and self-hosted, corners, true black, motion, the three menus, a phone's words | `scripts/test-look.mjs` |
| Every club colour, every painted pair | `scripts/look-contrast.mjs` |
| Token pairs AA, the two dark blocks agree | `scripts/test-brand.mjs` |
| Club colours end to end | `scripts/test-branding.mjs` |
| Before and after, every main screen, four people, light and dark, 375 and 1440 | `scripts/look-shots.mjs before|after|pairs` → `.shots/look/` |

## The desktop frame (1024px and wider)

![The club's page](design/dashboard-club.png)

Designs: `design/dashboard-club.dc.html` (with the KPI row of 23 Dec),
`dashboard-coach.dc.html`, `dashboard-organiser.dc.html`,
`dashboard-parent.dc.html`, `dashboard-player.dc.html` (authoritative;
`club-desk*.dc.html` are superseded). Under 1024px nothing here exists: every rule is inside
`@media (min-width: 1024px)` and `html[data-desk]`, the code is an
`import()` made only when the frame is showing, and phones keep their bottom
tabs exactly as they are.

**A WHITE side menu** (`components/desk/desk-chrome.tsx`, `.desk-menu`):
condensed capitals, a 4px bar of the club's colour on the current item, a
count in **black** (orange stays for "needs you" on the page). Who gets
which is `lib/desk/use-desk.ts`; the items are one pure function,
`lib/desk/menu.ts` (`deskMenu(kind, facts)`).

| Who (`DeskKind`) | Menu | Home (`app/desk/`) |
|---|---|---|
| `club` — owner, admin, committee | This week · Chat · Teams & people · Fixtures · Join requests (who may decide them) · Money (who may see it) · Competitions · *Coaching:* Coach Pro · Settings · "You're also … Switch" | `desk-home.tsx`: the band, "3 jobs. 6 sessions. 2 games.", seven day tiles; the KPI row; To do, Club health, Scoreboard, Club chat |
| `coach` — coach, manager, coordinator | *My team:* Today · Squad · Chat · Fixtures · Attendance (their next session's page) · *Coach Pro:* Match board (the next game's, when added) and, as their screens arrive, Highlights · Development · Playbook · Settings. Headed by the coach, not the club; no "Do anything" | `coach-desk.tsx`: the band ("Training tonight. Game Sunday."), a note when it is within three hours, the KPI row, the next session's attendance with Nudge, the next game, Highlights to review (a hook), My squads when there are several |
| `league` — organiser | *Competition:* This weekend · Draw · Results · Referees (when added) · Clubs · Notices · Discipline (when added) · Chat · *Events:* Tournaments · Settings | `league-desk.tsx`: the band ("54 games this weekend.", grounds and clubs), the KPI row, Needs you, the weekend by ground, the competitions |
| `family` — parent, adult player | Home · Fixtures · Chat · My family · Payments · Settings · "Your clubs … Find another" | `family-desk.tsx`: a column per child (the next thing, Going / Out), To do, Latest chat |
| `player` — a player's own login (13+) | Home · Fixtures · Team chat · (My stats · Highlights · Development · Training log when their screens exist) · Settings. **Dark**, whatever the theme | `player-desk.tsx`, from `PlayerDeskData` |

![A coach's Home](design/dashboard-coach.png)

![The organiser's Home](design/dashboard-organiser.png)

### The KPI row

`Kpi` in `app/desk/desk-parts.tsx`: a label, the number in the scoreboard's
face, and one line — a trend against the period before, or a plain fact.
**Real data only.** A number the reader may not see, or with nothing to
measure, is a dash with its reason; a trend is drawn only when BOTH periods
measured something; nothing is estimated.

The club's and the league's come from one reader, **`desk_kpis`
(0550, SECURITY INVOKER** like `desk_club`: counted under the caller's own
policies, null where they may not see, answered only to the people who run
the organisation; test-rls 5500):

| Tile | The number | The trend |
|---|---|---|
| Active players | children in an active squad now | "▲ N this month": added in the last 30 days (a player who left is gone from the table, so "a month ago" cannot be counted) |
| Answered this week | children answered for / expected, Monday to Sunday | points on last week, when last week had anything to answer |
| Fees collected | paid this calendar month so far (`payments.paid_at`) | % on the SAME number of days of last month, when anything was paid then |
| Training attendance | present or late / marked, this week's sessions so far | points on last week, when both weeks had a session marked |
| Results in (league) | games finished in the last 7 days with a result / played | points on the 7 days before |
| Referees appointed (league) | this weekend's games with a referee / all (from the games the page already holds) | "N games uncovered" |
| Entry fees paid (league) | entries paid / with a fee | what is still to come |
| Last notice seen (league) | — | a dash: the count lives on the notice ("Seen by N of M"); not gathered for this page yet |

A coach's tiles are their phone Home's data plus the app's own
`attendance_summary`: Coming (going / squad), Attendance over ten weeks;
"Minutes shared fairly" from the match board's `team_minutes` and "League
position" from `coach_team_places` (0551). Where one cannot be read — no
Coach Pro, no game saved on the board, no table — it is a dash that says
why.

Decisions made here (the brief left them open):

- **A coach's desktop is `design/dashboard-coach`** (it arrived on 23 Dec and
  replaced the first cut, the club menu trimmed). Their Home is their phone
  Home's own data (`simple_home`'s `coach.squads`), laid out wide —
  `desk_club` answers only the people who run the club. Two departures from
  the drawing: the register's ticks stay on the session's own page ("Take
  attendance" opens it), where a tap is kept with no signal; and the next
  game's panel shows who is coming and opens the planner and the match
  board rather than drawing a pitch (a plan is private to its own screen).
- **The league's menu follows `design/dashboard-organiser`**, with two
  honest differences: Draw and Results are two doors to one screen (the
  competition's Run tab), and there is no separate Entry fees item (they
  are on Clubs). Chat is kept: the league's rooms have no other door on a
  desktop. The design's rain note and "Close ground" are the club's own
  (grounds and their map pins are a club's); a league's page has neither.
- **"Settings" opens More** (`/more`): on a desktop it is the one door to
  everything that is not a menu item (Me, Club settings, Safety, Add
  features). The app bar's own More button is hidden there, as before.
- **The player's menu has Settings** though the design does not: a player
  must be able to reach their own details and sign out.
- **"Do anything", + New and the person** are a sticky bar across the top
  for the people who run a club or a league; on "This week" it takes the
  band's colour and is the top of the band.
- **The club's page keeps Club chat** as a fourth panel (the design has
  three): the desk already read it and the suite proves it.
- **An item whose screen does not exist is absent, never a dead link.**
  Wired on 29 Dec, after the five branches merged: the club's **Events**
  (`/calendar/events/new`, Host an event — an event itself opens from its
  tile on the week and from To do), a family's **Following**
  (`/join/follow`), a coach's **Highlights** to review
  (`/highlights/review`, with its count, where the club has Game video),
  **Dashboard** and **Playbook** (the squad's, where the club added them),
  a player's **Highlights** (`/highlights`). Still waiting (`WAITING` in
  `lib/desk/menu.ts`, switched on by passing an address in `facts.has`): a
  player's My stats, Development and Training log pages (their season, goals
  and rating are on their Home), and a coach's Development in one place.

### What the other branches' functions feed (wired 29 Dec)

| On the page | Read from | Whose |
|---|---|---|
| The club's events on their day's tile, and "N haven't answered for …" / "N refunds to send for …" in To do | `desk_events(academy)` (0563) | Agent 5 |
| A coach's "Highlights to review" panel and the menu count | `highlights_to_review(academy)` (0580) | Agent 5 |
| A coach's "Minutes shared fairly": of the players there for any minutes, how many have had half or more | `team_minutes(team)` (0457; the team's Coach Pro and the match board, else a dash) | Agent 2 |
| A coach's "League position" | **`coach_team_places(team)` (0551, this branch)**: the squad's coach only, SECURITY INVOKER, the ladder every competition screen draws; a division with no table is a dash (test-rls 5510) | Agent 4 |
| A family's Analysis Pro line (`<AnalysisProLine>`) | `analysis_pro_children()` — drawn only where it is on sale to this account, for a child of this club it is not on for and nothing refuses | Agent 3 |
| A player's whole Home | `player_home(academy)` (0571, the phone Home's own request) and `my_highlights(academy)`; an answer is `player_answer`, a rating `log_training_effort` | Agent 5 |

### The numbers

Nothing on a desktop Home is asked for the desk except the club's and the
league's own (`desk_club`, `desk_league`, 0338; `desk_kpis`, 0550) and a
coach's attendance figure (`attendance_summary`, the squad page's own). A family's and a coach's are
the requests their phone Home and Chat tab already make, so a desktop can
never show a number the phone does not. The headline is counted, not
written: jobs = the rows of To do; sessions and games = this week's events
that are not called off. A ring with nothing to measure is an empty ring, a
dash and the reason — never an invented number.

### A family's Home: the hooks

![A family's Home](design/dashboard-parent.png)

`FamilyDesk({ data, following, analysisPro })`:

- `analysisPro` is passed by the desk's Home from `analysis_pro_children`
  (see the table above) and draws Agent 3's own `<AnalysisProLine>`: one
  calm line and Upgrade, never a pop-up.
- Following: followed teams are kept on the phone that followed them (no
  account), so there is no list to read; the panel is the door to
  `/join/follow`. `following?: FollowedTeam[]` still draws rows the day a
  signed-in reader exists.

### A player's Home: the data contract

![The player's Home (the staff preview, sample data)](design/dashboard-player.png)

`lib/desk/player.ts` — `PlayerDeskData`, documented field by field. A part
that is `null` is not drawn. `usePlayerDesk` (in `app/desk/player-desk.tsx`)
fills it from `player_home` and `my_highlights`: the next game and the
answer, an open Player of the Match vote, the season's numbers, highlights
with the coach's last feedback, the development plan's goals (no progress
bar: a plan keeps none), the session waiting for a 1–10 rating. Not in
`player_home`, so not drawn: kit and arrival time, a position, the week's
load in a word.

A real account sees the player frame only when its persona is `player`
(`simple_home`), i.e. a player's own login. Until those exist, the whole
design is at **`/desk/preview/player`**: for the people who run a club, on a
screen 1024px and wider, fed by `playerSample()` and marked "Sample data" on
the screen. Anybody else who opens that address is told it is not theirs.
