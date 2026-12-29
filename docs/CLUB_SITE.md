# The club website (hiro item 36)

Switch: `club_site` (More → Add features → "Club website"), off by default.
Migrations 0486–0487. Suite: `scripts/test-hiro-36-club-site.mjs`.

With the switch off, `/{slug}` is the front door it always was and none of
the pages below exist. With it on, `/{slug}` becomes the club's website.

## What a visitor gets (no account, no login)

| Page | Address | What is on it |
|---|---|---|
| Home | `/{slug}` | Today's games of the club's teams, live; what is coming up; the latest results; the news; the sponsors; Register |
| Teams | `/{slug}/teams` | Every team by age group; "Follow this team" (the league's public page for that team — no account); weekly training day, time and ground only if the club ticked it |
| Fixtures and results | `/{slug}/fixtures` | The club's fixtures and results in published competitions |
| Ladders | `/{slug}/ladders` | The table of every division a team is in, the club's teams marked |
| News | `/{slug}/news`, `/{slug}/news/{post}` | The posts staff published |
| Sponsors | `/{slug}/sponsors` | Name, logo, a line and a link |
| About | `/{slug}/about` | The club's own words, and the competitions it plays in |
| Register | the button on every page | Goes to `/{slug}/register` on Squadroom's own address |

Crest and colours are the club's (Settings → Club). Fixtures, results,
ladders and live scores update by themselves: they are the leagues' own
public answers. Each page is re-made at most once a minute and is the same
for everyone (no cookies), so it is fast and can be cached.

## The public rules (kept by the database)

- Team names, scores, fixtures, ladders, the news staff wrote, sponsors.
- **Never** a child's name or photo, a roster, or anyone's contact details.
  The functions a stranger can call read no player, guardian, member or
  profile at all.
- The words a club types (the line under its name, About, a news post) are
  **refused if they hold an email address or a phone number**.
- A news picture cannot be published until a member of staff ticks "No child
  is identifiable in this picture, or we have consent for every child in it".
  Who ticked it and when are kept. The table itself refuses a published
  picture nobody vouched for.
- A post comes down in one tap (More → Club website → Take down), and is
  off the site within a minute.
- Nothing of a competition before its Publish; nothing of a competition run
  elsewhere; a division that keeps scores private shows "played", no score,
  no table.
- A club's own training sessions and friendlies are not listed. Training
  TIMES (weekday, time, ground) appear only if the club ticks "Show each
  team's weekly training".

## What the club does

More → Club website:

1. **About the club** — a line under the name, the About words, and the
   training-times tick. Save.
2. **News** — Write a post: a title, the words, one picture (made smaller on
   the phone before it is sent). Publish, or keep as a draft. The same posts
   show in the app for members (More → Club news).
3. **Your own domain** (optional) — below.

Sponsors are More → Sponsors (the `sponsors` feature), as before.

## The club's own domain

Netlify serves ONE site for every club. A club's domain is an alias of that
site; the app works out which club it is from the host name
(`proxy.ts` → `public_club_by_domain`).

### The club's three steps (on the screen)

1. **Add it**: type the domain (`www.yourclub.com.au`).
2. **Add one DNS record** where the club bought the domain. The screen shows
   it:
   - `www.yourclub.com.au` → a **CNAME** record, name `www`, pointing to the
     Squadroom site's host (shown on the screen);
   - a bare domain (`yourclub.com.au`) cannot take a CNAME → an **A** record,
     name `@`, to `75.2.60.5` (Netlify's load balancer). Recommended: use
     `www` and let the registrar forward the bare domain to it.
3. **Check**: the server looks the record up and says what it found. "Record
   found" means the club controls the domain and has pointed it at us.

### Joey's step (by hand, in Netlify — NEEDS JOEY)

The DNS check does **not** make Netlify answer for the domain. A person adds
the alias. No API is called and nothing is paid for by the app.

1. Open app.netlify.com → **Sites** → the Squadroom site.
2. **Domain management** (left menu) → **Production domains** → **Add a
   domain**.
3. Type the club's domain exactly as on their screen (e.g.
   `www.yourclub.com.au`) → **Verify** → **Add domain** (Netlify calls it a
   *domain alias*).
4. Wait for **HTTPS**: on the same page, under **HTTPS**, press **Verify DNS
   configuration**, then **Provision certificate** if it has not started by
   itself. Let's Encrypt issues it once the club's record is visible; it can
   take up to an hour.
5. Open `https://www.yourclub.com.au` — it should show the club's Home.
   Tell the club.

Notes: check the Netlify plan's limit on domain aliases before promising
this to many clubs; a certificate covers every alias on the site.

### What happens on a club's domain

- `/`, `/teams`, `/fixtures`, `/ladders`, `/news`, `/sponsors`, `/about` are
  the club's pages; the canonical address of each becomes the club's domain.
- `/register` and anything that is the app (`/signin`, `/admin`, …) is sent
  to Squadroom's own address: accounts and sessions live there.
- The league's public pages a fixture links to (`/c/…`) are served as they
  are.
- A domain nobody verified, or whose club has switched its website off,
  shows no club: it is sent to Squadroom's own front page.

`proxy.ts` now has two matchers: the old list (paths that read the session
on the server), and every page request **on a host that is not Squadroom's
own** (`missing: host …`). On Squadroom's own hosts the static shells are
still served without the proxy running. When the site itself gets a domain
of its own, add it to the `missing` list in `proxy.ts` (until then such a
host just passes through `isOwnHost`, which reads `NEXT_PUBLIC_SITE_URL`).

## Events (people and events)

`public_club_site` carries an `events` key **if** a function
`public.public_club_events(text)` exists when it runs (it calls it with the
club's slug); Home then draws an Events block from
`[{ id, name, starts_at, venue, url }]`. Until that function exists there is
no key and nothing is drawn. Nothing else needs changing.

## The look

The pages use the app's tokens only — `--bar`, `--brand`, `--line`,
`.display`, `.card`, `.eyebrow` — with the club's colour as the one accent,
capitals in the display face for headings and scores, 6px corners, thin
rules, scoreboard rows for results (`ScoreRow`) and ticket-like cards for
fixtures (`FixtureTicket`), all in `app/[slug]/site/site-frame.tsx`. A
change to the tokens restyles them with no change here.

## Not built

- A site map and robots file per club domain.
- Search inside the site; a photo gallery; more than one picture a post.
- A club-chosen order or hiding of sections.
- A public contact form (the rule today is no contact details at all — see
  below).

## NEEDS JOEY

- **Add each club's domain alias in Netlify** (the clicks above), and check
  the plan's alias limit.
- **Contact details**: the brief says never anyone's contact details, so
  About and News refuse every email address and phone number — a club's own
  general address (`info@club…`) included. If a club address should be
  allowed, that is one field and one decision.
- **The site's own domain**: when Squadroom gets one, add it to
  `proxy.ts`'s `missing` list.
