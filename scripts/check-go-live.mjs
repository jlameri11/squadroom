// Run: node --env-file=.env.local scripts/check-go-live.mjs
//   add --email you@x.com    send ONE real test email through Resend (free tier)
//   add --text +61412345678  text ONE real code through Twilio Verify (COSTS A FEW CENTS — Joey only)
//
// Are Resend and Twilio ready? (docs/GO_LIVE.md.) Read-only by default: it
// asks each service about the key it was given and sends nothing, so it
// costs nothing. Prints names and verdicts, never a key.
const ok = (m) => console.log(`  \x1b[32m✓\x1b[0m ${m}`)
const bad = (m) => { console.log(`  \x1b[31m✗\x1b[0m ${m}`); process.exitCode = 1 }
const note = (m) => console.log(`  \x1b[2m… ${m}\x1b[0m`)
const head = (m) => console.log(`\n${m}`)
const arg = (name) => { const i = process.argv.indexOf(name); return i > -1 ? process.argv[i + 1] : null }
const E = process.env

head('Email (Resend): sign-up codes, sign-in and reset codes, email confirmation, emailed notices, receipts, club invites')
const from = E.MAIL_FROM ?? ''
const address = (from.match(/<([^>]+)>/)?.[1] ?? from).trim().toLowerCase()
const domain = address.split('@')[1] ?? ''
if (!E.RESEND_API_KEY) {
  bad('RESEND_API_KEY is not set — no email is sent; a new family cannot get a sign-up code')
} else {
  ok('RESEND_API_KEY is set')
  if (!address) bad('MAIL_FROM is not set — mail would come from onboarding@resend.dev, which only reaches your own Resend address')
  else if (domain === 'resend.dev') bad(`MAIL_FROM is ${address} — Resend's test address only delivers to the account's own email; set MAIL_FROM="Squadroom <hello@your-domain>"`)
  else ok(`MAIL_FROM sends as ${address}`)
  try {
    const res = await fetch('https://api.resend.com/domains', { headers: { authorization: `Bearer ${E.RESEND_API_KEY}` } })
    if (res.status === 401 || res.status === 403) {
      const j = await res.json().catch(() => null)
      // A "sending access" key cannot list domains; that is a fine key to use.
      if (/restricted|only send/i.test(JSON.stringify(j ?? ''))) note('the key is send-only, so Resend will not list domains to it — check the domain reads "Verified" in the Resend dashboard, or use --email')
      else bad(`Resend refused the key (${res.status}) — copy it again`)
    } else if (res.status === 400) {
      bad('Resend does not recognise that as a key (400) — copy it again, all of it, starting re_')
    } else if (!res.ok) {
      bad(`Resend answered ${res.status}`)
    } else {
      const j = await res.json()
      const d = (j.data ?? []).find((x) => x.name?.toLowerCase() === domain || domain.endsWith(`.${x.name?.toLowerCase()}`))
      if (domain === 'resend.dev' || !domain) note('no sending domain to check yet')
      else if (!d) bad(`${domain} is not a domain on this Resend account — add it under Domains`)
      else if (d.status !== 'verified') bad(`${d.name} is "${d.status}" at Resend — the DNS records are not all found yet (it can take an hour)`)
      else ok(`${d.name} is verified at Resend`)
    }
  } catch (e) { bad(`could not reach Resend: ${e.message}`) }
  const to = arg('--email')
  if (to) {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${E.RESEND_API_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: from || 'Squadroom <onboarding@resend.dev>', to, subject: 'Squadroom can send email', text: 'This is the test email from scripts/check-go-live.mjs. Sign-up codes will arrive the same way.' }),
    })
    res.ok ? ok(`a test email is on its way to ${to}`) : bad(`Resend would not send (${res.status}): ${(await res.text()).slice(0, 200)}`)
  }
}

head('Texts (Twilio Verify): the two-step code for people who run a club or league')
const tw = ['TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_VERIFY_SERVICE_SID']
const missing = tw.filter((k) => !E[k])
if (missing.length) {
  bad(`${missing.join(', ')} not set — the code is emailed instead (needs Resend), never texted`)
} else {
  ok('the three TWILIO_ keys are set')
  if (!/^AC[0-9a-f]{32}$/i.test(E.TWILIO_ACCOUNT_SID)) bad('TWILIO_ACCOUNT_SID should start with AC and be 34 characters')
  if (!/^VA[0-9a-f]{32}$/i.test(E.TWILIO_VERIFY_SERVICE_SID)) bad('TWILIO_VERIFY_SERVICE_SID should start with VA and be 34 characters (it is the Verify SERVICE, not a phone number)')
  const auth = Buffer.from(`${E.TWILIO_ACCOUNT_SID}:${E.TWILIO_AUTH_TOKEN}`).toString('base64')
  try {
    const res = await fetch(`https://verify.twilio.com/v2/Services/${E.TWILIO_VERIFY_SERVICE_SID}`, { headers: { authorization: `Basic ${auth}` } })
    if (res.status === 401) bad('Twilio refused the SID and token — copy the Auth Token again')
    else if (res.status === 404) bad('Twilio does not know that Verify service on this account')
    else if (!res.ok) bad(`Twilio answered ${res.status}`)
    else {
      const j = await res.json()
      ok(`Verify service "${j.friendly_name}" answers, ${j.code_length}-digit codes`)
      if (j.code_length !== 6) bad(`the service makes ${j.code_length}-digit codes; the screen takes six — set Code length to 6`)
    }
    const acct = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${E.TWILIO_ACCOUNT_SID}.json`, { headers: { authorization: `Basic ${auth}` } })
    if (acct.ok) {
      const a = await acct.json()
      a.type === 'Trial' ? note('the Twilio account is a TRIAL: it only texts numbers you have verified with Twilio — upgrade before real owners sign in') : ok('the Twilio account is a full account')
    }
  } catch (e) { bad(`could not reach Twilio: ${e.message}`) }
  const to = arg('--text')
  if (to) {
    const res = await fetch(`https://verify.twilio.com/v2/Services/${E.TWILIO_VERIFY_SERVICE_SID}/Verifications`, {
      method: 'POST',
      headers: { authorization: `Basic ${auth}`, 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ To: to, Channel: 'sms' }),
    })
    res.ok ? ok(`a code is on its way to ${to.slice(0, 4)}…${to.slice(-3)} (this one cost a few cents)`) : bad(`Twilio would not text (${res.status}) — for an Australian mobile, check Verify → Geo permissions allows Australia`)
  }
}
note(E.TWILIO_FROM_NUMBER ? 'TWILIO_FROM_NUMBER is set: a game called off inside 24 hours is also texted' : 'TWILIO_FROM_NUMBER is not set: no call-off texts (push still goes) — optional, see docs/GO_LIVE.md')

head('The switches for a real site')
E.SQUADROOM_DEMO_CODES === 'off' ? ok('SQUADROOM_DEMO_CODES=off — no code is ever shown on a screen') : note('SQUADROOM_DEMO_CODES is not "off": demo accounts are shown their codes on screen — right for squadroom-dev, wrong for a site with real families only')
const site = E.NEXT_PUBLIC_SITE_URL ?? ''
;/localhost/.test(site) ? note('NEXT_PUBLIC_SITE_URL here is this laptop; the deploy sets the live site\'s own') : site ? (/netlify\.app/.test(site) ? note(`links in emails point at ${site} — change NEXT_PUBLIC_SITE_URL when the domain is live`) : ok(`links in emails point at ${site}`)) : bad('NEXT_PUBLIC_SITE_URL is not set')

note('then put them in Netlify: node --env-file=.env.local scripts/deploy.mjs --sync-env (it also says what Netlify is missing)')
console.log(process.exitCode ? '\n  \x1b[31mnot ready yet — the lines marked ✗ say what is left\x1b[0m\n' : '\n  \x1b[32mready\x1b[0m\n')
