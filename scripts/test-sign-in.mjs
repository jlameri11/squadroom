// Run: node --env-file=.env.local scripts/test-sign-in.mjs
//   (needs the app running: npm run dev; in a worktree BASE_URL=http://localhost:<port>)
//
// Sign-in to match hiro (Joey's master brief, 22 Dec 2026, AGENT 3 c; 0530):
//
//   "Google and Apple sign-in (Apple required once Google is offered; match
//    existing accounts by email, no duplicates), passkeys and Face ID / Touch
//    ID / fingerprint in the phone app, 'Email me a code instead' for
//    everyone. Two-step for owners/admins stays."
//
// What can be proven without Google's or Apple's keys (there are none):
//   1. the buttons: none is drawn while the providers are not set up;
//   2. NO DUPLICATES: the account a provider's sign-in produces is made here
//      through the admin API (marked as Google's or Apple's, as Supabase
//      marks them) and walked through the real landing route — adopted into
//      a mobile-made account, tied to an account that reads the address,
//      left alone when nothing proves it is the same person, finished when
//      new, and joined by an emailed code ("I already have an account");
//   3. passkeys in a real browser: Chrome with a virtual authenticator (CDP)
//      adds one in Settings, signs out, and signs in with it;
//   4. "Email me a code instead" for every kind of account;
//   5. two-step: none of this raises a session or mints a pass.
//
// The round trip THROUGH Google and Apple is not proven here and cannot be
// (docs/SIGN_IN.md says so). Accounts are the suite's own, at demo addresses
// (nobody is emailed); no demo club's row is touched; all are removed.
import { createClient } from '@supabase/supabase-js'
import puppeteer from 'puppeteer-core'
import { mkdirSync } from 'node:fs'
import { resolveBaseUrl } from './_base-url.mjs'
import { createAccount, signInByCode, deleteAccount, forgetCodes, parseSetCookies } from './_account.mjs'

const BASE = await resolveBaseUrl()
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL
const admin = createClient(URL_, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const ref = new URL(URL_).hostname.split('.')[0]

const ok = (m) => console.log(`  \x1b[32m✓\x1b[0m ${m}`)
const bad = (m) => {
  console.log(`  \x1b[31m✗\x1b[0m ${m}`)
  process.exitCode = 1
}
const check = (pass, yes, no) => (pass ? ok(yes) : bad(no ?? yes))
const head = (m) => console.log(`\n${m}`)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const SHOTS = '.shots/money'
mkdirSync(SHOTS, { recursive: true })

{
  const { error } = await admin.from('passkeys').select('id').limit(1)
  if (error) {
    console.log(`  0530 is not applied to this database yet (${error.message}); nothing to test`)
    process.exit(2)
  }
}

// The suite's own people. Demo addresses: a code for one is shown, never sent.
const at = (name) => `signin-${name}@squadroom-demo.test`
const E = {
  adopt: at('adopt'), reads: at('reads'), readsSignIn: at('reads-own'), typed: at('typed'), typedSignIn: at('typed-own'),
  fresh: at('new'), second: at('new-two'), plain: at('plain'), passkey: at('passkey'),
}
const PLACEHOLDERS = ['p61499000171@squadroom.invalid', 'p61499000172@squadroom.invalid']
const MOBILES = { placeholder1: '+61499000171', placeholder2: '+61499000172', reads: '0499000173', typed: '0499000174', fresh: '0499000175', passkey: '0499000176' }

async function removeAll() {
  for (const email of [...Object.values(E), ...PLACEHOLDERS]) await deleteAccount(admin, email)
  const { data: left } = await admin.from('profiles').select('id').in('phone', ['+61499000171', '+61499000172', '+61499000173', '+61499000174', '+61499000175', '+61499000176'])
  for (const p of left ?? []) await admin.auth.admin.deleteUser(p.id).catch(() => null)
  await forgetCodes(admin, Object.values(E))
}

/** An account as a provider's sign-in leaves it: the address confirmed, and marked as Google's or Apple's the way Supabase marks one. */
async function providerAccount(email, provider = 'google', name = 'Pat Provider') {
  const { data, error } = await admin.auth.admin.createUser({ email, email_confirm: true, user_metadata: { full_name: name, name } })
  if (error || !data.user) throw new Error(`could not make ${email}: ${error?.message}`)
  if (provider) {
    const { data: up, error: e2 } = await admin.auth.admin.updateUserById(data.user.id, { app_metadata: { provider, providers: [provider] } })
    if (e2 || up.user?.app_metadata?.provider !== provider) throw new Error(`could not mark ${email} as ${provider}'s: ${e2?.message ?? JSON.stringify(up.user?.app_metadata)}`)
  }
  return data.user.id
}
/** A mobile-made account: it signs in through a placeholder, and gave its club an address. */
async function mobileMadeAccount(placeholder, phone, gave) {
  const { data, error } = await admin.auth.admin.createUser({ email: placeholder, email_confirm: true, user_metadata: { full_name: 'Morgan Mobile', first_name: 'Morgan', last_name: 'Mobile' } })
  if (error || !data.user) throw new Error(`could not make ${placeholder}: ${error?.message}`)
  await admin.from('profiles').update({ phone, first_name: 'Morgan', last_name: 'Mobile' }).eq('id', data.user.id)
  const { error: e2 } = await admin.from('account_emails').upsert({ profile_id: data.user.id, email: gave, verified_at: null }, { onConflict: 'profile_id' })
  if (e2) throw new Error(`could not give ${placeholder} its address: ${e2.message}`)
  return data.user.id
}
const cookieFor = (session) => `sb-${ref}-auth-token=base64-${Buffer.from(JSON.stringify(session)).toString('base64')}`
// A session for one of the suite's own accounts: one emailed-link exchange each, kept for the run (the project's
// sign-in limits are shared with the live site and with the other suites on this machine, so every exchange counts).
// NOT scripts/_auth.mjs's signInBoth: that gives a demo account a password on its first sign-in, and an account
// with a password is exactly what a provider-made account must not have here.
const PUB = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
const kept = new Map()
const clientFor = (session) => createClient(URL_, PUB, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: `Bearer ${session.access_token}` } } })
const sessionOf = async (email, { fresh = false, as = null } = {}) => {
  if (!fresh && kept.has(email)) return kept.get(email)
  const { data: link } = await admin.auth.admin.generateLink({ type: 'magiclink', email })
  const anon = createClient(URL_, PUB, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data } = link?.properties?.hashed_token ? await anon.auth.verifyOtp({ token_hash: link.properties.hashed_token, type: 'email' }) : { data: null }
  if (!data?.session) {
    console.log(`  could not sign in ${email} — the project's auth rate limit, not a failure; run it again in a few minutes`)
    await removeAll()
    process.exit(2)
  }
  // The emailed-link exchange this suite signs in with re-marks the account as an "email" one (Supabase recomputes
  // the mark on that kind of sign-in). A real Google or Apple sign-in leaves its own mark; put it back as it would be.
  if (as) await admin.auth.admin.updateUserById(data.session.user.id, { app_metadata: { provider: as, providers: [as] } })
  const s = { session: data.session, client: clientFor(data.session) }
  kept.set(email, s)
  return s
}
/** The session inside a response's cookies (an account the suite made through the app's own routes). */
function sessionIn(cookies) {
  const parts = cookies.filter((c) => c.name.startsWith(`sb-${ref}-auth-token`)).sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }))
  const raw = decodeURIComponent(parts.map((c) => c.value).join(''))
  const session = JSON.parse(raw.startsWith('base64-') ? Buffer.from(raw.slice(7), 'base64').toString('utf8') : raw)
  return { session, client: clientFor(session) }
}
/** Who a response's cookies sign in (the session cookie, possibly in chunks). */
function whoIs(cookies) {
  const parts = cookies.filter((c) => c.name.startsWith(`sb-${ref}-auth-token`)).sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }))
  if (!parts.length) return null
  try {
    const raw = decodeURIComponent(parts.map((c) => c.value).join(''))
    const json = raw.startsWith('base64-') ? Buffer.from(raw.slice(7), 'base64').toString('utf8') : raw
    return JSON.parse(json)?.user?.id ?? null
  } catch {
    return null
  }
}
const land = async (cookie, next = '/calendar') => {
  const r = await fetch(`${BASE}/auth/landed?next=${encodeURIComponent(next)}`, { headers: cookie ? { cookie } : {}, redirect: 'manual' })
  const cookies = parseSetCookies(r.headers.getSetCookie?.() ?? [])
  return { status: r.status, to: r.headers.get('location') ?? '', who: whoIs(cookies), cookies, cookie: cookies.map((c) => `${c.name}=${c.value}`).join('; ') }
}
const post = async (path, body, cookie, headers = {}) => {
  const r = await fetch(`${BASE}${path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}), ...headers }, body: JSON.stringify(body ?? {}) })
  const cookies = parseSetCookies(r.headers.getSetCookie?.() ?? [])
  return { status: r.status, data: await r.json().catch(() => null), who: whoIs(cookies), cookies }
}
const usersWith = async (email) => {
  const { data } = await admin.rpc('account_lookup', { p_email: email, p_phone: '' })
  return data
}
const exists = async (id) => Boolean((await admin.auth.admin.getUserById(id)).data?.user)

let browser = null
await removeAll()
try {
  // ------------------------------------------------------------------ 1
  head('1. Google and Apple: no button until they are set up')
  {
    const p = await (await fetch(`${BASE}/api/auth/providers`)).json()
    if (p.apple || p.google) {
      console.log(`  (this server has them switched on: ${JSON.stringify(p)} — the "nothing is drawn" check is skipped)`)
      check(!p.google || p.apple, 'Google is not offered without Apple')
    } else {
      ok('this deployment says neither is set up (AUTH_APPLE_ENABLED and AUTH_GOOGLE_ENABLED are unset)')
    }
    browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--disable-gpu'] })
    const ctx = await browser.createBrowserContext()
    const page = await ctx.newPage()
    await page.setViewport({ width: 375, height: 812, deviceScaleFactor: 2 })
    await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }])
    await page.goto(`${BASE}/signin`, { waitUntil: 'networkidle2', timeout: 60000 })
    await page.waitForSelector('[data-sign-in]', { timeout: 20000 })
    await sleep(600)
    const oauth = await page.$$eval('[data-oauth]', (b) => b.map((e) => e.dataset.oauth))
    if (!p.apple && !p.google) check(oauth.length === 0, 'the sign-in screen draws no Apple or Google button')
    check(Boolean(await page.$('[data-email-code]')) && Boolean(await page.$('[data-forgot]')), '“Email me a code instead” and “Forgot password” are there, as before')
    check(Boolean(await page.$('[data-passkey-sign-in]')), '“Sign in with a passkey” is offered (this browser can hold one)')
    await page.screenshot({ path: `${SHOTS}/sign-in-light.png`, fullPage: true })
    await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }])
    await page.reload({ waitUntil: 'networkidle2' })
    await sleep(500)
    await page.screenshot({ path: `${SHOTS}/sign-in-dark.png`, fullPage: true })
    await page.goto(`${BASE}/signup`, { waitUntil: 'networkidle2', timeout: 60000 })
    await sleep(500)
    if (!p.apple && !p.google) check((await page.$$('[data-oauth]')).length === 0 && !(await page.$('[data-passkey-sign-in]')), 'Create account draws none either (and no passkey button: there is no account yet to hold one)')
    await ctx.close()
  }

  // ------------------------------------------------------------------ 2
  head('2. No duplicates: what happens to the account a provider’s sign-in produces')
  {
    // a. A mobile-made account gave its club the address Google has now proved.
    const old = await mobileMadeAccount(PLACEHOLDERS[0], MOBILES.placeholder1, E.adopt)
    const fresh = await providerAccount(E.adopt, 'google')
    const s = await sessionOf(E.adopt, { as: 'google' })
    check(s.session.user.id === fresh, 'premise: Google’s sign-in made a second, empty account for an address a mobile-made account already gave its club')
    const a = await land(cookieFor(s.session))
    const look = await usersWith(E.adopt)
    check(a.status >= 300 && a.status < 400 && a.to.endsWith('/calendar') && a.who === old, 'landing: the person is signed in to the account they ALREADY had, and carries on to where they were going', `landed ${a.status} → ${a.to}, signed in as ${a.who} (want ${old})`)
    check(!(await exists(fresh)) && look.by_email?.user_id === old && look.by_email.placeholder === false, 'the empty account is gone and the real one now signs in with the proved address: one account, not two')
    const { data: ae } = await admin.from('account_emails').select('verified_at').eq('profile_id', old).single()
    const { data: prof } = await admin.from('profiles').select('phone, first_name').eq('id', old).single()
    check(Boolean(ae.verified_at) && prof.phone === MOBILES.placeholder1 && prof.first_name === 'Morgan', 'its address is marked proved, and its mobile and name are as they were')

    // b. An account signs in with one address and READS another, proved.
    const own = await createAccount(BASE, { first: 'Riley', last: 'Reads', email: E.readsSignIn, mobile: MOBILES.reads })
    kept.set(E.readsSignIn, sessionIn(own.cookies))
    const readsId = (await usersWith(E.readsSignIn)).by_email.user_id
    await admin.from('account_emails').upsert({ profile_id: readsId, email: E.reads, verified_at: new Date().toISOString() }, { onConflict: 'profile_id' })
    const fresh2 = await providerAccount(E.reads, 'apple')
    const s2 = await sessionOf(E.reads, { as: 'apple' })
    const b = await land(cookieFor(s2.session), '/chat')
    const { data: alias } = await admin.from('sign_in_aliases').select('profile_id, provider').eq('alias_id', fresh2).maybeSingle()
    check(b.who === readsId && b.to.endsWith('/chat') && alias?.profile_id === readsId && alias.provider === 'apple', 'an address another account reads and has proved: this Apple sign-in becomes a second way in to THAT account')
    check((await usersWith(E.readsSignIn)).by_email.user_id === readsId && (await exists(fresh2)), 'that account’s own sign-in address is untouched (nobody’s email is changed behind their back)')
    const again = await land(cookieFor(s2.session), '/more')
    check(again.who === readsId && again.to.endsWith('/more'), 'the same Apple sign-in next time opens the same account at once')
    const mine = (await (await sessionOf(E.readsSignIn)).client.rpc('my_sign_in')).data
    check(mine.providers.includes('apple') && mine.has_password === true && mine.passkeys.length === 0, 'and Settings tells that person they can also sign in with Apple')

    // c. An address somebody only TYPED on a real account: not proof.
    await createAccount(BASE, { first: 'Terry', last: 'Typed', email: E.typedSignIn, mobile: MOBILES.typed })
    const typedId = (await usersWith(E.typedSignIn)).by_email.user_id
    await admin.from('account_emails').upsert({ profile_id: typedId, email: E.typed, verified_at: null }, { onConflict: 'profile_id' })
    const fresh3 = await providerAccount(E.typed, 'google')
    const s3 = await sessionOf(E.typed, { as: 'google' })
    const c = await land(cookieFor(s3.session))
    const { count: aliases3 } = await admin.from('sign_in_aliases').select('alias_id', { count: 'exact', head: true }).eq('alias_id', fresh3)
    check(/\/auth\/finish\?next=/.test(c.to) && c.who === null && aliases3 === 0 && (await exists(fresh3)), 'an address a real account merely typed and never proved: NOT joined — the newcomer is asked who they are (a typed address is no proof)')

    // d. Without a provider's word, nothing is ever adopted.
    const old2 = await mobileMadeAccount(PLACEHOLDERS[1], MOBILES.placeholder2, E.plain)
    const plain = await providerAccount(E.plain, null)
    const d = await land(cookieFor((await sessionOf(E.plain)).session))
    check(d.to.endsWith('/calendar') && d.who === null && (await exists(plain)) && (await usersWith(E.plain)).by_account_email?.profile_id === old2 && (await admin.auth.admin.getUserById(old2)).data.user.email === PLACEHOLDERS[1],
      'an account NOT made by Google or Apple that lands here is simply let through: no account is folded into another without a provider’s proof')
    const nobody = await land(null)
    check(/\/signin\?next=/.test(nobody.to), 'and a stranger is sent to sign in')

    // e. Somebody new: finished like every new account, minus the password.
    const fresh4 = await providerAccount(E.fresh, 'google', 'Nina Newcomer')
    const s4 = await sessionOf(E.fresh, { as: 'google' })
    const e1 = await land(cookieFor(s4.session), '/join')
    check(/\/auth\/finish\?next=%2Fjoin$/.test(e1.to), 'an address nobody has: a new person, sent to finish their account and then on to where they were going')
    const noName = await post('/api/account/finish', { first: '', last: 'Newcomer', mobile: MOBILES.fresh }, cookieFor(s4.session))
    const noPhone = await post('/api/account/finish', { first: 'Nina', last: 'Newcomer', mobile: '12' }, cookieFor(s4.session))
    const taken = await post('/api/account/finish', { first: 'Nina', last: 'Newcomer', mobile: MOBILES.reads }, cookieFor(s4.session))
    check(noName.status === 400 && noPhone.status === 400 && taken.status === 409 && taken.data.error === 'phone-taken' && /already on a Squadroom account/.test(taken.data.message), 'finishing asks for a first and last name and a mobile; a mobile that is on somebody’s account is not taken over — they are offered that account')
    const done = await post('/api/account/finish', { first: 'Nina', last: 'Newcomer', mobile: MOBILES.fresh, next: '/join' }, cookieFor(s4.session))
    const { data: p4 } = await admin.from('profiles').select('first_name, last_name, phone').eq('id', fresh4).single()
    const { data: ae4 } = await admin.from('account_emails').select('email, verified_at').eq('profile_id', fresh4).maybeSingle()
    check(done.status === 200 && done.data.next === '/join' && p4.first_name === 'Nina' && p4.last_name === 'Newcomer' && p4.phone === '+61499000175' && ae4?.email === E.fresh && Boolean(ae4.verified_at), 'finished: names, the mobile, and the address Google proved as their email (already confirmed: no code to type)')
    const e2 = await land(cookieFor(s4.session), '/join')
    check(e2.to.endsWith('/join') && e2.who === null, 'next time they are simply in')
    check((await post('/api/account/finish', { first: 'x', last: 'y', mobile: '0499000199' }, null)).status === 401, 'finishing needs a session')

    // f. "I already have a Squadroom account": Apple hid the email, or they use another address there.
    const fresh5 = await providerAccount(E.second, 'apple', 'Riley R')
    const s5 = await sessionOf(E.second, { as: 'apple' })
    const wrong = await post('/api/account/link', { email: E.readsSignIn, code: '000000' }, cookieFor(s5.session))
    check(wrong.status === 400 || wrong.status === 409 || wrong.status === 410, 'joining to an existing account without its code: refused')
    const sent = await post('/api/account/code', { email: E.readsSignIn, purpose: 'sign_in' })
    const linked = await post('/api/account/link', { email: E.readsSignIn, code: sent.data.demo_code, next: '/more' }, cookieFor(s5.session))
    const { data: alias5 } = await admin.from('sign_in_aliases').select('profile_id').eq('alias_id', fresh5).maybeSingle()
    check(sent.status === 200 && linked.status === 200 && linked.who === readsId && alias5?.profile_id === readsId, 'with the code emailed to that account: this sign-in is tied to it and they are in it — proved by the address, not by saying so')
    const reuse = await post('/api/account/link', { email: E.readsSignIn, code: sent.data.demo_code }, cookieFor(s5.session))
    check(reuse.status !== 200, 'the code is spent: it joins nothing a second time')
    // An account that already has things in it is never tied to another.
    const sentAgain = await post('/api/account/code', { email: E.typedSignIn, purpose: 'sign_in' })
    const established = await post('/api/account/link', { email: E.typedSignIn, code: sentAgain.data?.demo_code ?? '000000' }, cookieFor((await sessionOf(E.readsSignIn)).session))
    check(established.status === 409 && /already has things in it/.test(established.data.error), 'an account with a password of its own cannot be folded into another by this route')
    const { count: dupes } = await admin.from('profiles').select('id', { count: 'exact', head: true }).in('phone', ['+61499000171', '+61499000173'])
    check(dupes === 2, 'and nobody’s mobile is on two accounts')
  }

  // ------------------------------------------------------------------ 3
  head('3. A passkey, in Chrome with a virtual authenticator')
  {
    const acct = await createAccount(BASE, { first: 'Pia', last: 'Passkey', email: E.passkey, mobile: MOBILES.passkey })
    kept.set(E.passkey, sessionIn(acct.cookies))
    const me = (await usersWith(E.passkey)).by_email.user_id
    const ctx = await browser.createBrowserContext()
    const page = await ctx.newPage()
    await page.setViewport({ width: 375, height: 812, deviceScaleFactor: 2 })
    await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }])
    const cdp = await page.createCDPSession()
    await cdp.send('WebAuthn.enable')
    const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', {
      options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
    })
    await page.setCookie(...acct.browserCookies.map((c) => ({ ...c, domain: new URL(BASE).hostname })))
    await page.goto(`${BASE}/settings/security`, { waitUntil: 'networkidle2', timeout: 60000 })
    await page.waitForSelector('[data-passkey-add]', { timeout: 30000 })
    check(!(await page.$('[data-passkey]')), 'Settings → Sign-in & security → Passkeys: none yet, and “Add a passkey on this device”')
    await page.$eval('[data-passkey-add]', (e) => { e.scrollIntoView({ block: 'center' }); e.click() })
    await page.waitForSelector('[data-passkey]', { timeout: 30000 }).catch(() => null)
    const { data: keys } = await admin.from('passkeys').select('id, algorithm, public_key, credential_id, sign_count, device_name, last_used_at').eq('profile_id', me)
    const creds = (await cdp.send('WebAuthn.getCredentials', { authenticatorId })).credentials
    check(keys.length === 1 && [-7, -8, -257].includes(keys[0].algorithm) && keys[0].public_key.length > 40 && creds.length === 1 && Buffer.from(creds[0].credentialId, 'base64').toString('base64url') === keys[0].credential_id,
      'one tap: the device made a passkey, and its PUBLIC key is kept against the account (the private key stayed in the authenticator)', `passkeys ${JSON.stringify(keys)}; ${(await page.$eval('[data-passkeys]', (e) => e.textContent).catch(() => ''))?.slice(0, 200)}`)
    const said = await page.$eval('[data-passkey-said]', (e) => e.textContent).catch(() => '')
    check(/Passkey added/.test(said) && Boolean(keys[0]?.device_name), `the screen says so, and names where it was made (“${keys[0]?.device_name}”)`)
    for (const theme of ['light', 'dark']) {
      await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: theme }])
      await sleep(300)
      await page.$eval('[data-passkeys]', (e) => e.scrollIntoView({ block: 'start' }))
      await page.screenshot({ path: `${SHOTS}/settings-passkeys-${theme}.png`, fullPage: true })
    }
    await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }])
    const again = await page.evaluate(async () => (await fetch('/api/passkeys/register/options', { method: 'POST' })).status)
    check(again === 200, 'a second device could add its own (each device or password manager has one)')

    // Signed out; back in with the passkey and nothing typed.
    await cdp.send('Network.clearBrowserCookies')
    await page.evaluate(() => { try { localStorage.clear(); sessionStorage.clear() } catch {} })
    await page.goto(`${BASE}/signin?next=%2Fmore`, { waitUntil: 'networkidle2', timeout: 60000 })
    await page.waitForSelector('[data-passkey-sign-in]', { timeout: 30000 })
    check(!(await page.cookies()).some((c) => c.name.startsWith(`sb-${ref}-auth-token`)), 'signed out: the sign-in screen, no session')
    await Promise.all([
      page.waitForNavigation({ waitUntil: 'networkidle2', timeout: 60000 }).catch(() => null),
      page.$eval('[data-passkey-sign-in]', (e) => { e.scrollIntoView({ block: 'center' }); e.click() }),
    ])
    await sleep(800)
    const cookies = (await page.cookies()).map((c) => ({ name: c.name, value: c.value }))
    check(whoIs(cookies) === me && !/^\/signin/.test(new URL(page.url()).pathname), 'one tap on “Sign in with a passkey”: signed in as the same account and off the sign-in screen — no email, no password typed', `signed in as ${whoIs(cookies)} (want ${me}) at ${page.url()}; ${await page.$eval('[data-other-ways-error]', (e) => e.textContent).catch(() => '')}`)
    const { data: used } = await admin.from('passkeys').select('last_used_at, sign_count').eq('id', keys[0].id).single()
    check(Boolean(used.last_used_at) && Number(used.sign_count) >= Number(keys[0].sign_count), 'the passkey’s last use and counter are kept')

    // Two-step: an ordinary session, and no pass.
    const raw = decodeURIComponent(cookies.filter((c) => c.name.startsWith(`sb-${ref}-auth-token`)).sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true })).map((c) => c.value).join(''))
    const session = JSON.parse(Buffer.from(raw.slice(7), 'base64').toString('utf8'))
    const claims = JSON.parse(Buffer.from(session.access_token.split('.')[1], 'base64url').toString('utf8'))
    const { count: passes } = await admin.from('two_step_passes').select('session_id', { count: 'exact', head: true }).eq('session_id', claims.session_id)
    check(claims.aal === 'aal1' && passes === 0, 'TWO-STEP STANDS: the passkey’s session is an ordinary first-step one (aal1) and no two-step pass was made for it — an owner would meet the code next, as before')

    // The server's own refusals.
    const stale = await post('/api/passkeys/signin/verify', { id: '00000000-0000-4000-8000-000000000000', credentialId: keys[0].credential_id, response: { clientDataJSON: 'e30', authenticatorData: 'AAAA', signature: 'AAAA' } }, null, { origin: BASE })
    const start = await post('/api/passkeys/signin/options', {}, null, { origin: BASE })
    const forged = await post('/api/passkeys/signin/verify', { id: start.data.id, credentialId: keys[0].credential_id, response: { clientDataJSON: Buffer.from(JSON.stringify({ type: 'webauthn.get', challenge: start.data.options.challenge, origin: BASE })).toString('base64url'), authenticatorData: Buffer.alloc(37).toString('base64url'), signature: Buffer.alloc(70).toString('base64url') } }, null, { origin: BASE })
    const replay = await post('/api/passkeys/signin/verify', { id: start.data.id, credentialId: keys[0].credential_id, response: { clientDataJSON: 'e30', authenticatorData: 'AAAA', signature: 'AAAA' } }, null, { origin: BASE })
    check(stale.status === 410 && forged.status === 401 && forged.who === null && replay.status === 410, 'a challenge we never set: refused; a made-up signature for a real passkey: refused, and signs nobody in; the same challenge tried twice: spent')
    const evil = await post('/api/passkeys/signin/options', {}, null, { origin: 'https://evil.test' })
    const noSession = await post('/api/passkeys/register/options', {}, null, { origin: BASE })
    check(evil.status === 400 && noSession.status === 401, 'another site’s page cannot even ask for a challenge; adding a passkey needs to be signed in')
    const other = await sessionOf(E.readsSignIn)
    check((await other.client.rpc('remove_passkey', { p_passkey: keys[0].id })).error?.code === '42501' && (await other.client.from('passkeys').select('id')).data?.length !== 1, 'nobody else can remove or read it')

    // Removed (a lost phone): it signs nobody in again.
    await page.goto(`${BASE}/settings/security`, { waitUntil: 'networkidle2', timeout: 60000 })
    await page.waitForSelector('[data-passkey-remove]', { timeout: 30000 })
    await page.$eval('[data-passkey-remove]', (e) => { e.scrollIntoView({ block: 'center' }); e.click() })
    await page.waitForFunction(() => !document.querySelector('[data-passkey]'), { timeout: 20000 }).catch(() => null)
    const { count: left } = await admin.from('passkeys').select('id', { count: 'exact', head: true }).eq('profile_id', me)
    check(left === 0, 'Remove: the passkey is gone from the account')
    await cdp.send('Network.clearBrowserCookies')
    await page.goto(`${BASE}/signin`, { waitUntil: 'networkidle2', timeout: 60000 })
    await page.waitForSelector('[data-passkey-sign-in]', { timeout: 30000 })
    await page.$eval('[data-passkey-sign-in]', (e) => { e.scrollIntoView({ block: 'center' }); e.click() })
    await page.waitForSelector('[data-other-ways-error]', { timeout: 30000 }).catch(() => null)
    const err = await page.$eval('[data-other-ways-error]', (e) => e.textContent).catch(() => '')
    check(/did not sign you in/.test(err) && /password or an emailed code/.test(err) && !(await page.cookies()).some((c) => c.name.startsWith(`sb-${ref}-auth-token`)), `the device still holds it, and it signs nobody in: “${err}”`)
    await ctx.close()
  }

  // ------------------------------------------------------------------ 4
  head('4. “Email me a code instead”, for everyone')
  {
    const byCode = async (email) => whoIs((await signInByCode(BASE, email)).cookies)
    const freshId = (await usersWith(E.fresh)).by_email.user_id
    const adoptedId = (await usersWith(E.adopt)).by_email.user_id
    const passkeyId = (await usersWith(E.passkey)).by_email.user_id
    check(await byCode(E.fresh) === freshId, 'an account made with Google, which has no password at all: signs in by emailed code')
    check(await byCode(E.adopt) === adoptedId, 'the mobile-made account that was adopted (it never had a password either): by code')
    check(await byCode(E.passkey) === passkeyId, 'an account with a password: by code, if they would rather')
    // A mobile-made account that signs in through a placeholder and only GAVE an address (2d's, once the other account at that address is gone).
    const look = await usersWith(E.plain)
    await admin.auth.admin.deleteUser(look.by_email.user_id)
    check(await byCode(E.plain) === look.by_account_email.profile_id, 'a mobile-made account, by the address it gave its club: a code signs it in too (it has no other way in but its coach’s link)')
    const unknown = await post('/api/account/code', { email: 'signin-nobody@squadroom-demo.test', purpose: 'sign_in' })
    check(unknown.status === 200 && !unknown.data.demo_code, 'an address nobody has gets the same answer and no code: the route does not say who has an account')
    // The two-step wall's own "Email me a code instead": the route takes the choice, and a demo account's code is still only shown.
    const s = await sessionOf(E.passkey)
    const sent = await post('/api/two-step/send', { via: 'email' }, cookieFor(s.session))
    check(sent.status === 200 && sent.data.sent === true && sent.data.channel === 'demo' && /^\d{6}$/.test(sent.data.dev_code ?? '') && !sent.data.email_instead, 'the two-step code can be asked for by email; for a demo account it is still shown on the screen and sent nowhere')
    await admin.from('two_step_codes').delete().eq('profile_id', passkeyId)
  }

  // ------------------------------------------------------------------ 5
  head('5. The finish screen (375px)')
  {
    // The Google newcomer of 2c, who has not finished.
    const s = await sessionOf(E.typed)
    for (const theme of ['light', 'dark']) {
      const ctx = await browser.createBrowserContext()
      const page = await ctx.newPage()
      await page.setViewport({ width: 375, height: 812, deviceScaleFactor: 2 })
      await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: theme }])
      await page.setCookie({ name: `sb-${ref}-auth-token`, value: 'base64-' + Buffer.from(JSON.stringify(s.session)).toString('base64'), domain: new URL(BASE).hostname, path: '/' })
      await page.goto(`${BASE}/auth/finish?next=%2Fjoin`, { waitUntil: 'networkidle2', timeout: 60000 })
      await page.waitForSelector('[data-finish]', { timeout: 30000 })
      await sleep(600)
      if (theme === 'light') {
        const t = await page.$eval('[data-finish]', (e) => e.textContent)
        const first = await page.$eval('[data-finish-first]', (e) => e.value)
        check(/Nearly there/.test(t) && /Mobile/.test(t) && first === 'Pat' && Boolean(await page.$('[data-terms-line]')) && Boolean(await page.$('[data-already-have]')) && !(await page.$('input[type=password]')),
          'a newcomer from Google: their name already filled in, a mobile to add, the terms line — no password — and “I already have a Squadroom account”')
        check(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'it fits 375px')
      }
      await page.screenshot({ path: `${SHOTS}/sign-in-finish-${theme}.png`, fullPage: true })
      if (theme === 'light') {
        await page.$eval('[data-already-have]', (e) => e.click())
        await page.waitForSelector('[data-have-email]', { timeout: 5000 })
        await page.screenshot({ path: `${SHOTS}/sign-in-finish-have-light.png`, fullPage: true })
      }
      await ctx.close()
    }
  }
} finally {
  if (browser) await browser.close().catch(() => null)
  await removeAll()
}

head('6. Left as found')
{
  const left = []
  for (const email of [...Object.values(E), ...PLACEHOLDERS]) if ((await usersWith(email))?.by_email) left.push(email)
  check(left.length === 0, 'every account the suite made is gone', `left behind: ${left.join(', ')}`)
}

console.log(process.exitCode ? '\n\x1b[31mFAILED\x1b[0m' : '\n\x1b[32mSign-in: no second accounts, a passkey that works, a code for everyone, and two-step as it was.\x1b[0m')
