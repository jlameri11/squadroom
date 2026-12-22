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
- Both through `next/font` in `app/layout.tsx`: self-hosted (no request to
  Google from a phone), `display: swap` with a metric-matched fallback, so
  nothing shifts when they arrive.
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
