// Run: NODE_NO_WARNINGS=1 node scripts/test-analysis-pro-rules.mjs
//
// Analysis Pro's rules (Joey, 20 Dec 2026 and the master brief of 22 Dec,
// AGENT 3 b; lib/analysis-pro/rules.ts, apple-verify.ts). No database, no
// server, no network, no shop: every Stripe, Apple and Google object here is
// made up, and Apple's signature check is proven against a certificate chain
// this suite mints itself with openssl (the same shapes and Apple's marker
// OIDs) — there is no Apple Developer account to get a real one from.
//
//   1. the paywall is one calm line; test mode only; cards only
//   2. what goes to Stripe Checkout for one child
//   3. what Stripe says becomes the child's entitlement
//   4. NO DOUBLE PAYING: the pro-rata refund, to the cent
//   5. Apple: the chain is verified offline to a trusted root, and only then
//   6. Apple: a verified transaction and a notification become the entitlement
//   7. Google: Play's answer and a Real-time Developer Notification
//   8. one entitlement, one helper, three shops (the database's text)
//   9. the sideline log: the board's own clock and minutes for one child
import { execFileSync } from 'node:child_process'
import { createHash, createPrivateKey, generateKeyPairSync, sign as signWith, verify as verifyWith } from 'node:crypto'
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  ANALYSIS_PRO_NOT_ON_SALE, APPLE_ROOT_CA_G3_DER_B64, APPLE_ROOT_CA_G3_SHA256, priceFrom, dollars, planLabel, paywallLine, analysisCheckoutParams,
  stripeEntitlement, paidAnalysisSession, proRataRefund, appleProduct, appleProductId, googleProduct, jwsParts, appleEntitlement, googleEntitlement,
  rtdnToken, howToCancel, asBoardEvents, sidelineSummary, CHILD,
} from '../lib/analysis-pro/rules.ts'
import { verifyAppleJws } from '../lib/analysis-pro/apple-verify.ts'
import { derive } from '../lib/match-board/derive.ts'

const ok = (m) => console.log(`  \x1b[32m✓\x1b[0m ${m}`)
const bad = (m) => {
  console.log(`  \x1b[31m✗\x1b[0m ${m}`)
  process.exitCode = 1
}
const check = (pass, yes, no) => (pass ? ok(yes) : bad(no ?? yes))
const head = (m) => console.log(`\n${m}`)
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const code = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

const INTENT = '11111111-2222-4333-8444-555555555555'
const WHO = '00000000-0000-0000-0000-0000000000b1'
const T0 = 1_800_000_000
const DAY = 86400

head('1. The paywall is one calm line; test mode and cards only')
{
  check(paywallLine('Leo') === 'Minutes, goals, the match timeline and your own game log are part of Analysis Pro for Leo.' && paywallLine(null).endsWith('are part of Analysis Pro.'), `one sentence: "${paywallLine('Leo')}"`)
  const line = readFileSync('components/analysis-pro-line.tsx', 'utf8')
  check(/data-analysis-pro-upgrade/.test(line) && />\s*Upgrade\s*</.test(line) && !/Sheet|dialog|modal|window\.(alert|confirm)|position:\s*fixed|fixed inset/i.test(code(line)), 'the component is a line and one “Upgrade” link: no sheet, dialog, alert or overlay')
  const screens = ['app/analysis/analysis-hub.tsx', 'app/analysis/[kind]/[id]/child-analysis.tsx', 'app/analysis/log/[gameId]/sideline-logger.tsx'].map((f) => code(readFileSync(f, 'utf8'))).join('\n')
  check(!/Sheet\b|<dialog|window\.(alert|confirm)\(|role="dialog"/.test(screens), 'no Analysis Pro screen opens a pop-up of any kind')
  check(!/\$\s?[0-9]/.test(screens.replace(/\$\{/g, '')), 'no price is written into a screen: every figure is the setting’s')
  const p = priceFrom({ month_cents: 600, season_cents: 4800, placeholder: true })
  check(p.monthCents === 600 && p.seasonCents === 4800 && p.placeholder && priceFrom(null).monthCents === null && priceFrom({ month_cents: 50 }).monthCents === null, 'the price is the setting’s (a placeholder until Joey sets it); a missing price sells nothing')
  check(dollars(600) === '$6' && dollars(4899) === '$48.99' && planLabel('month', 600) === '$6 a month' && planLabel('season', 4800) === '$48 a season', 'prices print plainly: “$6 a month”, “$48 a season”')
  const routes = ['checkout', 'confirm', 'cancel', 'restore', 'apple/verify', 'apple/notifications', 'google/verify', 'google/rtdn'].map((r) => [r, readFileSync(`app/api/analysis-pro/${r}/route.ts`, 'utf8')])
  const all = code(routes.map(([, s]) => s).join('\n') + readFileSync('lib/analysis-pro/server.ts', 'utf8') + readFileSync('lib/analysis-pro/jobs.ts', 'utf8'))
  check(!/stripeAccount|application_fee/.test(all) && !/from '@\/lib\/stripe|payment_requests|from\('payments'\)|academy_billing/.test(all), 'a parent’s purchase names no connected account and shares nothing with a club’s fees: it cannot become a line on a club’s invoice')
  check(!/new Stripe\(/.test(all) && /billingStripe\(\)/.test(readFileSync('lib/analysis-pro/server.ts', 'utf8')) && ANALYSIS_PRO_NOT_ON_SALE === 'Analysis Pro is not on sale yet.', 'Stripe comes only through the guarded client (a TEST key or “not on sale yet”)')
  const src = Object.fromEntries(routes)
  check(/appleConfig\(\)/.test(src['apple/verify']) && /appleConfig\(\)/.test(src['apple/notifications']) && /Apple purchases are not set up yet/.test(src['apple/verify'] + src['apple/notifications']), 'Apple’s two routes refuse politely until APPLE_IAP_BUNDLE_ID is set')
  check(/googleConfig\(\)/.test(src['google/verify']) && /googleConfig\(\)/.test(src['google/rtdn']) && /Google Play purchases are not set up yet/.test(src['google/verify'] + src['google/rtdn']), 'Google’s two routes refuse politely until GOOGLE_PLAY_* are set')
  check(/intent\.buyer_id !== auth\.user\.id/.test(src['apple/verify']) && /intent\.buyer_id !== auth\.user\.id/.test(src['google/verify']), 'a shop’s receipt is only attached to a child by the account that began that purchase')
  const child = readFileSync('app/analysis/[kind]/[id]/child-analysis.tsx', 'utf8')
  check(/shop === 'web'/.test(child) && child.indexOf("shop === 'web'") < child.indexOf('/api/analysis-pro/checkout') && /purchases\.buy\(/.test(child), 'in the iPhone and Android apps Upgrade is the shop’s own purchase; the website’s checkout is offered on the web only')
}

head('2. What goes to Stripe Checkout for one child')
{
  const p = analysisCheckoutParams({ intent: INTENT, plan: 'month', cents: 600, profileId: WHO, site: 'https://x.test', email: 'p@x.test' })
  check(p.mode === 'subscription' && p.line_items.length === 1 && p.line_items[0].quantity === 1 && p.line_items[0].price_data.unit_amount === 600 && p.line_items[0].price_data.recurring.interval === 'month' && p.line_items[0].price_data.currency === 'aud', 'a subscription: one child, the price, monthly, in Australian dollars')
  check(eq(p.payment_method_types, ['card']), 'cards only')
  check(analysisCheckoutParams({ intent: INTENT, plan: 'season', cents: 4800, profileId: WHO, site: 'x' }).line_items[0].price_data.recurring.interval === 'year', 'a season is twelve months')
  check(p.metadata.kind === 'analysis_pro' && p.metadata.intent === INTENT && p.subscription_data.metadata.intent === INTENT && p.client_reference_id === INTENT, 'the session and its subscription carry the purchase intent (which child, by whom)')
  check(!/Leo|player|child_id|team/i.test(JSON.stringify(p).replace('For one child', '')), 'no child’s name or id is sent to Stripe')
  check(p.success_url.includes('/analysis?session_id={CHECKOUT_SESSION_ID}') && p.cancel_url.endsWith('/analysis?cancelled=1'), 'it comes back to the family’s Analysis Pro screen')
}

head('3. What Stripe says becomes the child’s entitlement')
const sub = (over = {}) => ({
  id: 'sub_ap_1', status: 'active', livemode: false, customer: 'cus_1', cancel_at_period_end: false,
  metadata: { kind: 'analysis_pro', intent: INTENT, profile_id: WHO, plan: 'month' },
  items: { data: [{ current_period_start: T0, current_period_end: T0 + 30 * DAY, price: { unit_amount: 600, currency: 'aud', recurring: { interval: 'month' } } }] }, ...over,
})
{
  const r = stripeEntitlement(sub())
  check(r.source === 'stripe' && r.status === 'active' && r.plan === 'month' && r.intent === INTENT && r.subscription === 'sub_ap_1' && r.price_cents === 600 && r.period_end === new Date((T0 + 30 * DAY) * 1000).toISOString(), 'an active subscription: the intent, monthly, the price, paid to the period’s end')
  check(stripeEntitlement(sub({ status: 'past_due' })).status === 'past_due' && stripeEntitlement(sub({ status: 'canceled' })).status === 'cancelled' && stripeEntitlement(sub({ status: 'incomplete' })) === null, 'a failed card is past due; cancelled is cancelled; a checkout never paid is nothing')
  check(stripeEntitlement(sub({ cancel_at_period_end: true })).cancel_at_period_end === true, '“cancel at the end of the period” is kept')
  check(stripeEntitlement(sub({ livemode: true })) === null && stripeEntitlement(sub({ metadata: { kind: 'coach_pro', team_id: INTENT } })) === null && stripeEntitlement(sub({ metadata: { kind: 'club_billing', academy_id: INTENT } })) === null && stripeEntitlement(sub({ metadata: { kind: 'analysis_pro' } })) === null,
    'a live-mode subscription, a team’s Coach Pro, a club’s bill and one with no intent are not a child’s Analysis Pro')
  const done = { id: 'cs_test_1', mode: 'subscription', status: 'complete', payment_status: 'paid', livemode: false, subscription: 'sub_ap_1', metadata: { kind: 'analysis_pro' } }
  check(paidAnalysisSession(done) === 'sub_ap_1' && paidAnalysisSession({ ...done, payment_status: 'unpaid' }) === null && paidAnalysisSession({ ...done, livemode: true }) === null && paidAnalysisSession({ ...done, metadata: { kind: 'coach_pro' } }) === null,
    'back from Checkout: only a completed AND paid Analysis Pro session gives a subscription')
}

head('4. No double paying: the pro-rata refund')
{
  const month = { paidCents: 600, periodStart: T0, periodEnd: T0 + 30 * DAY }
  check(proRataRefund({ ...month, at: T0 }) === 600, 'the team gets Coach Pro the moment the parent paid: all of it back')
  check(proRataRefund({ ...month, at: T0 + 15 * DAY }) === 300, 'half-way through the month: half back ($3.00 of $6.00)')
  check(proRataRefund({ ...month, at: T0 + 10 * DAY }) === 400 && proRataRefund({ ...month, at: T0 + 29 * DAY }) === 20, 'ten days in: twenty days’ worth back ($4.00); a day left: 20c')
  check(proRataRefund({ ...month, at: T0 + 30 * DAY }) === 0 && proRataRefund({ ...month, at: T0 + 40 * DAY }) === 0, 'at or after the period’s end: nothing (it was all used)')
  check(proRataRefund({ ...month, at: T0 - DAY }) === 600, 'never more than was paid, even with a clock that disagrees')
  check(proRataRefund({ paidCents: 4800, periodStart: T0, periodEnd: T0 + 365 * DAY, at: T0 + 100 * DAY }) === Math.floor((4800 * 265) / 365) && Math.floor((4800 * 265) / 365) === 3484, 'a season, 100 days in: 265 of 365 days back, rounded DOWN to the cent ($34.84)')
  check(proRataRefund({ paidCents: 599, periodStart: T0, periodEnd: T0 + 30 * DAY, at: T0 + 7 * DAY + 3600 }) === Math.floor((599 * (23 * DAY - 3600)) / (30 * DAY)), 'to the second, in integer cents (no float)')
  check(proRataRefund({ ...month, at: T0 + 15 * DAY, alreadyRefundedCents: 500 }) === 100 && proRataRefund({ ...month, at: T0 + 15 * DAY, alreadyRefundedCents: 600 }) === 0, 'what was already refunded is never refunded again')
  check(proRataRefund({ paidCents: 0, periodStart: T0, periodEnd: T0 + DAY, at: T0 }) === 0 && proRataRefund({ paidCents: 600, periodStart: T0, periodEnd: T0, at: T0 }) === 0, 'nothing paid, or a period of no length: nothing')
  const job = readFileSync('lib/analysis-pro/jobs.ts', 'utf8')
  const iRefund = job.indexOf('stripe.refunds.create'), iCancel = job.indexOf("stripe.subscriptions.cancel(subId"), iEnd = job.indexOf("'analysis_pro_ended'")
  check(iRefund > 0 && iRefund < iCancel && iCancel < iEnd && /idempotencyKey/.test(job) && /prorate: false/.test(job), 'the server’s order: refund (once, by an idempotency key), cancel at Stripe with no final invoice, then end it and tell the parent')
  check(howToCancel('apple').includes('Subscriptions') && howToCancel('google').includes('Payments & subscriptions') && howToCancel('stripe') === null && howToCancel('comp') === null, 'an Apple or Google buyer is told exactly where to tap to cancel; a web buyer needs no telling')
}

head('5. Apple: the certificate chain is checked offline, to a trusted root')
const dir = mkdtempSync(join(tmpdir(), 'squadroom-apple-'))
try {
  const ssl = (...args) => execFileSync('openssl', args, { cwd: dir, stdio: ['ignore', 'pipe', 'pipe'] })
  const key = (name) => ssl('ecparam', '-name', 'prime256v1', '-genkey', '-noout', '-out', `${name}.key`)
  const der = (name) => { ssl('x509', '-in', `${name}.pem`, '-outform', 'der', '-out', `${name}.der`); return readFileSync(join(dir, `${name}.der`)) }
  writeFileSync(join(dir, 'ext.cnf'), [
    '[root]', 'basicConstraints=critical,CA:TRUE', 'keyUsage=critical,keyCertSign,cRLSign', 'subjectKeyIdentifier=hash',
    '[mid]', 'basicConstraints=critical,CA:TRUE,pathlen:0', 'keyUsage=critical,keyCertSign,cRLSign', '1.2.840.113635.100.6.2.1=DER:0500',
    '[midplain]', 'basicConstraints=critical,CA:TRUE,pathlen:0', 'keyUsage=critical,keyCertSign,cRLSign',
    '[leaf]', 'basicConstraints=critical,CA:FALSE', 'keyUsage=critical,digitalSignature', '1.2.840.113635.100.6.11.1=DER:0500',
    '[leafplain]', 'basicConstraints=critical,CA:FALSE', 'keyUsage=critical,digitalSignature', ''].join('\n'))
  const issue = (name, cn, issuer, ext, days = '30') => {
    key(name)
    ssl('req', '-new', '-key', `${name}.key`, '-subj', `/CN=${cn}/O=Squadroom test`, '-out', `${name}.csr`)
    if (issuer) ssl('x509', '-req', '-in', `${name}.csr`, '-CA', `${issuer}.pem`, '-CAkey', `${issuer}.key`, '-CAcreateserial', '-days', days, '-sha256', '-extfile', 'ext.cnf', '-extensions', ext, '-out', `${name}.pem`)
    else ssl('x509', '-req', '-in', `${name}.csr`, '-signkey', `${name}.key`, '-days', days, '-sha256', '-extfile', 'ext.cnf', '-extensions', ext, '-out', `${name}.pem`)
    return der(name)
  }
  const root = issue('root', 'Test Root CA', null, 'root')
  const mid = issue('mid', 'Test WWDR', 'root', 'mid')
  const leaf = issue('leaf', 'Test App Store', 'mid', 'leaf')
  const leafPlain = issue('leafplain', 'Test Other Leaf', 'mid', 'leafplain')
  const midPlain = issue('midplain', 'Test Other Intermediate', 'root', 'midplain')
  const leafUnderPlain = issue('leaf2', 'Test App Store 2', 'midplain', 'leaf')
  const rogueRoot = issue('rogue', 'Rogue Root', null, 'root')
  const rogueMid = issue('roguemid', 'Rogue WWDR', 'rogue', 'mid')
  const rogueLeaf = issue('rogueleaf', 'Rogue App Store', 'roguemid', 'leaf')

  const b64u = (v) => Buffer.from(v).toString('base64url')
  const jws = (payload, { keyName = 'leaf', chain = [leaf, mid, root], alg = 'ES256' } = {}) => {
    const h = b64u(JSON.stringify({ alg, x5c: chain.map((c) => c.toString('base64')) }))
    const p = b64u(JSON.stringify(payload))
    const sig = signWith('sha256', Buffer.from(`${h}.${p}`), { key: createPrivateKey(readFileSync(join(dir, `${keyName}.key`))), dsaEncoding: 'ieee-p1363' })
    return `${h}.${p}.${b64u(sig)}`
  }
  const why = (fn) => { try { fn(); return null } catch (e) { return e.message } }
  const NOW = Date.now()
  const tx = { bundleId: 'au.squadroom.app', environment: 'Production', productId: 'analysis_pro.child1.monthly', type: 'Auto-Renewable Subscription', originalTransactionId: '2000000123', transactionId: '2000000123',
    appAccountToken: INTENT, purchaseDate: NOW - DAY * 1000, expiresDate: NOW + 29 * DAY * 1000, price: 5990, currency: 'AUD', inAppOwnershipType: 'PURCHASED' }
  const good = jws(tx)

  const appleRoot = Buffer.from(APPLE_ROOT_CA_G3_DER_B64, 'base64')
  check(createHash('sha256').update(appleRoot).digest('hex').toUpperCase() === APPLE_ROOT_CA_G3_SHA256 && APPLE_ROOT_CA_G3_SHA256 === '63343ABFB89A6A03EBB57E9B3F5FA7BE7C4F5C756F3017B3A8C488C3653E9179',
    'the root in the repo IS Apple Root CA - G3: its SHA-256 is the one Apple publishes (63:34:3A:BF…3E:91:79)')
  check(eq(verifyAppleJws(good, [root]), tx), 'a message signed by a leaf, under an intermediate, under a TRUSTED root: verified, and its payload returned')
  check(why(() => verifyAppleJws(good, [appleRoot])) === 'the chain does not lead to Apple’s root', 'the same message checked against Apple’s real root: refused — a self-made chain is not Apple’s')
  check(why(() => verifyAppleJws(jws(tx, { keyName: 'rogueleaf', chain: [rogueLeaf, rogueMid, rogueRoot] }), [root])) === 'the chain does not lead to Apple’s root', 'a forger who brings their OWN root in the message is refused: the message’s root is never trusted')
  const [h, p, s] = good.split('.')
  const forged = `${h}.${b64u(JSON.stringify({ ...tx, expiresDate: NOW + 3650 * DAY * 1000 }))}.${s}`
  check(why(() => verifyAppleJws(forged, [root])) === 'the signature does not match', 'a payload changed after signing (ten years of Analysis Pro): refused')
  check(why(() => verifyAppleJws(jws(tx, { keyName: 'leafplain' }), [root])) === 'the signature does not match', 'signed with a key that is not the leaf’s: refused')
  check(why(() => verifyAppleJws(jws(tx, { keyName: 'leafplain', chain: [leafPlain, mid, root] }), [root])) === 'the signing certificate is not for App Store receipts', 'a real chain whose leaf was issued for something else (no receipt-signing marker): refused')
  check(why(() => verifyAppleJws(jws(tx, { keyName: 'leaf2', chain: [leafUnderPlain, midPlain, root] }), [root])) === 'the intermediate is not Apple’s developer relations certificate', 'an intermediate without Apple’s developer-relations marker: refused')
  check(why(() => verifyAppleJws(jws(tx, { chain: [leaf, midPlain, root] }), [root])) === 'the signing certificate was not issued by the intermediate', 'a leaf paired with an intermediate that did not issue it: refused')
  check(why(() => verifyAppleJws(good, [root], NOW + 40 * DAY * 1000)) === 'a certificate in the chain is outside its dates' && why(() => verifyAppleJws(good, [root], NOW - 2 * DAY * 1000)) === 'a certificate in the chain is outside its dates', 'a chain that has expired, or is not yet valid: refused')
  check(why(() => verifyAppleJws(jws(tx, { alg: 'HS256' }), [root])) === 'not signed the way Apple signs' && why(() => verifyAppleJws(jws(tx, { alg: 'none' }), [root])) === 'not signed the way Apple signs', 'any algorithm but ES256 (“none”, a shared-secret one): refused')
  check(why(() => verifyAppleJws(jws(tx, { chain: [leaf] }), [root])) === 'no certificate chain' && why(() => verifyAppleJws(`${b64u('{"alg":"ES256"}')}.${p}.${s}`, [root])) === 'no certificate chain', 'no chain, or a leaf alone: refused')
  check(why(() => verifyAppleJws('not.a.jws!', [root])) === 'not a signed message' && why(() => verifyAppleJws('', [root])) === 'not a signed message' && why(() => verifyAppleJws(`${h}.${p}`, [root])) === 'not a signed message', 'something that is not a JWS at all: refused')
  check(why(() => verifyAppleJws(good, [])) === 'the chain does not lead to Apple’s root', 'with no trusted root, nothing verifies')
  const verifySrc = readFileSync('lib/analysis-pro/apple-verify.ts', 'utf8')
  check(!/fetch\(|https?:\/\//.test(code(verifySrc)) && !/x5c\[2\]/.test(verifySrc), 'the check calls nobody (offline) and never reads the third certificate the message carries')

  head('6. Apple: a verified transaction, and a notification, become the entitlement')
  const cfg = { bundleId: 'au.squadroom.app', allowSandbox: false }
  const a = appleEntitlement(verifyAppleJws(good, [root]), null, cfg, NOW)
  check(a.record && a.record.source === 'apple' && a.record.status === 'active' && a.record.plan === 'month' && a.record.intent === INTENT && a.record.original_id === '2000000123' && a.record.product_id === 'analysis_pro.child1.monthly' && a.record.price_cents === 599 && a.record.currency === 'aud',
    'a current transaction: active, monthly, the intent (which child), followed by Apple’s original transaction id; the price in cents ($5.99)')
  check(appleEntitlement({ ...tx, bundleId: 'com.other.app' }, null, cfg, NOW).refused === 'another app’s purchase', 'another app’s transaction (a valid Apple signature, the wrong bundle): refused')
  check(appleEntitlement({ ...tx, environment: 'Sandbox' }, null, cfg, NOW).refused === 'a sandbox purchase' && appleEntitlement({ ...tx, environment: 'Sandbox' }, null, { ...cfg, allowSandbox: true }, NOW).record?.status === 'active', 'a sandbox purchase is refused in production and accepted only where the deployment says so')
  check(appleEntitlement({ ...tx, productId: 'coins.100' }, null, cfg, NOW).refused === 'not an Analysis Pro subscription' && appleEntitlement({ ...tx, type: 'Consumable' }, null, cfg, NOW).refused === 'not an Analysis Pro subscription', 'a product that is not ours, or not a subscription: refused')
  check(/Family Sharing/.test(appleEntitlement({ ...tx, inAppOwnershipType: 'FAMILY_SHARED' }, null, cfg, NOW).refused), 'a Family Sharing copy is refused: Analysis Pro is per child, not per Apple family')
  check(appleEntitlement({ ...tx, expiresDate: NOW - 1000 }, null, cfg, NOW).record.status === 'expired' && appleEntitlement({ ...tx, expiresDate: NOW - 1000 }, { isInBillingRetryPeriod: true }, cfg, NOW).record.status === 'past_due', 'run out: expired; run out while Apple retries the card: past due')
  const grace = appleEntitlement({ ...tx, expiresDate: NOW - 1000 }, { isInBillingRetryPeriod: true, gracePeriodExpiresDate: NOW + 3 * DAY * 1000 }, cfg, NOW).record
  check(grace.status === 'active' && grace.period_end === new Date(NOW + 3 * DAY * 1000).toISOString(), 'Apple’s own grace period keeps it active until the day Apple says')
  check(appleEntitlement({ ...tx, revocationDate: NOW - 1000 }, null, cfg, NOW).record.status === 'cancelled' && appleEntitlement({ ...tx, revocationDate: NOW - 1000 }, null, cfg, NOW).record.ended_reason === 'refunded_by_apple', 'refunded or revoked by Apple: cancelled at once')
  check(appleEntitlement(tx, { autoRenewStatus: 0 }, cfg, NOW).record.cancel_at_period_end === true && appleEntitlement(tx, { autoRenewStatus: 1 }, cfg, NOW).record.cancel_at_period_end === false, 'auto-renew turned off in Settings: “ending”, still on until the day paid for')
  check(appleEntitlement({ ...tx, appAccountToken: undefined }, null, cfg, NOW).record.intent === null, 'a transaction with no intent names no child (a renewal is matched by its original transaction id instead)')
  // A notification: a signed envelope around a signed transaction and a signed renewal.
  const note = jws({ notificationType: 'DID_CHANGE_RENEWAL_STATUS', subtype: 'AUTO_RENEW_DISABLED', data: { bundleId: 'au.squadroom.app', environment: 'Production', signedTransactionInfo: good, signedRenewalInfo: jws({ autoRenewStatus: 0 }) } })
  const outer = verifyAppleJws(note, [root])
  const inner = appleEntitlement(verifyAppleJws(outer.data.signedTransactionInfo, [root]), verifyAppleJws(outer.data.signedRenewalInfo, [root]), cfg, NOW)
  check(outer.notificationType === 'DID_CHANGE_RENEWAL_STATUS' && inner.record.status === 'active' && inner.record.cancel_at_period_end === true && inner.record.original_id === '2000000123', 'App Store Server Notification V2: the envelope, the transaction and the renewal info are each verified; “auto-renew disabled” arrives as the same record, ending')
  const apple = readFileSync('lib/analysis-pro/apple.ts', 'utf8')
  check((apple.match(/verifyAppleJws</g) ?? []).length === 3 && /readAppleTransaction\(outer\.data\.signedTransactionInfo/.test(apple), 'the server’s reader verifies all three signatures before reading a field')
  check(eq(appleProduct('analysis_pro.child3.season'), { slot: 3, plan: 'season' }) && appleProduct('analysis_pro.child5.monthly') === null && appleProductId(2, 'month') === 'analysis_pro.child2.monthly' && jwsParts(good)?.payload.productId === tx.productId,
    'the products are “child slots” 1 to 4, monthly or season: one Apple ID can hold one subscription a product, so a second child needs a second product')
} finally {
  rmSync(dir, { recursive: true, force: true })
}

head('7. Google Play: its answer about a purchase token, and a Real-time Developer Notification')
{
  const NOW = Date.now()
  const g = (over = {}) => ({ subscriptionState: 'SUBSCRIPTION_STATE_ACTIVE', startTime: new Date(NOW - DAY * 1000).toISOString(), acknowledgementState: 'ACKNOWLEDGEMENT_STATE_PENDING',
    externalAccountIdentifiers: { obfuscatedExternalAccountId: INTENT },
    lineItems: [{ productId: 'analysis_pro_child1', expiryTime: new Date(NOW + 29 * DAY * 1000).toISOString(), autoRenewingPlan: { autoRenewEnabled: true }, offerDetails: { basePlanId: 'monthly' } }], ...over })
  const cfg = { allowTest: false }
  const r = googleEntitlement(g(), 'hash1', cfg, NOW)
  check(r.record.source === 'google' && r.record.status === 'active' && r.record.plan === 'month' && r.record.intent === INTENT && r.record.original_id === 'hash1' && r.record.product_id === 'analysis_pro_child1' && r.acknowledge === true, 'an active purchase: monthly, the intent (which child), followed by the token’s hash — and it is to be acknowledged (Google refunds one that is not within three days)')
  check(googleEntitlement(g({ acknowledgementState: 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED' }), 'h', cfg, NOW).acknowledge === false, 'one already acknowledged is not acknowledged twice')
  check(googleEntitlement(g({ subscriptionState: 'SUBSCRIPTION_STATE_IN_GRACE_PERIOD' }), 'h', cfg, NOW).record.status === 'active' && googleEntitlement(g({ subscriptionState: 'SUBSCRIPTION_STATE_ON_HOLD' }), 'h', cfg, NOW).record.status === 'past_due', 'Google’s grace period is active; on hold (the card failed) is past due')
  const c = googleEntitlement(g({ subscriptionState: 'SUBSCRIPTION_STATE_CANCELED' }), 'h', cfg, NOW).record
  check(c.status === 'active' && c.cancel_at_period_end === true && googleEntitlement(g({ subscriptionState: 'SUBSCRIPTION_STATE_EXPIRED' }), 'h', cfg, NOW).record.status === 'expired', 'cancelled in Play but still paid for: on, ending; expired: off')
  check(googleEntitlement(g({ subscriptionState: 'SUBSCRIPTION_STATE_PENDING' }), 'h', cfg, NOW).refused === 'not paid for yet', 'a purchase still pending payment is nothing yet')
  check(googleEntitlement(g({ lineItems: [{ productId: 'gems', offerDetails: { basePlanId: 'monthly' } }] }), 'h', cfg, NOW).refused === 'not an Analysis Pro subscription' && googleEntitlement(g({ testPurchase: {} }), 'h', cfg, NOW).refused === 'a test purchase' && googleEntitlement(g({ testPurchase: {} }), 'h', { allowTest: true }, NOW).record,
    'another product, and a licence tester’s purchase in production, are refused')
  check(eq(googleProduct('analysis_pro_child2', 'season'), { slot: 2, plan: 'season' }) && googleProduct('analysis_pro_child2', 'weekly') === null, 'Google: a product a child slot, a base plan a period (monthly, season)')
  const push = (j) => ({ message: { data: Buffer.from(JSON.stringify(j)).toString('base64'), messageId: '1' }, subscription: 'x' })
  check(eq(rtdnToken(push({ packageName: 'au.squadroom.app', subscriptionNotification: { purchaseToken: 'tok_123', subscriptionId: 'analysis_pro_child1', notificationType: 2 } }), 'au.squadroom.app'), { token: 'tok_123', productId: 'analysis_pro_child1' }), 'a notification says only WHICH purchase token changed')
  check(rtdnToken(push({ packageName: 'com.other', subscriptionNotification: { purchaseToken: 't' } }), 'au.squadroom.app') === null && rtdnToken(push({ packageName: 'au.squadroom.app', testNotification: {} }), 'au.squadroom.app') === null && rtdnToken({}, 'x') === null && rtdnToken(null, 'x') === null,
    'another app’s, a test ping and a malformed push are ignored')
  const rt = readFileSync('app/api/analysis-pro/google/rtdn/route.ts', 'utf8')
  check(/timingSafeEqual/.test(rt) && rt.indexOf('timingSafeEqual') < rt.indexOf('readGooglePurchase(') && /readGooglePurchase\(about\.token\)/.test(rt), 'the push must carry our secret, and what the token IS is then asked of Google — never taken from the push')
  const gsrc = readFileSync('lib/analysis-pro/google.ts', 'utf8')
  check(/tokenHash\(token\)/.test(gsrc) && !/purchase_token|store_token/.test(readFileSync('supabase/migrations/0523_analysis_pro_for_one_child.sql', 'utf8')), 'a purchase token (a bearer secret) is never stored: only its SHA-256')
  // The service account's assertion is a real RS256 JWT (checked with a throwaway key; nothing is sent to Google).
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  // (lib/analysis-pro/google.ts imports the app's modules, so its few lines are mirrored here rather than loaded.)
  const assertion = (() => {
    const b = (v) => Buffer.from(v).toString('base64url')
    const hh = b(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
    const cc = b(JSON.stringify({ iss: 'x@y.iam', scope: 'https://www.googleapis.com/auth/androidpublisher', aud: 'https://oauth2.googleapis.com/token', iat: 1, exp: 601 }))
    return `${hh}.${cc}.${b(signWith('RSA-SHA256', Buffer.from(`${hh}.${cc}`), privateKey))}`
  })()
  const [ah, ac, as] = assertion.split('.')
  check(verifyWith('RSA-SHA256', Buffer.from(`${ah}.${ac}`), publicKey, Buffer.from(as, 'base64url')) && /createSign\('RSA-SHA256'\)/.test(gsrc) && /auth\/androidpublisher/.test(gsrc), 'Google is asked with a service account’s signed assertion for the Play Developer scope (the shape is proven; the call has never been made)')
}

head('8. One entitlement, one helper, three shops')
{
  const sql = readFileSync('supabase/migrations/0523_analysis_pro_for_one_child.sql', 'utf8')
  const helper = sql.match(/create or replace function app_private\.analysis_pro_for\(p_player uuid\)[\s\S]*?\$fn\$;/)[0]
  check(/app_private\.coach_pro_on\(p\.team_id\)/.test(helper) && /or app_private\.child_entitled\(p_player\)/.test(helper), 'analysis_pro_for(player) = the child’s team has Coach Pro OR the child has an entitlement')
  const live = sql.match(/create or replace function app_private\.child_entitled[\s\S]*?\$fn\$;/)[0]
  check(!/source/.test(live), 'the entitlement asks nothing about which shop it came from: web, iPhone and Android are one')
  check(/check \(source in \('stripe', 'apple', 'google', 'comp'\)\)/.test(sql), 'four sources: Stripe, Apple, Google, and given')
  const board = sql.match(/create or replace function app_private\.board_readable[\s\S]*?\$fn\$;/)[0]
  check(/app_private\.pro_feature_on\(e\.team_id, 'match_board'\)/.test(board) && /app_private\.analysis_pro_for\(p_player\)/.test(board) && /p\.team_id = e\.team_id/.test(board), '0455’s board_readable is widened in that one place: as before, OR this child (on that team) has Analysis Pro')
  const readers = ['child_analysis', 'child_game_timeline'].map((f) => sql.match(new RegExp(`create or replace function public\\.${f}\\([\\s\\S]*?\\$fn\\$;`))[0])
  check(readers.every((r) => /app_private\.is_guardian_of\(p_player\)/.test(r) && /app_private\.analysis_pro_for\(p_player\)/.test(r)), 'each family reader asks two things: is this their child, and analysis_pro_for')
  const supersede = sql.match(/create or replace function app_private\.analysis_pro_superseded\(\)[\s\S]*?\$fn\$;/)[0]
  check(/'end_analysis_pro'/.test(supersede) && /c\.source = 'stripe'/.test(supersede) && /Subscriptions, choose Squadroom and Cancel Subscription/.test(supersede) && /Payments & subscriptions/.test(supersede), 'a team getting Coach Pro: a web subscription is queued for refund and cancellation; an Apple or Google buyer is told how to cancel')
  const told = [...sql.matchAll(/analysis_pro_tell\(c\.buyer_id, c\.academy_id,\s*'([^']*(?:''[^']*)*)',\s*'([^']*(?:''[^']*)*)'/g)].map((m) => m[1] + ' ' + m[2])
  check(told.length >= 2 && told.every((t) => /[Yy]our child/.test(t) && !/full_name|first_name|\|\| *p\./.test(t)), 'the messages say “your child” and never a child’s name (they are pushed)')
  const tables = ['family_children', 'child_analysis_pro', 'child_analysis_pro_history', 'analysis_pro_intents', 'family_games', 'family_game_events']
  check(tables.every((t) => new RegExp(`create policy ${t}_server_only on public\\.${t}\\s+as restrictive for all to anon, authenticated using \\(false\\)`).test(sql)), `the six tables are closed to every browser: ${tables.join(', ')}`)
  check(!/references public\.academies/.test(sql.match(/create table if not exists public\.family_games[\s\S]*?\);/)[0]) && !/team_id|coach/.test(sql.match(/create table if not exists public\.family_game_events[\s\S]*?\);/)[0]), 'the family’s own log holds no club’s data: no club, no team, no coach in it')
}

head('9. The sideline log: the board’s own clock and minutes, for one child')
{
  const t = (min, sec = 0) => T0 * 1000 + (min * 60 + sec) * 1000
  const row = (id, kind, at, o = {}) => ({ id, kind, at, period: o.period ?? null, minute: o.minute ?? null, mine: o.mine ?? false, assist_mine: o.assist_mine ?? false, detail: o.detail ?? {}, undone: o.undone ?? false })
  const game = { periods: 2, period_minutes: 20 }
  const rows = [
    row('a', 'kick_off', t(0), { detail: { starts: true } }),
    row('b', 'goal_for', t(5), { mine: true }),
    row('c', 'sub', t(10), { detail: { off: CHILD } }),
    row('d', 'goal_against', t(12)),
    row('e', 'half_time', t(20)),
    row('f', 'period_start', t(30), { period: 2 }),
    row('g', 'sub', t(35), { detail: { on: CHILD } }),
    row('h', 'goal_for', t(38), { assist_mine: true }),
    row('i', 'goal_for', t(39)),
    row('j', 'yellow', t(41), { mine: true }),
    row('k', 'full_time', t(50)),
  ]
  const s = sidelineSummary(derive, game, rows, t(60))
  check(s.phase === 'finished' && s.ours === 3 && s.theirs === 1, 'a game logged from the sideline: full time, 3–1')
  check(s.minutes === 25, `the child’s minutes are the board’s sum: 10 in the first half, 15 in the second, the break left out (${s.minutes})`)
  check(s.goals === 1 && s.assists === 1 && s.yellow === 1 && s.red === 0, 'their own goal, their assist and their yellow card are theirs; a teammate’s goal counts for the score only')
  const mid = sidelineSummary(derive, game, rows.slice(0, 3), t(15))
  check(mid.phase === 'running' && mid.childOn === false && mid.minutes === 10 && mid.clock === '15:00', 'mid-game, on the bench since the 10th minute: the clock runs (15:00), their minutes stay at 10')
  const bench = sidelineSummary(derive, game, [row('a', 'kick_off', t(0), { detail: { starts: false } }), row('g', 'sub', t(8), { detail: { on: CHILD } })], t(18))
  check(bench.childOn === true && bench.minutes === 10, 'a child who starts on the bench and comes on in the 8th minute has played 10 by the 18th')
  const undone = sidelineSummary(derive, game, [...rows.slice(0, 2).map((r) => (r.id === 'b' ? { ...r, undone: true } : r))], t(6))
  check(undone.ours === 0 && undone.goals === 0, 'an undone tap is kept and counted in nothing')
  const brk = sidelineSummary(derive, game, rows.slice(0, 5), t(25))
  check(brk.phase === 'break' && brk.minutes === 10, 'at half time the clock is stopped and nobody’s minutes run')
  const ev = asBoardEvents(rows)
  check(ev.every((e) => e.player === null || e.player === CHILD) && ev.every((e) => e.assist === null || e.assist === CHILD), 'the only player in a family’s stream is their own child')
  check(existsSync('app/analysis/log/[gameId]/sideline-logger.tsx') && /from '@\/lib\/match-board\/derive'/.test(readFileSync('app/analysis/log/[gameId]/sideline-logger.tsx', 'utf8')), 'the logger’s screen uses the match board’s derive(): one set of rules for time on the field')
  check(readdirSync('app/analysis').length >= 4, 'the screens are in app/analysis')
}

console.log(process.exitCode ? '\n\x1b[31mFAILED\x1b[0m' : '\n\x1b[32mAnalysis Pro’s rules hold.\x1b[0m')
