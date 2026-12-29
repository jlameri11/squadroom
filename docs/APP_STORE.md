# The iPhone app: from Xcode to the App Store

Prepared 2 Dec 2026, before Xcode was on this Mac. The Xcode project is in
`ios/` and has never been compiled: everything below that says "checked" was
checked without a build, and the first real build is step 2.

Anything marked **PLACEHOLDER** needs a value only Joey has (the domain, the
Apple team). Where Apple's own forms may have changed, this says "check in
App Store Connect" instead of guessing.

---

## 1. The moment Xcode is installed

1. Open Xcode once so it finishes installing, then:
   `sudo xcode-select -s /Applications/Xcode.app`
2. In the repo: `npm run ios:prepare` (draws the icon and launch image from
   `brand/`, syncs Capacitor, runs 16 checks), then `npm run cap:ios` to open
   the project. Pick an iPhone simulator and press Run. **No Apple Developer
   account is needed for the simulator.** No CocoaPods either: the plugins
   are Swift packages and Xcode fetches them on first open (a minute or two).
3. For a real phone, TestFlight or push you need the Apple Developer Program
   (US$99 a year). Then in Xcode → the App target → Signing & Capabilities:
   - **Team**: choose yours. "Automatically manage signing" stays ticked.
   - **Push Notifications** and **Time Sensitive Notifications** should
     already be listed (they come from `ios/App/App/App.entitlements`). If
     either is missing, add it with "+ Capability".
   - Do not add Background Modes. The app sends no silent pushes.
4. Make the push key and hand it to the site: **`docs/APPLE_SETUP.md`** has
   the clicks, and one command
   (`node scripts/native/apns-key.mjs <the .p8> --team <Team ID>`) writes
   the four `APNS_*` values into `.env.local` and asks Apple whether they
   are good. `deploy.mjs --sync-env` then copies them to Netlify.
5. When the real domain is live: build with
   `CAP_SERVER_URL=https://<domain> npm run ios:prepare` (or change the
   default in `capacitor.config.ts`). The address is baked into each build.
   Then Product → Archive → Distribute App → TestFlight.

A debug build run from Xcode onto a phone uses Apple's **sandbox** push
servers: set `APNS_ENVIRONMENT=sandbox` on the server it talks to, or the
phone registers and nothing arrives. TestFlight and App Store builds are
production, the default.

### What is already in the project

| Thing | Where | State |
|---|---|---|
| Bundle id `app.squadroom.mobile`, iPhone only, portrait, iOS 15+ | `ios/App/App.xcodeproj` | checked |
| Icon, 1024 × 1024, no transparency, white SR on #101012 | `Assets.xcassets/AppIcon.appiconset` | checked |
| Launch image, SR centred on #101012 (same in light and dark) | `Assets.xcassets/Splash.imageset`, `LaunchScreen.storyboard` | checked, not seen on a device |
| Push entitlement and the device-token hand-off | `App.entitlements`, `AppDelegate.swift` | Swift parses; not compiled |
| A tapped notification opens its page | `components/native-push-taps.tsx` | type-checked; not run on a phone |
| Why the app asks for camera, photos, microphone, contacts | `Info.plist` | checked |
| Export compliance answered in the build | `Info.plist` (`ITSAppUsesNonExemptEncryption` = NO) | checked |
| The seven plugins as Swift packages | `ios/App/CapApp-SPM/Package.swift` | they resolve and download |

Not done, because each needs the Team ID or the domain: universal links
(`native/README.md`, "Deep links") and the Associated Domains capability.
Without them a link in a text opens Safari, not the app. Fine for TestFlight.

---

## 2. Listing text

| Field | Text |
|---|---|
| Name (30 max) | `Squadroom` |
| Subtitle (30 max) | `Your team's week, in one place` (30) |
| Primary category | Sports |
| Secondary category | Social Networking (or none) |
| Price | Free |
| Availability | Australia to start |

**Promotional text** (170 max; can be changed without a new build)

> Game moved? Training called off? Know straight away. Fixtures, who's
> coming, team chat and results for your football club, all in one app.

**Description**

> Squadroom is where a football club runs its week.
>
> FOR FAMILIES
> • See every game and training for your children's teams, with the ground
> and the time.
> • Say who's going or out in one tap.
> • Get a notification the moment a game moves, changes field or is called
> off.
> • Team chat with your coach and the other families.
> • Pay club fees, sign forms and keep your details up to date.
> • Free for families. Always.
>
> FOR COACHES AND MANAGERS
> • Your squad, who's coming on Saturday, and the register.
> • Message the whole team at once.
> • Enter the score at full time.
>
> FOR CLUBS AND LEAGUES
> • Registrations, squads, fixtures and results in one place.
> • Run a tournament: dates, teams, venue, and a draw to share.
> • Ladders that update when the score goes in.
>
> BUILT FOR JUNIOR SPORT
> • Children do not have accounts. Squadroom is used by parents, coaches
> and the people who run the club.
> • A child is never alone with an adult in a private chat.
> • The contacts on your phone are never uploaded.
>
> Your club invites you with a link or a code. If your club is not on
> Squadroom yet, you can start it from the app.

Not said anywhere in the listing, on purpose: official PlayFootball
registration (Squadroom does not do it), and any league or governing body by
name.

**Keywords** (100 max, commas, no spaces; 98 used)

`football,soccer,team,club,fixtures,junior,coach,league,tournament,ladder,roster,chat,training,kids`

**URLs** — each is the site's base address plus a fixed path. The pages
are in the app (7 Dec 2026) and open with no sign-in. Today the base is
`https://squadroom-dev.netlify.app`; **when the domain is bought only the
base changes**, the paths stay.

| Field | Value today | After the domain |
|---|---|---|
| Support URL | `https://squadroom-dev.netlify.app/support` | `https://<domain>/support` |
| Privacy Policy URL | `https://squadroom-dev.netlify.app/privacy` | `https://<domain>/privacy` |
| Marketing URL (optional) | `https://squadroom-dev.netlify.app/for-clubs` | `https://<domain>/for-clubs` |
| Terms (link it in the description or the EULA field if you use one) | `https://squadroom-dev.netlify.app/terms` | `https://<domain>/terms` |

`/support` has quick answers and a contact form. A message is kept in the
database and listed on `/platform` ("From the support page"); set
`SUPPORT_EMAIL` in `.env.local` (and `--sync-env`) to have each one emailed
to an inbox you read, with the sender as reply-to. **Somebody must read
them**: Apple checks that the support address reaches a person.

`/privacy` and `/terms` are written in plain words and match what the app
does, but **have not been read by a lawyer** and name no legal entity. Have
them reviewed, and add the entity's name, before submitting.

**Copyright**: `2026 <the legal entity on the Apple Developer account>` — PLACEHOLDER.

---

## 3. Age rating

Apple changed this questionnaire in 2025; answer what App Store Connect
shows, with these facts:

| Question area | Answer |
|---|---|
| Violence, sexual content, profanity, drugs, gambling, horror, contests | None |
| Medical or health information | The app stores allergy and medical notes a parent enters for their own child, for the coach. It gives no medical advice. Answer "none" for medical/treatment *content*; if asked about health *topics*, check the wording in App Store Connect. |
| User-generated content / messaging | **Yes.** Team chats between adults in the same club. Say so. |
| Unrestricted web access | No |
| Advertising | No |
| Made for Kids / Kids Category | **No.** The app is for adults (parents, coaches, club staff). Children have no accounts. Do not choose the Kids Category. |

Because there is chat, guideline 1.2 expects a way to report content, a way
to act on it, and published contact details. In the app: any chat message
can be reported from the message itself, and More → Report a concern goes to
the club. A person can also **block** another person (added 7 Dec 2026):
"Block" sits under every message from somebody else and on the person's
card; the blocked person's messages are hidden for the blocker and the two
can no longer message each other privately; Settings → Sign-in & security →
Blocked people undoes it. Two things to tell a reviewer if asked: a club's
coaches and staff stay visible in team chats even when blocked (that is how
a parent hears a game has moved), and a block never replaces or stops a
report.

### Age rating once player accounts (13+) and highlights ship (Agent 5, 22 Dec 2026)

The table above says "children have no accounts". That stops being true the
day a club turns on **Player accounts (13+)** (`player_accounts`, off by
default; 0570–0571) — and Apple rates the app, not a club's switch. Before
the build that carries it is submitted, change these answers:

| Question area | Answer once it ships |
|---|---|
| User-generated content / messaging | **Yes**, and now also **video**: families and players of 13+ upload clips of up to 60 seconds (highlights, 0580). Visible to the player, their parents and the team's staff; to the team only if a coach shares it; never public. |
| Who uses it | Adults, and **13–17 year-olds with a parent's approval**. Nobody under 13 has an account. |
| Made for Kids / Kids Category | **Still No.** It is not a children's app and must not be put in the Kids Category (that category bans the third-party services we use and has its own review). |
| Age rating to expect | **13+** on Apple's current scale (4+ / 9+ / 13+ / 16+ / 18+): user-generated content with messaging, used by 13-year-olds. Answer the questionnaire truthfully and take what it gives; do not claim 4+. On Google Play, complete the IARC questionnaire the same way and declare the target audience as **13 and over** (not "children"), which keeps the app out of the Families policy while being honest that teenagers use it. |
| Parental controls / age assurance (the 2025 questions) | The app has its own: a 13–17 login exists only by a parent's invitation and approval, and the parent or the club ends it at once. Age is the date of birth the club holds on the player record, not a self-declared age. Say this in the review notes. |

Tell the reviewer, in the notes (section 5), in these words or close to them:
"Players aged 13–17 can have a limited account, only when their club enables
it and a parent approves it. These accounts cannot send or receive private
messages, cannot see contact details, cannot pay, and every conversation
they are in also includes their parent. Under-13s cannot have an account.
Users can upload short video clips (highlights) of their own child or
themselves; a clip is visible only to the player, their parents and the
team's coaches, can be reported from the clip, and can be hidden or removed
by a coach." Guideline 1.2 (report, block, act, contact) is met for video by
**Report this highlight** on every clip (it goes to the club's Welfare
officer), **Hide** and **Remove** for coaches, and the support page.

**NEEDS JOEY, with a lawyer:** whether Squadroom is an "age-restricted
social media platform" under Australia's under-16 rules (in force since 10
December 2025). The app's team chat for 13–15 year-olds is the question; the
exclusions for services whose main purpose is not social interaction, and
the eSafety Commissioner's guidance, need reading by someone qualified
before any club is allowed to switch player accounts on for under-16s. Until
that is answered, leave the switch off in production (it is off by default,
and nothing a teenager can do exists without it).

---

## 4. App Privacy (the "nutrition label")

**Tracking: No.** No advertising, no advertising identifier, no analytics
SDK, no data sold or shared with data brokers. Nothing below is "used to
track you".

Everything collected is **linked to the person** and used for **App
Functionality** only.

| Apple's data type | Collected? | What it is here |
|---|---|---|
| Contact Info — Name | Yes | The adult's name; the names of their children on a squad |
| Contact Info — Email Address | Yes | Sign-in and club notices |
| Contact Info — Phone Number | Yes | Sign-in, two-step codes, the club's directory |
| Contact Info — Physical Address | Check | Only if the club's registration form asks for one. If any club can ask, answer Yes |
| Health & Fitness — Health | Yes | Allergy and medical notes and a head-knock record, entered by a parent or coach for a child |
| Financial Info — Payment Info | No | Card details go to Stripe's own page and never reach Squadroom |
| Financial Info — Other Financial Info | Yes | What a family owes and has paid the club; government voucher numbers a family enters |
| Contacts | **No** | The system picker hands the app the one person the coach chose, to prefill an invite. The address book is never read in bulk and never uploaded |
| User Content — Photos or Videos | Yes | Photos a person chooses to post or attach; a player's registration photo |
| User Content — Audio Data | Yes | Voice messages a person records in a chat |
| User Content — Other User Content | Yes | Chat messages, RSVPs, forms signed |
| User Content — Customer Support | Yes | Reports made through "Report a concern" |
| Identifiers — User ID | Yes | The account id |
| Identifiers — Device ID | Yes | The push token for this phone, to deliver notifications. Not an advertising id |
| Sensitive Info | Check | A date of birth is kept for a child's age group. Apple lists that under "Other Data" unless the form asks for something on its sensitive list |
| Other Data | Yes | A child's date of birth |
| Location, Browsing History, Search History, Purchases, Usage Data, Diagnostics | No | None is collected by the app |

Three sentences that should match the privacy page before submitting:
where the data is kept (the page says Sydney, Australia); that a person can
download or erase their data in the app (Settings → My data, which is also
Apple's account-deletion requirement, 5.1.1(v)); and who else handles it
(the hosting, payments, email and text providers).

---

## 5. Review notes (paste into "App Review Information")

> Squadroom is a team app for junior football clubs in Australia: fixtures,
> RSVPs, team chat, results and club fees.
>
> WHO USES IT. Parents, coaches and club administrators. Children do not
> have accounts.
>
> WHAT THE APP DOES THAT THE WEBSITE CANNOT ON AN IPHONE.
> 1. Push notifications through APNs for a game that is moved or called
> off, and for team messages. The website can only notify an iPhone after a
> person adds it to their Home Screen, which most parents never do.
> 2. The system contact picker, so a coach can choose one person to invite.
> The app receives only the contact chosen; contacts are never uploaded.
> 3. The camera and microphone, for a photo or voice message in a team chat
> and a player's registration photo.
> The screens are served from our site so every phone is always on the
> current version of fixtures and results.
>
> PAYMENTS. Fees are what a family pays their own club for a season of
> football (a real-world service), collected through Stripe. Nothing
> digital is sold in the app. The app is free for families.
>
> DEMO ACCOUNTS (a demo club with seeded teams, fixtures and chats)
> Parent: <demo parent sign-in> / <password>
> Coach: <demo coach sign-in> / <password>
> Club owner: <demo owner sign-in> / <password>
> A demo account that is asked for a six-digit code is shown the code on
> the screen; nothing needs to be received.
>
> ACCOUNT DELETION. Settings → My data → erase.
>
> Contact: <name, phone, email>

Fill the three sign-ins from `docs/DEMO.md` (the parent, coach and
head-of-academy rows) at submission, and check they still sign in on the
address the build opens. They are dev accounts with a shared password today:
give the reviewer ones made for the purpose if the build points at the real
site.

**The risk, plainly.** The app loads its screens from the site (guideline
4.2, "minimum functionality", is where such apps get rejected). The three
native things above are the answer. TestFlight's review is lighter and is
enough for the NRIFA start. The fallback is in `native/README.md`.

**Sign in with Apple** is not required: the app offers no third-party
sign-in (email or phone and a password or code only).

**If a club ever pays Squadroom itself** for a plan, that is a digital
purchase and Apple's rule 3.1 applies to it. Keep any such screen out of the
iPhone app, or check the rule first. Families are never charged for
Squadroom, so nothing on their side is affected.

---

## 6. Export compliance

"Does your app use encryption?" The app uses only the encryption built into
iOS (https). That is exempt, and the build already says so
(`ITSAppUsesNonExemptEncryption` = NO), so App Store Connect should not ask
on each upload. If it asks: **uses standard encryption only / exempt**.

---

## 7. Screenshots

Portrait, from a simulator (Cmd-S saves one at the right size). The app is
iPhone only, so no iPad set is needed. Apple's required sizes change with
each new phone: **check the sizes App Store Connect asks for** on the day.
At the time of writing it wanted one 6.9-inch set (1320 × 2868, iPhone 16
Pro Max or newer) and scaled it down for smaller phones; a 6.5-inch set
(1284 × 2778 or 1242 × 2688) was accepted in its place.

Up to ten; these six tell it, in this order:

1. A parent's Home: the next game with Going / Out.
2. Fixtures for the week.
3. A game page: ground, time, who's coming.
4. A team chat.
5. A division ladder.
6. A coach's squad: who's coming on Saturday.

Use the demo club. **No real child's name or photo in any screenshot**; the
seeded families are made up, and a share card names no child in any case.
Dark and light are both fine; pick one and keep to it.

---

## 8. In-app purchases: Analysis Pro (added 22 Dec 2026, Agent 3; 0523)

Analysis Pro for one child is the only thing a parent can buy. In the iPhone
app it **must** be an Apple In-App Purchase (guideline 3.1.1: no link out to
the website to pay), in the Android app Google Play Billing; on the web it
is Stripe. One purchase unlocks that child everywhere the family signs in.

**What is built and what is not.** The server is built and tested with
made-up receipts: Apple's signatures are verified offline to Apple Root CA -
G3, App Store Server Notifications V2 and Google's Real-time Developer
Notifications are heard, "Restore purchases" works. **None of it has met a
real Apple or Google receipt** — there is no Apple Developer approval, no
Play Console account and no Android project in the repo. The phone's half
is a thin adapter (`lib/adapters/purchases.ts`) waiting for a plugin; until
it is installed the apps say "Buying in the app is not ready yet" and never
link to the website's checkout.

### 8a. Why there are "child slots"

A shop lets one account hold **one** active subscription to a product, and
Apple one per *subscription group*. A parent with three children therefore
needs three products. So the products are numbered slots, not children: the
server gives each purchase the lowest slot that account is not using and
remembers which child it was for (the purchase "intent", carried as Apple's
`appAccountToken` / Google's obfuscated account id). Four slots; a fifth
child is bought on the website.

**Family Sharing: OFF** for every product. Analysis Pro is per child in
Squadroom, not per Apple family; the server refuses a family-shared copy.

### 8b. App Store Connect — create these

App → Monetization → **Subscriptions**. Four subscription groups, two
products each. Type: **auto-renewable subscription**.

| Subscription group | Product ID | Duration | Reference name |
|---|---|---|---|
| `Analysis Pro – Child 1` | `analysis_pro.child1.monthly` | 1 month | Analysis Pro child 1 monthly |
| | `analysis_pro.child1.season` | 1 year | Analysis Pro child 1 season |
| `Analysis Pro – Child 2` | `analysis_pro.child2.monthly` | 1 month | … child 2 monthly |
| | `analysis_pro.child2.season` | 1 year | … child 2 season |
| `Analysis Pro – Child 3` | `analysis_pro.child3.monthly` | 1 month | … child 3 monthly |
| | `analysis_pro.child3.season` | 1 year | … child 3 season |
| `Analysis Pro – Child 4` | `analysis_pro.child4.monthly` | 1 month | … child 4 monthly |
| | `analysis_pro.child4.season` | 1 year | … child 4 season |

For each product:
- **Price**: the same as `/platform/billing` → Analysis Pro for parents
  (**PLACEHOLDERS today: A$6 a month, A$48 a season — Joey prices them**).
  Australia only to begin with.
- **Family Sharing**: off. **Introductory offer**: none.
- **Display name**: "Analysis Pro (monthly)" / "Analysis Pro (season)".
  **Description**: "Minutes, goals, timeline and your own game log for one
  child." (The child is chosen in the app; do not name slots to customers.)
- In each group, monthly and season are the two levels (season the higher),
  so a parent can move between them.
- A "season" is twelve months. If you want a football season (say nine
  months), tell the builder: Apple has no nine-month duration, so it would
  be a non-renewing subscription and a different build.

Then, App Store Connect → the app → App Information → **App Store Server
Notifications**: Production and Sandbox URL, **Version 2**:
`https://squadroom-dev.netlify.app/api/analysis-pro/apple/notifications`

Environment (Netlify, and `.env.local`; add the names to `scripts/deploy.mjs`'s
allow-list, where they already are):
- `APPLE_IAP_BUNDLE_ID` = the app's bundle id (the same as `APNS_BUNDLE_ID`).
  **While it is unset every Apple route answers "Apple purchases are not set
  up yet" and nothing is recorded.**
- `APPLE_IAP_ALLOW_SANDBOX=1` only while testing with TestFlight or a
  sandbox tester; remove it for the live site.

No Apple API key is needed: purchases are verified by their own signatures.

### 8c. Google Play Console — create these (when there is an Android app)

Monetise → Products → **Subscriptions**. Four subscriptions, each with two
**base plans** (auto-renewing):

| Product ID | Base plan ID | Billing period |
|---|---|---|
| `analysis_pro_child1` … `analysis_pro_child4` | `monthly` | 1 month |
| | `season` | 1 year |

Prices as above. No offers. Then:
1. Google Cloud → a **service account** with a JSON key; Play Console →
   Users and permissions → invite it with "View financial data" and "Manage
   orders and subscriptions".
2. `GOOGLE_PLAY_PACKAGE_NAME` = the app's package name;
   `GOOGLE_PLAY_SERVICE_ACCOUNT` = that JSON, base64 on one line.
3. Real-time developer notifications: a Pub/Sub topic with a **push**
   subscription to
   `https://squadroom-dev.netlify.app/api/analysis-pro/google/rtdn?token=<a long random string>`
   and that same string as `GOOGLE_PLAY_RTDN_TOKEN`. Play Console →
   Monetisation setup → Real-time developer notifications → the topic.
4. `GOOGLE_PLAY_ALLOW_TEST=1` only while testing with licence testers.

### 8d. The phone's half (a builder's job, the day the Apple account exists)

1. `npm i @capgo/native-purchases && npx cap sync ios` (and add
   `StoreKit` if Xcode asks). List the hand edit in `native/README.md`.
2. On a real device with a sandbox tester, check the three field names
   marked CHECK in `lib/adapters/purchases.ts` against the plugin's README.
3. Buy each plan for two children, restore on a second device, let one
   lapse, refund one in App Store Connect: each should arrive on
   `/analysis` as the server tests describe.

### 8e. Review notes to add (paste under section 5's)

> Analysis Pro is an optional auto-renewable subscription for ONE child,
> bought by that child's parent. Everything else in the app is free to
> families. It is offered on a child's own Analysis Pro screen as one line
> and an Upgrade button, never as a pop-up. A parent with several children
> subscribes once per child, which is why there are four subscription
> groups ("child 1" to "child 4"); the app picks the group and remembers
> which child it is for. If the child's club later buys the same features
> for the whole team, the parent is told at once and shown how to cancel.
> Restore purchases is on More → Analysis Pro.
