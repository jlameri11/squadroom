// Run: BASE_URL=http://localhost:3101 node --env-file=.env.local scripts/test-hiro-36-club-site.mjs
//   (needs the app running)
//
// hiro item 36 (docs/HIRO_BUILD.md): "The club's public site on /[slug] and
// its own domain (setup steps for the club): Home with live match centre and
// news, Teams, Fixtures & results, Ladders, News (simple staff posts),
// Sponsors, About, Register. Crest and colours, auto-updated, fast on a
// phone, no separate login."  Switch: `club_site`, off by default.
// Migrations 0486–0487.
//
//   1. switch off — /{slug} is the front door exactly as it was, the
//      sections are "not found", every public read answers null;
//   2. switch on — Home, Teams, Fixtures & results, Ladders, News, Sponsors,
//      About, each with the club's name, a canonical address and Open Graph
//      tags, and no sign-in anywhere;
//   3. the public rules: no child's or adult's name, no contact detail, no
//      roster on any page; nothing of a competition before its Publish;
//   4. news: a staff post with a title, words and one picture; a picture
//      cannot go public until staff confirm no child is identifiable; a post
//      comes down in one tap; the same posts in the app;
//   5. the club's own domain: the steps, Check (DNS stood in for by the
//      test cookie), and host-based routing — a verified domain serves the
//      club's pages, an unverified one serves nobody's;
//   6. who may edit; a stranger;
//   7. fast on a phone: every image sized, no sideways scroll, no layout
//      shift; 375px light and dark (.shots/hiro/36-*.png).
//
// Demo Academy only. Nothing is added to Netlify and no real domain is used.
import http from 'node:http'
import { hiroSuite, DEMO_ACADEMY, sleep } from './_hiro-suite.mjs'
import { decideForClubDomain, isOwnHost, dnsSteps } from '../lib/club-domain.ts'

const KEY = 'club_site'
const TAG = 'ZZ-hiro36'
const SLUG = 'demo-academy'
const GOOD = 'www.zz-hiro36-club.example.org'
const NOBODY = 'www.zz-hiro36-nobody.example.org'
const s = await hiroSuite({ item: '36', switches: [KEY] })
const { BASE, admin, stranger, check, head, who, cookieOf, sessionCookie, post, setSwitch, phone, has, words, fits, tap, setValue, shots } = s
const { owner, coach, parent, ravens } = who
const TARGET = new URL(process.env.NEXT_PUBLIC_SITE_URL || BASE).hostname
const MAIN = (process.env.NEXT_PUBLIC_SITE_URL || '').replace(/\/$/, '')

/** A page as a stranger gets it: no cookie, any Host. A redirect to the server's OWN address comes back from
 *  Next as a bare path (it knows itself by its port, not by the Host sent), so it is read against MAIN there. */
function page(path, host) {
  return new Promise((resolve, reject) => {
    const u = new URL(BASE + path)
    const req = http.request({ hostname: u.hostname, port: u.port, path: u.pathname + u.search, method: 'GET', headers: host ? { Host: host } : {} }, (res) => {
      let body = ''
      res.setEncoding('utf8')
      res.on('data', (c) => { body += c })
      res.on('end', () => resolve({ status: res.statusCode, location: res.headers.location ? (res.headers.location.startsWith('/') && MAIN === BASE ? MAIN + res.headers.location : res.headers.location) : null, body }))
    })
    req.on('error', reject)
    req.setTimeout(90000, () => req.destroy(new Error('timeout')))
    req.end()
  })
}
const text = (html) => html.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#x27;/g, "'").replace(/\s+/g, ' ')

async function tidy() {
  await admin.from('club_news').delete().eq('academy_id', DEMO_ACADEMY)
  await admin.from('club_site_settings').delete().eq('academy_id', DEMO_ACADEMY)
  await admin.from('club_domains').delete().like('domain', '%zz-hiro36%')
  await admin.from('academy_sponsors').delete().eq('academy_id', DEMO_ACADEMY).like('name', `${TAG}%`)
  const { data: files } = await admin.storage.from('club-news').list(DEMO_ACADEMY)
  if (files?.length) await admin.storage.from('club-news').remove(files.map((f) => `${DEMO_ACADEMY}/${f.name}`))
  const { data: comps } = await admin.from('competitions').select('id').eq('organiser_id', DEMO_ACADEMY).like('name', `${TAG}%`)
  for (const c of comps ?? []) {
    const { data: fx } = await admin.from('fixtures').select('id').eq('competition_id', c.id)
    if (fx?.length) await admin.from('events').delete().in('fixture_id', fx.map((f) => f.id))
    await admin.from('fixtures').delete().eq('competition_id', c.id)
    await admin.from('competition_entries').delete().eq('competition_id', c.id)
    await admin.from('competitions').delete().eq('id', c.id)
  }
  const { data: teams } = await admin.from('teams').select('id').eq('academy_id', DEMO_ACADEMY).like('name', `${TAG}%`)
  for (const t of teams ?? []) {
    await admin.from('events').delete().eq('team_id', t.id)
    await admin.from('team_members').delete().eq('team_id', t.id)
    await admin.from('teams').delete().eq('id', t.id)
  }
}
await tidy()

try {
  await setSwitch(KEY, false)
  const site = async () => (await stranger.rpc('public_club_site', { p_slug: SLUG })).data

  // ============================================================ 1. switch off
  head('1. Switch off: the front door exactly as it was')
  let doorBefore
  {
    check((await site()) === null, 'the public site read answers nothing')
    for (const fn of ['public_club_fixtures', 'public_club_ladders', 'public_club_news', 'public_club_live_today']) check((await stranger.rpc(fn, { p_slug: SLUG })).data === null, `${fn} answers nothing`)
    const door = await page(`/${SLUG}`)
    doorBefore = text(door.body)
    check(door.status === 200 && !door.body.includes('data-club-site') && /Demo Academy/.test(doorBefore), '/demo-academy is the front door, with none of the website on it')
    const sub = await page(`/${SLUG}/teams`)
    check(/Not found/.test(text(sub.body)) && !sub.body.includes('data-club-site'), '/demo-academy/teams is "not found"')
    check((await owner.client.rpc('club_site_admin', { p_academy: DEMO_ACADEMY })).data === null, 'the club has no website editor')
  }

  // ============================================================ what it works on
  await setSwitch(KEY, true)
  await admin.from('academy_sponsors').insert({ academy_id: DEMO_ACADEMY, name: `${TAG} Bakery`, url: 'https://example.org', tagline: 'Pies for the canteen', active: true, sort: 1 })
  // A competition of the club's own that is NOT published yet, with a game for the U8s next week.
  const { data: comp, error: cErr } = await admin.from('competitions').insert({ organiser_id: DEMO_ACADEMY, name: `${TAG} Cup`, type: 'tournament', season: '2026', status: 'active', mode: 'managed', visibility: 'participants', created_by: owner.session.user.id }).select('id').single()
  if (cErr) throw new Error(`competition: ${cErr.message}`)
  // A squad of the suite's own (no players, no families): the demo's real squads are never entered or scheduled.
  const { data: squad, error: tErr } = await admin.from('teams').insert({ academy_id: DEMO_ACADEMY, name: `${TAG} U8 Stars`, age_group: 'U8', season: '2026', status: 'active' }).select('id').single()
  if (tErr) throw new Error(`team: ${tErr.message}`)
  const { data: entries, error: eErr } = await admin.from('competition_entries').insert([
    { competition_id: comp.id, academy_id: DEMO_ACADEMY, team_id: squad.id, display_name: `${TAG} Under 8s`, division: 'U8' },
    { competition_id: comp.id, academy_id: null, team_id: null, display_name: `${TAG} Visitors`, division: 'U8' },
  ]).select('id, display_name')
  if (eErr) throw new Error(`entries: ${eErr.message}`)
  const ours = entries.find((e) => e.display_name.endsWith('Under 8s')).id
  const theirs = entries.find((e) => e.display_name.endsWith('Visitors')).id
  const at = (d) => new Date(Date.now() + d * 864e5).toISOString()
  const { error: fErr } = await admin.from('fixtures').insert({ competition_id: comp.id, division: 'U8', round: 'R1', home_entry_id: ours, away_entry_id: theirs, starts_at: at(-6), status: 'final', home_score: 4, away_score: 2, stage: 'group', venue_label: `${TAG} Oval` })
  if (fErr) throw new Error(`fixture: ${fErr.message}`)
  const { error: f2Err } = await admin.from('fixtures').insert({ competition_id: comp.id, division: 'U8', round: 'R2', home_entry_id: theirs, away_entry_id: ours, starts_at: at(6), status: 'scheduled', stage: 'group', venue_label: `${TAG} Oval` })
  if (f2Err) throw new Error(`fixture 2: ${f2Err.message}`)
  const { data: people } = await admin.from('players').select('full_name').eq('academy_id', DEMO_ACADEMY).limit(1000)
  const { data: adults } = await admin.from('academy_members').select('profiles(full_name, phone)').eq('academy_id', DEMO_ACADEMY).limit(1000)
  const names = [...(people ?? []).map((p) => p.full_name), ...(adults ?? []).map((m) => m.profiles?.full_name)].filter((n) => n && n.length > 5 && n !== 'Demo Academy')
  const phones = (adults ?? []).map((m) => m.profiles?.phone).filter((p) => p && String(p).length > 8).map(String)

  // ============================================================ 2. the site
  head('2. Switch on: the club’s website on /demo-academy')
  await owner.client.rpc('save_club_site', { p_academy: DEMO_ACADEMY, p_tagline: `${TAG} football for everyone`, p_about: `${TAG} — we play at the oval on Saturdays.\n\nEveryone gets a game.`, p_show_training: false })
  const { data: postId, error: nErr } = await owner.client.rpc('save_club_news', { p_academy: DEMO_ACADEMY, p_id: null, p_data: { title: `${TAG} season launch`, body: 'The season starts on the first Saturday of April.\n\nBring a water bottle.' } })
  if (nErr) throw new Error(`news: ${nErr.message}`)
  await owner.client.rpc('publish_club_news', { p_id: postId, p_on: true })
  const PAGES = [['', 'Home'], ['/teams', 'Teams'], ['/fixtures', 'Fixtures'], ['/ladders', 'Ladders'], ['/news', 'News'], ['/sponsors', 'Sponsors'], ['/about', 'About']]
  const html = {}
  {
    const st = await site()
    check(st?.club?.name === 'Demo Academy' && st.tagline === `${TAG} football for everyone` && st.teams.length > 0, 'the public read answers: the club, its line, its teams')
    for (const [path, label] of PAGES) {
      const r = await page(`/${SLUG}${path}`)
      html[path] = r.body
      const t = text(r.body)
      check(r.status === 200 && r.body.includes(`data-club-site="${SLUG}"`) && /DEMO ACADEMY|Demo Academy/.test(t), `${label}: /demo-academy${path} is the club’s site`)
      const canonical = /<link rel="canonical" href="([^"]+)"/.exec(r.body)?.[1]
      check(canonical === `${MAIN}/${SLUG}${path}`, `${label}: its canonical address is the club’s own page`, String(canonical))
      check(/<meta property="og:title" content="[^"]*Demo Academy/.test(r.body) && /<meta property="og:site_name" content="Demo Academy"/.test(r.body) && /<meta property="og:url"/.test(r.body), `${label}: Open Graph title, site name and address`)
      check(!/sign in|signin|log in/i.test(t) && !r.body.includes('href="/signin'), `${label}: no sign-in anywhere on it`)
    }
    const nav = [...html[''].matchAll(/data-site-link="([a-z]+)"/g)].map((m) => m[1]).join(' ')
    check(nav === 'home teams fixtures ladders news sponsors about', 'the sections: Home, Teams, Fixtures, Ladders, News, Sponsors, About', nav)
    check(html[''].includes('data-site-register') && /Register/.test(text(html[''])), 'and Register on every page')
    const home = text(html[''])
    check(home.includes(`${TAG} season launch`), 'Home carries the news')
    check(home.includes(`${TAG} Bakery`), 'and the sponsors')
    check(/club-logos/.test(html['']) && /data-club-scope/.test(html['']) && /--brand:/.test(html['']), 'in the club’s crest and colours (the club’s colour is the accent)')
    check(text(html['/about']).includes('we play at the oval on Saturdays') && /Where we play/i.test(text(html['/about'])), 'About: the club’s own words and where it plays')
    check(text(html['/sponsors']).includes('Pies for the canteen') && /rel="noopener noreferrer sponsored"/.test(html['/sponsors']), 'Sponsors: the name, the line and a link marked as sponsored')
    const teams = text(html['/teams'])
    check(st.teams.every((t) => teams.toLowerCase().includes(t.name.toLowerCase())), 'Teams: every team by name')
    check(/Follow this team/.test(teams) && /href="\/c\/[^"]+\?division=[^"]+&amp;team=[0-9a-f-]{36}"/.test(html['/teams']), '"Follow this team" opens the league’s page for that team — no account')
    check(!/Training:/.test(teams) && st.teams.every((t) => t.training === null), 'training times are not shown unless the club chooses')
    await owner.client.rpc('save_club_site', { p_academy: DEMO_ACADEMY, p_tagline: `${TAG} football for everyone`, p_about: `${TAG} — we play at the oval on Saturdays.\n\nEveryone gets a game.`, p_show_training: true })
    check((await site()).teams.every((t) => Array.isArray(t.training)), 'ticked, each team carries its weekly training (day, time, ground)')
    await owner.client.rpc('save_club_site', { p_academy: DEMO_ACADEMY, p_tagline: `${TAG} football for everyone`, p_about: `${TAG} — we play at the oval on Saturdays.\n\nEveryone gets a game.`, p_show_training: false })
    const live = (await stranger.rpc('public_club_live_today', { p_slug: SLUG })).data
    check(live && Array.isArray(live.games), `the live match centre’s read answers for the club (${live?.games?.length ?? 0} of its games today)`)
  }

  // ============================================================ 3. the public rules
  head('3. The public rules')
  {
    const all = Object.values(html).join(' ')
    const plain = text(all)
    check(names.length > 20 && names.every((n) => !plain.includes(n)), `no child’s or adult’s name on any page (${names.length} names checked)`)
    check(!/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i.test(plain) && phones.every((p) => !all.includes(p)), 'no email address and no phone number')
    check(!/roster|date of birth|\bdob\b/i.test(plain), 'no roster and no birthday')
    const fx = async () => (await stranger.rpc('public_club_fixtures', { p_slug: SLUG })).data
    const before = await fx()
    check(![...before.upcoming, ...before.results].some((f) => f.competition === `${TAG} Cup`) && !text(html['/fixtures']).includes(`${TAG} Cup`), 'a competition that is not published yet shows nothing: no fixture, no result')
    check(!(await stranger.rpc('public_club_ladders', { p_slug: SLUG })).data.some((l) => l.competition === `${TAG} Cup`), 'and no ladder')
    await admin.from('competitions').update({ published_at: new Date().toISOString(), public_slug: 'zz-hiro36-cup' }).eq('id', comp.id)
    const after = await fx()
    const coming = after.upcoming.find((f) => f.competition === `${TAG} Cup`)
    const result = after.results.find((f) => f.competition === `${TAG} Cup`)
    check(coming?.home === `${TAG} Visitors` && coming.away === `${TAG} Under 8s` && coming.our_side === 'away' && coming.ground === `${TAG} Oval`, 'published, its game next week appears: who, when, where')
    check(result?.home_score === 4 && result.away_score === 2 && result.state === 'played', 'and last week’s result: 4–2')
    const lad = (await stranger.rpc('public_club_ladders', { p_slug: SLUG })).data.find((l) => l.competition === `${TAG} Cup`)
    check(lad?.rows.length === 2 && lad.rows[0].team === `${TAG} Under 8s` && lad.rows[0].ours === true && lad.rows[0].points === 3, 'and its ladder, with the club’s own team marked')
    const fp = await page(`/${SLUG}/fixtures`)
    const lp = await page(`/${SLUG}/ladders`)
    check(text(fp.body).includes(`${TAG} Visitors`) && fp.body.includes('data-site-fixture') && fp.body.includes('data-site-result'), 'the Fixtures page shows it: a ticket for what is coming, a scoreboard row for the result')
    check(text(lp.body).includes(`${TAG} Under 8s`) && lp.body.includes('data-site-ladder-row="ours"'), 'the Ladders page shows the table')
    html['/fixtures'] = fp.body
    html['/ladders'] = lp.body
  }

  // ============================================================ 4. news
  head('4. News: a simple staff post, a picture that must be vouched for, one tap to take down')
  let withPic
  {
    const save = (data, id = null, c = owner.client) => c.rpc('save_club_news', { p_academy: DEMO_ACADEMY, p_id: id, p_data: data })
    for (const [name, c] of [['a parent', parent], ['a coach', coach], ['another club', ravens]]) check((await save({ title: `${TAG} not theirs`, body: 'x' }, null, c.client)).error?.code === '42501', `${name} cannot write a post`)
    check(/email address/.test((await save({ title: `${TAG} contact`, body: 'Email coach@example.org to come along.' })).error?.message ?? ''), 'a post with an email address is refused, and told why')
    check(/phone number/.test((await save({ title: `${TAG} contact`, body: 'Ring 0412 345 678.' })).error?.message ?? ''), 'and one with a phone number')
    check(/phone number|email/.test((await owner.client.rpc('save_club_site', { p_academy: DEMO_ACADEMY, p_tagline: null, p_about: 'Call the secretary on (02) 9876 5432.', p_show_training: false })).error?.message ?? ''), 'About refuses a phone number too')
    // One picture, put where the screen puts it (the service role stands in for the staff member's upload).
    const jpeg = Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=', 'base64')
    const path = `${DEMO_ACADEMY}/news-zz-hiro36.jpg`
    const up = await admin.storage.from('club-news').upload(path, jpeg, { contentType: 'image/jpeg', upsert: true })
    check(up.error == null, 'a picture is stored in the club’s own folder', up.error?.message)
    const url = admin.storage.from('club-news').getPublicUrl(path).data.publicUrl
    check((await save({ title: `${TAG} elsewhere`, body: 'A picture from somewhere else.', image_url: 'https://example.org/kid.jpg' })).error != null, 'a picture from anywhere else is refused')
    const made = await save({ title: `${TAG} grand final day`, body: 'Both under 12 teams are through to the grand final.', image_url: url, image_width: 1200, image_height: 800 })
    withPic = made.data
    check(made.error == null && withPic, 'a post with the picture is kept as a draft', made.error?.message)
    const pub = await owner.client.rpc('publish_club_news', { p_id: withPic, p_on: true })
    check(/no child is identifiable/.test(pub.error?.message ?? ''), 'it cannot be published until staff confirm no child is identifiable, or there is consent', pub.error?.message)
    check((await stranger.rpc('public_club_news', { p_slug: SLUG, p_id: withPic })).data === null, 'and a stranger cannot read the draft')
    await save({ title: `${TAG} grand final day`, body: 'Both under 12 teams are through to the grand final.', image_url: url, image_width: 1200, image_height: 800, photo_ok: true }, withPic)
    check((await owner.client.rpc('publish_club_news', { p_id: withPic, p_on: true })).error == null, 'confirmed, it publishes')
    const { data: row } = await admin.from('club_news').select('photo_ok_by, photo_ok_at, published_at').eq('id', withPic).single()
    check(row.photo_ok_by === owner.session.user.id && row.photo_ok_at && row.published_at, 'who confirmed it and when are kept with the post')
    const pp = await page(`/${SLUG}/news/${withPic}`)
    check(text(pp.body).includes('Both under 12 teams are through') && /<img[^>]+width="1200"[^>]+height="800"/.test(pp.body), 'the post’s page shows the words and the picture, with its size so nothing jumps')
    check(/<meta property="og:image" content="[^"]*club-news/.test(pp.body), 'and shares with its picture')
    html['/news/post'] = pp.body
    const feed = (await parent.client.rpc('club_news_feed', { p_academy: DEMO_ACADEMY })).data
    check(feed?.some((p) => p.id === withPic) && feed.some((p) => p.id === postId), 'the same posts are in the app for the club’s own members')
    check((await ravens.client.rpc('club_news_feed', { p_academy: DEMO_ACADEMY })).data === null, 'and not for another club’s')
    check((await parent.client.rpc('publish_club_news', { p_id: withPic, p_on: false })).error?.code === '42501', 'a parent cannot take a post down')
    check((await owner.client.rpc('publish_club_news', { p_id: withPic, p_on: false })).error == null, 'staff take it down in one call')
    const gone = await page(`/${SLUG}/news/${withPic}`)
    check(/That post is not here any more/.test(text(gone.body)) && !text(gone.body).includes('Both under 12 teams') && (await stranger.rpc('public_club_news', { p_slug: SLUG, p_id: withPic })).data === null, 'and it is gone from the site')
    await owner.client.rpc('publish_club_news', { p_id: withPic, p_on: true })
  }

  // ============================================================ 5. the club's own domain
  head('5. The club’s own domain: the steps, Check, and host routing')
  {
    check(isOwnHost('localhost:3101', MAIN) && isOwnHost('abc123--some-site.netlify.app', MAIN) && isOwnHost(TARGET, MAIN) && !isOwnHost(GOOD, MAIN), 'Squadroom’s own hosts are told from a club’s')
    const d = (p) => decideForClubDomain(p, SLUG)
    check(d('/').kind === 'rewrite' && d('/').path === `/${SLUG}` && d('/teams').path === `/${SLUG}/teams` && d('/news/abc').path === `/${SLUG}/news/abc`, 'on a club’s domain, / and the sections are the club’s pages')
    check(d('/register').kind === 'redirect' && d('/register').path === `/${SLUG}/register` && d('/signin').kind === 'redirect' && d('/admin').kind === 'redirect', 'Register and everything that needs an account go to Squadroom’s own address')
    const step = dnsSteps(GOOD, TARGET)
    check(step.record === 'CNAME' && step.name === 'www' && step.value === TARGET && dnsSteps('yourclub.com.au', TARGET).record === 'A', 'the DNS step: a CNAME for www to the site, an A record for a bare domain')
    check((await parent.client.rpc('add_club_domain', { p_academy: DEMO_ACADEMY, p_domain: GOOD })).error?.code === '42501', 'a parent cannot add a domain')
    check((await owner.client.rpc('add_club_domain', { p_academy: DEMO_ACADEMY, p_domain: 'not a domain' })).error != null, 'something that is not a domain is refused')
    check((await owner.client.rpc('add_club_domain', { p_academy: DEMO_ACADEMY, p_domain: TARGET })).error != null, 'Squadroom’s own address is refused')
    const a1 = await owner.client.rpc('add_club_domain', { p_academy: DEMO_ACADEMY, p_domain: `https://${GOOD.toUpperCase()}/home` })
    const a2 = await owner.client.rpc('add_club_domain', { p_academy: DEMO_ACADEMY, p_domain: NOBODY })
    check(a1.error == null && a2.error == null, 'the owner adds the club’s domain, typed any way', a1.error?.message ?? a2.error?.message)
    check((await stranger.rpc('public_club_by_domain', { p_host: GOOD })).data === null, 'added is not verified: the domain routes to nobody')
    const checkIt = async (id, stub, who_ = owner) => {
      const res = await fetch(`${BASE}/api/club-site/domain-check`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: `${cookieOf(who_)}; squadroom-test-dns=${stub}` }, body: JSON.stringify({ academyId: DEMO_ACADEMY, domainId: id }) })
      return { status: res.status, ...(await res.json().catch(() => ({}))) }
    }
    check((await checkIt(a1.data, `cname:${TARGET}`, parent)).status === 403 && (await checkIt(a1.data, `cname:${TARGET}`, ravens)).status === 403, 'a parent and another club cannot run the check')
    const c0 = await checkIt(a1.data, 'none')
    check(c0.verified === false && /No CNAME record found yet/.test(c0.result ?? ''), 'Check with no record: not yet, and it says what it looked for', JSON.stringify(c0))
    const c1 = await checkIt(a1.data, 'cname:somewhere-else.example.net')
    check(c1.verified === false && /which is not Squadroom/.test(c1.result ?? ''), 'a record that points somewhere else: no, and it says where it points')
    check((await owner.client.rpc('record_club_domain_check', { p_domain: a1.data, p_verified: true, p_result: 'a browser says so' })).error != null, 'a browser cannot say a domain is verified')
    // The unverified host first (the proxy remembers a host for five minutes).
    const n0 = await page('/', NOBODY)
    check(n0.status === 307 && n0.location === `${MAIN}/for-clubs`, 'a host nobody verified shows nobody’s club: it is sent to Squadroom’s own front page', `${n0.status} ${n0.location}`)
    const c2 = await checkIt(a1.data, `cname:${TARGET}`)
    check(c2.verified === true && new RegExp(`CNAME → ${TARGET.replace(/\./g, '\\.')}`).test(c2.result ?? ''), 'the right record: found', JSON.stringify(c2))
    check((await stranger.rpc('public_club_by_domain', { p_host: `${GOOD}:443` })).data === SLUG && (await site()).domain === GOOD, 'now the domain is the club’s')
    const h = await page('/', GOOD)
    check(h.status === 200 && h.body.includes(`data-club-site="${SLUG}"`), 'the club’s domain serves the club’s Home at /', String(h.status))
    check(/<link rel="canonical" href="([^"]+)"/.exec(h.body)?.[1] === `https://${GOOD}`, 'and the canonical address is now the club’s own domain')
    const ht = await page('/teams', GOOD)
    check(ht.status === 200 && /Follow this team/.test(text(ht.body)), '/teams on the club’s domain is its Teams page')
    const hr = await page('/register', GOOD)
    check(hr.status === 307 && hr.location === `${MAIN}/${SLUG}/register`, 'Register goes to Squadroom’s own address, where an account can be made', `${hr.status} ${hr.location}`)
    const hs = await page('/signin', GOOD)
    check(hs.status === 307 && hs.location === `${MAIN}/signin`, 'and so does anything that is the app')
    check(/href="[^"]*\/demo-academy\/register"/.test(h.body) && h.body.includes(`${MAIN}/${SLUG}/register`), 'the site’s own Register button already points there')
    const own = await page(`/${SLUG}`)
    check(own.status === 200 && own.body.includes(`data-club-site="${SLUG}"`), 'on Squadroom’s own host /demo-academy is unchanged by any of this')
  }

  // ============================================================ 6. who
  head('6. Who may edit, and a stranger')
  {
    for (const [name, c] of [['a parent', parent], ['a coach', coach], ['another club', ravens]]) check((await c.client.rpc('club_site_admin', { p_academy: DEMO_ACADEMY })).data === null, `${name} has no editor`)
    for (const t of ['club_news', 'club_domains', 'club_site_settings']) {
      const r = await stranger.from(t).select('*').limit(1)
      const r2 = await owner.client.from(t).select('*').limit(1)
      check((r.error != null || (r.data ?? []).length === 0) && (r2.error != null || (r2.data ?? []).length === 0), `${t} is read by no browser, the owner’s included`)
    }
    check((await stranger.rpc('club_site_admin', { p_academy: DEMO_ACADEMY })).error != null && (await stranger.rpc('save_club_news', { p_academy: DEMO_ACADEMY, p_id: null, p_data: {} })).error != null, 'a stranger can call none of the club’s side')
  }

  // ============================================================ 7. on a phone
  head('7. Fast on a phone: 375px, light and dark')
  {
    const v = await phone(null, { org: null })
    const sane = async (path, name, wait) => {
      await v.go(`/${SLUG}${path}`, wait ?? '[data-club-site]')
      const m = await v.page.evaluate(async () => {
        let cls = 0
        try {
          const po = new PerformanceObserver((list) => { for (const e of list.getEntries()) if (!e.hadRecentInput) cls += e.value })
          po.observe({ type: 'layout-shift', buffered: true })
          await new Promise((r) => setTimeout(r, 1500))
          po.disconnect()
        } catch { /* no observer: nothing measured */ }
        const imgs = [...document.querySelectorAll('img')]
        return { cls, imgs: imgs.length, unsized: imgs.filter((i) => !i.getAttribute('width') || !i.getAttribute('height')).length, wide: document.scrollingElement.scrollWidth > window.innerWidth + 1 }
      })
      check(m.unsized === 0, `${name}: every image carries its size (${m.imgs} images)`)
      check(m.cls < 0.1, `${name}: no layout shift (${m.cls.toFixed(3)})`)
      check(!m.wide, `${name}: fits a 375px phone`)
      await shots(v.page, name)
    }
    await sane('', 'home')
    check(!(await has(v.page, 'nav[aria-label="Main"]')) && !/Home\s+Chat\s+Fixtures/.test(await words(v.page)), 'a stranger is offered no app tab bar and no sign-in')
    await sane('/teams', 'teams')
    await sane('/fixtures', 'fixtures')
    await sane('/ladders', 'ladders')
    await sane('/news', 'news')
    await sane(`/news/${withPic}`, 'post', '[data-site-post]')
    await sane('/sponsors', 'sponsors')
    await sane('/about', 'about')
    // One tap from Home into a section, and into the league's page for a game.
    await v.go(`/${SLUG}`, '[data-site-nav]')
    await tap(v.page, '[data-site-link="fixtures"]')
    await v.page.waitForFunction((p) => location.pathname === p, { timeout: 30000 }, `/${SLUG}/fixtures`).catch(() => null)
    check(new URL(v.page.url()).pathname === `/${SLUG}/fixtures`, 'one tap from Home to Fixtures')
    await v.context.close()

    // The club's side: More → Club website.
    const o = await phone(sessionCookie(owner))
    await o.go('/more', '[data-more-row="club_site"]')
    check(await has(o.page, '[data-more-row="club_site"]') && (await has(o.page, '[data-more-row="news"]')), 'More has "Club website" for the people who run the club, and "Club news" for every member')
    await tap(o.page, '[data-more-row="club_site"]')
    await o.page.waitForSelector('[data-site-editor]', { timeout: 30000 }).catch(() => null)
    await sleep(600)
    const et = await words(o.page, '[data-site-editor]')
    check(/demo-academy/.test(et) && /About the club/i.test(et) && /News/i.test(et) && /Your own domain/i.test(et), 'the editor: the address, About, News, your own domain', et.slice(0, 200))
    check(/Record found/i.test(await words(o.page, `[data-site-domain="${GOOD}"]`)) && /The last step is ours: Squadroom adds the domain at our host/.test(await words(o.page, `[data-site-domain="${GOOD}"]`)), 'a domain whose record was found says honestly that the last step is Squadroom’s')
    const waitRow = await words(o.page, `[data-site-domain="${NOBODY}"]`)
    check(/CNAME/.test(waitRow) && /Points to/i.test(waitRow) && /Waiting for the record/i.test(waitRow), 'a domain still waiting shows the record to add: type, name, points to', waitRow.slice(0, 200))
    check(await fits(o.page), 'it fits a 375px phone')
    await shots(o.page, 'editor')
    await shots(o.page, 'editor-domain', '[data-site-domains]')
    // Take a post down from the screen: one tap.
    await tap(o.page, `[data-site-post-row="${withPic}"] [data-site-take-down]`)
    await sleep(1800)
    const { data: down } = await admin.from('club_news').select('published_at').eq('id', withPic).single()
    check(down.published_at === null, 'Take down on a post: one tap, and it is off the site')
    await tap(o.page, '[data-site-news-new]')
    await o.page.waitForSelector('[data-site-post-form]', { timeout: 10000 }).catch(() => null)
    await setValue(o.page, '[data-site-post-title]', `${TAG} written on the screen`)
    await setValue(o.page, '[data-site-post-body]', 'Training is back on Tuesday.')
    await sleep(200)
    await shots(o.page, 'post-form', '[data-site-post-form]')
    await tap(o.page, '[data-site-post-publish]')
    await sleep(2000)
    const { data: typed } = await admin.from('club_news').select('published_at').eq('academy_id', DEMO_ACADEMY).eq('title', `${TAG} written on the screen`).maybeSingle()
    check(Boolean(typed?.published_at), 'a post written and published on the screen is live')
    await o.context.close()

    const p = await phone(sessionCookie(parent))
    await p.go('/news', '[data-app-news]')
    check(/written on the screen/i.test(await words(p.page, '[data-app-news]')), 'a parent reads the club’s news in the app')
    await shots(p.page, 'app-news')
    await p.go('/admin/site', 'body')
    await sleep(1200)
    check(await has(p.page, '[data-site-refused]') && !(await has(p.page, '[data-site-editor]')), 'and is told the website is not theirs to edit')
    await p.context.close()

    await setSwitch(KEY, false)
    const door = await page(`/${SLUG}`)
    // The suite's own published cup is on the front door's list while it exists; nothing else may differ.
    const doorNow = text(door.body).replace(new RegExp(`${TAG} Cup[^›]*› `, 'g'), '')
    check(!door.body.includes('data-club-site') && doorNow === doorBefore, 'switch off: /demo-academy is the front door again, word for word as before', (() => { const x = doorNow; let i = 0; while (i < x.length && x[i] === doorBefore[i]) i++; return `at ${i}: was «${doorBefore.slice(Math.max(0, i - 40), i + 80)}» now «${x.slice(Math.max(0, i - 40), i + 80)}»` })())
    check(/Not found/.test(text((await page(`/${SLUG}/news`)).body)), 'and the sections are gone')
    const o2 = await phone(sessionCookie(owner))
    await o2.go('/more', '[data-more]')
    check(!(await has(o2.page, '[data-more-row="club_site"]')) && !(await has(o2.page, '[data-more-row="news"]')), 'no "Club website" and no "Club news" in More')
    await o2.go('/more/features', 'body')
    check(/Club website/i.test(await words(o2.page)), 'More → Add features offers "Club website"')
    await shots(o2.page, 'add-features')
    await o2.context.close()
  }
} catch (e) {
  s.bad(`the suite stopped: ${e.stack ?? e.message}`)
} finally {
  await s.finish()
  await tidy()
  await s.restoreSwitches()
  const { count: left } = await admin.from('club_news').select('id', { count: 'exact', head: true }).eq('academy_id', DEMO_ACADEMY)
  const { count: left2 } = await admin.from('club_domains').select('id', { count: 'exact', head: true }).like('domain', '%zz-hiro36%')
  check(left === 0 && left2 === 0, 'nothing of the suite’s is left in the demo')
}
s.verdict()
