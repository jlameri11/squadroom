// Run: node --env-file=.env.local scripts/hiro-lean-shots.mjs before|after|compare
//   (needs the app running: npm run dev)
//
// "The lean app with nothing switched on looks identical to before" (Joey,
// 20 Dec 2026). `before` was taken on 20 Dec before any of the hiro work;
// `after` takes the same screens again; `compare` puts each pair side by side
// (.shots/hiro/lean/pair-*.png) and lists every screen whose words changed.
//
// Four demo people, the lean tabs and More, 375px, light and dark, with the
// demo clubs bare (nothing added), which is how a new club looks. Words are
// compared with dates, times and counts taken out, because the demo moves.
// Demo organisations only; nothing is written except the borrowed-and-returned
// feature list.
import { createClient } from '@supabase/supabase-js'
import puppeteer from 'puppeteer-core'
import { mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync } from 'node:fs'
import { signInBoth } from './_auth.mjs'
import { bare } from './_extras.mjs'
import { DEMO_ACADEMY, DEMO_LEAGUE, RAVENS, INNER_WEST } from './_orgs.mjs'

const MODE = process.argv[2]
if (!['before', 'after', 'compare'].includes(MODE)) { console.error('say before, after or compare'); process.exit(1) }
const ROOT = '.shots/hiro/lean'
const BASE = (process.env.BASE_URL ?? 'http://localhost:3000').replace(/\/+$/, '') // a worktree's own port (the master brief, 22 Dec)
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

const PEOPLE = [
  ['owner', 'head@squadroom-demo.test', DEMO_ACADEMY],
  ['organiser', 'organiser@squadroom-demo.test', DEMO_LEAGUE],
  ['coach', 'p61400000002@squadroom.invalid', DEMO_ACADEMY],
  ['parent', 'p61400000011@squadroom.invalid', DEMO_ACADEMY],
]
const PAGES = ['/', '/calendar', '/teams', '/directory', '/chat', '/more', '/more/features', '/settings']
const PUBLIC = ['/demo-academy', '/c/spl-season-4', '/for-clubs']

/** The words of a screen with what moves by itself taken out. */
const steady = (t) => t
  .replace(/\b\d{1,2}:\d{2}\s?(am|pm)?\b/gi, '<time>')
  .replace(/\b(mon|tue|wed|thu|fri|sat|sun)[a-z]*\b/gi, '<day>')
  .replace(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/gi, '<month>')
  .replace(/\b(today|tomorrow|yesterday|now)\b/gi, '<when>')
  .replace(/\d+/g, '#')
  // The look (22 Dec 2026): capitals are CSS (innerText follows text-transform) and an emoji that became an icon is not a word.
  .toLowerCase()
  .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{23E0}-\u{23FF}\u{FE0F}]/gu, '')
  .split('\n').map((l) => l.trim()).filter(Boolean).join('\n')

if (MODE === 'compare') {
  const sharp = (await import('sharp')).default
  const names = readdirSync(`${ROOT}/before`).filter((f) => f.endsWith('.png'))
  let changed = 0
  for (const f of names) {
    const a = `${ROOT}/before/${f}`, b = `${ROOT}/after/${f}`
    if (!existsSync(b)) { console.log(`  ✗ ${f}: no after`); changed++; continue }
    const ta = steady(readFileSync(a.replace(/\.png$/, '.txt'), 'utf8')), tb = steady(readFileSync(b.replace(/\.png$/, '.txt'), 'utf8'))
    const la = new Set(ta.split('\n')), lb = new Set(tb.split('\n'))
    const gone = [...la].filter((l) => !lb.has(l)), come = [...lb].filter((l) => !la.has(l))
    const [ma, mb] = await Promise.all([sharp(a).metadata(), sharp(b).metadata()])
    const h = Math.max(ma.height, mb.height)
    await sharp({ create: { width: 375 * 2 + 20, height: h, channels: 3, background: '#888' } })
      .composite([{ input: a, left: 0, top: 0 }, { input: b, left: 395, top: 0 }]).png().toFile(`${ROOT}/pair-${f}`)
    if (gone.length || come.length) {
      changed++
      console.log(`  ✗ ${f}: words changed${gone.length ? `\n      gone: ${gone.slice(0, 6).join(' | ')}` : ''}${come.length ? `\n      new:  ${come.slice(0, 6).join(' | ')}` : ''}`)
    } else console.log(`  ✓ ${f}: the same words${ma.height === mb.height ? ', the same height' : ` (height ${ma.height} → ${mb.height})`}`)
  }
  console.log(`\n${names.length} screens, ${changed} with different words. Pairs in ${ROOT}/pair-*.png`)
  process.exit(changed ? 1 : 0)
}

const OUT = `${ROOT}/${MODE}`
mkdirSync(OUT, { recursive: true })
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const ref = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname.split('.')[0]
const putBack = await bare(admin, [DEMO_ACADEMY, DEMO_LEAGUE, RAVENS, INNER_WEST])
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--disable-gpu'] })
let n = 0
async function shoot(page, path, name) {
  await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle2', timeout: 60000 }).catch(() => null)
  await new Promise((r) => setTimeout(r, 700))
  const text = await page.evaluate(() => document.body.innerText).catch(() => '')
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: true })
  writeFileSync(`${OUT}/${name}.txt`, text)
  n++
}
try {
  for (const [key, email, org] of PEOPLE) {
    const signed = await signInBoth(admin, email)
    if (!signed) { console.log(`  ✗ could not sign in as ${key}`); process.exitCode = 1; continue }
    const { data: { session } } = await signed.client.auth.getSession()
    for (const theme of ['light', 'dark']) {
      const context = await browser.createBrowserContext()
      const page = await context.newPage()
      await page.setViewport({ width: 375, height: 812, deviceScaleFactor: 1 })
      await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: theme }])
      await page.evaluateOnNewDocument((o) => { try { localStorage.setItem('squadroom.org', o) } catch {} }, org)
      await page.setCookie({ name: `sb-${ref}-auth-token`, value: 'base64-' + Buffer.from(JSON.stringify(session)).toString('base64'), domain: 'localhost', path: '/' })
      for (const path of PAGES) await shoot(page, path, `${key}${path === '/' ? '-home' : path.replace(/\//g, '-')}-${theme}`)
      await context.close()
    }
    console.log(`  ✓ ${key}: ${PAGES.length} screens, light and dark`)
  }
  const context = await browser.createBrowserContext()
  const page = await context.newPage()
  await page.setViewport({ width: 375, height: 812, deviceScaleFactor: 1 })
  for (const path of PUBLIC) await shoot(page, path, `stranger${path.replace(/\//g, '-')}-light`)
  await context.close()
  console.log(`  ✓ a stranger: ${PUBLIC.length} public pages`)
} finally {
  await browser.close()
  await putBack()
}
console.log(`\n${n} screens in ${OUT}/`)
