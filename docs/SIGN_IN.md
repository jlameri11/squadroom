# Sign-in

Built 22 Dec 2026 (master brief, AGENT 3 c; migration 0530).
Suites: `scripts/test-sign-in-rules.mjs` (no database: the account-matching
rules, and passkeys against a software authenticator),
`scripts/test-sign-in.mjs` (the database, the routes, a passkey in Chrome
with a virtual authenticator, the screens).

## The ways in

| | State |
|---|---|
| Email and password | as before |
| **Email me a code instead** | on Sign in for every account with an address (as before), and **new: on the two-step wall** beside a code that went by text |
| **Passkey** (Face ID, Touch ID, fingerprint, or the device's PIN) | **built and working on the web.** Settings → Sign-in & security → Passkeys → "Add a passkey on this device"; then "Sign in with a passkey" on the sign-in screen |
| **Apple, Google** | **built, switched OFF, never run against Apple or Google.** No button is drawn until the steps below are done |

Two-step for owners, admins and league staff is untouched: whichever way a
person signs in, the six-digit code is asked afterwards exactly as before.
Nothing new mints a two-step pass or trusts a device.

## NEEDS JOEY: switching on Google and Apple

Nothing in the build changes the Supabase project's settings: these are
your clicks, in **squadroom-dev** only. Do Apple first, or both together —
**Google is never shown without Apple** (Apple requires its own sign-in
wherever another company's is offered in an iPhone app).

You need three addresses:
- the site: `https://squadroom-dev.netlify.app`
- its sign-in landing: `https://squadroom-dev.netlify.app/auth/callback`
- Supabase's own callback: `https://<project-ref>.supabase.co/auth/v1/callback`
  (Supabase dashboard → Authentication → Sign In / Providers → open Google
  or Apple: it prints this as "Callback URL").

### 1. Supabase, once

Dashboard → squadroom-dev → **Authentication → URL Configuration**:
- Site URL: `https://squadroom-dev.netlify.app` (leave it if already so).
- Redirect URLs → Add: `https://squadroom-dev.netlify.app/auth/callback`
  and, for trying it on this Mac, `http://localhost:3000/auth/callback`.

### 2. Apple (needs the Apple Developer Program)

developer.apple.com → Certificates, Identifiers & Profiles:
1. **Identifiers → App IDs** → the Squadroom app → tick **Sign in with
   Apple** → Save.
2. **Identifiers → + → Services IDs**: description "Squadroom web",
   identifier e.g. `au.squadroom.web` (PLACEHOLDER: any reverse-domain name
   you own) → Continue → Register. Open it → tick **Sign in with Apple** →
   Configure: primary App ID = the app; **Domains**: `<project-ref>.supabase.co`
   and `squadroom-dev.netlify.app`; **Return URLs**: Supabase's callback
   (above) → Save.
3. **Keys → +**: name "Squadroom sign-in", tick **Sign in with Apple** →
   Configure → the app → Register → **Download** the `.p8` (once only). Note
   the **Key ID**, and your **Team ID** (top right of the page).
4. Supabase → Authentication → Sign In / Providers → **Apple** → Enable.
   Client IDs: the Services ID (and the app's bundle id, comma-separated,
   for the iPhone app). Secret key: Supabase asks for a **secret generated
   from the .p8** — use the generator on that same panel (Team ID, Key ID,
   the .p8). **It expires after six months: put a reminder in your
   calendar**; when it lapses Apple sign-in simply stops (everybody can
   still use email, a code or a passkey).
5. If you send email to people who used Apple's "Hide My Email":
   developer.apple.com → Services → **Sign in with Apple for Email
   Communication** → add the sending domain of `MAIL_FROM`. Without it,
   mail to `…@privaterelay.appleid.com` addresses is dropped by Apple.

### 3. Google

console.cloud.google.com → a project (new: "Squadroom"):
1. **APIs & Services → OAuth consent screen**: External; app name
   "Squadroom"; support email; authorised domain `netlify.app` (your own
   domain later); developer email → Save. Scopes: leave the defaults (email,
   profile, openid). Publishing status: **In production** (no review is
   needed for those scopes).
2. **Credentials → Create credentials → OAuth client ID** → Web
   application. Authorised JavaScript origins:
   `https://squadroom-dev.netlify.app`. Authorised redirect URIs: Supabase's
   callback (above) → Create. Copy the **Client ID** and **Client secret**.
3. Supabase → Authentication → Sign In / Providers → **Google** → Enable →
   paste both → Save.

### 4. Tell the site

In Netlify's environment (and `.env.local` to try it here), then deploy or
`node scripts/deploy.mjs --sync-env`:

```
AUTH_APPLE_ENABLED=1
AUTH_GOOGLE_ENABLED=1
```

(Both names are in `scripts/deploy.mjs`'s allow-list.) Remove a line and
that button goes at once. Then, signed out, open `/signin`: "Sign in with
Apple", "Sign in with Google". **Try each with an address that already has
a Squadroom account, and one that does not** — that is the part nobody has
seen run (below).

## Nobody gets a second account

`/auth/landed` (where a provider's sign-in arrives) and `lib/sign-in/rules.ts`:

| The address Apple or Google proves is… | What happens |
|---|---|
| the one an account signs in with | Supabase ties the provider to that account itself |
| the one a **mobile-made** account gave its club (`account_emails`) | that account is **adopted**: the address becomes its sign-in (the same rule as proving it by emailed code), the empty account the sign-in made is removed |
| one another account **reads and has proved**, signing in with a different one | this sign-in becomes a second way in to that account (`sign_in_aliases`) |
| hidden by Apple ("Hide My Email"), or nobody's | a new account, finished with names, a mobile and the terms — with **"I already have a Squadroom account"**: the address of that account, its emailed code, and this sign-in opens that account from then on |

Only an account made by that very sign-in, minutes old and holding nothing
(no membership, child or password) is ever folded into another. A mobile
already on an account is never taken over by whoever types it.

**Children.** Unchanged: under 13 never has an account; 13 and over needs a
guardian's approval (`player_logins`) — signing in with Apple or Google
makes an account like any other and joins no team and no chat by itself.

## Passkeys, and Face ID in the phone app

A passkey is a key pair made by the device: we keep the public half
(`passkeys`), the private half never leaves the person's phone or password
manager, and the device asks for Face ID, Touch ID, a fingerprint or its PIN
before using it. Verified by our own code (`lib/sign-in/webauthn.ts`), no
library. **It is the first step only**: an owner still gets the two-step code.

**Why a passkey and not "unlock a saved session with Face ID":** a saved
session is a secret sitting in the app that a stolen backup can carry away,
and unlocking it proves nothing to the server. A passkey proves the person
to the server every time and cannot be phished. It is also the same thing on
the web, the iPhone and Android.

**In the iPhone app — built, NOT verified** (no Xcode build, no Apple
Developer account). For the app's web view to use the site's passkeys:
1. Xcode → the App target → Signing & Capabilities → **+ Capability →
   Associated Domains** → add `webcredentials:squadroom-dev.netlify.app`.
   (List it under hand edits in `native/README.md`.)
2. The site already answers `/.well-known/apple-app-site-association` once
   `APNS_TEAM_ID` and `APNS_BUNDLE_ID` are set (docs/APPLE_SETUP.md) — check
   it returns `{"webcredentials":{"apps":["<Team>.<bundle>"]}}`.
3. On a real iPhone: Settings → Passkeys → Add; sign out; "Sign in with a
   passkey" → Face ID.
Android is the same idea (`/.well-known/assetlinks.json`, answered once
`GOOGLE_PLAY_PACKAGE_NAME` and `ANDROID_CERT_SHA256` are set); there is no
Android project yet.

Inside the apps **Google's button is not shown** (Google refuses to sign in
inside an app's web view); Apple's is.

## Built, and not yet seen working for real

- **Apple and Google sign-in end to end**: the buttons, the round trip
  through Supabase, and Supabase's own tying of a provider to an existing
  account have never run (no client ids). What IS proven: which buttons
  show, and everything `/auth/landed` does with the account a provider
  sign-in produces (the suite makes such accounts through the admin API).
- **Passkeys in the iPhone and Android apps** (above).
- **"Email me a code instead" on the two-step wall** needs texting to be on
  (Twilio) to appear at all: today codes already go by email or, for a demo
  account, on the screen. The route is proven; the button's appearance
  beside a real text is not.

## What exists

| | |
|---|---|
| Tables (closed to every browser) | `passkeys`, `passkey_challenges`, `sign_in_aliases` |
| A person's | `my_sign_in()` → `{ passkeys, providers, has_password }`, `remove_passkey(id)` |
| Routes | `GET /api/auth/providers`; `GET /auth/landed?next=`; `POST /api/account/finish {first,last,mobile}`, `/api/account/link {email,code}`; `POST /api/passkeys/register/options`, `register/verify`, `signin/options`, `signin/verify`; `POST /api/two-step/send {via:'email'}`; `/.well-known/apple-app-site-association`, `/.well-known/assetlinks.json` |
| Screens | Sign in and Create account (`components/account/other-ways.tsx`), `/auth/finish`, Settings → Sign-in & security → Passkeys (`app/settings/passkeys.tsx`), the two-step wall |
| Code | `lib/sign-in/rules.ts`, `webauthn.ts` (no app imports; the suite loads them), `server.ts`, `passkey-server.ts`, `passkey-client.ts` |
| Environment | `AUTH_APPLE_ENABLED`, `AUTH_GOOGLE_ENABLED`; for the apps `APNS_TEAM_ID`, `APNS_BUNDLE_ID`, `GOOGLE_PLAY_PACKAGE_NAME`, `ANDROID_CERT_SHA256` |
