// Run: NODE_NO_WARNINGS=1 node scripts/test-sign-in-rules.mjs
//
// Sign-in to match hiro (Joey's master brief, 22 Dec 2026, AGENT 3 c; 0530):
// the rules, with no database, no server and no provider.
//
//   1. Google and Apple appear only where they are set up; Google never
//      without Apple
//   2. NOBODY GETS A SECOND ACCOUNT: what happens to the account a provider's
//      sign-in produces, case by case
//   3. passkeys: a new one registered, and one signing in — this suite plays
//      the authenticator itself (a key pair and the bytes WebAuthn specifies)
//      and then lies to the verifier in every way it must catch
//   4. two-step still stands; "Email me a code instead" is everywhere
import { createHash, generateKeyPairSync, sign as signWith, randomBytes } from 'node:crypto'
import { readFileSync, existsSync } from 'node:fs'
import { providersShown, oauthLanding, isRelayEmail, safeNext } from '../lib/sign-in/rules.ts'
import {
  b64url, fromB64url, cborDecode, parseAuthData, coseKey, verifyRegistration, verifyAssertion, registrationOptions, authenticationOptions,
  userHandleToId, relyingParty,
} from '../lib/sign-in/webauthn.ts'

const ok = (m) => console.log(`  \x1b[32m✓\x1b[0m ${m}`)
const bad = (m) => {
  console.log(`  \x1b[31m✗\x1b[0m ${m}`)
  process.exitCode = 1
}
const check = (pass, yes, no) => (pass ? ok(yes) : bad(no ?? yes))
const head = (m) => console.log(`\n${m}`)
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const why = (fn) => { try { fn(); return null } catch (e) { return e.message } }
const code = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
const read = (f) => readFileSync(f, 'utf8')

head('1. Google and Apple: only where they are set up')
{
  check(eq(providersShown({}), { apple: false, google: false }) && eq(providersShown({ google: null, apple: '' }), { apple: false, google: false }), 'nothing set (today): no button at all')
  check(eq(providersShown({ apple: '1' }), { apple: true, google: false }), 'Apple set up: Apple')
  check(eq(providersShown({ google: '1' }), { apple: false, google: false }), 'Google set up WITHOUT Apple: neither — Apple is required once Google is offered')
  check(eq(providersShown({ google: '1', apple: '1' }), { apple: true, google: true }) && eq(providersShown({ google: 'true', apple: 'true' }), { apple: true, google: true }), 'both set up: both')
  check(eq(providersShown({ google: '1', apple: '1' }, true), { apple: true, google: false }), 'inside the iPhone or Android app: Apple only (Google refuses to sign in inside an app’s web view)')
  check(eq(providersShown({ google: 'yes', apple: 'on' }), { apple: false, google: false }), 'only "1" or "true" switches one on')
  const route = read('app/api/auth/providers/route.ts')
  check(/AUTH_GOOGLE_ENABLED/.test(route) && /AUTH_APPLE_ENABLED/.test(route) && /providersShown\(/.test(route), 'the deployment says which, by two environment names (AUTH_GOOGLE_ENABLED, AUTH_APPLE_ENABLED)')
  const ui = read('components/account/other-ways.tsx')
  check(/\/api\/auth\/providers/.test(ui) && /if \(!passkey && !shown\.apple && !shown\.google\) return null/.test(ui) && /shown\.apple && \(/.test(ui) && /shown\.google && \(/.test(ui), 'the screen draws a provider’s button only when the deployment says so, and nothing at all when there is no other way in')
  check(/\/auth\/callback\?next=/.test(ui) && /\/auth\/landed\?next=/.test(ui), 'a provider’s sign-in comes back through /auth/callback to /auth/landed, where accounts are matched')
  check(/OtherWaysIn/.test(read('app/signin/page.tsx')) && /OtherWaysIn/.test(read('components/account/create-account.tsx')), 'on Sign in and on Create account alike')
  const all = ['app/api/auth/providers/route.ts', 'app/auth/landed/route.ts', 'app/api/account/link/route.ts', 'app/api/account/finish/route.ts', 'lib/sign-in/server.ts'].map((f) => code(read(f))).join('\n')
  check(!/supabase\.co|management|\/v1\/projects|SUPABASE_ACCESS_TOKEN/.test(all), 'nothing here changes a Supabase project’s auth settings: switching a provider on is Joey’s clicks (docs/SIGN_IN.md)')
}

head('2. Nobody gets a second account')
{
  const NOW = Date.parse('2026-12-22T02:00:00Z')
  const fresh = (over = {}) => ({ userId: 'new', provider: 'google', emailConfirmed: true, email: 'mum@example.com', createdAt: NOW - 20_000, now: NOW, memberships: 0, children: 0, hasPassword: false, hasPhone: false, other: null, ...over })
  check(eq(oauthLanding(fresh({ other: { profile_id: 'old', placeholder: true, verified: false } })), { do: 'adopt', into: 'old' }),
    'the address Google proved is the one a MOBILE-MADE account gave its club: that account is adopted (proving the address claims it) — no second account')
  check(eq(oauthLanding(fresh({ provider: 'apple', other: { profile_id: 'old', placeholder: true, verified: true } })), { do: 'adopt', into: 'old' }), 'the same with Apple')
  check(eq(oauthLanding(fresh({ other: { profile_id: 'old', placeholder: false, verified: true } })), { do: 'alias', into: 'old' }),
    'the address is one another account READS and has proved (it signs in with a different one): this sign-in becomes a second way in to that account')
  check(eq(oauthLanding(fresh({ other: { profile_id: 'old', placeholder: false, verified: false } })), { do: 'finish' }),
    'an address somebody merely typed on a real account, never proved: NOT joined (a typed address is no proof it is the same person)')
  check(eq(oauthLanding(fresh({ emailConfirmed: false, other: { profile_id: 'old', placeholder: true, verified: false } })), { do: 'finish' }), 'a provider that did not verify the address: never joined to anything')
  check(eq(oauthLanding(fresh({ provider: 'apple', email: 'abc123@privaterelay.appleid.com', other: { profile_id: 'old', placeholder: true, verified: true } })), { do: 'finish' }) && isRelayEmail('x@PrivateRelay.AppleID.com') && !isRelayEmail('x@icloud.com'),
    'Apple hid the email: it matches nothing by itself — the person is asked (and can prove their existing account with a code)')
  check(eq(oauthLanding(fresh()), { do: 'finish' }), 'nobody has that address: a new person — names, a mobile and the terms first')
  check(eq(oauthLanding(fresh({ hasPhone: true })), { do: 'in' }), 'a new person who has finished: in')
  check(eq(oauthLanding(fresh({ other: { profile_id: 'new', placeholder: true, verified: true } })), { do: 'finish' }), 'the “other” account is this one: nothing to join')
  // Only a FRESH, EMPTY account is ever folded into another.
  const other = { profile_id: 'old', placeholder: true, verified: true }
  check(eq(oauthLanding(fresh({ memberships: 1, other })), { do: 'in' }) && eq(oauthLanding(fresh({ children: 1, other })), { do: 'in' }), 'an account with a membership or a child in it is somebody’s real account: signed in, never folded away')
  check(eq(oauthLanding(fresh({ hasPassword: true, hasPhone: true, other })), { do: 'in' }), 'so is one with a password')
  check(eq(oauthLanding(fresh({ createdAt: NOW - 16 * 60_000, hasPhone: true, other })), { do: 'in' }) && eq(oauthLanding(fresh({ createdAt: NOW + 60_000, hasPhone: true, other })), { do: 'in' }), 'and one older than fifteen minutes (or dated in the future)')
  check(eq(oauthLanding(fresh({ provider: 'email', other })), { do: 'in' }) && eq(oauthLanding(fresh({ provider: null, other })), { do: 'in' }), 'a sign-in that was not Google’s or Apple’s is never treated as one')
  const landed = read('app/auth/landed/route.ts')
  check(landed.indexOf('deleteUser(auth.user.id)') < landed.indexOf('updateUserById(what.into') && /email_confirm: true/.test(landed) && /verified_at/.test(landed), 'adopting: the empty account goes, then the real one takes the proved address as its sign-in (as /api/account/confirm does)')
  check(landed.indexOf("from('sign_in_aliases').select") < landed.indexOf('landingFacts('), 'an alias made before is honoured first: the same Apple or Google sign-in always opens the same account')
  const facts = read('lib/sign-in/server.ts')
  check(/user\.app_metadata\?\.provider/.test(facts) && !/user_metadata\?\.provider/.test(facts), 'who made the account is read from what Supabase wrote (app_metadata), never from anything a person can write about themselves')
  const link = read('app/api/account/link/route.ts')
  check(/verifyCode\(admin, \{ email: mail\.email, purpose: 'sign_in'/.test(link) && link.indexOf('verifyCode(') < link.indexOf("from('sign_in_aliases').insert") && /memberships === 0 && facts\.children === 0 && !facts\.hasPassword/.test(link),
    '“I already have an account”: tied to it only after the emailed code proves it, and only from an empty provider-made account')
  check(/phone-taken/.test(read('app/api/account/finish/route.ts')) && /taken\.profile_id !== auth\.user\.id/.test(read('app/api/account/finish/route.ts')), 'finishing: a mobile already on an account is never taken over by whoever types it — they are offered that account')
  check(safeNext('/calendar?x=1') === '/calendar?x=1' && safeNext('//evil.test') === '/' && safeNext('https://evil.test') === '/' && safeNext('/\\evil') === '/' && safeNext(null) === '/', 'after sign-in, only ever a path on this site')
}

head('3. Passkeys: a software authenticator, and every lie it could tell')
{
  const ORIGIN = 'https://squadroom.example'
  const RP = 'squadroom.example'
  const USER = '00000000-0000-4000-8000-0000000000b1'
  const rpHash = (rp) => createHash('sha256').update(rp).digest()
  // CBOR, as much as an authenticator writes.
  const cHead = (major, n) => n < 24 ? Buffer.from([(major << 5) | n]) : n < 256 ? Buffer.from([(major << 5) | 24, n]) : Buffer.from([(major << 5) | 25, n >> 8, n & 255])
  const cInt = (n) => (n >= 0 ? cHead(0, n) : cHead(1, -1 - n))
  const cBytes = (b) => Buffer.concat([cHead(2, b.length), b])
  const cText = (s) => Buffer.concat([cHead(3, Buffer.byteLength(s)), Buffer.from(s)])
  const cMap = (pairs) => Buffer.concat([cHead(5, pairs.length), ...pairs.flat()])
  const makers = {
    es256() {
      const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' })
      const j = publicKey.export({ format: 'jwk' })
      return { cose: cMap([[cInt(1), cInt(2)], [cInt(3), cInt(-7)], [cInt(-1), cInt(1)], [cInt(-2), cBytes(fromB64url(j.x))], [cInt(-3), cBytes(fromB64url(j.y))]]), sign: (d) => signWith('sha256', d, privateKey) }
    },
    rs256() {
      const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
      const j = publicKey.export({ format: 'jwk' })
      return { cose: cMap([[cInt(1), cInt(3)], [cInt(3), cInt(-257)], [cInt(-1), cBytes(fromB64url(j.n))], [cInt(-2), cBytes(fromB64url(j.e))]]), sign: (d) => signWith('sha256', d, privateKey) }
    },
    eddsa() {
      const { privateKey, publicKey } = generateKeyPairSync('ed25519')
      const j = publicKey.export({ format: 'jwk' })
      return { cose: cMap([[cInt(1), cInt(1)], [cInt(3), cInt(-8)], [cInt(-1), cInt(6)], [cInt(-2), cBytes(fromB64url(j.x))]]), sign: (d) => signWith(null, d, privateKey) }
    },
  }
  const authData = ({ rp = RP, flags = 0x05, count = 0, credId = null, cose = null }) => {
    const c = Buffer.alloc(4); c.writeUInt32BE(count)
    const head_ = Buffer.concat([rpHash(rp), Buffer.from([flags | (credId ? 0x40 : 0)]), c])
    if (!credId) return head_
    const len = Buffer.alloc(2); len.writeUInt16BE(credId.length)
    return Buffer.concat([head_, Buffer.alloc(16), len, credId, cose])
  }
  const clientData = (type, challenge, origin = ORIGIN, extra = {}) => Buffer.from(JSON.stringify({ type, challenge, origin, crossOrigin: false, ...extra }))
  const register = (k, challenge, o = {}) => {
    const credId = o.credId ?? randomBytes(32)
    const ad = authData({ credId, cose: k.cose, ...o })
    return { credId, clientDataJSON: b64url(clientData(o.type ?? 'webauthn.create', o.challenge ?? challenge, o.origin)), attestationObject: b64url(cMap([[cText('fmt'), cText('none')], [cText('attStmt'), cMap([])], [cText('authData'), cBytes(ad)]])) }
  }
  const assert = (k, challenge, o = {}) => {
    const ad = authData({ count: o.count ?? 1, rp: o.rp, flags: o.flags })
    const cd = clientData(o.type ?? 'webauthn.get', o.challenge ?? challenge, o.origin, o.extra)
    return { clientDataJSON: b64url(cd), authenticatorData: b64url(ad), signature: b64url(k.sign(Buffer.concat([ad, createHash('sha256').update(cd).digest()]))) }
  }

  check(eq([cborDecode(cInt(23)).value, cborDecode(cInt(500)).value, cborDecode(cInt(-7)).value, cborDecode(cInt(-257)).value, cborDecode(cText('fmt')).value], [23, 500, -7, -257, 'fmt']) && why(() => cborDecode(Buffer.from([0xfb, 0, 0, 0, 0, 0, 0, 0, 0]))) === 'cbor: unsupported' && why(() => cborDecode(Buffer.from([0x58, 0x20, 1]))) === 'cbor: ran out',
    'the CBOR reader reads what an authenticator writes and refuses the rest (a float, a string that runs off the end)')

  for (const [name, make] of Object.entries(makers)) {
    const k = make()
    const ch = b64url(randomBytes(32))
    const reg = register(k, ch)
    const made = verifyRegistration({ clientDataJSON: reg.clientDataJSON, attestationObject: reg.attestationObject, challenge: ch, origins: [ORIGIN], rpId: RP })
    const ch2 = b64url(randomBytes(32))
    const a = assert(k, ch2, { count: 5 })
    const signedIn = verifyAssertion({ ...a, challenge: ch2, origins: [ORIGIN], rpId: RP, publicKey: made.publicKey, storedSignCount: 0 })
    check(made.credentialId === b64url(reg.credId) && made.algorithm === coseKey(k.cose).algorithm && signedIn.signCount === 5, `${name.toUpperCase()}: a passkey is registered (its public key kept) and then signs a fresh challenge to sign in`)
  }

  const k = makers.es256()
  const ch = b64url(randomBytes(32))
  const reg = register(k, ch)
  const base = { challenge: ch, origins: [ORIGIN], rpId: RP }
  const made = verifyRegistration({ ...reg, ...base })
  check(why(() => verifyRegistration({ ...register(k, ch, { challenge: b64url(randomBytes(32)) }), ...base })) === 'not the challenge we set', 'registering: an answer to another challenge is refused')
  check(why(() => verifyRegistration({ ...register(k, ch, { origin: 'https://squadroom.example.evil.test' }), ...base })) === 'made on another site', 'made on a look-alike site (the origin is in what the browser signed): refused')
  check(why(() => verifyRegistration({ ...register(k, ch, { rp: 'evil.test' }), ...base })) === 'made for another site', 'bound to another site’s name: refused')
  check(why(() => verifyRegistration({ ...register(k, ch, { type: 'webauthn.get' }), ...base })) === 'made for something else', 'a sign-in answer offered as a registration: refused')
  check(why(() => verifyRegistration({ ...register(k, ch, { flags: 0x01 }), ...base })) === 'the device did not check who was holding it', 'the device did not verify the person (no Face ID, fingerprint or PIN): refused — a passkey here always needs it')
  check(why(() => verifyRegistration({ ...reg, attestationObject: b64url(cMap([[cText('fmt'), cText('none')]])), ...base })) === 'no authenticator data', 'no authenticator data: refused')

  const sc = b64url(randomBytes(32))
  const sbase = { challenge: sc, origins: [ORIGIN], rpId: RP, publicKey: made.publicKey, storedSignCount: 3 }
  check(verifyAssertion({ ...assert(k, sc, { count: 4 }), ...sbase }).signCount === 4, 'signing in: the right key, our challenge, our site, the person verified, the counter moved on — accepted')
  check(why(() => verifyAssertion({ ...assert(makers.es256(), sc, { count: 4 }), ...sbase })) === 'the signature does not match', 'signed by a DIFFERENT key (somebody else’s passkey for the same credential id): refused')
  const good = assert(k, sc, { count: 4 })
  const tampered = { ...good, authenticatorData: b64url(Buffer.concat([fromB64url(good.authenticatorData).subarray(0, 33), Buffer.from([0, 0, 0, 99])])) }
  check(why(() => verifyAssertion({ ...tampered, ...sbase })) === 'the signature does not match', 'the authenticator’s data changed after signing: refused')
  check(why(() => verifyAssertion({ ...good, challenge: b64url(randomBytes(32)), origins: [ORIGIN], rpId: RP, publicKey: made.publicKey, storedSignCount: 3 })) === 'not the challenge we set', 'a signature made for an earlier challenge (a replay): refused')
  check(why(() => verifyAssertion({ ...assert(k, sc, { count: 4, origin: 'https://evil.test' }), ...sbase })) === 'made on another site', 'signed on a phishing site: refused — this is what a password cannot do')
  check(why(() => verifyAssertion({ ...assert(k, sc, { count: 4, extra: { crossOrigin: true } }), ...sbase })) === 'made inside another site’s frame', 'signed inside another site’s frame: refused')
  check(why(() => verifyAssertion({ ...assert(k, sc, { count: 4, rp: 'evil.test' }), ...sbase })) === 'made for another site', 'a signature bound to another site’s name: refused')
  check(why(() => verifyAssertion({ ...assert(k, sc, { count: 4, type: 'webauthn.create' }), ...sbase })) === 'made for something else', 'a registration answer offered as a sign-in: refused')
  check(why(() => verifyAssertion({ ...assert(k, sc, { count: 4, flags: 0x01 }), ...sbase })) === 'the device did not check who was holding it', 'the person was present but not verified: refused')
  check(why(() => verifyAssertion({ ...assert(k, sc, { count: 3 }), ...sbase })) === 'this passkey’s counter went backwards' && why(() => verifyAssertion({ ...assert(k, sc, { count: 2 }), ...sbase })) === 'this passkey’s counter went backwards', 'a counter that has not moved on, or went backwards (a copied key): refused')
  check(verifyAssertion({ ...assert(k, sc, { count: 0 }), ...sbase, storedSignCount: 0 }).signCount === 0, 'a passkey synced by a password manager counts nothing (always 0): accepted')
  check(why(() => verifyAssertion({ ...good, ...sbase, publicKey: b64url(cMap([[cInt(1), cInt(2)], [cInt(3), cInt(-36)]])) })) === 'a kind of key we do not accept', 'a kind of key we do not accept: refused')
  check(parseAuthData(fromB64url(good.authenticatorData)).userVerified === true && why(() => parseAuthData(Buffer.alloc(10))) === 'authenticator data is too short', 'the authenticator’s flags are read from its own bytes')

  const ro = registrationOptions({ rpId: RP, rpName: 'Squadroom', userId: USER, userName: 'mum@example.com', displayName: 'Mum', challenge: ch, exclude: [made.credentialId] })
  check(ro.authenticatorSelection.userVerification === 'required' && ro.authenticatorSelection.residentKey === 'required' && ro.attestation === 'none' && eq(ro.pubKeyCredParams.map((p) => p.alg), [-7, -8, -257]) && ro.excludeCredentials[0].id === made.credentialId,
    'what a browser is asked to make: kept on the device, unlocked by the person (required), no make-and-model attestation, never a second one for the same device')
  check(userHandleToId(ro.user.id) === USER && userHandleToId(null) === null && userHandleToId('AAAA') === null, 'the passkey carries its account (the user handle), which must agree with the row it signs in')
  const ao = authenticationOptions({ rpId: RP, challenge: sc })
  check(ao.userVerification === 'required' && ao.allowCredentials.length === 0 && ao.rpId === RP, 'signing in asks for any passkey the device holds for this site, verified: nobody types an email first, so it says nothing about who has an account')

  check(eq(relyingParty('https://squadroom.example', 'https://squadroom.example', true), { origin: 'https://squadroom.example', rpId: 'squadroom.example' }) && relyingParty('https://evil.test', 'https://squadroom.example', true) === null && relyingParty('http://localhost:3103', 'https://squadroom.example', true) === null,
    'in production a passkey is made and used on the site’s own address only')
  check(eq(relyingParty('http://localhost:3103', 'https://squadroom.example', false), { origin: 'http://localhost:3103', rpId: 'localhost' }) && relyingParty('http://evil.test', 'https://squadroom.example', false) === null && relyingParty('nonsense', 'https://squadroom.example', false) === null,
    'on a developer’s machine, localhost too — and nowhere else')

  const verify = read('app/api/passkeys/signin/verify/route.ts')
  check(verify.indexOf("update({ used_at:") > 0 && verify.indexOf("update({ used_at:") < verify.indexOf('verifyAssertion(') && /is\('used_at', null\)/.test(verify) && /gt\('expires_at'/.test(verify), 'the server spends the challenge BEFORE checking anything: one try a challenge, five minutes')
  check(/handle && handle !== key\.profile_id/.test(verify) && /mintSession\(admin, email\)/.test(verify), 'and signs in the account the passkey belongs to, the way the emailed code does (a session minted on the server)')
  const sql = read('supabase/migrations/0530_passkeys_and_signing_in_with_google_or_apple.sql')
  check(['passkeys', 'passkey_challenges', 'sign_in_aliases'].every((t) => new RegExp(`create policy ${t}_server_only on public\\.${t}\\s+as restrictive for all to anon, authenticated using \\(false\\)`).test(sql)) && !/private_key|secret/.test(code(sql.replace(/--.*$/gm, ''))),
    'the three tables are closed to every browser, and hold a PUBLIC key: nothing secret, no face, no fingerprint')
}

head('4. Two-step still stands, and “Email me a code instead” is everywhere')
{
  const made = ['app/api/passkeys/signin/verify/route.ts', 'app/api/passkeys/register/verify/route.ts', 'app/auth/landed/route.ts', 'app/api/account/link/route.ts', 'app/api/account/finish/route.ts', 'lib/sign-in/server.ts', 'lib/sign-in/webauthn.ts', 'lib/sign-in/rules.ts', 'components/account/other-ways.tsx']
  const src = made.map((f) => code(read(f))).join('\n')
  check(!/two_step_pass|two_step_passes|trusted_devices|two_step_trust|mfa\.|aal2/.test(src), 'nothing in the passkey or the Google/Apple path mints a two-step pass, trusts a device or raises a session’s level: the wall asks an owner afterwards exactly as before')
  const sql = code(read('supabase/migrations/0530_passkeys_and_signing_in_with_google_or_apple.sql').replace(/--.*$/gm, ''))
  check(!/two_step|academy_role_of|is_platform_admin|member_roles_of/.test(sql), 'and the migration re-creates none of the two-step or role helpers')
  check(/mintSession/.test(read('lib/account/session.ts')) && /type: 'magiclink'/.test(read('lib/account/session.ts')), 'a passkey’s session is the same ordinary session an emailed code makes')
  const signin = read('app/signin/page.tsx')
  check(/data-email-code/.test(signin) && /Email me a code instead/.test(signin) && /data-forgot/.test(signin), 'Sign in: “Email me a code instead” for anybody with an address')
  const codeRoute = read('app/api/account/code/route.ts')
  check(/look\.by_email\?\.user_id \?\? look\.by_account_email\?\.profile_id/.test(codeRoute), 'whichever way the account was made: one that signs in with the address, or a mobile-made one that gave the address to its club')
  const wall = read('components/two-step-wall.tsx')
  const send = read('app/api/two-step/send/route.ts')
  check(/data-two-step-email-instead/.test(wall) && /Email me a code instead/.test(wall) && /send\('email'\)/.test(wall), 'the two-step wall: “Email me a code instead” beside a code that went by text (a flat or overseas phone locks nobody out)')
  check(/via === 'email'/.test(send) && /byEmail && dest\.email && mailConfigured\(\)/.test(send) && /email_instead/.test(send) && /SENDS_AN_HOUR/.test(send), 'the server sends it to the address on the account, inside the same five-an-hour limit')
  check(send.indexOf('byEmail && dest.email') > send.indexOf('if (dest.demo)'), 'and never past the rule that a demo account’s code is only ever shown, not sent')
  const gate = read('components/password-gate.tsx')
  check(/my_sign_in/.test(gate) && /passkeys\?\.length/.test(gate) && /providers\?\.length/.test(gate), 'somebody who signs in with a passkey, Apple or Google is not then asked to make up a password')
  check(existsSync('docs/SIGN_IN.md'), 'Joey’s clicks for Google and Apple are written down (docs/SIGN_IN.md)')
}

console.log(process.exitCode ? '\n\x1b[31mFAILED\x1b[0m' : '\n\x1b[32mSign-in’s rules hold.\x1b[0m')
