// Run: node --env-file=.env.local scripts/test-blocking.mjs
//   (needs the app running — npm run dev, or serve:test)
//
// Block a person in chat (0337; Joey, 7 Dec 2026, for Apple's review).
//
// Sam (a U8 parent) blocks Priya (another U8 parent) and Marcus (the coach).
// The rules first, as the API the browser uses; then a real browser at 375px
// in light and dark, where Sam blocks from a message, sees what is and is
// not hidden, and unblocks in Settings.
//
// Organisations by id, never by name. Joey's own account is not used. Every
// row this makes is removed at the end, and the end checks that it was.
import { mkdirSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import puppeteer from 'puppeteer-core'
import { signInBoth } from './_auth.mjs'
import { resolveBaseUrl } from './_base-url.mjs'

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL
const ref = new URL(URL_).host.split('.')[0]
const admin = createClient(URL_, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const BASE = await resolveBaseUrl()
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const ok = (m) => console.log(`  \x1b[32m✓\x1b[0m ${m}`)
const bad = (m) => { console.log(`  \x1b[31m✗\x1b[0m ${m}`); process.exitCode = 1 }
const head = (m) => console.log(`\n${m}`)
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

const CLUB = '00000000-0000-0000-0000-0000000a0001' // the demo club
const U8 = '00000000-0000-0000-0000-0000000d0008'
const SAM = '00000000-0000-0000-0000-0000000000b1'    // U8 parent: the one who blocks
const PRIYA = '00000000-0000-0000-0000-0000000000b2'  // another U8 parent
const MARCUS = '00000000-0000-0000-0000-0000000000a2' // coach
const STRANGER = '00000000-0000-0000-0000-0000000000c2' // another club altogether
const TAG = 'TEST::block'
const SHOTS = '.cache/shots/blocking'
mkdirSync(SHOTS, { recursive: true })

async function person(id) {
  const { data } = await admin.auth.admin.getUserById(id)
  const signed = data?.user?.email ? await signInBoth(admin, data.user.email) : null
  if (!signed) {
    console.log("  could not sign in — the project's auth rate limit, not a failure")
    process.exit(2)
  }
  return { client: signed.client, session: signed.session, id }
}
const sam = await person(SAM)
const priya = await person(PRIYA)
const marcus = await person(MARCUS)

const { data: u8 } = await admin.from('channels').select('id').eq('team_id', U8).eq('type', 'team').single()
const people = [SAM, PRIYA, MARCUS]
const dmKey = [SAM, MARCUS].sort().join(':')
let madeDm = false

async function tidy() {
  await admin.from('user_blocks').delete().in('blocker_id', people)
  const { data: mine } = await admin.from('messages').select('id').like('body', `${TAG}%`)
  const ids = (mine ?? []).map((m) => m.id)
  if (ids.length) {
    await admin.from('message_reports').delete().in('message_id', ids)
    for (const id of ids) await admin.from('notification_queue').delete().eq('payload->>message_id', id)
    await admin.from('messages').delete().in('id', ids)
  }
}
const post = async (channel, sender, body) => {
  const { data, error } = await admin.from('messages').insert({ academy_id: CLUB, channel_id: channel, sender_id: sender, body }).select('id').single()
  if (error) throw new Error(`could not post "${body}": ${error.message}`)
  return data.id
}
const reads = async (who, channel = u8.id) => {
  const { data } = await who.client.rpc('channel_messages', { p_channel: channel, p_limit: 50 })
  return new Set((data ?? []).map((m) => m.id))
}

await tidy()
const blocksBefore = (await admin.from('user_blocks').select('blocker_id', { count: 'exact', head: true })).count ?? 0

try {
  // The coach and the parent have a private line before anything is blocked.
  const { data: had } = await admin.from('channels').select('id').eq('academy_id', CLUB).eq('type', 'direct').eq('dm_key', dmKey).maybeSingle()
  const { data: dmId, error: dmErr } = await marcus.client.rpc('open_direct_channel', { p_academy: CLUB, p_other: SAM })
  if (dmErr) throw new Error(`the coach could not open a chat with the parent: ${dmErr.message}`)
  madeDm = !had

  const mParent = await post(u8.id, PRIYA, `${TAG} from the other parent`)
  const mCoach = await post(u8.id, MARCUS, `${TAG} from the coach`)
  const mSam = await post(u8.id, SAM, `${TAG} from Sam`)

  head('1. Blocking: who can, and what the answer says')
  {
    const self = await sam.client.rpc('block_person', { p_profile: SAM })
    self.error ? ok(`not yourself: "${self.error.message}"`) : bad('Sam blocked himself')
    const far = await sam.client.rpc('block_person', { p_profile: STRANGER })
    far.error ? ok('not somebody from a club you are not in') : bad('Sam blocked a stranger by id')
    const p = await sam.client.rpc('block_person', { p_profile: PRIYA })
    p.data?.blocked === true && p.data?.staff === false ? ok('a parent blocks another parent') : bad(`blocking a parent: ${JSON.stringify(p.data ?? p.error?.message)}`)
    const c = await sam.client.rpc('block_person', { p_profile: MARCUS })
    c.data?.blocked === true && c.data?.staff === true ? ok('a parent blocks the coach, and is told the coach is staff') : bad(`blocking the coach: ${JSON.stringify(c.data ?? c.error?.message)}`)
    const again = await sam.client.rpc('block_person', { p_profile: PRIYA })
    !again.error ? ok('blocking twice is not an error') : bad(`a second block: ${again.error.message}`)
  }

  head('2. Hidden for the blocker only; the coach stays in the squad chat')
  {
    const s = await reads(sam)
    !s.has(mParent) ? ok("Sam no longer sees the other parent's message") : bad("the blocked parent's message is still shown to Sam")
    s.has(mCoach) ? ok("Sam still sees the coach's message in the squad chat") : bad("the coach's message was hidden in a team chat")
    s.has(mSam) ? ok('and his own') : bad("Sam's own message went missing")
    const p = await reads(priya)
    p.has(mParent) && p.has(mCoach) && p.has(mSam) ? ok('the blocked parent sees everything, as before') : bad('the blocked parent lost a message')
    const m = await reads(marcus)
    m.has(mParent) && m.has(mSam) ? ok('so does the coach') : bad('the coach lost a message')

    const { data: found } = await sam.client.rpc('search_chat', { p_query: TAG, p_academy: CLUB })
    const hits = new Set((found?.messages ?? []).map((x) => x.id))
    !hits.has(mParent) && hits.has(mCoach) ? ok('search finds the coach\'s message and not the blocked parent\'s') : bad(`search: parent ${hits.has(mParent)}, coach ${hits.has(mCoach)}`)

    const later = await post(u8.id, PRIYA, `${TAG} a later one from the other parent`)
    const { data: list } = await sam.client.rpc('my_channels', { p_academy: CLUB })
    const row = (list ?? []).find((c) => c.channel_id === u8.id)
    row && !String(row.last_message_body ?? '').includes('a later one') ? ok(`the chat list previews "${String(row.last_message_body).slice(0, 40)}", not the hidden message`) : bad(`the chat list previews: ${row?.last_message_body}`)
    const { data: plist } = await priya.client.rpc('my_channels', { p_academy: CLUB })
    const prow = (plist ?? []).find((c) => c.channel_id === u8.id)
    String(prow?.last_message_body ?? '').includes('a later one') ? ok('everyone else\'s list previews it') : bad(`another parent's list previews: ${prow?.last_message_body}`)
    const { count: pushes } = await admin.from('notification_queue').select('id', { count: 'exact', head: true }).eq('profile_id', SAM).eq('payload->>message_id', later)
    pushes === 0 ? ok('no push is queued to Sam for it') : bad(`${pushes} pushes queued to Sam for a hidden message`)
    const s2 = await reads(sam)
    !s2.has(later) ? ok('and it is not in his chat') : bad('a later message from the blocked parent is shown')

    // A coach who blocks a parent still reads that parent in the squad chat.
    await marcus.client.rpc('block_person', { p_profile: PRIYA })
    const m2 = await reads(marcus)
    m2.has(mParent) ? ok("a coach who blocks a parent still reads them in the squad he runs") : bad('a coach hid a parent in his own squad chat')
    await marcus.client.rpc('unblock_person', { p_profile: PRIYA })
  }

  head('3. The blocks are the blocker\'s own')
  {
    const { data: theirs } = await priya.client.from('user_blocks').select('blocked_id')
    ;(theirs ?? []).length === 0 ? ok('the blocked parent cannot read that she is blocked') : bad('a blocked person read the block')
    const ins = await priya.client.from('user_blocks').insert({ blocker_id: SAM, blocked_id: PRIYA })
    ins.error ? ok('nobody writes a block for somebody else') : bad('a block was written directly')
    await priya.client.from('user_blocks').delete().eq('blocker_id', SAM)
    const { count } = await admin.from('user_blocks').select('blocker_id', { count: 'exact', head: true }).eq('blocker_id', SAM)
    count === 2 ? ok('or removes one') : bad(`Sam has ${count} blocks after another person's delete`)
    const { data: mine } = await sam.client.rpc('my_blocks')
    ;(mine ?? []).length === 2 && mine.every((r) => r.full_name) ? ok(`Sam's list names both: ${mine.map((r) => r.full_name).join(', ')}`) : bad(`my_blocks: ${JSON.stringify(mine)}`)
  }

  head('4. The private line is closed in the database')
  {
    const o = await marcus.client.rpc('open_direct_channel', { p_academy: CLUB, p_other: SAM })
    o.error?.message === "You can't message this person." ? ok(`the blocked coach cannot open a chat: "${o.error.message}" (no word of a block)`) : bad(`the coach opening a chat: ${o.error?.message ?? 'allowed'}`)
    const w = await marcus.client.from('messages').insert({ academy_id: CLUB, channel_id: dmId, sender_id: MARCUS, body: `${TAG} dm from the coach` })
    w.error ? ok('nor post into the chat they already had, written straight to the table') : bad('the blocked coach posted into the private chat')
    const mine = await sam.client.from('messages').insert({ academy_id: CLUB, channel_id: dmId, sender_id: SAM, body: `${TAG} dm from Sam` })
    mine.error && /Unblock/.test(mine.error.message) ? ok(`Sam cannot either, and is told how: "${mine.error.message}"`) : bad(`Sam posting to a person he blocked: ${mine.error?.message ?? 'allowed'}`)
    const { data: card } = await marcus.client.rpc('member_contact', { p_academy: CLUB, p_profile: SAM })
    card?.[0]?.can_dm === false ? ok('the coach is not offered "Message" on the parent\'s card') : bad(`can_dm for the coach: ${card?.[0]?.can_dm}`)
    const t = await marcus.client.from('messages').insert({ academy_id: CLUB, channel_id: u8.id, sender_id: MARCUS, body: `${TAG} the coach still posts to the squad` })
    !t.error ? ok('the coach still posts in the squad chat') : bad(`the coach in the squad chat: ${t.error.message}`)
  }

  head('5. A report still goes, both ways')
  {
    const r = await sam.client.rpc('report_message', { p_message: mParent, p_reason: 'bullying', p_note: `${TAG} report` })
    r.data && !r.error ? ok("Sam reports the blocked parent's message, though it is hidden from him") : bad(`reporting a blocked person: ${r.error?.message}`)
    const r2 = await priya.client.rpc('report_message', { p_message: mSam, p_reason: 'safeguarding', p_note: `${TAG} report` })
    r2.data && !r2.error ? ok("the blocked parent reports Sam's message") : bad(`a blocked person reporting: ${r2.error?.message}`)
    const { count } = await admin.from('message_reports').select('id', { count: 'exact', head: true }).in('message_id', [mParent, mSam])
    count === 2 ? ok('both are in the Welfare officer\'s queue') : bad(`${count} reports reached the queue`)
    await admin.from('message_reports').delete().in('message_id', [mParent, mSam])
  }

  // Back to nothing blocked, for the browser to do it by hand.
  await admin.from('user_blocks').delete().in('blocker_id', people)

  head('6. In the browser at 375px, light and dark')
  const cookieFor = (p) => ({ name: `sb-${ref}-auth-token`, value: 'base64-' + Buffer.from(JSON.stringify(p.session)).toString('base64'), domain: new URL(BASE).hostname, path: '/', httpOnly: false, secure: false, sameSite: 'Lax' })
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--disable-gpu'] })
  try {
    const open = async (who, path) => {
      const page = await browser.newPage()
      await page.setViewport({ width: 375, height: 812, deviceScaleFactor: 1, hasTouch: true, isMobile: true })
      await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }])
      await page.setCookie(cookieFor(who))
      await page.evaluateOnNewDocument((org) => { try { localStorage.setItem('squadroom.org', org) } catch {} }, CLUB)
      await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle2', timeout: 60000 })
      return page
    }
    const shows = (page, text) => page.evaluate((t) => document.body.innerText.includes(t), text)
    const until = async (fn, ms = 15000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await wait(300) } return false }
    const wide = (page) => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
    // Press the button with this attribute on the bubble that holds this text.
    const pressOn = (page, text, attr) => page.evaluate((t, a) => {
      const bubble = [...document.querySelectorAll('[data-swipe-reply]')].find((b) => b.textContent.includes(t))
      const btn = bubble?.querySelector(a)
      if (!btn) return false
      btn.click()
      return true
    }, text, attr)
    const both = async (page, name) => {
      for (const scheme of ['light', 'dark']) {
        await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: scheme }])
        await wait(250)
        await page.screenshot({ path: `${SHOTS}/${name}-${scheme}.png` })
        if (await wide(page)) bad(`${name} (${scheme}) scrolls sideways at 375px`)
      }
      await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }])
    }

    const chat = await open(sam, `/chat/${u8.id}`)
    await chat.waitForSelector('textarea', { timeout: 45000 })
    ;(await until(() => shows(chat, `${TAG} from the other parent`))) ? ok('before: Sam sees the other parent\'s message') : bad('the test message never appeared')

    ;(await pressOn(chat, `${TAG} from the other parent`, '[data-block]')) ? ok('"Block" is under the message, beside Report') : bad('no Block under another person\'s message')
    const ownHasBlock = await chat.evaluate((t) => !![...document.querySelectorAll('[data-swipe-reply]')].find((b) => b.textContent.includes(t))?.querySelector('[data-block]'), `${TAG} from Sam`)
    !ownHasBlock ? ok('and not under his own') : bad('Block is offered on his own message')
    await chat.waitForSelector('[data-block-sheet]', { timeout: 8000 })
    const sheet = await chat.$eval('[data-block-sheet]', (el) => el.innerText)
    ;/not told/.test(sheet) && /Report/.test(sheet) && /unblock/i.test(sheet) ? ok('the sheet says what a block does, that nobody is told, and that Report is separate') : bad(`the sheet reads: ${sheet.slice(0, 200)}`)
    await both(chat, 'block-sheet')
    await chat.click('[data-block-confirm]')
    await chat.waitForSelector('[data-block-done]', { timeout: 10000 })
    ;(await chat.$('[data-block-staff]')) === null ? ok('blocked; no staff note for a parent') : bad('a parent was described as staff')
    await chat.evaluate(() => [...document.querySelectorAll('[data-block-done] button')].at(-1).click())
    ;(await until(async () => !(await shows(chat, `${TAG} from the other parent`)))) ? ok('her messages leave the chat at once, without a reload') : bad('the blocked parent\'s message stayed on screen')
    ;(await shows(chat, `${TAG} from the coach`)) ? ok('the coach\'s message is still there') : bad('the coach\'s message went too')

    await pressOn(chat, `${TAG} from the coach`, '[data-block]')
    await chat.waitForSelector('[data-block-confirm]', { timeout: 8000 })
    await chat.click('[data-block-confirm]')
    await chat.waitForSelector('[data-block-staff]', { timeout: 10000 })
    ok(`blocking the coach says so: "${(await chat.$eval('[data-block-staff]', (el) => el.innerText)).slice(0, 70)}…"`)
    await both(chat, 'block-done-staff')
    await chat.evaluate(() => [...document.querySelectorAll('[data-block-done] button')].at(-1).click())
    await wait(1500)
    ;(await shows(chat, `${TAG} from the coach`)) ? ok('and his messages stay in the squad chat') : bad('a blocked coach was hidden in the team chat')

    // The coach's card, from his name: Unblock, and no private message.
    await chat.evaluate((t) => [...document.querySelectorAll('[data-swipe-reply]')].find((b) => b.textContent.includes(t))?.querySelector('button')?.click(), `${TAG} from the coach`)
    ;(await until(async () => !!(await chat.$('[data-contact-unblock]')), 10000)) ? ok('the coach\'s card offers Unblock') : bad('no Unblock on a blocked person\'s card')
    !(await shows(chat, 'Message in Squadroom')) ? ok('and no "Message in Squadroom"') : bad('the card still offers a private message')
    await both(chat, 'contact-blocked')
    await chat.close()

    // The blocked coach's side: nothing says so, and no private message.
    const coachChat = await open(marcus, `/chat/${u8.id}`)
    await coachChat.waitForSelector('textarea', { timeout: 45000 })
    await until(() => shows(coachChat, `${TAG} from Sam`))
    await coachChat.evaluate((t) => [...document.querySelectorAll('[data-swipe-reply]')].find((b) => b.textContent.includes(t))?.querySelector('button')?.click(), `${TAG} from Sam`)
    ;(await until(async () => !!(await coachChat.$('[data-contact-block]')), 10000)) ? ok('the blocked coach opens Sam\'s card and it looks as it always did') : bad('the coach could not open the card')
    !(await shows(coachChat, 'Message in Squadroom')) ? ok('with no "Message in Squadroom" to press') : bad('the blocked coach is offered a private message')
    !(await shows(coachChat, 'blocked')) ? ok('and nothing on it says he is blocked') : bad('the card tells the coach he is blocked')
    await coachChat.close()

    // Settings: the list, and the way back.
    const settings = await open(sam, '/settings/security')
    await settings.waitForSelector('[data-blocked-row]', { timeout: 30000 })
    const names = await settings.$$eval('[data-blocked-row]', (els) => els.map((e) => e.innerText.replace(/\s+/g, ' ')))
    names.length === 2 ? ok(`Settings lists both: ${names.join(' | ')}`) : bad(`Settings lists ${names.length}`)
    await settings.$eval('[data-blocked-people]', (el) => el.scrollIntoView({ block: 'center' }))
    await both(settings, 'settings-blocked')
    for (let i = 0; i < 2; i++) {
      await settings.click('[data-unblock]')
      await until(async () => (await settings.$$('[data-blocked-row]')).length === 1 - i, 10000)
    }
    ;(await settings.$('[data-blocked-none]')) ? ok('Unblock, twice: "You haven\'t blocked anyone."') : bad('the list did not empty')
    await settings.close()

    const after = await open(sam, `/chat/${u8.id}`)
    await after.waitForSelector('textarea', { timeout: 45000 })
    ;(await until(() => shows(after, `${TAG} from the other parent`))) ? ok('back in the chat, her messages are there again') : bad('unblocking did not bring the messages back')
    await after.close()
  } finally {
    await browser.close()
  }

  head('7. Unblocked: everything as it was')
  {
    const s = await reads(sam)
    s.has(mParent) && s.has(mCoach) ? ok('Sam reads everyone again') : bad('a message is still hidden after unblocking')
    const w = await marcus.client.from('messages').insert({ academy_id: CLUB, channel_id: dmId, sender_id: MARCUS, body: `${TAG} dm after unblocking` })
    !w.error ? ok('the coach can message him privately again') : bad(`after unblocking: ${w.error.message}`)
    const { data: card } = await marcus.client.rpc('member_contact', { p_academy: CLUB, p_profile: SAM })
    card?.[0]?.can_dm === true ? ok('and is offered "Message" again') : bad('can_dm did not come back')
  }
} catch (e) {
  bad(`stopped: ${e.message}`)
} finally {
  await tidy()
  if (madeDm) {
    const { data: dm } = await admin.from('channels').select('id').eq('academy_id', CLUB).eq('type', 'direct').eq('dm_key', dmKey).maybeSingle()
    if (dm) {
      await admin.from('messages').delete().eq('channel_id', dm.id)
      await admin.from('channel_members').delete().eq('channel_id', dm.id)
      await admin.from('channels').delete().eq('id', dm.id)
    }
  }
  head('8. The demo is as it was found')
  const { count: left } = await admin.from('messages').select('id', { count: 'exact', head: true }).like('body', `${TAG}%`)
  const { count: blocks } = await admin.from('user_blocks').select('blocker_id', { count: 'exact', head: true })
  const { count: dms } = await admin.from('channels').select('id', { count: 'exact', head: true }).eq('academy_id', CLUB).eq('type', 'direct').eq('dm_key', dmKey)
  left === 0 ? ok('no test message left') : bad(`${left} test messages left`)
  blocks === blocksBefore ? ok(`no block left (${blocks})`) : bad(`${blocks} blocks, ${blocksBefore} before`)
  !madeDm || dms === 0 ? ok('the private chat made for the test is gone') : bad('the test\'s private chat is still there')
}
