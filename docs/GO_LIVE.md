# Go live: email and texts in five steps

For Joey. Written 2 Dec 2026.

Squadroom already knows how to send email (through Resend) and texts
(through Twilio). It is waiting for the keys. Put them in `.env.local`, copy
them to Netlify with one command, deploy, and these start working with no
code change:

| What | Sent by | Without the key |
|---|---|---|
| Sign-up code for a new account | Resend | A real person cannot create an account |
| Sign-in code, password reset code | Resend | Refused, with a sentence saying why |
| "Confirm your email" link | Resend | The address is saved, not confirmed |
| Emailed league notices, payment receipts | Resend | In the app and by push only |
| A league's invite to a club ("Email" beside the link) | Resend | The button is not shown; copy the link |
| Two-step code for people who run a club or league | Twilio text, else Resend email | Nobody can be sent a code |

Two things that are **not** sent by either, so nothing changes for them:

- A coach's team link, QR and code. The coach shares those in the group the
  parents are already in.
- "Add families by phone". It is a list of who is expected; nobody is texted.

Do Resend first. It is free, and it is the one that stops real families
signing up. Twilio costs a few cents a text and only matters once a club
requires two-step (NRIFA and the SPL do not yet).

---

## Step 1. Resend: account and domain (about 15 minutes, then a wait)

1. Sign up at **resend.com**. The free plan is enough to start; check its
   daily limit on their pricing page before a big league notice goes out.
2. **Domains → Add domain.** Enter the domain you are setting up. Sending
   from a subdomain such as `mail.yourdomain` keeps email separate from
   anything else on the domain; either works.
3. Resend shows a handful of DNS records. Add each one where the domain's
   DNS is managed, exactly as shown.
4. Press **Verify**. It can take from a few minutes to an hour. Wait until
   the domain reads **Verified**.

## Step 2. Resend: the key

1. **API Keys → Create API key.** Name it `squadroom`. "Sending access" is
   enough.
2. Copy the key (it starts `re_`). It is shown once.
3. Open `.env.local` in the project folder and set these two lines (add
   them if they are not there):

   ```
   RESEND_API_KEY=re_...
   MAIL_FROM="Squadroom <hello@yourdomain>"
   ```

   The address in `MAIL_FROM` must be on the domain you verified. Do not
   leave it as `onboarding@resend.dev`: that test address only delivers to
   your own Resend login.

## Step 3. Twilio: account and Verify service (about 15 minutes)

1. Sign up at **twilio.com** and **upgrade the account** (add a card). A
   trial account only texts numbers you have verified yourself.
2. **Verify → Services → Create new.** Name it `Squadroom` (the name
   appears in the text). Turn **SMS** on. Leave the code length at **6**.
3. **Verify → Geo permissions** (under Messaging settings): make sure
   **Australia** is allowed.
4. Copy three values into `.env.local`:

   ```
   TWILIO_ACCOUNT_SID=AC...          (Console home page, "Account SID")
   TWILIO_AUTH_TOKEN=...             (Console home page, "Auth Token")
   TWILIO_VERIFY_SERVICE_SID=VA...   (the Verify service's own page, "Service SID")
   ```

You do not need to buy a phone number. Leave `TWILIO_FROM_NUMBER` empty; it
is only for texting a game called off inside 24 hours, which is switched off
until you decide you want to pay for it.

**Cost:** Twilio charges for each code texted. Check the current Verify
price for Australia on their pricing page. Only owners, admins and league
staff are ever texted, and a trusted phone is asked once a month.

## Step 4. Check the keys (free, sends nothing)

In the project folder:

```
node --env-file=.env.local scripts/check-go-live.mjs
```

It asks Resend and Twilio whether the keys are good and the domain is
verified, and says in plain words what is left. It prints no key. To see a
real email arrive, add your own address:

```
node --env-file=.env.local scripts/check-go-live.mjs --email you@example.com
```

(`--text +614...` texts one real code the same way. That one costs a few
cents.)

## Step 5. Copy the keys to Netlify and deploy

On a weekday:

```
node --env-file=.env.local scripts/deploy.mjs --sync-env
npm run deploy:prod
node --env-file=.env.local scripts/check-live.mjs
```

The first line puts the keys into Netlify's environment as secrets (you do
not paste anything into the Netlify website). The second publishes the site
so it starts using them. Then, on the live site, create an account with a
real email address of your own: the six-digit code should arrive within a
minute.

---

## If something does not arrive

| What you see | Likely cause |
|---|---|
| "Squadroom can't send email on this deployment yet" | The key is not in Netlify, or the site was not deployed after step 5 |
| The code never arrives, no error | Check spam; then Resend → Emails shows whether it was sent or bounced |
| Email arrives only at your own address | `MAIL_FROM` is still the `resend.dev` test address |
| The two-step code comes by email, not text | The account has no mobile on it, or a Twilio key is missing |
| No text to an Australian mobile | Verify → Geo permissions does not allow Australia, or the account is still a trial |

## Later, when the domain points at the site

Links in emails use the site's address. Today that is
`https://squadroom-dev.netlify.app`. When the new domain is serving the
site, tell Claude: the address is one line in `scripts/deploy.mjs` and the
iPhone app's `CAP_SERVER_URL`, and both change together.

When the demo accounts are retired from a site, set
`SQUADROOM_DEMO_CODES=off` there so no code is ever shown on a screen. Not
yet: the demo sign-ins on squadroom-dev rely on it.
