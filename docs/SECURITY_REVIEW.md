# Security review — before real families come on

26–29 November 2026. Scope: the app in this repo, the Supabase project
squadroom-dev (which is also what the live site uses) and the live site at
squadroom-dev.netlify.app. No other Supabase project was read or touched.

## The short version

- **Another club's data:** nothing got through. A stranger, a parent, a
  coach, a team manager, a Treasurer, a President and a league organiser were
  each pointed at every other club's rows in 94 tables, at other people's
  account rows, at another family's private rows in their own club, and at
  193 read functions with another club's ids. `scripts/test-security-attack.mjs`
  does this on every full run from now on.
- **Four serious holes were found and are closed**, none of them in the
  club-to-club wall. They were in the edges: a public join route that could
  hand somebody else's account to a stranger (A-1), two-step that could be
  walked around (A-3), one-time codes that could be guessed in bulk (A-4), and
  the rule that a child is never alone with an adult in a chat, which held in
  the app's own screens but not against somebody writing to the database
  directly (C-1 to C-6).
- **Nothing here had been used.** No child has a sign-in yet, no SMS is
  configured, and the tables show no sign of any of it.
- **Seven things need you** (bottom of this page). The biggest: real families
  should not share a database with the test suite and the demo accounts.

Nothing in this review is deployed yet: the database changes are live (the
migrations are applied to the project the site uses), the route changes go
out with the next deploy.

## What was tried

| Area | How | Result |
|---|---|---|
| Another club's rows | 9 identities × 94 tenant tables × the other clubs, through the API with a real session | No leaks. Reads that are by design: a competition's draw, grounds and Notices room for clubs in it; your own notifications |
| Other people's accounts | settings, devices, codes, passes, emails, phones | None readable. Phone numbers of other members: 0 |
| Another family, same club | medical, payments, registrations, guardians, incidents, conduct, clearances, reports, concussions, consents, refunds | Parents see only their own. Treasurer sees payments, not welfare. Coaches see no money |
| Writes | 8 cross-club writes × 4 identities; 8 escalations by a parent in their own club | All refused |
| Read functions | 193 functions called with another club's ids as a stranger, a parent, a coach | Refused, empty, or answered with the caller's own club |
| Chat and children | a 14-year-old with a sign-in made for the test; 8 attacks by a coach and a parent | All refused after 0294 (5 worked before) |
| Uploads | 9 uploads that must be refused, listing and opening private files from outside the club | All refused |
| API routes | every route under `app/api` read for who may call it, what it trusts, and its limits | Findings A-1 to A-12 |
| Secrets | tracked files, all 519 commits, local builds, the live bundle | No live key anywhere. See S-1 to S-4 |
| Dependencies | `npm audit` | 9 moderate (all development tooling) → 0 |
| Supabase advisors | security advisors on squadroom-dev | 6 kinds of warning → 3, each explained under D |

## Findings

Severity is what it would have meant with real families on.

### Accounts, sign-in and codes

| # | Severity | What | Status |
|---|---|---|---|
| A-1 | High | **Account takeover.** `/api/competitions/join-team` is open to people with no account. It found an account by the mobile typed and attached the email typed to it, before checking the team code. That email then received the account's sign-in codes. Any account without an email on file (people added by a coach from their contacts, including coaches and admins) could be taken by anybody who knew its mobile number. | **Fixed.** The code is checked first. Signed in, you join as yourself. Not signed in and the mobile has an account: "sign in first". Nothing is written to an account by somebody who has not proved it is theirs. |
| A-2 | High | Same route made a confirmed account for any mobile with no limit, and a teammate could type the captain's mobile and become captain. | **Fixed.** 20 tries an hour per address; the captain's mobile only makes a captain together with the email the team was entered with. |
| A-3 | High | **Two-step could be bypassed** with a password alone: set your "email I read" to a demo address and the code was shown on screen, or change your mobile and have the code sent to you. | **Fixed.** Only the sign-in address makes a demo account. 0296/0297: somebody who must pass two-step and has not cannot change their mobile or email. `SQUADROOM_DEMO_CODES=off` turns on-screen codes off entirely (for production). |
| A-4 | High | **Codes could be guessed in bulk.** The "5 tries" counter was read, compared, then written, so hundreds of guesses sent at once all counted as the first. A right guess signs you in as that account. | **Fixed** for email codes and two-step codes: the try is counted before the code is compared, by exactly one request. |
| A-5 | Medium | Four staff routes (add a person, Stripe set-up, refunds, entry fees) checked the role but not two-step. | **Fixed** (`lib/two-step/gate.ts`). |
| A-6 | Medium | **A mobile number is never proved** but is how people are matched: sign up with the number a club is about to add as a coach, and you receive the hat when they add it. | **Open — needs you** (1 and 4 below). Proving a number needs SMS. |
| A-7 | Medium | `/api/auth/send-link` only knew the first 50 accounts and kept its limit in memory. No screen uses it. | **Retired** (returns 410). |
| A-8 | Low | Adding a contact by mobile returned the name on the account that number belongs to. | **Fixed**: returns the name typed. |
| A-9 | Medium | Link previews followed redirects and did not check where a name resolved, so a chat link could make the server fetch an internal address. | **Fixed**: every hop checked, DNS resolved, private ranges refused. |
| A-10 | Medium | CSV exports wrote names and answers as typed: a child named `=HYPERLINK(…)` runs as a formula on the Registrar's computer. | **Fixed** in all four exports. |
| A-11 | Medium | Join and team codes (6 characters) could be tried without limit when the guess was wrong. | **Fixed**: wrong codes are counted per address (0294, `security_attempts`). |
| A-12 | Low | One route trusted a header a caller can set for its per-address limit. | **Fixed.** |
| A-13 | High | **Sign-in limits were at 1,000 per five minutes** on the live project (raised for the test suite on the assumption production was a different project). | **Fixed**: back to Supabase's defaults (30/30/150). `npm run test:all` raises them for its own run and puts them back when it ends, however it ends. |
| A-14 | Low | A link after sign-in could be bent to another site with a backslash. | **Fixed.** |
| A-15 | Low | Stripe webhook: a replayed "paid" could turn a refunded payment back to paid; a refund event did not check which club's Stripe account it came from. Two taps on "issue refund" could refund twice. | **Fixed** (status guard, account check, idempotency key). |
| A-16 | Low | `/api/probe` was public and used the service-role key to run three queries per call. | **Fixed**: one public-status read with the publishable key. |
| A-17 | Info | Leaked-password protection was off. | **On** (checked against known-breached passwords at sign-up and password change). |

### A child is never alone with an adult in a chat

The rule was enforced by two database triggers that looked only at private
and custom chats, and only when a member was added or removed.

| # | Severity | What a coach could do with the browser console | Status |
|---|---|---|---|
| C-1 | High | Make a "team" chat containing himself and one child | **Fixed** (0294): the rule applies to every chat with a member list. A child comes with their parents or not at all |
| C-2 | High | Rewrite an adult's member row into a child (no trigger on update) | **Fixed**: a member row can only be muted or marked read |
| C-3 | High | Any member could make themselves host; a host could change a chat's type so the rule stopped applying | **Fixed**: neither column can be written by a person |
| C-4 | High | Write himself in as a child's guardian and remove the parents (the rule trusts guardians) | **Fixed**: nobody adds themselves as a guardian; only the owner or admin unlinks one |
| C-5 | Medium | Make a child an adult by editing the date of birth | **Fixed** for a child with a sign-in: only the owner or admin corrects it |
| C-6 | Medium | "Is a minor" was asked per club | **Fixed**: a child is a child everywhere |

C-1 to C-5 are in the attack suite, with a 14-year-old made and removed for the
test. No child has a sign-in on dev, so none of this had happened.

Left as is: unlinking a guardian does not re-check chats they are both in. It
never becomes one adult and one child, because the child leaves when the
former guardian does.

**Contacts never leave the phone: holds.** The picker is the phone's own; the
app never reads the address book (`getContacts` is called nowhere). What is
sent is only the people a coach picked and then confirmed on the review list.
One note: the native picker asks for the full contacts permission before
showing the picker. It still reads only the person picked.

### Uploads

Every bucket has a size limit and a list of allowed types. Only club crests
and sponsor logos are public. Nobody outside a club can list or open its
private files.

| # | Severity | What | Status |
|---|---|---|---|
| U-1 | Medium | Whoever could *see* a child's ID photo (the other team's manager and the referee, on match day) could also replace or delete it | **Fixed** (0294): writing is the family's and the child's own club's |
| U-2 | Low | Anybody signed in could write into any club's staff-photo folder under their own id | **Fixed** |
| U-3 | Low | Sponsor logos accepted SVG (a file that can carry script). Supabase serves it as a download with scripts blocked, and the app never made one | **Fixed**: bucket no longer accepts it. Club crests still do |
| U-4 | Low | A screenshot scan row could point at another person's file | **Fixed**: the path must be in your own folder |
| U-5 | Medium | Any coach in a club can read (and delete) any child's medical clearance letter, and reads the parent links of the whole club (1,117 at Inner West) | **Open — your call** (6 below) |
| U-6 | Info | File type is what the uploader says it is; files are served with that type and `nosniff`, so they cannot run as a page. Signed links last up to an hour, so a removed member's open link works until then. The two public buckets can be listed | Accepted |

### Database and Supabase advisors

| # | What | Status |
|---|---|---|
| D-1 | 31 functions without a fixed `search_path` | **Fixed** (0293). test-rls 247 keeps it so |
| D-2 | Trigger functions callable by name through the API | **Fixed** (0293, 0295). test-rls 248 |
| D-3 | 9 server-only tables with RLS on and no policy | **Fixed**: each has an explicit "nobody" policy. test-rls 249 |
| D-4 | Leaked-password protection off | **On** |
| D-5 | `citext` and `pg_trgm` installed in `public` | **Left, on purpose.** Moving them changes how 400 functions resolve case-insensitive comparison; a miss would silently make emails case-sensitive. Low risk where they are |
| D-6 | 16 functions a signed-out visitor may run | **By design**: the public pages (`public_*`, the status strip, an invitation's name). Each takes a slug and returns only what the public page shows |
| D-7 | 423 functions a signed-in person may run with elevated rights | **By design**: the app is client-first and each checks who is calling (test-rls 93 asserts it for every one; the fuzz above called 193 of them with another club's ids) |

### Secrets

No live key is in the tracked files, in any of the 519 commits, in the local
builds or in the live bundle. `.env*` files are ignored and none was ever
committed.

| # | What | Status |
|---|---|---|
| S-1 | The 9 Nov deploy bundled `.env.local` into the server function. The log records two tokens rotated afterwards | **Needs you** (2 below) |
| S-2 | The GitHub repository is public. It contains the shared demo password, which signs in to every demo account on the live site, and two real-looking Outlook addresses | **Needs you** (3 below) |
| S-3 | Provider error bodies (which can echo an email or mobile) were written to the server log | **Fixed**: status only |
| S-4 | No content-security policy; `x-powered-by` sent | **Partly fixed**: the parts that cannot break a page are on (no plugins, no base hijack, forms post only to us and Stripe, no framing). A script policy with nonces is its own piece of work (L-4) |

### Small things left as they are

- `/api/account/create` says "that email already has an account" (people need to be told; it is rate limited after the answer).
- An unfinished sign-up can be restarted by anybody who types its email.
- `/api/sponsor-seen` can be inflated by a script (a view counter).
- Screenshot scanning has no per-person daily cap on AI calls (translate has one).
- An unknown single-word address (`/zzz`) answers 200 with a "Not found" page.
- Server-only modules are not marked `server-only`; today none is reachable from client code.
- Any coach can approve a coach's or manager's registration, while only an owner or admin can add staff by hand.
- A PlayFootball import row can be claimed by its id; a person still approves.

## What needs you

1. **A separate production project.** Today the live site, the test suite and
   the demo accounts share one database. The suite writes to it for 45
   minutes a run and raises the sign-in limits while it does; the demo
   accounts all share a published password; demo and placeholder accounts are
   shown their codes on screen. Real families need their own project, with
   `SQUADROOM_DEMO_CODES=off`, no demo accounts, and Supabase's default limits
   (or stricter).
2. **Confirm the 9 Nov keys were all rotated**: the Supabase service-role key,
   `ANTHROPIC_API_KEY`, `VAPID_PRIVATE_KEY` and `PUSH_WAKE_SECRET`, not only
   the two tokens the log mentions. If unsure, rotate them and delete that
   deploy in Netlify.
3. **Is the GitHub repository meant to be public?** If yes, the demo password
   and the two Outlook addresses in it are public too.
4. **Proving a mobile number (A-6)** needs SMS, which costs money. Until
   then: a number typed at sign-up is not proof, and adding staff by mobile
   can reach the wrong account.
5. **A CAPTCHA on sign-up** is off. Cloudflare Turnstile is free but needs an
   account and keys.
6. **How much of a club a coach sees (U-5):** every child's medical clearance
   letter and every parent link, or only their own squads'?
7. **Sessions never expire, and changing a password does not ask for the old
   one.** Both are Supabase settings; say what you want.

## Where the checks live

- `scripts/test-security-attack.mjs` — the attacks above, part of `npm run test:all`.
- `scripts/test-rls.sql` — 249 checks; 247–249 hold the advisor fixes.
- Migrations 0293–0297.
- `scripts/configure-auth-limits.mjs --strict` — puts the sign-in limits back by hand if a test run was killed.
