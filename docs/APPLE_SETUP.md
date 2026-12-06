# Apple setup: the push key, click by click

For Joey. Written 7 Dec 2026. Do this once your Apple Developer Program
membership is **approved** (Apple emails you; until then the pages below
show "Join" instead of the menus).

What this gets you: notifications on the iPhone app. Squadroom already
sends them through Apple (the code is `lib/push/apns.ts`); it is waiting
for one key file and two short IDs. One command puts them in the right
place, so nothing is pasted by hand.

Apple renames its menus now and then. If a label below is slightly
different on your screen, pick the closest one; the steps are the same.

You need: the Mac with this project, and about 15 minutes.

---

## Step 1. Register the app's ID with push turned on

1. Go to **developer.apple.com/account** and sign in.
2. Click **Certificates, IDs & Profiles** (under "Program resources").
3. In the left column click **Identifiers**, then the blue **+**.
4. Choose **App IDs** → Continue. Choose **App** → Continue.
5. Fill in:
   - **Description:** `Squadroom`
   - **Bundle ID:** choose **Explicit** and type exactly
     `app.squadroom.mobile`
6. Scroll the **Capabilities** list and tick:
   - **Push Notifications**
   - **Time Sensitive Notifications**
7. **Continue**, then **Register**.

If it says the Bundle ID is not available, Xcode has already registered it
for you. Find `app.squadroom.mobile` in the Identifiers list, open it, tick
the two capabilities above and **Save**.

## Step 2. Make the push key

1. Still in Certificates, IDs & Profiles, click **Keys** in the left
   column, then the blue **+**.
2. **Key Name:** `Squadroom push`
3. Tick **Apple Push Notifications service (APNs)**.
4. If a **Configure** button appears beside it, click it and choose:
   - **Environment:** Sandbox & Production
   - **Key Restriction:** Team Scoped (All Topics)

   then **Save**.
5. **Continue**, then **Register**.
6. Click **Download**. A file named `AuthKey_XXXXXXXXXX.p8` lands in your
   Downloads folder. **Apple lets you download it once.** Do not rename it:
   the ten characters in its name are the Key ID.
7. Click **Done**.

Keep a copy of the `.p8` somewhere safe that is not this project folder
(a password manager is right). Never email it and never commit it.

## Step 3. Find your Team ID

1. Go to **developer.apple.com/account**.
2. Scroll to **Membership details**.
3. Copy the **Team ID**: ten letters and digits, for example `A1B2C3D4E5`.

## Step 4. Put them into the project (one command)

In Terminal, in the project folder, with your own file name and Team ID:

```
node scripts/native/apns-key.mjs ~/Downloads/AuthKey_XXXXXXXXXX.p8 --team YOURTEAMID
```

It writes four lines into `.env.local` (`APNS_KEY_ID`, `APNS_TEAM_ID`,
`APNS_BUNDLE_ID`, `APNS_PRIVATE_KEY`) and then asks Apple whether they are
good. It sends no notification, costs nothing, and never prints the key.
You want to see:

```
✓ Apple accepts the key, the Key ID and the Team ID
```

To check again later: `node scripts/native/apns-key.mjs --check`

| It says | What to do |
|---|---|
| `Apple refused the key: InvalidProviderToken` | The Team ID is wrong, or the file was renamed. Run it again with the right `--team`, or add `--key-id` with the Key ID shown on the key's page |
| `not for app.squadroom.mobile` | Step 1 was skipped, or Push Notifications was not ticked |
| `could not tell: no connection` | You are offline, or a network blocks Apple. Try again on another connection |

## Step 5. Send them to the live site

On a weekday:

```
node --env-file=.env.local scripts/deploy.mjs --sync-env
npm run deploy:prod
node --env-file=.env.local scripts/check-live.mjs
```

The first line copies the four values to Netlify as secrets. The second
publishes the site so it starts using them.

## Step 6. Tell Xcode who you are

1. `npm run cap:ios` opens the project in Xcode.
2. **Xcode → Settings → Accounts → +** → Apple Account, and sign in with
   the same Apple ID.
3. In the left sidebar click the blue **App** project at the top, then the
   **App** target, then the **Signing & Capabilities** tab.
4. **Team:** choose your team. Leave **Automatically manage signing**
   ticked.
5. **Push Notifications** and **Time Sensitive Notifications** should be
   listed further down. If either is missing: **+ Capability** and add it.

## Step 7. See one arrive

The simulator is not a fair test. Use a real iPhone, through TestFlight:

1. In Xcode choose **Any iOS Device (arm64)** as the destination, then
   **Product → Archive**, then **Distribute App → TestFlight & App Store**
   (the app's record in App Store Connect has to exist first:
   `docs/APP_STORE.md`).
2. Install the build from the TestFlight app on your phone, sign in, and
   say yes to notifications.
3. From another account (a coach), post a message in a chat you are in, or
   move a game by one minute. The phone should buzz within a few seconds.

**One trap.** A build run straight from Xcode onto a phone (the Run
button, not TestFlight) talks to Apple's *sandbox* servers, and the live
site talks to *production*. That phone registers and nothing arrives. It is
not a fault. Test push with a TestFlight build. (For a debug build against
your own laptop, add `APNS_ENVIRONMENT=sandbox` to `.env.local`; never set
that on Netlify.)

---

## If the key is ever lost or leaked

Certificates, IDs & Profiles → Keys → open **Squadroom push** → **Revoke**.
Then repeat steps 2, 4 and 5 with a new key. Phones do not need to do
anything.

## What has and has not been checked

- The sending code and the command in step 4 exist and are type-checked.
  With a made-up key, the command reached Apple and reported Apple's
  refusal correctly.
- **Not checked, because there is no Apple account yet:** a real key being
  accepted, and a notification arriving on an iPhone. Step 7 is the first
  time that will have been seen.
- Android is separate (it needs a Firebase key, `native/README.md`) and is
  not part of this.
