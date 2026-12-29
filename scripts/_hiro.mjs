// What every Coach Pro suite needs (hiro items 28–35), in one place: the
// demo's people signed in, the club's switches held as the suite wants them
// and put back, the team's Coach Pro lent and taken back, Marcus's clearance,
// a browser page at 375px as one of them, and screenshots in both themes.
//
//   const h = await hiro({ item: '28', hold: { safety_gates: true, concussion_standdown: false } })
//   try { … h.check(cond, 'what is true') … } catch (e) { h.stopped(e) } finally { await h.finish() }
//
// Demo organisations only; everything it changes it puts back.
import { createClient } from '@supabase/supabase-js'
import puppeteer from 'puppeteer-core'
import { mkdirSync } from 'node:fs'
import { signInBoth } from './_auth.mjs'
import { resolveBaseUrl } from './_base-url.mjs'
import { lendCoachPro } from './_coach-pro.mjs'
import { DEMO_ACADEMY } from './_orgs.mjs'

export const U8 = '00000000-0000-0000-0000-0000000d0008'
export const U10 = '00000000-0000-0000-0000-0000000d0010'
export const U12 = '00000000-0000-0000-0000-0000000d0012'
export const OWNER = '00000000-0000-0000-0000-0000000000a1'
export const MARCUS = '00000000-0000-0000-0000-0000000000a2' // coaches U8
export const SAM = '00000000-0000-0000-0000-0000000000b1' // parent of Leo and Zoe
export const LEO = '00000000-0000-0000-0000-0000000e0001'
export const ZOE = '00000000-0000-0000-0000-0000000e0006'
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

export async function hiro({ item, hold = {}, team = U8, people = {} }) {
  const BASE = await resolveBaseUrl()
  const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL
  const ref = URL_.split('//')[1].split('.')[0]
  const admin = createClient(URL_, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
  const anon = createClient(URL_, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } })
  const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
  const SHOTS = process.env.SHOTS !== '0'
  if (SHOTS) mkdirSync('.shots/hiro', { recursive: true })
  let passed = 0, failed = 0
  const ok = (m) => { passed++; console.log(`  \x1b[32m✓\x1b[0m ${m}`) }
  const bad = (m) => { failed++; console.log(`  \x1b[31m✗\x1b[0m ${m}`); process.exitCode = 1 }
  const check = (cond, yes, no) => (cond ? ok(yes) : bad(no ? `${yes} — ${no}` : yes))
  const head = (m) => console.log(`\n${m}`)

  const who = { coach: 'p61400000002@squadroom.invalid', parent: 'p61400000011@squadroom.invalid', parent2: 'p61400000012@squadroom.invalid', other: 'p61400000091@squadroom.invalid', owner: 'head@squadroom-demo.test', ...people }
  const signed = {}
  for (const [k, email] of Object.entries(who)) {
    if (!email) continue
    signed[k] = await signInBoth(admin, email)
    if (!signed[k]) { console.log("  could not sign in — the project's auth rate limit, not a failure"); process.exit(2) }
  }

  // As found.
  const { data: cl } = await admin.from('staff_clearances').select('id').eq('academy_id', DEMO_ACADEMY).eq('profile_id', MARCUS).maybeSingle()
  const addedClearance = !cl
  if (addedClearance) await admin.from('staff_clearances').insert({ academy_id: DEMO_ACADEMY, profile_id: MARCUS, kind: 'wwcc', number: 'WWC0000001E', outcome: 'cleared', expires_on: new Date(Date.now() + 400 * 864e5).toISOString().slice(0, 10), verified_by: OWNER })
  const keys = Object.keys(hold)
  const had = new Set(((await admin.from('academy_extras').select('feature').eq('academy_id', DEMO_ACADEMY).in('feature', keys.length ? keys : ['-'])).data ?? []).map((r) => r.feature))
  const setSwitch = async (feature, on) => {
    if (on) await admin.from('academy_extras').upsert({ academy_id: DEMO_ACADEMY, feature }, { onConflict: 'academy_id,feature', ignoreDuplicates: true })
    else await admin.from('academy_extras').delete().eq('academy_id', DEMO_ACADEMY).eq('feature', feature)
  }
  const holdAll = async () => { for (const [f, on] of Object.entries(hold)) await setSwitch(f, on) }
  const proWas = {}
  const backs = {}
  const lend = async (t = team) => {
    if (backs[t]) return
    if (!(t in proWas)) proWas[t] = (await admin.from('team_coach_pro').select('*').eq('team_id', t).maybeSingle()).data
    const back = await lendCoachPro(admin, t)
    backs[t] = async () => { await back(); await admin.from('team_coach_pro').delete().eq('team_id', t); if (proWas[t]) await admin.from('team_coach_pro').insert(proWas[t]); delete backs[t] }
  }
  const unlend = async (t = team) => { if (backs[t]) await backs[t]() }

  let browser = null
  async function open(person, path, { width = 375, height = 812 } = {}) {
    browser ??= await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--disable-gpu'] })
    const context = await browser.createBrowserContext()
    const page = await context.newPage()
    await page.setViewport({ width, height, deviceScaleFactor: 2 })
    await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }])
    if (person) await page.setCookie({ name: `sb-${ref}-auth-token`, value: 'base64-' + Buffer.from(JSON.stringify(person.session)).toString('base64'), domain: 'localhost', path: '/' })
    await page.evaluateOnNewDocument((org) => { try { localStorage.setItem('squadroom.org', org) } catch {} }, DEMO_ACADEMY)
    await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle2', timeout: 90000 })
    return { context, page }
  }
  const tap = (page, sel) => page.$eval(sel, (el) => { el.scrollIntoView({ block: 'center' }); el.click() })
  const text = (page, sel = 'body') => page.$eval(sel, (el) => el.innerText.replace(/\s+/g, ' ')).catch(() => '')
  const fits = (page) => page.evaluate(() => document.scrollingElement.scrollWidth <= window.innerWidth + 1)
  const shot = async (page, name, full = false) => {
    if (!SHOTS) return
    for (const scheme of ['light', 'dark']) {
      await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: scheme }])
      await sleep(250)
      await page.screenshot({ path: `.shots/hiro/${item}-${name}-${scheme}.png`, fullPage: full })
    }
    await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }])
  }
  /** Type into a controlled input the way a person does. */
  const type = async (page, sel, value) => {
    await page.$eval(sel, (el) => { el.scrollIntoView({ block: 'center' }); el.focus() })
    await page.type(sel, String(value))
  }

  const tidies = []
  /**
   * A squad of its own in the demo club (hiro Part 2): Marcus coaches it, Sam is a parent in it with one child, and
   * nobody else is in it. Joey's own account coaches the demo's real squads, so anything that tells "the squad"
   * — a room, an alert, a vote, a duty — is aimed here and never at U8. Wiped before and after.
   */
  const squad = async (tag, { kids = ['Ada Probe', 'Bea Probe', 'Cy Probe'], age = 8 } = {}) => {
    const name = `TEST:: ${tag}`
    const wipe = async () => {
      const { data: ts } = await admin.from('teams').select('id').eq('academy_id', DEMO_ACADEMY).eq('name', name)
      for (const t of ts ?? []) {
        const ids = async (table) => ((await admin.from(table).select('id').eq('team_id', t.id)).data ?? []).map((r) => r.id)
        const evs = await ids('events'), chs = await ids('channels'), pls = await ids('players')
        for (const id of evs) {
          await admin.from('notification_queue').delete().eq('payload->>event_id', id)
          await admin.from('activity_log').delete().eq('subject_id', id)
        }
        if (chs.length) {
          for (const id of chs) await admin.from('notification_queue').delete().eq('payload->>channel_id', id)
          const { data: ms } = await admin.from('messages').select('id').in('channel_id', chs)
          const mids = (ms ?? []).map((m) => m.id)
          if (mids.length) await admin.from('deleted_message_archive').delete().in('message_id', mids)
          await admin.from('messages').delete().in('channel_id', chs)
          if (mids.length) await admin.from('deleted_message_archive').delete().in('message_id', mids)
          await admin.from('channel_members').delete().in('channel_id', chs)
        }
        if (evs.length) await admin.from('events').delete().in('id', evs)
        if (chs.length) await admin.from('channels').delete().in('id', chs)
        if (pls.length) {
          await admin.from('notification_queue').delete().in('payload->>player_login', pls)
          await admin.from('player_logins').delete().in('player_id', pls)
          await admin.from('player_guardians').delete().in('player_id', pls)
          await admin.from('players').delete().in('id', pls)
        }
        await admin.from('team_members').delete().eq('team_id', t.id)
        await admin.from('activity_log').delete().eq('subject_id', t.id)
        const { error } = await admin.from('teams').delete().eq('id', t.id)
        if (error) console.error(`  the squad "${name}" was not removed: ${error.message}`)
      }
    }
    await wipe()
    tidies.push(wipe)
    const { data: t, error } = await admin.from('teams').insert({ academy_id: DEMO_ACADEMY, name, age_group: 'U9', season: '2026', created_by: MARCUS }).select('id').single()
    if (error) throw new Error(`the test squad: ${error.message}`)
    const m = await admin.from('team_members').upsert([{ academy_id: DEMO_ACADEMY, team_id: t.id, profile_id: MARCUS, role: 'coach' }, { academy_id: DEMO_ACADEMY, team_id: t.id, profile_id: SAM, role: 'parent' }], { onConflict: 'team_id,profile_id', ignoreDuplicates: true })
    if (m.error) throw new Error(`the test squad's people: ${m.error.message}`)
    const dob = new Date(Date.now() - (age * 365.25 + 40) * 864e5).toISOString().slice(0, 10)
    const { data: ps, error: pe } = await admin.from('players').insert(kids.map((full_name) => ({ academy_id: DEMO_ACADEMY, team_id: t.id, full_name, dob }))).select('id, full_name')
    if (pe) throw new Error(`the test squad's players: ${pe.message}`)
    const players = kids.map((k) => ps.find((p) => p.full_name === k))
    const g = await admin.from('player_guardians').insert({ academy_id: DEMO_ACADEMY, player_id: players[0].id, profile_id: SAM, relationship: 'parent', is_primary: true })
    if (g.error) throw new Error(`the test squad's family: ${g.error.message}`)
    // Joey's account is in nothing here: checked, because everything below leans on it.
    const { data: joey } = await admin.from('team_members').select('profile_id').eq('team_id', t.id).eq('profile_id', OWNER)
    if (joey?.length) throw new Error('the test squad has the owner\'s own account in it')
    return { id: t.id, name, players, wipe }
  }
  /** A game (or a session) for a squad, `minutes` from now (negative: already started). */
  const game = async (teamId, title, minutes, extra = {}) => {
    const t0 = Math.floor((Date.now() + minutes * 60e3) / 1000) * 1000
    const { data, error } = await admin.from('events').insert({ academy_id: DEMO_ACADEMY, team_id: teamId, type: 'match', title, opponent: 'Probe FC', venue: 'Test Oval', starts_at: new Date(t0).toISOString(), ends_at: new Date(t0 + 3600e3).toISOString(), created_by: MARCUS, ...extra }).select('id').single()
    if (error) throw new Error(`the test game: ${error.message}`)
    return data.id
  }
  /** What is waiting to be sent to a person, of a kind. */
  const queued = async (kind, profileId) => ((await admin.from('notification_queue').select('id, title, body, url, payload, profile_id').eq('kind', kind).eq('profile_id', profileId)).data ?? [])
  const finish = async () => {
    if (browser) await browser.close().catch(() => {})
    for (const t of tidies) await t().catch((e) => console.error('tidy:', e.message))
    for (const t of Object.keys(backs)) await backs[t]()
    for (const f of keys) await setSwitch(f, had.has(f))
    if (addedClearance) await admin.from('staff_clearances').delete().eq('academy_id', DEMO_ACADEMY).eq('profile_id', MARCUS).eq('number', 'WWC0000001E')
    console.log(`\n${failed === 0 ? '\x1b[32m' : '\x1b[31m'}${passed} passed, ${failed} failed\x1b[0m`)
  }
  const stopped = (e) => { bad(`stopped: ${e.message}`); console.error(e) }
  /** True when the call was refused for who is asking (42501), or answered nothing. */
  const refused = (r) => r.error?.code === '42501'
  const refusedOrEmpty = (r) => Boolean(r.error) || r.data == null || (Array.isArray(r.data) && r.data.length === 0)

  return { BASE, admin, anon, ...signed, ok, bad, check, head, setSwitch, holdAll, lend, unlend, open, tap, text, fits, shot, type, tidies, finish, stopped, refused, refusedOrEmpty, team, DEMO_ACADEMY, squad, game, queued }
}
