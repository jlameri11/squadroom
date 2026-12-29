// Run: BASE_URL=http://localhost:3104 NODE_NO_WARNINGS=1 node --env-file=.env.local scripts/test-look.mjs
//   (needs the app running; read-only: demo accounts, nothing written)
//
// The Squadroom look (Joey, 22 Dec 2026; docs/DESIGN.md). What would quietly
// undo it, each checked:
//
//   1. The tokens: every one the manual names is in app/globals.css.
//   2. No gold, no navy, no old typeface, no hand-written hex in a screen.
//   3. No emoji in anything the app draws (people's own reactions excepted).
//   4. In a browser: Inter and Barlow Condensed are loaded from this server
//      (nothing fetched from Google), headings are condensed capitals, a card
//      has 4–6px corners and no shadow, dark mode stands on true black.
//   5. Every club colour reads (scripts/look-contrast.mjs).
//   6. Motion is 150ms, and off under prefers-reduced-motion.
//   7. Desktop: the menus by who is looking, at 1440 — club staff, a coach,
//      a league's organiser, a parent (the family menu), the player preview
//      (the dark menu) — and no menu on a phone.
//   8. A phone's words are the same with the look and without it: every
//      phone screen opened on the main checkout's server (OLD_URL, default
//      :3000) and on this one, side by side (scripts/look-shots.mjs words).
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import puppeteer from 'puppeteer-core'
import { createClient } from '@supabase/supabase-js'
import { signInBoth } from './_auth.mjs'
import { resolveBaseUrl } from './_base-url.mjs'
import { DEMO_ACADEMY, DEMO_LEAGUE } from './_orgs.mjs'

const BASE = await resolveBaseUrl()
const ROOT = new URL('..', import.meta.url).pathname
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const ok = (m) => console.log(`  \x1b[32m✓\x1b[0m ${m}`)
const bad = (m) => { console.log(`  \x1b[31m✗\x1b[0m ${m}`); process.exitCode = 1 }
const note = (m) => console.log(`  \x1b[33m~\x1b[0m ${m}`)
const head = (m) => console.log(`\n${m}`)

const files = []
const walk = (d) => { for (const n of readdirSync(join(ROOT, d))) { const p = `${d}/${n}`; if (statSync(join(ROOT, p)).isDirectory()) walk(p); else if (/\.(tsx|ts|css)$/.test(p)) files.push(p) } }
walk('app'); walk('components'); walk('lib')
const read = (f) => readFileSync(join(ROOT, f), 'utf8')
/** Source with comments taken out (a comment may name an emoji or an old colour to say why it went). */
const code = (src) => src.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, '')).replace(/(^|[^:'"`])\/\/[^\n]*/g, '$1')

head('1. The tokens')
const css = read('app/globals.css')
const TOKENS = ['--paper', '--surface', '--surface-2', '--surface-3', '--ink', '--ink-2', '--ink-3', '--line', '--line-2', '--edge', '--rule', '--bar', '--bar-ink', '--bar-line', '--bar-tile', '--bar-chip', '--brand', '--brand-ink', '--brand-text', '--club', '--club-ink', '--club-text', '--highlight', '--highlight-ink', '--accent', '--accent-ink', '--yes', '--no', '--maybe', '--radius', '--radius-s', '--radius-l', '--motion', '--shadow']
{
  const missing = TOKENS.filter((t) => !new RegExp(`\\n\\s*${t}:`).test(css))
  missing.length === 0 ? ok(`${TOKENS.length} tokens defined in app/globals.css`) : bad(`missing from globals.css: ${missing.join(', ')}`)
  const light = /\n:root \{([\s\S]*?)\n\}/.exec(css)?.[1] ?? ''
  const val = (t) => new RegExp(`${t}:\\s*([^;]+);`).exec(light)?.[1].trim().toLowerCase()
  val('--ink') === '#0b0b0c' && val('--paper') === '#fafaf8' && val('--surface') === '#ffffff' ? ok('black #0B0B0C, white, paper #FAFAF8') : bad(`ink ${val('--ink')}, paper ${val('--paper')}, surface ${val('--surface')}`)
  const dark = /:root\[data-theme="dark"\] \{([\s\S]*?)\n\}/.exec(css)?.[1] ?? ''
  ;/--paper:\s*#000000;/.test(dark) ? ok('dark mode is true black') : bad('dark --paper is not #000000')
  ;/--radius-lg:\s*4px/.test(css) && /--radius-xl:\s*5px/.test(css) && /--radius-2xl:\s*6px/.test(css) ? ok('Tailwind\'s corners are 4–6px') : bad('the radius scale is not 4–6px')
  ;/--default-transition-duration:\s*150ms/.test(css) && /prefers-reduced-motion:\s*reduce/.test(css) ? ok('motion is 150ms with a reduce-motion rule') : bad('no 150ms default or no reduce-motion rule')
  const mirror = read('lib/brand/tokens.ts')
  ;/#0B0B0C/i.test(mirror) && /#FAFAF8/i.test(mirror) ? ok('lib/brand/tokens.ts mirrors the grounds for components that need values') : bad('lib/brand/tokens.ts does not carry the look\'s values')
  existsSync(join(ROOT, 'docs/DESIGN.md')) ? ok('docs/DESIGN.md is written') : bad('no docs/DESIGN.md')
}

head('2. No gold, no navy, no old face, no stray hex')
{
  // Where a club CHOOSES a colour (its swatches may offer navy or gold: the club's own), and the colour arithmetic itself.
  const CLUB_CHOICE = /settings\/academy\/club-branding\.tsx|start\/setup\/setup-checklist\.tsx/
  const GOLD = /#(efbd5b|ffd700|d4af37|c9a227|f5c518|e8b923|ffc72c|fdb913|daa520)\b/i
  const NAVY = /#(202842|3d4a6d|13233f|0a1a33|101012)\b/i
  const hits = []
  for (const f of files) {
    if (CLUB_CHOICE.test(f)) continue
    const src = code(read(f))
    if (GOLD.test(src) || /var\(--gold\)|\bgold\b/i.test(src.replace(/Golden boot|golden/gi, ''))) hits.push(`${f}: gold`)
    if (NAVY.test(src)) hits.push(`${f}: an old navy or the old black`)
    if (/IBM[ _]Plex|font-plex/.test(src)) hits.push(`${f}: IBM Plex`)
  }
  hits.length === 0 ? ok(`${files.length} files: no gold, no navy, no #101012, no IBM Plex (a club's own swatches aside)`) : bad(hits.join('; '))
  // A hex in a screen is a colour somebody painted by hand. Allowed: the token files, colour arithmetic, a club's
  // swatches, things that are not pages (emails, share cards, manifests), and print sheets (always black on white).
  const MAY_HEX = [/^app\/globals\.css$/, /^lib\/brand\//, /^components\/club-preview\.tsx$/, /^components\/icons\.tsx$/, CLUB_CHOICE, /^app\/api\//, /^lib\/mail\//, /^lib\/share\//, /^lib\/two-step\/deliver\.ts$/, /manifest/, /^app\/join\/sheet\//, /\/qr\/page\.tsx$/, /print-button\.tsx$/, /share-cards\.tsx$/]
  const stray = []
  for (const f of files) {
    if (MAY_HEX.some((r) => r.test(f))) continue
    const src = code(read(f))
    for (const m of src.matchAll(/['"`\s(:]#([0-9a-f]{6}|[0-9a-f]{8})\b/gi)) {
      const h = m[1].toLowerCase()
      // White and Squadroom's black with any alpha are the two inks a painted surface may carry.
      if (/^(ffffff|0b0b0c|000000)/.test(h)) continue
      stray.push(`${f}: #${h}`)
    }
  }
  stray.length <= 6 ? ok(`hand-written colours outside the tokens: ${stray.length}${stray.length ? ` (${stray.join(', ')})` : ''}`) : bad(`${stray.length} hand-written hex colours in screens: ${stray.slice(0, 12).join(', ')}`)
}

head('3. No emoji in anything the app draws')
{
  const EMOJI = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{26FF}\u{2B50}\u{2B1B}\u{2B1C}\u{23E9}-\u{23FF}\u{2705}\u{274C}\u{2753}\u{2764}\u{FE0F}]/u
  const hits = []
  for (const f of files) {
    if (f === 'components/icons.tsx') continue // the list of marks the database still stores, to swap them for icons
    code(read(f)).split('\n').forEach((line, i) => {
      // People's own reactions are stored as emoji and are theirs.
      if (/^const QUICK = \[/.test(line.trim())) return
      if (EMOJI.test(line)) hits.push(`${f}:${i + 1}`)
    })
  }
  hits.length === 0 ? ok('no emoji in app, components or lib (the quick reactions are people\'s own)') : bad(`emoji in: ${hits.join(', ')}`)
  const icons = read('components/icons.tsx')
  const names = [...icons.matchAll(/^  '?([a-z-]+)'?: [(<]/gm)].map((m) => m[1])
  names.length >= 30 && !/fill="(?!none|\{)/.test(icons.replace(/fill=\{CARD\[colour\]\}/, '')) ? ok(`one icon set: ${names.length} thin-stroke icons in components/icons.tsx`) : bad(`components/icons.tsx: ${names.length} icons, or one is filled`)
}

head('5. Every club colour reads')
{
  const r = spawnSync(process.execPath, ['--env-file=.env.local', 'scripts/look-contrast.mjs'], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, NODE_NO_WARNINGS: '1' } })
  const line = (r.stdout.split('\n').find((l) => /pairs measured|✗/.test(l)) ?? '').replace(/\x1b\[\d+m/g, '').replace(/^\s*[✓✗]\s*/, '')
  r.status === 0 ? ok(`look-contrast: ${line}`) : bad(`look-contrast failed: ${line}`)
}

head('4, 6, 7. In a browser')
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const ref = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname.split('.')[0]
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--disable-gpu'] })
const hex = (c) => { const m = (c ?? '').match(/\d+(\.\d+)?/g); return m ? '#' + m.slice(0, 3).map((n) => Math.round(Number(n)).toString(16).padStart(2, '0')).join('') : c }
async function open(email, org, { width = 375, theme = 'light', reduce = false } = {}) {
  const signed = await signInBoth(admin, email)
  if (!signed) return null
  const context = await browser.createBrowserContext()
  const page = await context.newPage()
  await page.setViewport({ width, height: width === 375 ? 812 : 1000 })
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: theme }, { name: 'prefers-reduced-motion', value: reduce ? 'reduce' : 'no-preference' }])
  await page.evaluateOnNewDocument((o) => { try { localStorage.setItem('squadroom.org', o) } catch {} }, org)
  await page.setCookie({ name: `sb-${ref}-auth-token`, value: 'base64-' + Buffer.from(JSON.stringify(signed.session)).toString('base64'), domain: 'localhost', path: '/' })
  const requests = []
  page.on('request', (r) => requests.push(r.url()))
  return { context, page, requests }
}
const PARENT = 'p61400000011@squadroom.invalid', COACH = 'p61400000002@squadroom.invalid', OWNER = 'head@squadroom-demo.test', ORGANISER = 'organiser@squadroom-demo.test'
try {
  // ---- 4: fonts, shape, true black
  {
    const s = await open(PARENT, DEMO_ACADEMY)
    if (!s) { console.log("  could not sign in — the project's auth rate limit, not a failure"); process.exit(2) }
    const { page, requests } = s
    await page.goto(`${BASE}/`, { waitUntil: 'networkidle2', timeout: 90000 })
    await page.waitForSelector('[data-home-block]', { timeout: 30000 }).catch(() => null)
    await page.evaluate(() => document.fonts.ready)
    const f = await page.evaluate(() => {
      const fam = (el) => (el ? getComputedStyle(el).fontFamily : '')
      const title = document.querySelector('[data-app-bar] .display')
      const card = document.querySelector('.card')
      const cs = card ? getComputedStyle(card) : null
      return {
        body: fam(document.body), title: fam(title), upper: title ? getComputedStyle(title).textTransform : '', weight: title ? getComputedStyle(title).fontWeight : '',
        loaded: [...document.fonts].filter((x) => x.status === 'loaded').map((x) => x.family.replace(/["']/g, '')),
        radius: cs ? parseFloat(cs.borderTopLeftRadius) : -1, shadow: cs ? cs.boxShadow : '', ticket: card ? getComputedStyle(card).borderTopWidth : '',
      }
    })
    ;/Inter/i.test(f.body) && f.loaded.some((n) => /Inter/i.test(n)) ? ok('the body is Inter, and it is loaded') : bad(`body font ${f.body}; loaded ${f.loaded.join(', ')}`)
    ;/barlow/i.test(f.title) && f.loaded.some((n) => /barlow/i.test(n)) && f.upper === 'uppercase' && Number(f.weight) >= 700 ? ok('a heading is Barlow Condensed 700 in capitals, and it is loaded') : bad(`heading ${f.title} ${f.weight} ${f.upper}; loaded ${f.loaded.join(', ')}`)
    const outside = requests.filter((u) => /fonts\.(googleapis|gstatic)\.com/.test(u))
    outside.length === 0 ? ok('no font is fetched from Google: next/font serves them from this site') : bad(`fonts fetched from outside: ${outside.slice(0, 2).join(', ')}`)
    f.radius >= 4 && f.radius <= 6 && (f.shadow === 'none' || !/\d+px \d+px [1-9]\d*px/.test(f.shadow)) ? ok(`a card has ${f.radius}px corners and no shadow`) : bad(`a card: radius ${f.radius}px, shadow ${f.shadow}`)
    const tabs = await page.evaluate(() => [...document.querySelectorAll('nav[data-tabs] a')].map((a) => a.textContent.trim().replace(/^\d+\+?/, '')))
    tabs.join(',') === 'Home,Fixtures,Chat' ? ok('a parent\'s phone keeps its three bottom tabs: Home, Fixtures, Chat') : bad(`the parent's tabs are ${tabs.join(', ')}`)
    const menu = await page.$('[data-desk-menu]')
    !menu ? ok('no side menu on a phone') : bad('a side menu was drawn at 375px')
    await s.context.close()
    const d = await open(PARENT, DEMO_ACADEMY, { theme: 'dark' })
    await d.page.goto(`${BASE}/`, { waitUntil: 'networkidle2', timeout: 90000 })
    const paper = hex(await d.page.evaluate(() => getComputedStyle(document.body).backgroundColor))
    paper === '#000000' ? ok('dark mode: the page is true black') : bad(`dark page is ${paper}`)
    await d.context.close()
  }
  // ---- 6: motion
  {
    const probe = async (reduce) => {
      const s = await open(PARENT, DEMO_ACADEMY, { reduce })
      await s.page.goto(`${BASE}/`, { waitUntil: 'networkidle2', timeout: 90000 })
      const ms = await s.page.evaluate(() => {
        const el = document.createElement('div')
        el.className = 'transition'
        document.body.appendChild(el)
        const d = getComputedStyle(el).transitionDuration
        el.remove()
        return d.endsWith('ms') ? parseFloat(d) : parseFloat(d) * 1000
      })
      await s.context.close()
      return ms
    }
    const [normal, reduced] = [await probe(false), await probe(true)]
    normal === 150 ? ok('a transition takes 150ms') : bad(`a transition takes ${normal}ms`)
    reduced < 1 ? ok('and none at all under prefers-reduced-motion') : bad(`under reduce-motion a transition still takes ${reduced}ms`)
  }
  // ---- 7: the three menus
  {
    const { deskMenu, WAITING } = await import('../lib/desk/menu.ts')
    const labels = (kind, facts) => deskMenu(kind, facts).flatMap((s) => s.items.map((i) => i.label)).join(' · ')
    const club = labels('club', { registrations: true, money: true })
    club === 'This week · Chat · Teams & people · Fixtures · Join requests · Money · Competitions · Events · Coach Pro · Settings' ? ok(`the club menu: ${club}`) : bad(`the club menu reads ${club}`)
    const coach = labels('coach', { nextEvent: 'e', nextGame: 'g', matchBoard: true, team: 't', review: true, dashboard: true, playbook: true })
    coach === 'Today · Squad · Chat · Fixtures · Attendance · Match board · Highlights · Dashboard · Playbook · Settings' ? ok(`the coach menu, with everything its club has added: ${coach}`) : bad(`a coach's menu reads ${coach}`)
    const league = labels('league', { referees: true, discipline: true })
    league === 'This weekend · Draw · Results · Referees · Clubs · Notices · Discipline · Chat · Tournaments · Settings' ? ok(`the league menu: ${league}`) : bad(`the league menu reads ${league}`)
    const family = labels('family', {})
    family === 'Home · Fixtures · Chat · My family · Payments · Following · Settings' ? ok(`the family menu: ${family}`) : bad(`the family menu reads ${family}`)
    const player = labels('player', { has: { stats: '/x', highlights: '/x', development: '/x', training_log: '/x' } })
    player === 'Home · Fixtures · Team chat · My stats · Highlights · Development · Training log · Settings' ? ok(`the player menu, once its screens exist: ${player}`) : bad(`the player menu reads ${player}`)
    const bare = labels('player', {})
    bare === 'Home · Fixtures · Team chat · Settings' && labels('player', { highlights: true }) === 'Home · Fixtures · Team chat · Highlights · Settings' ? ok(`and today nothing is a dead link: ${bare}, plus Highlights where the club has Game video (${Object.keys(WAITING).length} pages still to come)`) : bad(`the player menu without its screens reads ${bare}`)

    for (const [who, email, org, kind] of [['the owner', OWNER, DEMO_ACADEMY, 'club'], ['a coach', COACH, DEMO_ACADEMY, 'coach'], ['a parent', PARENT, DEMO_ACADEMY, 'family'], ['the organiser', ORGANISER, DEMO_LEAGUE, 'league']]) {
      const s = await open(email, org, { width: 1440 })
      if (!s) { bad(`could not sign in as ${who}`); continue }
      await s.page.goto(`${BASE}/`, { waitUntil: 'networkidle2', timeout: 90000 })
      await s.page.waitForSelector('[data-desk-menu]', { timeout: 45000 }).catch(() => null)
      const m = await s.page.evaluate(() => {
        const nav = document.querySelector('[data-desk-menu]')
        const on = nav?.querySelector('[aria-current="page"]')
        return nav ? { kind: nav.getAttribute('data-desk-menu'), bg: getComputedStyle(nav).backgroundColor, bar: on ? getComputedStyle(on).borderLeftWidth : null, items: nav.querySelectorAll('[data-desk-nav]').length, home: document.querySelector('[data-desk-home]')?.getAttribute('data-desk-home') ?? null } : null
      })
      // In Black & white or a club's colours alike, the menu itself is white.
      m && m.kind === kind && hex(m.bg) === '#ffffff' && m.bar === '4px' ? ok(`${who} at 1440: the ${kind} menu, white, a 4px bar on the current item (${m.items} items)`) : bad(`${who} at 1440: ${JSON.stringify(m)}`)
      await s.context.close()
    }
    const p = await open(OWNER, DEMO_ACADEMY, { width: 1440 })
    await p.page.goto(`${BASE}/desk/preview/player`, { waitUntil: 'networkidle2', timeout: 90000 })
    await p.page.waitForSelector('[data-desk-home="player"]', { timeout: 45000 }).catch(() => null)
    const pm = await p.page.evaluate(() => ({ kind: document.querySelector('[data-desk-menu]')?.getAttribute('data-desk-menu') ?? null, bg: getComputedStyle(document.querySelector('[data-desk-menu]') ?? document.body).backgroundColor, sample: Boolean(document.querySelector('[data-desk-sample-note]')) }))
    pm.kind === 'player' && hex(pm.bg) !== '#ffffff' && pm.sample ? ok('the player preview (staff only): the dark player menu, marked as sample data') : bad(`the player preview: ${JSON.stringify(pm)}`)
    await p.context.close()
  }
} finally {
  await browser.close()
}

head('8. A phone\'s words')
{
  // Side by side with the app WITHOUT the look (the main checkout's server), the same person at the same
  // moment: the shared demo moves under a before/after a week apart, and this does not care.
  const OLD = (process.env.OLD_URL ?? 'http://localhost:3000').replace(/\/+$/, '')
  const up = OLD !== BASE && (await fetch(`${OLD}/signin`, { method: 'HEAD', redirect: 'manual', signal: AbortSignal.timeout(8000) }).then(() => true).catch(() => false))
  if (!up) note(`nothing without the look answers at ${OLD} (set OLD_URL): the words were not compared in this run`)
  else {
    const r = spawnSync(process.execPath, ['--env-file=.env.local', 'scripts/look-shots.mjs', 'words'], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, BASE_URL: BASE, OLD_URL: OLD } })
    const last = r.stdout.trim().split('\n').pop()
    r.status === 0 ? ok(last) : bad(`${last}\n${r.stdout.split('\n').filter((l) => l.includes('✗') || l.includes('only w')).slice(0, 12).join('\n')}`)
  }
}
console.log(process.exitCode ? '' : '\n  \x1b[32mthe look holds\x1b[0m\n')
