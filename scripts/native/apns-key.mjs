// Run: node scripts/native/apns-key.mjs ~/Downloads/AuthKey_ABC123DEFG.p8 --team YOURTEAMID
//      node scripts/native/apns-key.mjs --check
//
// Puts Apple's push key where the app reads it (docs/APPLE_SETUP.md), so
// nothing is pasted by hand: a .p8 is several lines, an env file wants one,
// and a key pasted wrong fails only when the first notification is sent.
//
//   with a file   writes APNS_KEY_ID, APNS_TEAM_ID, APNS_BUNDLE_ID and
//                 APNS_PRIVATE_KEY into .env.local (replacing old ones),
//                 then checks them.
//   --check       asks Apple whether the key in .env.local is good. Free,
//                 and no notification is sent: it addresses a device that
//                 does not exist and reads how Apple refuses it.
//
// The key itself is never printed.
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { basename, join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import http2 from 'node:http2'
import { createPrivateKey, sign } from 'node:crypto'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const args = process.argv.slice(2)
const flag = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null }
const ENV = flag('--env-file') ?? join(ROOT, '.env.local')
const BUNDLE = 'app.squadroom.mobile'
const ok = (m) => console.log(`  \x1b[32m✓\x1b[0m ${m}`)
const bad = (m) => { console.log(`  \x1b[31m✗\x1b[0m ${m}`); process.exitCode = 1 }
const note = (m) => console.log(`  \x1b[2m${m}\x1b[0m`)

const file = args.find((a) => a.endsWith('.p8'))
const NAMES = ['APNS_KEY_ID', 'APNS_TEAM_ID', 'APNS_BUNDLE_ID', 'APNS_PRIVATE_KEY']

function readEnv() {
  const out = new Map()
  if (!existsSync(ENV)) return out
  for (const line of readFileSync(ENV, 'utf8').split('\n')) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/)
    if (m) out.set(m[1], m[2].trim().replace(/^"(.*)"$/, '$1'))
  }
  return out
}

if (file) {
  if (!existsSync(file)) { bad(`no file at ${file}`); process.exit(1) }
  const pem = readFileSync(file, 'utf8').trim()
  if (!pem.startsWith('-----BEGIN PRIVATE KEY-----')) { bad('that is not an Apple .p8 key (it should begin "-----BEGIN PRIVATE KEY-----")'); process.exit(1) }
  try { createPrivateKey(pem) } catch { bad('the file begins like a key but cannot be read as one; download it again'); process.exit(1) }
  const keyId = flag('--key-id') ?? basename(file).match(/^AuthKey_([A-Z0-9]{10})\.p8$/)?.[1]
  const team = flag('--team')
  if (!keyId) { bad('could not read the Key ID from the file name (AuthKey_XXXXXXXXXX.p8). Add --key-id XXXXXXXXXX'); process.exit(1) }
  if (!team || !/^[A-Z0-9]{10}$/.test(team)) { bad('add --team followed by your 10-character Team ID (developer.apple.com → Membership details)'); process.exit(1) }
  const set = new Map([
    ['APNS_KEY_ID', keyId],
    ['APNS_TEAM_ID', team],
    ['APNS_BUNDLE_ID', BUNDLE],
    // The whole file in base64, on one line: no newlines for an env file to
    // lose and no leading dashes for a command line to take for a flag.
    // lib/push/apns.ts reads it back (and still reads a PEM with \n).
    ['APNS_PRIVATE_KEY', Buffer.from(pem + '\n').toString('base64')],
  ])
  const kept = existsSync(ENV) ? readFileSync(ENV, 'utf8').split('\n').filter((l) => !NAMES.some((n) => l.startsWith(`${n}=`))) : []
  while (kept.length && kept[kept.length - 1] === '') kept.pop()
  writeFileSync(ENV, [...kept, '', '# Apple push (scripts/native/apns-key.mjs)', ...[...set].map(([k, v]) => `${k}=${v}`), ''].join('\n'))
  ok(`key ${keyId} for team ${team} written to ${basename(ENV)} (four APNS_ lines)`)
  note('keep the .p8 somewhere safe: Apple lets you download it once')
}

if (file || args.includes('--check')) {
  const env = readEnv()
  const missing = NAMES.filter((n) => !env.get(n))
  if (missing.length) { bad(`${basename(ENV)} is missing ${missing.join(', ')}`); process.exit(1) }
  const b64 = (s) => Buffer.from(s).toString('base64url')
  let token
  try {
    const head = b64(JSON.stringify({ alg: 'ES256', kid: env.get('APNS_KEY_ID') }))
    const claims = b64(JSON.stringify({ iss: env.get('APNS_TEAM_ID'), iat: Math.floor(Date.now() / 1000) }))
    const raw = env.get('APNS_PRIVATE_KEY')
    const key = createPrivateKey(raw.startsWith('-----') ? raw.replace(/\\n/g, '\n') : Buffer.from(raw, 'base64').toString('utf8'))
    token = `${head}.${claims}.${sign('sha256', Buffer.from(`${head}.${claims}`), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url')}`
  } catch {
    bad('APNS_PRIVATE_KEY cannot be read as a key. Run this script with the .p8 file again')
    process.exit(1)
  }
  // A device that does not exist. A good key is refused for the device
  // (400 BadDeviceToken); a bad key or team is refused for itself (403).
  const result = await new Promise((resolve) => {
    const client = http2.connect('https://api.push.apple.com')
    client.on('error', (e) => resolve({ status: 0, reason: e.message }))
    const req = client.request({
      ':method': 'POST', ':path': `/3/device/${'0'.repeat(64)}`,
      authorization: `bearer ${token}`, 'apns-topic': env.get('APNS_BUNDLE_ID'), 'apns-push-type': 'alert',
    })
    let status = 0, body = ''
    req.on('response', (h) => { status = Number(h[':status']) })
    req.setEncoding('utf8')
    req.on('data', (c) => { body += c })
    req.on('end', () => { client.close(); let reason = body; try { reason = JSON.parse(body).reason } catch {} resolve({ status, reason }) })
    req.on('error', (e) => resolve({ status: 0, reason: e.message }))
    req.setTimeout(15000, () => { req.close(); resolve({ status: 0, reason: 'no answer in 15 seconds' }) })
    req.end(JSON.stringify({ aps: { alert: 'check' } }))
  })
  if (result.status === 400 && result.reason === 'BadDeviceToken') {
    ok('Apple accepts the key, the Key ID and the Team ID (it refused only the made-up device, as it should)')
    note('next: node --env-file=.env.local scripts/deploy.mjs --sync-env, then npm run deploy:prod (docs/APPLE_SETUP.md, step 5)')
  } else if (result.status === 403) {
    bad(`Apple refused the key: ${result.reason}. ${result.reason === 'InvalidProviderToken' ? 'The Key ID or the Team ID does not match this .p8, or the key was revoked.' : ''}`)
  } else if (result.status === 400 && result.reason === 'DeviceTokenNotForTopic') {
    ok('Apple accepts the key')
  } else if (result.status === 400 && result.reason === 'TopicDisallowed') {
    bad(`Apple accepts the key but not for ${env.get('APNS_BUNDLE_ID')}: register that App ID with Push Notifications (docs/APPLE_SETUP.md, step 1)`)
  } else {
    bad(`could not tell: ${result.status || 'no connection'} ${result.reason ?? ''}`)
  }
}

if (!file && !args.includes('--check')) {
  console.log('  Give the .p8 file and your Team ID:\n    node scripts/native/apns-key.mjs ~/Downloads/AuthKey_XXXXXXXXXX.p8 --team YOURTEAMID\n  or check what is already in .env.local:\n    node scripts/native/apns-key.mjs --check')
}
