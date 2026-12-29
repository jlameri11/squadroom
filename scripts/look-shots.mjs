// Run: BASE_URL=http://localhost:3104 node --env-file=.env.local scripts/look-shots.mjs before|after|pairs
//   (needs the app running; ONLY=owner,parent and W=375 narrow a run)
//
// The Squadroom look (Joey, 22 Dec 2026): every main screen before and after,
// for the four people, light and dark, at 375 and 1440. `before` was taken at
// the commit the look started from; `after` takes the same screens again plus
// the new parent and player dashboards; `pairs` puts each pair side by side
// (.shots/look/pair-*.png) and lists every PHONE screen whose words changed
// (the look is visual only: a phone's words may not move).
//
// `words` is the proof that the look is visual only, and it does not depend
// on what the shared demo happens to hold: every phone screen is opened on
// the app WITHOUT the look (OLD_URL, the main checkout's server, default
// :3000) and on this one, the same person at the same moment, and the words
// are compared (dates, times, counts, capitals and emoji-turned-icons aside).
//
// Read-only: demo accounts, demo organisations, nothing written anywhere.
// The game each person opens is chosen once (`before`) and kept in
// .shots/look/games.json so `after` opens the same one.
import { createClient } from '@supabase/supabase-js'
import puppeteer from 'puppeteer-core'
import { mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync } from 'node:fs'
import { signInBoth } from './_auth.mjs'
import { DEMO_ACADEMY, DEMO_LEAGUE } from './_orgs.mjs'

const MODE = process.argv[2]
if (!['before', 'after', 'pairs', 'words'].includes(MODE)) { console.error('say before, after, pairs or words'); process.exit(1) }
const ROOT = '.shots/look'
const BASE = (process.env.BASE_URL ?? 'http://localhost:3104').replace(/\/+$/, '')
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null
const WIDTHS = process.env.W ? process.env.W.split(',').map(Number) : [375, 1440]

const PEOPLE = [
  ['owner', 'head@squadroom-demo.test', DEMO_ACADEMY],
  ['coach', 'p61400000002@squadroom.invalid', DEMO_ACADEMY],
  ['parent', 'p61400000011@squadroom.invalid', DEMO_ACADEMY],
  ['organiser', 'organiser@squadroom-demo.test', DEMO_LEAGUE],
]
const PAGES = [
  ['home', '/'],
  ['fixtures', '/calendar'],
  ['chat', '/chat'],
  ['teams', '/teams'],
  ['game', null],
  ['wizard', '/competitions/new'],
  ['more', '/more'],
]
// After only: the new desktop dashboards (the player's from its preview route).
const EXTRA = [
  ['parent', 'dashboard-parent', '/'],
  ['owner', 'dashboard-player', '/desk/preview/player'],
]

/** The words of a screen with what moves by itself taken out. */
const steady = (t) => t
  .replace(/\b\d{1,2}:\d{2}\s?(am|pm)?\b/gi, '<time>')
  .replace(/\b(mon|tue|wed|thu|fri|sat|sun)[a-z]*\b/gi, '<day>')
  .replace(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/gi, '<month>')
  .replace(/\b(today|tomorrow|yesterday|now)\b/gi, '<when>')
  .replace(/\d+/g, '#')
  .toLowerCase() // capitals are the look's (text-transform), not the words'
  .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{23E0}-\u{23FF}\u{FE0F}]/gu, '') // an emoji that became an icon is not a word
  .split('\n').map((l) => l.trim()).filter(Boolean).join('\n')

if (MODE === 'pairs') {
  const sharp = (await import('sharp')).default
  const names = readdirSync(`${ROOT}/before`).filter((f) => f.endsWith('.png'))
  let changed = 0, phones = 0
  for (const f of names) {
    const a = `${ROOT}/before/${f}`, b = `${ROOT}/after/${f}`
    if (!existsSync(b)) { console.log(`  ✗ ${f}: no after`); changed++; continue }
    const [ma, mb] = await Promise.all([sharp(a).metadata(), sharp(b).metadata()])
    const CAP = 4000 // a long screen is cut: a pair is for looking at, not archiving
    const ha = Math.min(ma.height, CAP), hb = Math.min(mb.height, CAP)
    const [ba, bb] = await Promise.all([
      sharp(a).extract({ left: 0, top: 0, width: ma.width, height: ha }).toBuffer(),
      sharp(b).extract({ left: 0, top: 0, width: mb.width, height: hb }).toBuffer(),
    ])
    await sharp({ create: { width: ma.width + mb.width + 20, height: Math.max(ha, hb), channels: 3, background: '#888' } })
      .composite([{ input: ba, left: 0, top: 0 }, { input: bb, left: ma.width + 20, top: 0 }]).png().toFile(`${ROOT}/pair-${f}`)
    if (!f.includes('-375-')) continue
    phones++
    const ta = steady(readFileSync(a.replace(/\.png$/, '.txt'), 'utf8')), tb = steady(readFileSync(b.replace(/\.png$/, '.txt'), 'utf8'))
    const la = new Set(ta.split('\n')), lb = new Set(tb.split('\n'))
    const gone = [...la].filter((l) => !lb.has(l)), come = [...lb].filter((l) => !la.has(l))
    if (gone.length || come.length) {
      changed++
      console.log(`  ✗ ${f}: words changed${gone.length ? `\n      gone: ${gone.slice(0, 6).join(' | ')}` : ''}${come.length ? `\n      new:  ${come.slice(0, 6).join(' | ')}` : ''}`)
    } else console.log(`  ✓ ${f}: the same words`)
  }
  console.log(`\n${names.length} pairs in ${ROOT}/pair-*.png; ${phones} phone screens, ${changed} with different words.`)
  process.exit(changed ? 1 : 0)
}

if (MODE === 'words') {
  const OLD = (process.env.OLD_URL ?? 'http://localhost:3000').replace(/\/+$/, '')
  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
  const ref = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname.split('.')[0]
  const games = existsSync(`${ROOT}/games.json`) ? JSON.parse(readFileSync(`${ROOT}/games.json`, 'utf8')) : {}
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--disable-gpu'] })
  const SCREENS = [...PAGES, ['people', '/directory'], ['features', '/more/features'], ['settings', '/settings'], ['competitions', '/competitions']]
  let seen = 0, changed = 0
  const read = async (page, url) => {
    await page.goto(url, { waitUntil: 'networkidle2', timeout: 90000 }).catch(() => null)
    await page.waitForFunction(() => !document.querySelector('[data-skeleton]'), { timeout: 20000 }).catch(() => null)
    await new Promise((r) => setTimeout(r, 900))
    // The dev server's own badge is not the app's.
    return steady(await page.evaluate(() => document.body.innerText).catch(() => '')).split('\n').filter((l) => !/^(n|# issues?|issues?)$/.test(l))
  }
  try {
    for (const [key, email, org] of PEOPLE) {
      if (ONLY && !ONLY.includes(key)) continue
      const signed = await signInBoth(admin, email)
      if (!signed) { console.log(`  ✗ could not sign in as ${key}`); process.exitCode = 1; continue }
      const { data: { session } } = await signed.client.auth.getSession()
      const context = await browser.createBrowserContext()
      const page = await context.newPage()
      await page.setViewport({ width: 375, height: 812, deviceScaleFactor: 1 })
      await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }])
      await page.evaluateOnNewDocument((o) => { try { localStorage.setItem('squadroom.org', o) } catch {} }, org)
      await page.setCookie({ name: `sb-${ref}-auth-token`, value: 'base64-' + Buffer.from(JSON.stringify(session)).toString('base64'), domain: 'localhost', path: '/' })
      for (const [name, path] of SCREENS) {
        const to = path ?? (games[key] ? `/calendar/${games[key]}` : null)
        if (!to) continue
        const a = await read(page, `${OLD}${to}`), b = await read(page, `${BASE}${to}`)
        const sa = new Set(a), sb = new Set(b)
        const gone = a.filter((l) => !sb.has(l)), come = b.filter((l) => !sa.has(l))
        seen++
        if (gone.length || come.length) {
          changed++
          console.log(`  ✗ ${key} ${name}: words differ${gone.length ? `\n      only without the look: ${gone.slice(0, 5).join(' | ')}` : ''}${come.length ? `\n      only with it: ${come.slice(0, 5).join(' | ')}` : ''}`)
        } else console.log(`  ✓ ${key} ${name}: the same words (${a.length} lines)`)
      }
      await context.close()
    }
  } finally {
    await browser.close()
  }
  console.log(`\n${seen} phone screens opened without the look (${OLD}) and with it (${BASE}); ${changed} with different words.`)
  process.exit(changed ? 1 : 0)
}

const OUT = `${ROOT}/${MODE}`
mkdirSync(OUT, { recursive: true })
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const ref = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname.split('.')[0]
const GAMES_FILE = `${ROOT}/games.json`
const games = existsSync(GAMES_FILE) ? JSON.parse(readFileSync(GAMES_FILE, 'utf8')) : {}
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--disable-gpu'] })
let n = 0
async function shoot(page, path, name, width) {
  await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle2', timeout: 90000 }).catch(() => null)
  await page.evaluate(() => document.fonts?.ready).catch(() => null)
  await new Promise((r) => setTimeout(r, 900))
  const text = await page.evaluate(() => document.body.innerText).catch(() => '')
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: width === 375 }).catch(() => null)
  writeFileSync(`${OUT}/${name}.txt`, text)
  n++
}
try {
  for (const [key, email, org] of PEOPLE) {
    if (ONLY && !ONLY.includes(key)) continue
    const signed = await signInBoth(admin, email)
    if (!signed) { console.log(`  ✗ could not sign in as ${key}`); process.exitCode = 1; continue }
    const { data: { session } } = await signed.client.auth.getSession()
    if (!games[key]) {
      // The next game this person may read, by their own policies; else the last one.
      const q = () => signed.client.from('events').select('id').eq('academy_id', org).eq('type', 'match').is('cancelled_at', null).is('private_to', null)
      const { data: next } = await q().gte('starts_at', new Date().toISOString()).order('starts_at').limit(1)
      const { data: last } = next?.length ? { data: null } : await q().order('starts_at', { ascending: false }).limit(1)
      games[key] = next?.[0]?.id ?? last?.[0]?.id ?? null
      writeFileSync(GAMES_FILE, JSON.stringify(games, null, 2))
    }
    for (const width of WIDTHS) for (const theme of ['light', 'dark']) {
      const context = await browser.createBrowserContext()
      const page = await context.newPage()
      await page.setViewport({ width, height: width === 375 ? 812 : 1000, deviceScaleFactor: 1 })
      await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: theme }])
      await page.evaluateOnNewDocument((o) => { try { localStorage.setItem('squadroom.org', o) } catch {} }, org)
      await page.setCookie({ name: `sb-${ref}-auth-token`, value: 'base64-' + Buffer.from(JSON.stringify(session)).toString('base64'), domain: 'localhost', path: '/' })
      for (const [name, path] of PAGES) {
        const to = path ?? (games[key] ? `/calendar/${games[key]}` : null)
        if (!to) continue
        await shoot(page, to, `${key}-${name}-${width}-${theme}`, width)
      }
      if (MODE === 'after' && width === 1440) for (const [who, name, path] of EXTRA) if (who === key) await shoot(page, path, `${name}-${width}-${theme}`, width)
      await context.close()
    }
    console.log(`  ✓ ${key}: ${PAGES.length} screens × ${WIDTHS.join(', ')} × light and dark`)
  }
} finally {
  await browser.close()
}
console.log(`\n${n} screens in ${OUT}/`)
