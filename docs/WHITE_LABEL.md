# A club-named app in the stores: what it takes, and a recommendation

hiro item 37 (Joey, 20 Dec 2026): a plan only. Nothing here is built.
Written 29 Dec 2026.

How sure each fact is, is said beside it:
**[official]** read on Apple's or Google's own page on 29 Dec 2026;
**[reported]** from a third party, to be checked before anyone is quoted it;
**[estimate]** my own working, not measured.

## The short answer

Do not offer it yet. A club already gets its crest, its colours and its own
website address inside the one Squadroom app, and a club-named app adds a
name on a home screen at the price of a second (and third, and fiftieth)
store listing that somebody must own, renew and resubmit forever. Offer it
later, as a paid extra to large clubs and leagues only, published from the
**club's own** store accounts, once Squadroom's own app has been through
review and has a release routine. The reasons and the numbers are below.

## What "white label" means here

The same app, built once more per club with a different name, icon, launch
image and default club, listed in the App Store and Google Play under that
club. Everything behind it (the site, the database, the rules) stays the one
deployment: "One deployment serves every academy. Branding is data."

Today's native shell loads the deployed site (`capacitor.config.ts`,
`CAP_SERVER_URL`), so a club's build would differ only in its name, icon,
bundle id, push credentials and the address it opens.

## Apple's rules

- **Guideline 4.2.6 [official wording, quoted on Apple's developer forum]:**
  "Apps created from a commercialized template or app generation service
  will be rejected unless they are submitted directly by the provider of the
  app's content." A club-named build of Squadroom is exactly that. The
  practical reading **[reported]**: it must be submitted from the club's own
  Apple developer account, so the club is the seller on the listing. Apple
  has not published a ruling on per-client builds of one product; a
  developer asking that very question on Apple's forum had no authoritative
  answer.
- **Guideline 4.3 (spam) [reported]:** resellers who published many
  near-identical apps from their own account have been rejected under it. So
  "all the clubs' apps under Squadroom's account" is the route most likely to
  be refused, and a refusal there could put Squadroom's own app at risk.
- **Guideline 4.2 (minimum functionality):** our shell is a web view with
  native push, the contact picker and the camera (`CLAUDE.md`, phase 9). A
  club's copy would face the same question as ours, once per club.
- Apple's alternative for this case is a single "container" app in which a
  user picks their organisation. That is what Squadroom already is.

## Who owns the accounts

| | The club owns them (recommended if we ever do it) | Squadroom owns them |
|---|---|---|
| Apple's rule 4.2.6 | Met | Likely refused |
| Seller named on the listing | The club | Squadroom |
| If the club leaves us | The listing is theirs; we stop building it | We hold their name in the store |
| Who renews each year | The club's volunteer (the weak point) | Us |
| Push keys, signing | The club must give us access to their account | Ours |
| Risk to Squadroom's own app | None | Real |

A club's account must be an **organisation** account, which needs a legal
entity (an incorporated association is one) and a D-U-N-S number
**[reported: can take up to 30 days to obtain]**.

## Cost per club

| Item | Amount | How sure |
|---|---|---|
| Apple Developer Program | US$99 a year, "or in local currency" | [official] |
| The same in Australian dollars | about A$149 a year | [reported, a forum post; check Apple's page] |
| Apple's fee waiver | Nonprofits, schools and government bodies in Australia may ask for it; not for individuals; **lost if the app sells anything through in-app purchase** | [official for the waiver; Australia's eligibility reported since Feb 2020] |
| Google Play developer account | US$25, once | [reported] |
| D-U-N-S number | No fee found | [not confirmed] |
| Squadroom's price to the club | Not set: Joey's | |

Analysis Pro sold inside a club's app would end that club's Apple fee waiver,
and would need its own in-app products in the club's account. A club-named
app should therefore sell nothing, and send a parent to the website.

## Time per club [estimate throughout]

- **Waiting on others, before any work:** D-U-N-S and Apple's organisation
  enrolment, two to six weeks. Google's organisation account, a few days to
  a few weeks. A Google **personal** account made after 13 Nov 2023 must
  first run a closed test with at least 12 testers for 14 days running
  **[official]**; organisation accounts are reported exempt **[reported]**.
- **Our work, first time for a club:** about one to two days: bundle id,
  icons and launch image from the crest, an APNs key and FCM project in the
  club's accounts, the two listings (text, screenshots, privacy answers),
  the Associated Domains file for passkeys, the two submissions.
- **Review:** days, sometimes with a rejection to answer.
- **Every release afterwards:** each club's app is rebuilt, re-signed and
  resubmitted. Because the shell loads the site, that is only needed when
  the native shell itself changes (a new plugin, a store requirement, a new
  iOS). Still, N clubs means N submissions each time, and one club's expired
  membership takes its app out of the store without warning us.

## What would have to be built (not built)

1. A build script that takes a club (name, slug, crest, colours, bundle id)
   and produces the iOS and Android projects: today `ios/` is one hand-kept
   project.
2. Push credentials per app: `lib/push/apns.ts` and `lib/push/fcm.ts` read
   one key from the environment; they would need a key per bundle id, kept
   server-side, and `push_subscriptions` would need to say which app a
   device token belongs to.
3. Passkeys and universal links per app: one more entry per club in
   `/.well-known/apple-app-site-association` and Android's asset links.
4. The app opening straight into its club (the slug), with sign-in and join
   in the club's colours instead of Squadroom's black and white.
5. A register of each club's store accounts, renewal dates and who at the
   club holds them, with a reminder to them a month before expiry.
6. The purchases question above: no in-app sales in a club's build.

## What a club has already, without any of this

- Its crest and colours through the whole app once a member signs in
  (`lib/brand/colour.ts`), on its public pages, and on its own website
  address (hiro item 36, `club_site`, own domain).
- "Add to Home Screen" from the club's website gives a home-screen icon
  today; a per-club web manifest (the club's name and crest on that icon)
  would be a small piece of work and needs no store, no account and no
  review. If the wish is "our name on the phone", this is the cheap answer
  and the one to build first.

## Recommendation

1. **Now:** nothing in the stores per club. Get Squadroom's own app through
   review first (`docs/APP_STORE.md`); that answers the 4.2 question once.
2. **Next, small:** the per-club home-screen icon and name from the club's
   own website (a web manifest per club). No store rules apply.
3. **Later, on request:** a club-named store app as a paid extra for a club
   or league large enough to hold its own Apple and Google organisation
   accounts and to name a person who renews them. Published from the club's
   accounts, selling nothing in-app, priced to cover the set-up day and the
   resubmissions. Ask Apple's App Review directly about per-client builds
   before the first one, since their published answer does not exist.
4. **Never:** many clubs' apps under Squadroom's own account.

## Needs Joey

- Whether to build step 2 (the per-club home-screen icon).
- A price, if step 3 is ever offered.
- The Australian dollar figures above checked on Apple's and Google's own
  pricing pages before a club is told them.

## Sources

- Apple, App Review Guidelines: https://developer.apple.com/app-store/review/guidelines/
- Apple developer forum, 4.2.6 and 4.3 for per-client builds (unanswered): https://developer.apple.com/forums/thread/840982
- Apple, membership fee waivers: https://developer.apple.com/support/fee-waiver
- Google Play, testing requirement for new personal accounts: https://support.google.com/googleplay/android-developer/answer/14151465
- GoodBarber on 4.2.6 and 4.3 (a vendor's account): https://blog.goodbarber.com/Apple-App-Store-guideline-4-2-6_a862.html
- Australian price as posted by a user: https://ozbargain.com.au/node/519154
