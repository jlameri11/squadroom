// Run: node --env-file=.env.local scripts/test-people-04-player-highlights.mjs
//   (needs the app running; BASE_URL=http://localhost:3105 in the people worktree)
//
// Player highlights (Joey's master brief, 22 Dec 2026, Agent 5 part d; 0580).
// Joey's list — a clip is visible only to the player, their parents and the
// staff; coach feedback is visible to parents; a coach can remove — then the
// rest of his sentences: two ways to make one, sixty seconds, the tags, the
// coach's review, share with the team, hide, report to the Welfare officer,
// under-13s through the parent, and the reel behind Analysis Pro.
//
// VISIBILITY IS PROVEN ON THE TABLE AND ON THE FILE, as each person's own
// session, not on a screen: a hidden button is not a rule.
//
// Two made-up players in the demo club's U8 (TAG in their names), one
// throwaway teenager's account, real video bytes made in a browser (a few
// seconds of a moving square). Everything is removed at the end; the club's
// switches and Coach Pro are put back as found.
import { mkdirSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import puppeteer from 'puppeteer-core'
import { signInBoth } from './_auth.mjs'
import { createAccount, deleteAccount, accountId } from './_account.mjs'
import { resolveBaseUrl } from './_base-url.mjs'
import { lendCoachPro } from './_coach-pro.mjs'
import { DEMO_ACADEMY } from './_orgs.mjs'

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL
const PUB = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
const ref = new URL(URL_).host.split('.')[0]
const admin = createClient(URL_, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const anon = createClient(URL_, PUB, { auth: { persistSession: false } })
const BASE = await resolveBaseUrl()
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const ok = (m) => console.log(`  \x1b[32m✓\x1b[0m ${m}`)
const bad = (m) => { console.log(`  \x1b[31m✗\x1b[0m ${m}`); process.exitCode = 1 }
const note = (m) => console.log(`  \x1b[2m· ${m}\x1b[0m`)
const check = (cond, yes, no) => (cond ? ok(yes) : bad(`${yes}${no ? ` — ${typeof no === 'string' ? no : JSON.stringify(no)}` : ''}`))
const head = (m) => console.log(`\n${m}`)
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const refused = (r) => Boolean(r.error)

const U8 = '00000000-0000-0000-0000-0000000d0008'
const SAM = '00000000-0000-0000-0000-0000000000b1'      // parent of the made-up players
const PRIYA = '00000000-0000-0000-0000-0000000000b2'    // another family in the same squad
const MARCUS = '00000000-0000-0000-0000-0000000000a2'   // the squad's coach
const STRANGER = '00000000-0000-0000-0000-0000000000c2' // another club
const OWNER_EMAIL = 'head@squadroom-demo.test'
const TEEN_EMAIL = 'people.highlight.teen@squadroom-demo.test'
const TAG = 'TESTHL'
const SHOTS = '.shots/highlights'
mkdirSync(SHOTS, { recursive: true })
const yearsAgo = (y) => { const d = new Date(); d.setFullYear(d.getFullYear() - y); return d.toISOString().slice(0, 10) }

async function person(id) {
  const { data } = await admin.auth.admin.getUserById(id)
  const signed = data?.user?.email ? await signInBoth(admin, data.user.email) : null
  if (!signed) { console.log("  could not sign in — the project's auth rate limit, not a failure"); process.exit(2) }
  return { client: signed.client, session: signed.session, id }
}
const FEATURES = ['match_video', 'player_accounts']
const { data: hadExtras } = await admin.from('academy_extras').select('*').eq('academy_id', DEMO_ACADEMY).in('feature', FEATURES)
const feature = (key, on) => on
  ? admin.from('academy_extras').upsert({ academy_id: DEMO_ACADEMY, feature: key }, { onConflict: 'academy_id,feature', ignoreDuplicates: true })
  : admin.from('academy_extras').delete().eq('academy_id', DEMO_ACADEMY).eq('feature', key)
let takeBackPro = null

async function tidy() {
  const { data: players } = await admin.from('players').select('id').eq('academy_id', DEMO_ACADEMY).like('full_name', `${TAG}%`)
  const ids = (players ?? []).map((p) => p.id)
  if (ids.length) {
    const { data: hs } = await admin.from('player_highlights').select('id, storage_path').in('player_id', ids)
    for (const h of hs ?? []) {
      await admin.from('notification_queue').delete().eq('payload->>highlight_id', h.id)
      const { data: reps } = await admin.from('highlight_reports').select('report_id').eq('highlight_id', h.id)
      for (const r of reps ?? []) { await admin.from('notification_queue').delete().eq('payload->>report_id', r.report_id); await admin.from('conduct_reports').delete().eq('id', r.report_id) }
    }
    await admin.from('player_highlights').delete().in('player_id', ids)
    for (const id of ids) {
      const { data: files } = await admin.storage.from('player-highlights').list(`${DEMO_ACADEMY}/${id}`)
      if (files?.length) await admin.storage.from('player-highlights').remove(files.map((f) => `${DEMO_ACADEMY}/${id}/${f.name}`))
    }
    await admin.from('player_clips').delete().in('player_id', ids)
    await admin.from('notification_queue').delete().in('payload->>player_login', ids)
    await admin.from('player_logins').delete().in('player_id', ids)
    await admin.from('player_guardians').delete().in('player_id', ids)
  }
  const teen = await accountId(admin, TEEN_EMAIL).catch(() => null)
  if (teen) {
    await admin.from('notification_queue').delete().eq('profile_id', teen)
    await admin.from('team_members').delete().eq('profile_id', teen)
    await admin.from('academy_members').delete().eq('profile_id', teen)
  }
  if (ids.length) await admin.from('players').delete().in('id', ids)
  await admin.from('conduct_reports').delete().eq('academy_id', DEMO_ACADEMY).like('description', `%${TAG}%`)
  const { data: evs } = await admin.from('events').select('id').eq('academy_id', DEMO_ACADEMY).like('title', `${TAG}%`)
  for (const e of evs ?? []) {
    const { data: files } = await admin.storage.from('match-videos').list(`${DEMO_ACADEMY}/${e.id}`)
    if (files?.length) await admin.storage.from('match-videos').remove(files.map((f) => `${DEMO_ACADEMY}/${e.id}/${f.name}`))
    await admin.from('notification_queue').delete().eq('payload->>event_id', e.id)
  }
  await admin.from('events').delete().eq('academy_id', DEMO_ACADEMY).like('title', `${TAG}%`)
  await deleteAccount(admin, TEEN_EMAIL)
  if (takeBackPro) { await takeBackPro(); takeBackPro = null }
  await admin.from('academy_extras').delete().eq('academy_id', DEMO_ACADEMY).in('feature', FEATURES)
  for (const row of hadExtras ?? []) await admin.from('academy_extras').insert(row)
}

await tidy()
let browser
try {
  const sam = await person(SAM)
  const priya = await person(PRIYA)
  const marcus = await person(MARCUS)
  const stranger = await person(STRANGER)
  const ownerSigned = await signInBoth(admin, OWNER_EMAIL)
  const owner = { client: ownerSigned.client, session: ownerSigned.session, id: ownerSigned.session.user.id }
  // A parent whose child is in ANOTHER squad of the same club.
  const { data: otherGuardian } = await admin.from('player_guardians').select('profile_id, players!inner(team_id, academy_id)').eq('players.academy_id', DEMO_ACADEMY).neq('players.team_id', U8).not('profile_id', 'in', `(${SAM},${PRIYA},${MARCUS},${owner.id})`).limit(40)
  const { data: u8members } = await admin.from('team_members').select('profile_id').eq('team_id', U8)
  const inU8 = new Set((u8members ?? []).map((m) => m.profile_id))
  const otherId = (otherGuardian ?? []).map((g) => g.profile_id).find((id) => !inU8.has(id))
  const otherSquad = otherId ? await person(otherId) : null

  const mk = async (name, dob) => {
    const { data, error } = await admin.from('players').insert({ academy_id: DEMO_ACADEMY, team_id: U8, full_name: `${TAG} ${name}`, dob }).select('id').single()
    if (error) throw new Error(error.message)
    await admin.from('player_guardians').insert({ academy_id: DEMO_ACADEMY, player_id: data.id, profile_id: SAM, relationship: 'parent' })
    return data.id
  }
  const KID = await mk('Kid', yearsAgo(9))     // under 13: the parent makes the highlight
  const TEENP = await mk('Teen', yearsAgo(14)) // 14: their own login
  const { data: game } = await admin.from('events').insert({ academy_id: DEMO_ACADEMY, team_id: U8, type: 'match', title: `${TAG} v Rovers`, opponent: 'Rovers', starts_at: new Date(Date.now() - 3 * 864e5).toISOString(), venue: 'ELS Hall, test only', created_by: owner.id }).select('id').single()
  const { data: otherTeam } = await admin.from('teams').select('id').eq('academy_id', DEMO_ACADEMY).neq('id', U8).eq('status', 'active').limit(1).single()
  const { data: otherGame } = await admin.from('events').insert({ academy_id: DEMO_ACADEMY, team_id: otherTeam.id, type: 'match', title: `${TAG} other squad`, starts_at: new Date(Date.now() - 4 * 864e5).toISOString(), created_by: owner.id }).select('id').single()

  // Real video bytes, made in a browser: a few seconds of a moving square.
  browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] })
  const studio = await browser.newPage()
  await studio.goto(`${BASE}/terms`, { waitUntil: 'domcontentloaded' })
  const record = (seconds, w, h, bps) => studio.evaluate(async (seconds, w, h, bps) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h
    const ctx = c.getContext('2d')
    const rec = new MediaRecorder(c.captureStream(30), { mimeType: 'video/webm;codecs=vp8', videoBitsPerSecond: bps })
    const chunks = []
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data)
    const done = new Promise((r) => (rec.onstop = r))
    const t0 = performance.now()
    rec.start(200)
    await new Promise((stop) => {
      const draw = () => {
        const t = (performance.now() - t0) / 1000
        // Noise as well as the square, so the file is as heavy as its bitrate allows.
        const img = ctx.createImageData(w, h)
        for (let i = 0; i < img.data.length; i += 4) { const v = (Math.random() * 255) | 0; img.data[i] = v; img.data[i + 1] = (v * 7) & 255; img.data[i + 2] = 255 - v; img.data[i + 3] = 255 }
        ctx.putImageData(img, 0, 0)
        ctx.fillStyle = '#fff'; ctx.fillRect((t * 80) % w, h / 2 - 20, 40, 40)
        if (t < seconds) requestAnimationFrame(draw); else stop()
      }
      draw()
    })
    rec.stop(); await done
    const blob = new Blob(chunks, { type: 'video/webm' })
    const buf = new Uint8Array(await blob.arrayBuffer())
    let s = ''; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000))
    return btoa(s)
  }, seconds, w, h, bps)
  const clipBytes = Buffer.from(await record(3, 320, 180, 400_000), 'base64')
  check(clipBytes.length > 2000, `a real clip was made for the test (${Math.round(clipBytes.length / 1024)} KB of video)`)
  const upload = (who, path, bytes = clipBytes, type = 'video/webm') => who.client.storage.from('player-highlights').upload(path, bytes, { contentType: type, upsert: false })
  const pathFor = (player, name = `${TAG}-${Math.random().toString(36).slice(2)}.webm`) => `${DEMO_ACADEMY}/${player}/${name}`
  const make = (who, player, data) => who.client.rpc('make_highlight', { p_player: player, p_data: data })
  const rows = async (who, id) => (await who.client.from('player_highlights').select('id').eq('id', id)).data ?? []
  const signs = async (who, path, bucket = 'player-highlights') => { const r = await who.client.storage.from(bucket).createSignedUrl(path, 60); return Boolean(r.data?.signedUrl) }

  // ---------------------------------------------------------------- 1
  head('1. The club\'s Match video switch: off, there are no highlights')
  await feature('match_video', false)
  {
    const p = pathFor(KID)
    const up = await upload(sam, p)
    check(refused(up), 'off: the bucket refuses a clip')
    const m = await make(sam, KID, { source: 'upload', storage_path: p, duration_ms: 3000, kind: 'goal' })
    check(refused(m), `off: the database refuses a highlight ("${m.error?.message}")`)
    const { data: mine } = await sam.client.rpc('my_highlights', { p_academy: DEMO_ACADEMY })
    check(mine?.on === false && mine.players.length === 0, 'off: "My highlights" says the club has not added it')
    const { data: rev } = await marcus.client.rpc('highlights_to_review', { p_academy: DEMO_ACADEMY })
    check(rev?.count === 0, 'off: the coach has nothing to review')
  }
  await feature('match_video', true)

  // ---------------------------------------------------------------- 2
  head('2. Upload a clip: whose it is to make, sixty seconds, the cap')
  const path1 = pathFor(KID)
  let H
  {
    const wrongFolder = await upload(priya, pathFor(KID))
    check(refused(wrongFolder), 'another family cannot upload into this child\'s folder')
    const notVideo = await upload(sam, pathFor(KID, `${TAG}.png`), Buffer.from('not a video'), 'image/png')
    check(refused(notVideo), 'the bucket takes video only')
    const up = await upload(sam, path1)
    check(!up.error, 'the parent uploads a clip for their 9-year-old (under 13: the parent makes it)', up.error?.message)
    const long = await make(sam, KID, { source: 'upload', storage_path: path1, duration_ms: 61_000, kind: 'goal' })
    check(refused(long) && /60 seconds/.test(long.error.message), `61 seconds is refused by the database ("${long.error?.message}")`)
    const noFile = await make(sam, KID, { source: 'upload', storage_path: pathFor(KID), duration_ms: 3000, kind: 'goal' })
    check(refused(noFile), 'a highlight of a file that is not there is refused')
    const wrongKind = await make(sam, KID, { source: 'upload', storage_path: path1, duration_ms: 3000, kind: 'celebration' })
    check(refused(wrongKind), 'the type is one of goal, assist, save, skill, defending')
    const otherChild = await make(priya, KID, { source: 'upload', storage_path: path1, duration_ms: 3000, kind: 'goal' })
    check(refused(otherChild), 'another family cannot make a highlight for this child')
    const wrongGame = await make(sam, KID, { source: 'upload', storage_path: path1, duration_ms: 3000, kind: 'goal', event_id: otherGame.id })
    check(refused(wrongGame), 'nor tag it with another squad\'s game')
    const made = await make(sam, KID, { source: 'upload', storage_path: path1, duration_ms: 3000, kind: 'goal', event_id: game.id, minute: 23, note: `${TAG} left foot from the edge of the box` })
    H = made.data
    check(!made.error && Boolean(H), 'made: tagged with the game, the minute, "goal" and a note', made.error?.message)
    const { data: row } = await admin.from('player_highlights').select('*').eq('id', H).single()
    check(row.size_bytes === clipBytes.length && row.duration_ms === 3000 && row.minute === 23 && row.kind === 'goal' && row.event_id === game.id && row.team_id === U8, `the server measured the file itself (${row.size_bytes} bytes) and kept the tags`)
    const lie = pathFor(KID)
    await upload(sam, lie, Buffer.concat([clipBytes, Buffer.alloc(6_000_000, 1)]))
    const liar = await make(sam, KID, { source: 'upload', storage_path: lie, duration_ms: 1000, kind: 'skill' })
    check(refused(liar) && /longer than it says/.test(liar.error.message), 'a 6 MB file that claims to be one second is refused: the size the server measures bounds the length the browser says')
    await admin.storage.from('player-highlights').remove([lie])
    const told = (await admin.from('notification_queue').select('profile_id, title, body, url').eq('payload->>highlight_id', H)).data ?? []
    check(told.some((n) => n.profile_id === MARCUS) && told.every((n) => n.url === '/highlights/review' && !/Kid|TESTHL/.test(n.title + n.body)), 'the squad\'s coach is told there is one to review, in a line that names no child')
  }

  // ---------------------------------------------------------------- 3
  head('3. Who sees it: the player, their parents, the team\'s staff — by policy, on the table and on the file')
  {
    check((await rows(sam, H)).length === 1 && (await signs(sam, path1)), 'the parent: the row and the file')
    check((await rows(marcus, H)).length === 1 && (await signs(marcus, path1)), 'the squad\'s coach: the row and the file')
    check((await rows(owner, H)).length === 1 && (await signs(owner, path1)), 'the club\'s staff: the row and the file')
    check((await rows(priya, H)).length === 0 && !(await signs(priya, path1)), 'another family in the SAME squad: no row, no file')
    if (otherSquad) check((await rows(otherSquad, H)).length === 0 && !(await signs(otherSquad, path1)), 'a parent from another squad: no row, no file')
    check((await rows(stranger, H)).length === 0 && !(await signs(stranger, path1)), 'another club: no row, no file')
    const a = await anon.from('player_highlights').select('id').eq('id', H)
    const af = await anon.storage.from('player-highlights').createSignedUrl(path1, 60)
    check((refused(a) || (a.data ?? []).length === 0) && !af.data?.signedUrl, 'nobody signed out: no row, no file — never public')
    const pub = await fetch(`${URL_}/storage/v1/object/public/player-highlights/${path1}`)
    check(pub.status >= 400, `the bucket has no public address (${pub.status})`)
    check((await priya.client.rpc('highlight', { p_highlight: H })).data?.none === true, 'the function says "none" to another family')
    check((await priya.client.rpc('my_highlights', { p_academy: DEMO_ACADEMY })).data.shared.length === 0, 'and their Highlights lists nothing of this child\'s')
    const guess = await priya.client.storage.from('player-highlights').list(`${DEMO_ACADEMY}/${KID}`)
    check((guess.data ?? []).length === 0, 'the folder lists nothing to them either')
    const w = await priya.client.from('player_highlights').update({ shared_with_team: true }).eq('id', H).select('id')
    const w2 = await sam.client.from('player_highlights').update({ shared_with_team: true }).eq('id', H).select('id')
    check((refused(w) || !(w.data ?? []).length) && (refused(w2) || !(w2.data ?? []).length), 'nobody shares it by writing the table: not another family, not the parent')
  }

  // ---------------------------------------------------------------- 4
  head('4. A teenager\'s own: they make theirs, see theirs, and not their little brother\'s to make')
  await feature('player_accounts', true)
  const teenAcct = await createAccount(BASE, { first: 'Tee', last: 'Highlight', email: TEEN_EMAIL, mobile: '0400 000 581' })
  const TEEN = await accountId(admin, TEEN_EMAIL)
  const teen = await signInBoth(admin, TEEN_EMAIL)
  let HT
  {
    const inv = await sam.client.rpc('give_player_login', { p_player: TEENP, p_email: null, p_phone: '0400 000 581' })
    await teen.client.rpc('claim_player_invite', { p_token: inv.data.token })
    const yes = await sam.client.rpc('decide_player_login', { p_player: TEENP, p_approve: true })
    check(yes.data?.status === 'approved', 'a 14-year-old has their own login (part c)', yes.error?.message ?? inv.error?.message)
    const p = pathFor(TEENP)
    const up = await upload({ client: teen.client }, p)
    check(!up.error, 'the teenager uploads a clip of their own', up.error?.message)
    const made = await make({ client: teen.client }, TEENP, { source: 'upload', storage_path: p, duration_ms: 3000, kind: 'skill', note: `${TAG} step-over` })
    HT = made.data
    check(!made.error && Boolean(HT), 'and makes their own highlight', made.error?.message)
    const sib = await make({ client: teen.client }, KID, { source: 'upload', storage_path: path1, duration_ms: 3000, kind: 'goal' })
    check(refused(sib), 'they cannot make one for their 9-year-old brother: under 13, the parent does')
    check(refused(await upload({ client: teen.client }, pathFor(KID))), 'nor upload into his folder')
    check((await rows({ client: teen.client }, HT)).length === 1 && (await rows(sam, HT)).length === 1, 'the teenager and their parent both see it')
    check((await rows({ client: teen.client }, H)).length === 0, 'the teenager does not see their brother\'s (they are not his parent)')
    check((await rows(priya, HT)).length === 0, 'another family does not see the teenager\'s')
  }

  // ---------------------------------------------------------------- 5
  head('5. The coach reviews: watch, react, feedback — read by the player AND their parents')
  {
    const { data: rev } = await marcus.client.rpc('highlights_to_review', { p_academy: DEMO_ACADEMY })
    check(rev.count === 2 && rev.highlights.every((h) => [H, HT].includes(h.id)), '"Highlights to review" has the two, for the squad\'s coach')
    check((await sam.client.rpc('highlights_to_review', { p_academy: DEMO_ACADEMY })).data.count === 0, 'a parent has no review list')
    const byParent = await sam.client.rpc('review_highlight', { p_highlight: HT, p_feedback: 'great!' })
    const byTeen = await teen.client.rpc('review_highlight', { p_highlight: HT, p_feedback: 'thanks' })
    check(refused(byParent) && refused(byTeen), 'only a coach writes feedback: not a parent, not the player (so there is no thread to reply in)')
    const direct = await teen.client.from('highlight_feedback').insert({ highlight_id: HT, academy_id: DEMO_ACADEMY, author_id: TEEN, body: 'hello coach' })
    check(refused(direct), 'and the table takes no row from a browser')
    const r = await marcus.client.rpc('review_highlight', { p_highlight: HT, p_reaction: 'great_technique', p_feedback: `${TAG} Lovely step-over. Try it off your left next.` })
    check(!r.error && r.data.reaction === 'great_technique' && r.data.feedback.length === 1, 'the coach reacts and leaves feedback', r.error?.message)
    const { data: forTeen } = await teen.client.rpc('highlight', { p_highlight: HT })
    const { data: forParent } = await sam.client.rpc('highlight', { p_highlight: HT })
    check(forTeen.feedback[0]?.body === forParent.feedback[0]?.body && /step-over/.test(forParent.feedback[0].body), 'the parent reads exactly the words the player reads')
    const { data: fbRows } = await sam.client.from('highlight_feedback').select('body').eq('highlight_id', HT)
    check((fbRows ?? []).length === 1, 'on the table too: the parent\'s own session reads the feedback row')
    check(((await priya.client.from('highlight_feedback').select('body').eq('highlight_id', HT)).data ?? []).length === 0, 'another family reads none of it')
    const told = (await admin.from('notification_queue').select('profile_id, title, body').eq('payload->>highlight_id', HT).like('title', '%coach watched%')).data ?? []
    check(told.some((n) => n.profile_id === SAM) && told.some((n) => n.profile_id === TEEN) && told.every((n) => !/Teen|TESTHL|step-over/.test(n.title + n.body)), 'the player and the parent are told together, in a line that names no child and quotes nothing')
    check((await marcus.client.rpc('highlights_to_review', { p_academy: DEMO_ACADEMY })).data.count === 1, 'reviewed, it leaves the list')
    const dm = await marcus.client.rpc('open_direct_channel', { p_academy: DEMO_ACADEMY, p_other: TEEN })
    check(refused(dm), 'and there is still no private line between the coach and the player')
    // The development plan.
    const noLink = await marcus.client.rpc('review_highlight', { p_highlight: HT, p_add_to_plan: true, p_link: 'https://evil.example/x' })
    check(refused(noLink), 'adding to the development plan takes the clip\'s own address and nothing else')
    const plan = await marcus.client.rpc('review_highlight', { p_highlight: HT, p_add_to_plan: true, p_link: `${BASE}/highlights/${HT}` })
    const { data: clips } = await admin.from('player_clips').select('title, url, shared_with_family').eq('player_id', TEENP)
    check(!plan.error && plan.data.in_plan === true && clips?.length === 1 && clips[0].shared_with_family && clips[0].url.endsWith(`/highlights/${HT}`), 'the coach adds it to the player\'s development card, shared with the family', plan.error?.message)
    const { data: seenClips } = await sam.client.from('player_clips').select('title').eq('player_id', TEENP)
    check((seenClips ?? []).length === 1, 'where the parent reads it')
  }

  // ---------------------------------------------------------------- 6
  head('6. "Share with the team" is the coach\'s choice, and only theirs')
  {
    check(refused(await sam.client.rpc('review_highlight', { p_highlight: H, p_share: true })), 'a parent cannot share their own child\'s with the team')
    const s = await marcus.client.rpc('review_highlight', { p_highlight: H, p_share: true })
    check(!s.error && s.data.shared_with_team === true, 'the coach shares it')
    check((await rows(priya, H)).length === 1 && (await signs(priya, path1)), 'now a family in the squad sees the row and the file')
    check((await priya.client.rpc('my_highlights', { p_academy: DEMO_ACADEMY })).data.shared.some((h) => h.id === H), 'under "Shared with the team"')
    if (otherSquad) check((await rows(otherSquad, H)).length === 0 && !(await signs(otherSquad, path1)), 'another squad still sees nothing: "the team" is this team')
    check((await rows(stranger, H)).length === 0, 'nor another club')
    const u = await marcus.client.rpc('review_highlight', { p_highlight: H, p_share: false })
    check(u.data.shared_with_team === false && (await rows(priya, H)).length === 0 && !(await signs(priya, path1)), 'the coach stops sharing: it is the family\'s and the staff\'s again, file and all')
    await marcus.client.rpc('review_highlight', { p_highlight: H, p_share: true })
  }

  // ---------------------------------------------------------------- 7
  head('7. Anyone who can see it can report it; the Welfare officer sees the report')
  let reportId
  {
    check(refused(await stranger.client.rpc('report_highlight', { p_highlight: H, p_reason: 'I should not be able to report this at all' })), 'somebody who cannot see it cannot report it')
    check(refused(await priya.client.rpc('report_highlight', { p_highlight: H, p_reason: 'bad' })), 'a report needs a sentence')
    const rep = await priya.client.rpc('report_highlight', { p_highlight: H, p_reason: `${TAG} another child is shown close up in this clip` })
    reportId = rep.data
    check(!rep.error && Boolean(reportId), 'a family who can see it (shared with the team) reports it', rep.error?.message)
    check(refused(await priya.client.rpc('report_highlight', { p_highlight: H, p_reason: 'the same thing again, a second time' })), 'once each')
    const { data: officers } = await admin.from('safeguarding_officers').select('profile_id').eq('academy_id', DEMO_ACADEMY)
    const welfare = (officers ?? []).length ? await person(officers[0].profile_id) : owner
    const { data: seen } = await welfare.client.from('conduct_reports').select('id, description, category').eq('id', reportId)
    check((seen ?? []).length === 1 && seen[0].description.includes(`/highlights/${H}`), `the club's welfare reports have it, with the clip's address (${(officers ?? []).length ? 'the Welfare officer' : 'the owner, the club having no officer named'})`)
    check((await rows(welfare, H)).length === 1, 'and the welfare officer may watch the reported clip')
    check(((await sam.client.from('conduct_reports').select('id').eq('id', reportId)).data ?? []).length === 0, 'the family whose clip it is cannot read the report, or who made it')
    check(((await sam.client.from('highlight_reports').select('id').eq('highlight_id', H)).data ?? []).length === 0, 'nor that one exists')
    const gone = await sam.client.rpc('remove_highlight', { p_highlight: H })
    check(refused(gone) && /reported/.test(gone.error.message), 'a reported clip is not deleted by its family: the club keeps it for the officer')
  }

  // ---------------------------------------------------------------- 8
  head('8. The coach can hide or remove any clip')
  {
    check(refused(await sam.client.rpc('hide_highlight', { p_highlight: H, p_hide: true })), 'a parent cannot hide')
    const hide = await marcus.client.rpc('hide_highlight', { p_highlight: H, p_hide: true, p_reason: `${TAG} shows another child` })
    check(hide.data === true, 'the coach hides it, with a reason')
    check((await rows(sam, H)).length === 0 && !(await signs(sam, path1)), 'hidden: its own family can no longer watch it — no row, no file')
    const { data: note } = await sam.client.rpc('highlight', { p_highlight: H })
    check(note?.hidden === true && /another child/.test(note.hidden_reason) && !note.storage_path, 'they are told it was hidden, and why')
    check((await rows(priya, H)).length === 0, 'the squad it was shared with no longer sees it')
    check((await rows(marcus, H)).length === 1 && (await signs(marcus, path1)), 'the coach still does')
    await marcus.client.rpc('hide_highlight', { p_highlight: H, p_hide: false })
    check((await rows(sam, H)).length === 1, 'shown again, the family has it back')
    check(refused(await priya.client.rpc('remove_highlight', { p_highlight: H })), 'another family cannot remove it')
    const rm = await marcus.client.rpc('remove_highlight', { p_highlight: H })
    check(rm.data?.removed === true && rm.data.storage_path === path1, 'the coach removes it')
    const del = await marcus.client.storage.from('player-highlights').remove([path1])
    const { data: left } = await admin.storage.from('player-highlights').list(`${DEMO_ACADEMY}/${KID}`)
    check(!del.error && !(left ?? []).some((f) => path1.endsWith(f.name)), 'and the file itself is gone from storage')
    check(((await admin.from('player_highlights').select('id').eq('id', H)).data ?? []).length === 0, 'the row is gone for everyone')
    const told = (await admin.from('notification_queue').select('profile_id, title').eq('payload->>highlight_id', H).like('title', '%removed%')).data ?? []
    check(told.some((n) => n.profile_id === SAM), 'the family is told a highlight was removed')
    // The family removes their own.
    const p2 = pathFor(KID)
    await upload(sam, p2)
    const own = await make(sam, KID, { source: 'upload', storage_path: p2, duration_ms: 3000, kind: 'save' })
    const rmOwn = await sam.client.rpc('remove_highlight', { p_highlight: own.data })
    const delOwn = await sam.client.storage.from('player-highlights').remove([p2])
    check(rmOwn.data?.removed === true && !delOwn.error, 'a family removes their own at any time, row and file')
  }

  // ---------------------------------------------------------------- 9
  head('9. Trim from the game\'s video: two times over the source, nothing copied')
  let HTRIM
  {
    const vpath = `${DEMO_ACADEMY}/${game.id}/${TAG}-match.webm`
    const upv = await admin.storage.from('match-videos').upload(vpath, clipBytes, { contentType: 'video/webm', upsert: true })
    const { data: vid, error: ve } = await admin.from('event_videos').insert({ academy_id: DEMO_ACADEMY, event_id: game.id, kind: 'upload', storage_path: vpath, title: `${TAG} full game`, added_by: MARCUS }).select('id').single()
    const { data: link } = await admin.from('event_videos').insert({ academy_id: DEMO_ACADEMY, event_id: game.id, kind: 'link', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', title: `${TAG} on YouTube`, added_by: MARCUS }).select('id').single()
    const { data: foreign } = await admin.from('event_videos').insert({ academy_id: DEMO_ACADEMY, event_id: otherGame.id, kind: 'link', url: 'https://example.com/other', added_by: owner.id }).select('id').single()
    if (upv.error || ve) throw new Error(`could not add the game's video: ${upv.error?.message ?? ve?.message}`)
    const { data: src } = await sam.client.rpc('highlight_sources', { p_player: KID })
    check(src.games.some((g) => g.id === game.id && g.videos.length === 2) && !src.games.some((g) => g.id === otherGame.id), 'the parent is offered their child\'s squad\'s games and their videos, and no other squad\'s')
    check((await priya.client.rpc('highlight_sources', { p_player: KID })).data === null, 'another family is offered nothing for this child')
    const long = await make(sam, KID, { source: 'trim', video_id: vid.id, start_ms: 0, end_ms: 90_000, kind: 'goal' })
    check(refused(long) && /60 seconds/.test(long.error.message), 'a 90-second trim is refused')
    const backwards = await make(sam, KID, { source: 'trim', video_id: vid.id, start_ms: 5000, end_ms: 1000, kind: 'goal' })
    check(refused(backwards), 'so is an end before the start')
    const wrong = await make(sam, KID, { source: 'trim', video_id: foreign.id, start_ms: 0, end_ms: 5000, kind: 'goal' })
    check(refused(wrong), 'and a trim of another squad\'s video')
    const t = await make(sam, KID, { source: 'trim', video_id: vid.id, start_ms: 500, end_ms: 2500, kind: 'assist', minute: 31 })
    HTRIM = t.data
    const { data: row } = await admin.from('player_highlights').select('*').eq('id', HTRIM).single()
    check(!t.error && row.start_ms === 500 && row.end_ms === 2500 && row.duration_ms === 2000 && row.storage_path === null && row.event_id === game.id, 'a trim is kept as a start and an end over the game\'s video: no second file exists')
    const { data: files } = await admin.storage.from('player-highlights').list(`${DEMO_ACADEMY}/${KID}`)
    check((files ?? []).length === 0, 'nothing was written to the highlights bucket for it')
    const tl = await make(sam, KID, { source: 'trim', video_id: link.id, start_ms: 750_000, end_ms: 770_000, kind: 'skill' })
    const { data: asLink } = await sam.client.rpc('highlight', { p_highlight: tl.data })
    check(!tl.error && asLink.video.kind === 'link' && asLink.start_ms === 750_000, 'for a linked video the two times are kept and the link is what plays')
  }

  // ---------------------------------------------------------------- 10
  head('10. The reel: free highlights, the full reel with Analysis Pro')
  {
    const { data: locked } = await sam.client.rpc('player_reel', { p_player: KID })
    check(locked.locked === true && locked.count === 2 && !locked.highlights, 'without it: the reel is locked — a count and nothing to play')
    check((await sam.client.rpc('my_highlights', { p_academy: DEMO_ACADEMY })).data.players.find((p) => p.id === KID).highlights.length === 2, 'while every highlight stays free to watch one at a time')
    check((await priya.client.rpc('player_reel', { p_player: KID })).data.none === true, 'another family has no reel of this child at all')
    takeBackPro = await lendCoachPro(admin, U8)
    const { data: open } = await sam.client.rpc('player_reel', { p_player: KID })
    check(open.locked === false && open.highlights.length === 2 && open.totals.assist === 1 && open.totals.skill === 1, 'with the team\'s Coach Pro (the club\'s Analysis Pro): the reel plays through, with the totals')
    await takeBackPro(); takeBackPro = null
    check((await sam.client.rpc('player_reel', { p_player: KID })).data.locked === true, 'taken away, it locks again')
  }

  // ---------------------------------------------------------------- 11
  head('11. The screens at 375px')
  const open = async (cookies, scheme = 'light') => {
    const ctx = await browser.createBrowserContext()
    const page = await ctx.newPage()
    await page.setViewport({ width: 375, height: 760, deviceScaleFactor: 2 })
    await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: scheme }])
    await page.setCookie(...cookies)
    await page.evaluateOnNewDocument((o) => { try { localStorage.setItem('squadroom.org', o) } catch {} }, DEMO_ACADEMY)
    return page
  }
  const sessionCookie = (s) => [{ name: `sb-${ref}-auth-token`, value: 'base64-' + Buffer.from(JSON.stringify(s)).toString('base64'), domain: new URL(BASE).hostname, path: '/' }]
  const shot = (page, name) => page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true })
  const tap = (page, sel) => page.$eval(sel, (e) => { e.scrollIntoView({ block: 'center' }); e.click() })
  const fits = (page) => page.evaluate(() => document.documentElement.scrollWidth <= 375)
  const b64 = clipBytes.toString('base64')

  // What the phone does to a clip before sending it, measured in this browser.
  {
    const page = await open(sessionCookie(sam.session))
    await page.goto(`${BASE}/highlights/new?player=${KID}`, { waitUntil: 'networkidle2' })
    await page.waitForSelector('[data-make-highlight-form]', { timeout: 40_000 })
    const big = await record(6, 1280, 720, 16_000_000)
    const bigBytes = Buffer.from(big, 'base64')
    // Over 8 MB the form itself compresses before sending (the real code path); under it, the file goes as it is.
    const viaForm = bigBytes.length > 8 * 1024 * 1024
    const measured = await page.evaluate(async (b64) => {
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
      const blob = new Blob([bytes], { type: 'video/webm' })
      const url = URL.createObjectURL(blob)
      const v = document.createElement('video'); v.muted = true; v.src = url
      await new Promise((r) => (v.onloadedmetadata = r))
      const scale = Math.min(1, 720 / Math.min(v.videoWidth, v.videoHeight))
      const c = document.createElement('canvas'); c.width = Math.round(v.videoWidth * scale / 2) * 2; c.height = Math.round(v.videoHeight * scale / 2) * 2
      const ctx = c.getContext('2d')
      const type = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t))
      const rec = new MediaRecorder(c.captureStream(30), { mimeType: type, videoBitsPerSecond: 1_500_000 })
      const chunks = []; rec.ondataavailable = (e) => e.data.size && chunks.push(e.data)
      const done = new Promise((r) => (rec.onstop = r))
      rec.start(500); await v.play()
      await new Promise((stop) => { const draw = () => { ctx.drawImage(v, 0, 0, c.width, c.height); if (v.ended || v.paused) stop(); else requestAnimationFrame(draw) }; v.onended = stop; draw() })
      rec.stop(); await done
      return { from: blob.size, to: new Blob(chunks).size, w: c.width, h: c.height }
    }, big)
    check(measured.to > 1000 && measured.to < measured.from, `the steps lib/highlights/clip.ts takes (play into a 720p canvas, record at 1.5 Mbit/s), run here: ${(measured.from / 1e6).toFixed(1)} MB → ${(measured.to / 1e6).toFixed(1)} MB`, measured)

    // The parent makes one through the screen, with a real file.
    await tap(page, '[data-way="upload"]')
    await page.evaluate(async (b64) => {
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
      const file = new File([bytes], 'clip.webm', { type: 'video/webm' })
      const dt = new DataTransfer(); dt.items.add(file)
      const el = document.querySelector('[data-clip-file]')
      el.files = dt.files
      el.dispatchEvent(new Event('change', { bubbles: true }))
    }, viaForm ? big : b64)
    await page.waitForSelector('[data-clip-facts]', { timeout: 20_000 }).catch(() => {})
    const facts = await page.$eval('[data-clip-facts]', (e) => e.innerText).catch(() => '')
    check(/0:0[2-7] long/.test(facts), `the browser reads the clip's length before anything is sent ("${facts}")`)
    await tap(page, '[data-make-save]')
    await page.waitForSelector('[data-make-error]', { timeout: 5000 }).catch(() => {})
    check(/what it is/i.test(await page.$eval('[data-make-error]', (e) => e.innerText).catch(() => '')), 'saving without saying what it is: asked, in words')
    await tap(page, '[data-kind="goal"]')
    await page.type('[data-minute]', '12')
    await page.type('[data-note]', `${TAG} screen made`)
    check(/never public/i.test(await page.$eval('[data-who-sees]', (e) => e.innerText)), 'the form says who will see it before it is saved')
    check(await fits(page), 'the form fits the phone')
    await shot(page, '01-make-a-highlight-light')
    await tap(page, '[data-make-save]')
    await page.waitForSelector('[data-highlight-made]', { timeout: 90_000 }).catch(() => {})
    check(Boolean(await page.$('[data-highlight-made]')), 'file, type, minute, note, Save: the highlight is made', await page.$eval('[data-make-error]', (e) => e.innerText).catch(() => 'no confirmation'))
    const { data: stored } = await admin.from('player_highlights').select('size_bytes').eq('player_id', KID).like('note', `${TAG} screen made`).maybeSingle()
    if (viaForm) check(stored && stored.size_bytes < bigBytes.length, `through the form itself, a ${(bigBytes.length / 1e6).toFixed(1)} MB clip was made smaller on the phone before it was sent: ${((stored?.size_bytes ?? 0) / 1e6).toFixed(1)} MB reached the bucket`)
    else note(`the browser's recorder made only ${(bigBytes.length / 1e6).toFixed(1)} MB for the test clip, under the 8 MB at which the form compresses, so the form sent it as it was (${stored?.size_bytes} bytes)`)
    await page.waitForSelector('[data-clip-video]', { timeout: 20_000 }).catch(() => {})
    const plays = await page.$eval('[data-clip-video]', (v) => new Promise((r) => { if (v.readyState >= 1) r(v.duration > 0 || v.duration === Infinity); else { v.onloadedmetadata = () => r(true); v.onerror = () => r(false); setTimeout(() => r(false), 8000) } })).catch(() => false)
    check(plays, 'and it plays from the private bucket for its parent')
    await shot(page, '02-my-highlight-light')
    await page.browserContext().close()
  }

  const { data: screenMade } = await admin.from('player_highlights').select('id').eq('player_id', KID).like('note', `${TAG} screen made`).single()
  for (const scheme of ['light', 'dark']) {
    // The coach: Home has the row only because there is something; the review; feedback.
    const page = await open(sessionCookie(marcus.session), scheme)
    await page.goto(`${BASE}/`, { waitUntil: 'networkidle2' })
    await page.waitForSelector('[data-highlights-to-review]', { timeout: 40_000 }).catch(() => {})
    if (scheme === 'light') check(Boolean(await page.$('[data-highlights-to-review]')), 'the coach\'s Home has "Highlights to review"')
    await page.$eval('[data-highlights-to-review]', (e) => e.scrollIntoView({ block: 'center' })).catch(() => {})
    await page.screenshot({ path: `${SHOTS}/03-coach-home-${scheme}.png` })
    await page.goto(`${BASE}/highlights/review`, { waitUntil: 'networkidle2' })
    await page.waitForSelector('[data-review-list]', { timeout: 30_000 })
    await shot(page, `04-to-review-${scheme}`)
    await page.goto(`${BASE}/highlights/${screenMade.id}`, { waitUntil: 'networkidle2' })
    await page.waitForSelector('[data-coach-tools]', { timeout: 30_000 })
    if (scheme === 'light') {
      const tools = await page.$eval('[data-coach-tools]', (e) => e.innerText)
      check(/Well done/.test(tools) && /Feedback/.test(tools) && /Add to development plan/.test(tools) && /Share with the team/.test(tools) && /Hide/.test(tools) && /Remove/.test(tools), 'the coach\'s review: react, feedback, add to the development plan, share with the team, hide, remove')
      await page.type('[data-feedback-text]', `${TAG} Good finish. Head up earlier next time.`)
      await tap(page, '[data-feedback-send]')
      await page.waitForSelector('[data-feedback-line]', { timeout: 15_000 }).catch(() => {})
      check(Boolean(await page.$('[data-feedback-line]')), 'feedback is sent in two taps from the clip')
      check(await fits(page), 'the review fits the phone')
    }
    await shot(page, `05-coach-review-${scheme}`)
    await page.browserContext().close()

    const pp = await open(sessionCookie(sam.session), scheme)
    await pp.goto(`${BASE}/highlights`, { waitUntil: 'networkidle2' })
    await pp.waitForSelector('[data-my-highlights]', { timeout: 30_000 })
    await shot(pp, `06-family-highlights-${scheme}`)
    await pp.goto(`${BASE}/highlights/${screenMade.id}`, { waitUntil: 'networkidle2' })
    await pp.waitForSelector('[data-highlight-feedback]', { timeout: 30_000 })
    if (scheme === 'light') {
      const words = await pp.$eval('[data-highlight]', (e) => e.innerText)
      check(/Head up earlier/.test(words) && /read the same words/i.test(words), 'the parent\'s screen shows the coach\'s feedback, and says the player reads the same')
      check(!(await pp.$('[data-coach-tools]')) && !(await pp.$('[data-feedback-text]')), 'with no reply box and none of the coach\'s tools')
      check(Boolean(await pp.$('[data-report]')), 'and Report, for anyone who can see it')
    }
    await shot(pp, `07-family-feedback-${scheme}`)
    await pp.goto(`${BASE}/highlights/reel?player=${KID}`, { waitUntil: 'networkidle2' })
    await pp.waitForSelector('[data-reel]', { timeout: 30_000 })
    if (scheme === 'light') check(/Analysis Pro/.test(await pp.$eval('[data-reel-locked]', (e) => e.innerText).catch(() => '')) && !(await pp.$('[role="dialog"]')), 'the reel without Analysis Pro is one calm line, never a pop-up')
    await shot(pp, `08-reel-locked-${scheme}`)
    await pp.browserContext().close()

    const tp = await open(teenAcct.browserCookies, scheme)
    await tp.goto(`${BASE}/highlights`, { waitUntil: 'networkidle2' })
    await tp.waitForSelector('[data-my-highlights]', { timeout: 30_000 }).catch(() => {})
    if (scheme === 'light') {
      const words = await tp.evaluate(() => document.body.innerText)
      check(/Coach feedback|Great technique/.test(words) && /Make a highlight/.test(words), 'the teenager\'s own Highlights: theirs, the coach\'s word on it, and Make a highlight')
    }
    await shot(tp, `09-teen-highlights-${scheme}`)
    await tp.browserContext().close()
  }
  // With nothing to review, the coach's Home has no such row.
  await admin.from('player_highlights').update({ reviewed_at: new Date().toISOString() }).in('player_id', [KID, TEENP])
  {
    const page = await open(sessionCookie(marcus.session))
    await page.goto(`${BASE}/`, { waitUntil: 'networkidle2' })
    await page.waitForSelector('[data-simple-home]', { timeout: 40_000 })
    await wait(1500)
    check(!(await page.$('[data-highlights-to-review]')) && !/Highlights to review/.test(await page.evaluate(() => document.body.innerText)), 'with nothing waiting, the coach\'s Home has no "Highlights" block at all')
    await page.browserContext().close()
  }
} catch (e) {
  bad(`stopped: ${e.stack ?? e.message}`)
} finally {
  if (browser) await browser.close().catch(() => {})
  await tidy()
  head('Tidy')
  const { count: players } = await admin.from('players').select('id', { count: 'exact', head: true }).like('full_name', `${TAG}%`)
  const { count: events } = await admin.from('events').select('id', { count: 'exact', head: true }).like('title', `${TAG}%`)
  const { count: reports } = await admin.from('conduct_reports').select('id', { count: 'exact', head: true }).like('description', `%${TAG}%`)
  const { data: sw } = await admin.from('academy_extras').select('feature').eq('academy_id', DEMO_ACADEMY).in('feature', FEATURES)
  check(players === 0 && events === 0 && reports === 0, 'no made-up player, game or report is left')
  check((sw ?? []).length === (hadExtras ?? []).length, 'the club\'s switches are as they were found')
  check((await accountId(admin, TEEN_EMAIL).catch(() => null)) == null, 'the teenager\'s account is gone')
}
