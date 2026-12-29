// Run: BASE_URL=http://localhost:3101 node --env-file=.env.local scripts/test-hiro-10-kit-orders.mjs
//   (needs the app running)
//
// hiro item 10 (docs/HIRO_BUILD.md): "Kit ordering inside registration and
// offers: sizes per item, paid with the fee, club order list, supplier CSV
// ready for Libero Apparel."  Switch: `kit_orders`, off by default.
// Migrations 0367–0368.
//
//   1. switch off — nothing on the public page, no catalogue, nothing
//      saved or offered, a fee quoted as it was, no row in More, no tabs;
//   2. the club sets its kit: name, sizes, a price or included, required or
//      optional, what is printed; and which programs order it;
//   3. a family picks sizes per item per child in the app; the price joins
//      the fee's ONE total (the quote, the payments list, who-owes, the
//      Treasurer's list) and is never a second fee; a required item with no
//      size, or a size the club does not offer, is refused by the database;
//   4. the public form: the request carries the choice, the database prices
//      it, the pay-now figure includes it, approval hands it to the player;
//   5. an offer cannot be accepted without the required kit;
//   6. the club's order list: by item and size, by team, who has paid, what
//      is new since the last order was marked as sent; a paid fee locks its
//      kit;
//   7. the supplier's file: the documented columns, a row per line; marking
//      an order as sent, in three taps from More;
//   8. another club, a coach, a parent and a stranger;
//   9. the screens at 375px, light and dark (.shots/hiro/10-*.png).
//
// Demo Academy only. Everything made here is tagged and removed, and the
// switches are put back as found.
import { hiroSuite, DEMO_ACADEMY, sleep, day } from './_hiro-suite.mjs'
import { createAccount, deleteAccount, accountId } from './_account.mjs'
import { SUPPLIER_COLUMNS } from '../lib/kit.ts'

const KEY = 'kit_orders'
const TAG = 'ZZ-hiro10'
const FAM_EMAIL = 'zz.hiro10.family@squadroom-demo.test'
const FAM2_EMAIL = 'zz.hiro10.public@squadroom-demo.test'
const s = await hiroSuite({ item: '10', switches: [KEY, 'programs', 'kit'] })
const { BASE, admin, stranger, check, head, who, cookieOf, sessionCookie, post, get, clientOf, setSwitch, phone, has, words, fits, tap, tapText, setValue, shots } = s
const { owner, coach, parent, ravens } = who

async function tidy() {
  const ids = []
  for (const e of [FAM_EMAIL, FAM2_EMAIL]) {
    const id = await accountId(admin, e).catch(() => null)
    if (id) ids.push(id)
  }
  const { data: progs } = await admin.from('programs').select('id').eq('academy_id', DEMO_ACADEMY).like('name', `${TAG}%`)
  const progIds = (progs ?? []).map((p) => p.id)
  const { data: kids } = await admin.from('players').select('id').eq('academy_id', DEMO_ACADEMY).like('full_name', `${TAG}%`)
  const kidIds = (kids ?? []).map((k) => k.id)
  if (progIds.length) {
    await admin.from('kit_order_lines').delete().in('program_id', progIds)
    await admin.from('offers').delete().in('squad_program_id', progIds)
  }
  await admin.from('kit_order_batches').delete().eq('academy_id', DEMO_ACADEMY).like('note', `${TAG}%`)
  const { data: items } = await admin.from('kit_items').select('id').eq('academy_id', DEMO_ACADEMY).like('name', `${TAG}%`)
  for (const i of items ?? []) {
    await admin.from('kit_order_lines').delete().eq('item_id', i.id)
    await admin.from('kit_items').delete().eq('id', i.id)
  }
  if (kidIds.length) {
    await admin.from('refunds').delete().in('player_id', kidIds)
    await admin.from('payments').delete().in('player_id', kidIds)
  }
  const { data: reqs } = await admin.from('registration_requests').select('id').eq('academy_id', DEMO_ACADEMY).like('child_name', `${TAG}%`)
  for (const r of reqs ?? []) {
    await admin.from('payments').delete().eq('registration_request_id', r.id)
    await admin.from('registration_requests').delete().eq('id', r.id)
  }
  for (const id of progIds) await admin.from('programs').delete().eq('id', id)
  await admin.from('payment_requests').delete().eq('academy_id', DEMO_ACADEMY).like('title', `${TAG}%`)
  if (kidIds.length) {
    await admin.from('consent_acceptances').delete().in('player_id', kidIds)
    await admin.from('player_guardians').delete().in('player_id', kidIds)
    await admin.from('players').delete().in('id', kidIds)
  }
  await admin.from('teams').delete().eq('academy_id', DEMO_ACADEMY).like('name', `${TAG}%`)
  if (ids.length) {
    await admin.from('notification_queue').delete().in('profile_id', ids)
    await admin.from('team_members').delete().in('profile_id', ids)
    await admin.from('academy_members').delete().in('profile_id', ids)
  }
  await admin.from('registration_attempts').delete().gte('created_at', '1970-01-01')
  for (const e of [FAM_EMAIL, FAM2_EMAIL]) await deleteAccount(admin, e).catch(() => {})
}
await tidy()

try {
  await setSwitch('programs', true)
  await setSwitch('kit', false)
  await setSwitch(KEY, false)

  // ------------------------------------------------------------ what it works on
  const fam = await createAccount(BASE, { first: TAG, last: 'Parent', email: FAM_EMAIL, mobile: '0400 910 001' })
  const famId = await accountId(admin, FAM_EMAIL)
  const famC = clientOf(fam.cookies)
  await admin.from('academy_members').insert({ academy_id: DEMO_ACADEMY, profile_id: famId, role: 'parent', status: 'active' })
  const { data: team } = await admin.from('teams').insert({ academy_id: DEMO_ACADEMY, name: `${TAG} U10 Blue`, age_group: 'U10', season: '2099', status: 'active' }).select('id').single()
  const { data: fee } = await admin.from('payment_requests').insert({ academy_id: DEMO_ACADEMY, title: `${TAG} Squad fee`, amount_cents: 30000, per_player: true, due_on: day(40) }).select('id').single()
  const { data: squad, error: sqErr } = await admin.from('programs').insert({ academy_id: DEMO_ACADEMY, name: `${TAG} U10 Blue 2099`, kind: 'squad', status: 'open', season: '2099', team_id: team.id, payment_request_id: fee.id, payment_required: true, born_from_year: 2010, born_to_year: 2020 }).select('id').single()
  if (sqErr) throw new Error(`the squad: ${sqErr.message}`)
  await admin.from('payment_requests').update({ program_id: squad.id }).eq('id', fee.id)
  const { data: free } = await admin.from('programs').insert({ academy_id: DEMO_ACADEMY, name: `${TAG} Free clinic`, kind: 'camp', status: 'open', season: '2099' }).select('id').single()
  const { data: trial } = await admin.from('programs').insert({ academy_id: DEMO_ACADEMY, name: `${TAG} Trial`, kind: 'trial', status: 'open', season: '2099' }).select('id').single()
  const kid = async (first, guardian = famId) => {
    const { data: p, error } = await admin.from('players').insert({ academy_id: DEMO_ACADEMY, full_name: `${TAG} ${first}`, dob: '2015-05-05' }).select('id').single()
    if (error) throw new Error(`player ${first}: ${error.message}`)
    await admin.from('player_guardians').insert({ academy_id: DEMO_ACADEMY, player_id: p.id, profile_id: guardian, relationship: 'parent' })
    return p.id
  }
  const alex = await kid('Alex')
  const bo = await kid('Bo')
  const cy = await kid('Cy')
  const pub = async () => (await stranger.rpc('public_programs', { p_slug: 'demo-academy' })).data
  const consents = ((await pub()).consents ?? []).filter((c) => c.required).map((c) => ({ id: c.id, version: c.version }))
  const quote = async (player, c = famC.client) => (await c.rpc('quote_payment', { p_request: fee.id, p_player: player })).data

  // ============================================================ 1. switch off
  head('1. Switch off: nothing anywhere, and a fee is quoted as it was')
  {
    const p0 = await pub()
    check(p0.programs.every((p) => !('kit' in p)), 'the public registration page carries no kit')
    check((await owner.client.rpc('kit_catalogue', { p_academy: DEMO_ACADEMY })).data === null, 'the club has no catalogue to open')
    const save = await owner.client.rpc('save_kit_item', { p_academy: DEMO_ACADEMY, p_item: null, p_data: { name: `${TAG} Shirt`, sizes: ['8', '10'], price_cents: 4500 } })
    check(save.error?.code === '42501', 'an item cannot be saved', save.error?.message)
    check((await owner.client.rpc('set_program_kit', { p_program: squad.id, p_on: true })).error?.code === '42501', 'nor a program ticked')
    check((await famC.client.rpc('kit_for', { p_program: squad.id, p_player: alex })).data === null, 'a family is offered nothing')
    check((await famC.client.rpc('set_kit_order', { p_program: squad.id, p_player: alex, p_lines: [] })).error != null, 'and can order nothing')
    const q = await quote(alex)
    check(q.net_cents === 30000 && !('kit_cents' in q), 'the fee is quoted at $300.00 with no kit keys', JSON.stringify(q).slice(0, 160))
    check((await owner.client.rpc('kit_orders', { p_academy: DEMO_ACADEMY })).data === null, 'there is no order list')
    check((await get(`/api/export/kit?academyId=${DEMO_ACADEMY}`, cookieOf(owner))).status === 403, 'and no supplier file')
  }

  // ============================================================ 2. the club's kit
  head('2. Switch on: the club sets its kit and who orders it')
  await setSwitch(KEY, true)
  let shirt, shorts, socks, hoodie
  {
    const save = (data, item = null, c = owner.client) => c.rpc('save_kit_item', { p_academy: DEMO_ACADEMY, p_item: item, p_data: data })
    check((await save({ name: `${TAG} Shirt`, sizes: ['8'] }, null, parent.client)).error?.code === '42501', 'a parent cannot add an item')
    check((await save({ name: `${TAG} Shirt`, sizes: ['8'] }, null, coach.client)).error?.code === '42501', 'nor a coach')
    check((await save({ name: `${TAG} Shirt`, sizes: ['8'] }, null, ravens.client)).error?.code === '42501', 'nor another club')
    check((await save({ name: 'x', sizes: ['8'] })).error != null, 'an item needs a name')
    check((await save({ name: `${TAG} Shirt`, sizes: [] })).error != null, 'and at least one size')
    check((await save({ name: `${TAG} Shirt`, sizes: ['8'], image_url: 'javascript:alert(1)' })).error != null, 'and a picture that is an https link')
    shirt = (await save({ name: `${TAG} Home shirt`, garment: 'shirt', sizes: ['8', '10', ' 10 ', '12', '14'], price_cents: 4500, required: true, print_number: true, print_name: true })).data
    shorts = (await save({ name: `${TAG} Shorts`, garment: 'shorts', sizes: ['8', '10', '12'], price_cents: 2500, required: true })).data
    socks = (await save({ name: `${TAG} Socks`, garment: 'socks', sizes: ['K13-3', '2-7'], price_cents: 0 })).data
    hoodie = (await save({ name: `${TAG} Hoodie`, garment: 'other', sizes: ['Youth M', 'Youth L'], price_cents: 6000 })).data
    check(Boolean(shirt && shorts && socks && hoodie), 'the owner adds four items: a required shirt at $45 and shorts at $25, socks included, an optional hoodie at $60')
    const cat = (await owner.client.rpc('kit_catalogue', { p_academy: DEMO_ACADEMY })).data
    const cs = cat.items.find((i) => i.id === shirt)
    check(cs.sizes.join(',') === '8,10,12,14' && cs.required && cs.print_number && cs.price_cents === 4500, 'kept as typed, a repeated size once', JSON.stringify(cs))
    check(cat.programs.some((p) => p.id === squad.id && p.has_fee && !p.kit_order) && cat.programs.every((p) => p.id !== trial.id), 'the catalogue lists the open programs (never a trial), none ticked yet')
    check((await pub()).programs.every((p) => !('kit' in p)), 'until a program is ticked the public page still carries nothing')
    check((await owner.client.rpc('set_program_kit', { p_program: squad.id, p_on: true, })).error == null && (await owner.client.rpc('set_program_kit', { p_program: free.id, p_on: true })).error == null, 'the owner ticks the squad and the free clinic')
    check((await parent.client.rpc('set_program_kit', { p_program: squad.id, p_on: false })).error?.code === '42501', 'a parent cannot untick one')
    const p1 = await pub()
    const ps = p1.programs.find((p) => p.id === squad.id)
    const pf = p1.programs.find((p) => p.id === free.id)
    check(ps?.kit?.length === 4 && ps.kit[0].name === `${TAG} Home shirt`, 'the public page now offers the squad’s four items, in the club’s order', JSON.stringify(ps?.kit)?.slice(0, 120))
    check(pf?.kit?.length === 1 && pf.kit[0].id === socks, 'a program with no fee offers only what is included — kit is paid with a fee, never by itself', JSON.stringify(pf?.kit)?.slice(0, 160))
    check(p1.programs.filter((p) => p.id !== squad.id && p.id !== free.id).every((p) => !('kit' in p)), 'and no other program gained anything')
  }

  // ============================================================ 3. a family chooses, in the app
  head('3. A family picks sizes per child; the price joins the ONE total')
  const order = (player, lines, c = famC.client, program = squad.id) => c.rpc('set_kit_order', { p_program: program, p_player: player, p_lines: lines })
  {
    const k0 = (await famC.client.rpc('kit_for', { p_program: squad.id, p_player: alex })).data
    check(k0.items.length === 4 && k0.lines.length === 0 && k0.locked === false && k0.complete === false, 'the family is offered the four items, nothing chosen yet')
    check(/Choose a size for the .*Shorts/.test((await order(alex, [{ item_id: shirt, size: '10' }])).error?.message ?? ''), 'a required item left out is refused, by name')
    check(/Choose a size/.test((await order(alex, [{ item_id: shirt, size: '99' }, { item_id: shorts, size: '10' }])).error?.message ?? ''), 'a size the club does not offer is refused')
    check((await order(alex, [{ item_id: shirt, size: '10' }, { item_id: shirt, size: '12' }, { item_id: shorts, size: '10' }])).error != null, 'the same item twice is refused')
    check((await order(alex, [{ item_id: shirt, size: '10' }, { item_id: shorts, size: '10' }], parent.client)).error?.code === '42501', 'another family cannot order for this child')
    const done = await order(alex, [{ item_id: shirt, size: '10', print_number: 7, print_name: 'ALEX' }, { item_id: shorts, size: '10', unit_price_cents: 1 }, { item_id: socks, size: 'K13-3' }])
    check(done.error == null && done.data.kit_cents === 7000 && done.data.lines.length === 3 && done.data.complete, 'shirt 10, shorts 10 and socks: $70.00 of kit, priced by the club’s list whatever the phone sent', done.error?.message ?? JSON.stringify(done.data).slice(0, 200))
    const { data: pl } = await admin.from('players').select('shirt_size, shorts_size, socks_size').eq('id', alex).single()
    check(pl.shirt_size === '10' && pl.shorts_size === '10' && pl.socks_size === 'K13-3', 'the sizes are the player’s own sizes too (the roster and Admin → Kit follow)', JSON.stringify(pl))
    const q = await quote(alex)
    // The demo club has a sibling ladder, so a child's fee may be discounted: the kit never is.
    check(q.kit_cents === 7000 && q.net_cents === q.fee_cents + 7000 && q.fee_cents <= 30000 && q.kit.length === 3 && q.outstanding_cents === q.net_cents, `the quote is ONE total: the fee (${q.fee_cents} cents) + 7000 of kit = ${q.net_cents}, with the kit line by line`, JSON.stringify({ ...q, schedule: undefined }).slice(0, 260))
    check(q.schedule.length === 1 && q.schedule[0].amount_cents === q.net_cents, 'one schedule, one part: the checkout would charge exactly that total')
    const { count: feesNow } = await admin.from('payment_requests').select('id', { count: 'exact', head: true }).eq('academy_id', DEMO_ACADEMY).like('title', `${TAG}%`)
    check(feesNow === 1, 'no second fee was made')
    // Registering in the app: refused without the required kit, taken with it.
    const reg = (player) => famC.client.from('program_registrations').insert({ academy_id: DEMO_ACADEMY, program_id: squad.id, player_id: player, submitted_by: famId }).select('id').maybeSingle()
    const noKit = await reg(bo)
    check(/Choose the kit sizes first/.test(noKit.error?.message ?? ''), 'a program joined in the app is refused by the database until the required kit is chosen', noKit.error?.message)
    await order(bo, [{ item_id: shirt, size: '12' }, { item_id: shorts, size: '12' }, { item_id: hoodie, size: 'Youth L' }])
    const withKit = await reg(bo)
    check(withKit.error == null, 'chosen, the registration goes in', withKit.error?.message)
    const a1 = await reg(alex)
    check(a1.error == null, 'and Alex’s')
    await admin.from('program_registrations').update({ status: 'approved' }).eq('program_id', squad.id).in('player_id', [alex, bo])
    const { data: boPl } = await admin.from('players').select('shirt_size').eq('id', bo).single()
    check(boPl.shirt_size === '12', 'a club’s own word for a size ("Youth L") stays on the order; the roster keeps its fixed list')
    const mine = (await famC.client.rpc('my_payment_requests', { p_academy: DEMO_ACADEMY })).data.filter((r) => r.request_id === fee.id)
    check(mine.length === 2 && mine.find((r) => r.player_id === alex)?.amount_cents === 37000 && mine.find((r) => r.player_id === bo)?.amount_cents === 30000 + 4500 + 2500 + 6000, 'the family’s payments list shows each child’s total: $370.00 and $430.00', JSON.stringify(mine.map((r) => r.amount_cents)))
    const owes = (await owner.client.rpc('outstanding_fees', { p_academy: DEMO_ACADEMY })).data.filter((r) => r.request_id === fee.id)
    const qa = await quote(alex)
    const qb = await quote(bo)
    check(owes.length === 2 && owes.find((r) => r.player_id === alex)?.outstanding_cents === qa.net_cents && owes.find((r) => r.player_id === bo)?.outstanding_cents === qb.net_cents, 'who-owes reads the same totals as the family’s quote', JSON.stringify(owes.map((r) => [r.net_cents, r.outstanding_cents])) + ` vs ${qa.net_cents}, ${qb.net_cents}`)
    check([qa, qb].every((x) => x.net_cents === x.fee_cents + x.kit_cents), 'a sibling discount comes off the fee and never off the kit')
    const regst = (await owner.client.rpc('payment_register', { p_request: fee.id })).data
    check(regst.find((r) => r.player_id === alex)?.amount_cents === 37000, 'and the Treasurer’s list')
    const lines = (await famC.client.rpc('my_kit_lines', { p_academy: DEMO_ACADEMY })).data
    check(lines.length === 6 && lines.every((l) => [alex, bo].includes(l.player_id)), 'the family reads its own kit lines (for "Includes kit" on Payments)')
    check((await parent.client.rpc('my_kit_lines', { p_academy: DEMO_ACADEMY })).data.every((l) => ![alex, bo].includes(l.player_id)), 'another family reads none of them')
    // A changed mind before paying: the choice is replaced as a whole.
    const again = await order(alex, [{ item_id: shirt, size: '12', print_number: 7 }, { item_id: shorts, size: '10' }])
    check(again.error == null && again.data.lines.length === 2 && again.data.kit_cents === 7000 && (await quote(alex)).kit.length === 2, 'before anything is paid a family can change sizes and drop the socks')
  }

  // ============================================================ 4. the public form
  head('4. The public form: the request carries the kit, the database prices it')
  let fam2, fam2Id, dana
  {
    fam2 = await createAccount(BASE, { first: TAG, last: 'Newcomer', email: FAM2_EMAIL, mobile: '0400 910 002' })
    fam2Id = await accountId(admin, FAM2_EMAIL)
    const register = (body) => post('/api/register/request', { slug: 'demo-academy', programId: squad.id, guardianName: `${TAG} Newcomer`, guardianPhone: '0400 910 002', guardianEmail: FAM2_EMAIL, childName: `${TAG} Dana`, childDob: '2015-06-06', consents, ...body }, fam2.cookie)
    const r0 = await register({})
    const b0 = await r0.json()
    check(r0.status === 400 && /Choose a size for the/.test(b0.error ?? ''), 'a registration without the required kit is refused in plain words', `${r0.status} ${b0.error}`)
    const r1 = await register({ kit: [{ item_id: shirt, size: 'XXL' }, { item_id: shorts, size: '8' }] })
    check(r1.status === 400, 'and one with a size the club does not offer')
    const r2 = await register({ kit: [{ item_id: shirt, size: '8', unit_price_cents: 0, print_number: 9 }, { item_id: shorts, size: '8' }] })
    const b2 = await r2.json()
    check(r2.status === 200 && b2.requestId, 'with the kit chosen it is sent', `${r2.status} ${b2.error ?? ''}`)
    const { data: kl } = await admin.from('kit_order_lines').select('unit_price_cents, player_id, request_id, size').eq('registration_request_id', b2.requestId)
    check(kl.length === 2 && kl.reduce((n, l) => n + l.unit_price_cents, 0) === 7000 && kl.every((l) => l.player_id === null && l.request_id === fee.id), 'kept as two lines on the request, priced by the database ($70.00), on the program’s own fee')
    // The pay-now figure includes it (the quote writes nothing and needs no Stripe).
    await admin.from('programs').update({ pay_timing: 'now' }).eq('id', squad.id)
    const pq = await (await post('/api/register/pay', { requestId: b2.requestId, secret: b2.secret, quote: true }, fam2.cookie)).json()
    check(pq.quote === true && pq.amount_cents === 37000 && pq.kit_cents === 7000, 'where the program is paid on registration, the figure before the tap is the fee and the kit together: $370.00', JSON.stringify(pq).slice(0, 200))
    await admin.from('programs').update({ pay_timing: 'after_approval' }).eq('id', squad.id)
    const orders0 = (await owner.client.rpc('kit_orders', { p_academy: DEMO_ACADEMY })).data
    check(orders0.waiting >= 2 && orders0.teams.every((t) => t.lines.every((l) => !/Dana/.test(l.player))), 'an undecided registration’s kit is counted as waiting and named nowhere on the order list', JSON.stringify({ waiting: orders0.waiting }))
    const ap = await post('/api/register/approve', { requestId: b2.requestId, decision: 'approve' }, cookieOf(owner))
    check(ap.status === 200, 'the club approves', `${ap.status} ${(await ap.text()).slice(0, 160)}`)
    const { data: d } = await admin.from('players').select('id, shirt_size').eq('academy_id', DEMO_ACADEMY).eq('full_name', `${TAG} Dana`).maybeSingle()
    dana = d?.id
    const { data: kl2 } = await admin.from('kit_order_lines').select('player_id').eq('registration_request_id', b2.requestId)
    check(Boolean(dana) && kl2.every((l) => l.player_id === dana) && d.shirt_size === '8', 'approval hands the lines to the player, and the size to the roster')
    const fam2C = clientOf(fam2.cookies)
    const dq = (await fam2C.client.rpc('quote_payment', { p_request: fee.id, p_player: dana })).data
    check(dq?.net_cents === 37000 && dq.kit_cents === 7000, 'and the new family’s fee is one total of $370.00', JSON.stringify(dq).slice(0, 160))
    // A declined registration drops its kit.
    const r3 = await register({ childName: `${TAG} Eli`, kit: [{ item_id: shirt, size: '8' }, { item_id: shorts, size: '8' }] })
    const b3 = await r3.json()
    await post('/api/register/approve', { requestId: b3.requestId, decision: 'decline', note: `${TAG}: full` }, cookieOf(owner))
    const { count: left } = await admin.from('kit_order_lines').select('id', { count: 'exact', head: true }).eq('registration_request_id', b3.requestId)
    check(left === 0, 'a declined registration’s kit is removed')
  }

  // ============================================================ 5. an offer
  head('5. An offer cannot be accepted without the required kit')
  {
    const { data: tr } = await admin.from('program_registrations').insert({ academy_id: DEMO_ACADEMY, program_id: trial.id, player_id: cy, submitted_by: famId, status: 'approved' }).select('id').single()
    const made = await owner.client.rpc('make_offer', { p_registration: tr.id, p_squad_program: squad.id, p_days: 7 })
    check(made.error == null && made.data, 'the club offers Cy a place in the squad', made.error?.message)
    const offers = (await famC.client.rpc('my_offers')).data
    const mine = offers.find((o) => o.id === made.data)
    check(Boolean(mine), 'the family sees the offer')
    const no = await famC.client.rpc('accept_offer', { p_offer: made.data })
    check(/Choose the kit sizes first/.test(no.error?.message ?? ''), 'accepting without the kit is refused by the database', no.error?.message)
    const k = await order(cy, [{ item_id: shirt, size: '14' }, { item_id: shorts, size: '12' }])
    check(k.error == null, 'the family chooses Cy’s kit on the offer', k.error?.message)
    const yes = await famC.client.rpc('accept_offer', { p_offer: made.data })
    check(yes.error == null, 'and the yes is taken', yes.error?.message)
    const cq = await quote(cy)
    check(cq.kit_cents === 7000 && cq.net_cents === cq.fee_cents + 7000, 'Cy’s fee is one total with the kit inside it', JSON.stringify(cq).slice(0, 120))
  }

  // ============================================================ 6. the club's list
  head('6. The club’s order list: by item and size, by team, who has paid, what is new')
  const orders = async (c = owner.client) => (await c.rpc('kit_orders', { p_academy: DEMO_ACADEMY })).data
  {
    const o = await orders()
    // Alex 2 (shirt 12, shorts 10), Bo 3, Dana 2, Cy 2 (accepted → in the program) = 9.
    check(o.garments === 9 && o.new_garments === 9, 'nine garments ordered, all new — no order has been sent', JSON.stringify({ g: o.garments, n: o.new_garments, w: o.waiting }))
    const sh = o.summary.filter((x) => x.item_id === shirt).map((x) => `${x.quantity}x${x.size}`).join(' ')
    check(sh === '1x8 2x12 1x14', 'by item and size, in the club’s size order: shirts 1 × 8, 2 × 12, 1 × 14', sh)
    const t = o.teams.find((x) => x.team === `${TAG} U10 Blue`)
    check(o.teams.length === 1 && t?.garments === 9 && t.lines.length === 9, 'by team: all nine under the squad’s team')
    check(o.money === true && t.lines.every((l) => l.paid === 'unpaid'), 'the owner sees who has paid: nobody yet')
    const al = t.lines.find((l) => /Alex/.test(l.player) && /shirt/.test(l.item))
    check(al.print_number === 7 && al.print_name === 'ALEX', 'the name and number a family typed are on the line')
    const cyl = t.lines.find((l) => /Cy/.test(l.player) && /shirt/.test(l.item))
    check(cyl.print_name === 'CY' && cyl.print_number === null, 'left blank, the name to print is the surname in capitals and the number waits for a squad number', JSON.stringify(cyl))
    // Alex pays in full (the webhook's write, stood in by the service role); Bo pays nothing.
    await admin.from('payments').insert({ academy_id: DEMO_ACADEMY, request_id: fee.id, profile_id: famId, player_id: alex, amount_cents: (await quote(alex)).net_cents, currency: 'aud', status: 'paid', instalment_seq: 1, paid_at: new Date().toISOString() })
    const o2 = await orders()
    const lines2 = o2.teams[0].lines
    check(lines2.filter((l) => /Alex/.test(l.player)).every((l) => l.paid === 'paid') && lines2.filter((l) => /Bo/.test(l.player)).every((l) => l.paid === 'unpaid') && o2.unpaid_new === 7, 'paid in full, Alex’s lines say Paid; seven of the nine are not paid for')
    check((await quote(alex)).outstanding_cents === 0, 'a payment of the one total settles the fee and the kit together')
    const locked = await order(alex, [{ item_id: shirt, size: '14' }, { item_id: shorts, size: '10' }])
    check(/already paid/.test(locked.error?.message ?? ''), 'a paid fee locks its kit: the family is told to ask the club', locked.error?.message)
    check((await famC.client.rpc('kit_for', { p_program: squad.id, p_player: alex })).data.locked === true, 'and the screen is told it is locked')
    check((await orders(coach.client)) === null && (await orders(parent.client)) === null && (await orders(ravens.client)) === null, 'a coach, a parent and another club read no order list')
  }

  // ============================================================ 7. the supplier's file
  head('7. The supplier’s file, and marking an order as sent')
  {
    const res = await get(`/api/export/kit?academyId=${DEMO_ACADEMY}`, cookieOf(owner))
    const text = await res.text()
    const rows = text.trim().split('\r\n')
    check(res.status === 200 && /text\/csv/.test(res.headers.get('content-type') ?? '') && /kit-order-not-sent-/.test(res.headers.get('content-disposition') ?? ''), 'the owner downloads a CSV named for an order not sent yet')
    check(rows[0] === SUPPLIER_COLUMNS.map((c) => c.header).join(','), 'its header is the documented columns, in order: ' + rows[0])
    check(rows.length === 10 && rows.slice(1).every((r) => r.startsWith('Demo Academy,NOT SENT,')), 'one row per line of the order (nine), each with the club and NOT SENT')
    check(rows.some((r) => new RegExp(`${TAG} U10 Blue,${TAG} Alex,${TAG} Home shirt,12,1,ALEX,7$`).test(r)), 'a row reads team, player, item, size, quantity, print name, print number', rows.find((r) => /Alex.*shirt/.test(r)))
    check(rows.some((r) => new RegExp(`${TAG} Shorts,10,1,,$`).test(r)), 'and the print columns are empty for an item the club prints nothing on')
    for (const [name, c] of [['a parent', parent], ['a coach', coach], ['another club', ravens]]) {
      check((await get(`/api/export/kit?academyId=${DEMO_ACADEMY}`, cookieOf(c))).status === 403, `${name} cannot download it`)
    }
    check((await get(`/api/export/kit?academyId=${DEMO_ACADEMY}`)).status === 401, 'nor anyone signed out')
    check((await parent.client.rpc('kit_mark_sent', { p_academy: DEMO_ACADEMY })).error?.code === '42501', 'a parent cannot mark an order as sent')
    const sent = await owner.client.rpc('kit_mark_sent', { p_academy: DEMO_ACADEMY, p_only_paid: true, p_note: `${TAG} first box` })
    check(sent.error == null && /^KIT-\d{4}-\d{3}$/.test(sent.data.reference) && sent.data.garments === 2, `only what is paid for goes first: ${sent.data?.reference}, two garments`, sent.error?.message)
    const o = await orders()
    check(o.new_garments === 7 && o.orders.length >= 1 && o.orders[0].reference === sent.data.reference && o.orders[0].garments === 2, 'the new list drops to seven and the order is kept under Orders sent')
    const f2 = await (await get(`/api/export/kit?academyId=${DEMO_ACADEMY}&order=${sent.data.id}`, cookieOf(owner))).text()
    check(f2.trim().split('\r\n').length === 3 && f2.includes(`,${sent.data.reference},`), 'the sent order’s file holds its two rows under its reference')
    const f3 = await (await get(`/api/export/kit?academyId=${DEMO_ACADEMY}`, cookieOf(owner))).text()
    check(f3.trim().split('\r\n').length === 8 && !/Alex/.test(f3), 'and the next file holds only what is new')
    check((await get(`/api/export/kit?academyId=${ravensId()}&order=${sent.data.id}`, cookieOf(ravens))).status === 403, 'another club cannot fetch this club’s order by its id')
    // A new order after the first: only the new one is new.
    const late = await order(bo, [{ item_id: shirt, size: '12' }, { item_id: shorts, size: '12' }, { item_id: hoodie, size: 'Youth L' }, { item_id: socks, size: '2-7' }])
    check(late.error == null && (await orders()).new_garments === 8, 'a family that adds socks afterwards puts one more on the new list')
    const sent2 = await owner.client.rpc('kit_mark_sent', { p_academy: DEMO_ACADEMY, p_note: `${TAG} the rest` })
    check(sent2.data?.garments === 8 && sent2.data.reference !== sent.data.reference, `everything new goes in the second order (${sent2.data?.reference})`)
    check(/Nothing new/.test((await owner.client.rpc('kit_mark_sent', { p_academy: DEMO_ACADEMY, p_note: `${TAG} empty` })).error?.message ?? ''), 'with nothing new there is nothing to mark')
    const gone = await order(bo, [{ item_id: shirt, size: '14' }, { item_id: shorts, size: '12' }])
    check(/gone to the supplier/.test(gone.error?.message ?? ''), 'kit that has gone to the supplier cannot be changed by the family')
  }

  // ============================================================ 8. strangers
  head('8. A stranger')
  {
    for (const [fn, args] of [['kit_for', { p_program: squad.id }], ['kit_orders', { p_academy: DEMO_ACADEMY }], ['kit_catalogue', { p_academy: DEMO_ACADEMY }], ['kit_supplier_rows', { p_academy: DEMO_ACADEMY }], ['my_kit_lines', { p_academy: DEMO_ACADEMY }]]) {
      const r = await stranger.rpc(fn, args)
      check(r.error != null, `cannot call ${fn}`)
    }
    for (const t of ['kit_items', 'kit_order_lines', 'kit_order_batches']) {
      const r = await stranger.from(t).select('id').limit(1)
      const r2 = await owner.client.from(t).select('id').limit(1)
      check((r.error != null || (r.data ?? []).length === 0) && (r2.error != null || (r2.data ?? []).length === 0), `${t} is read by no browser, the owner’s included`)
    }
    const pp = await pub()
    check(JSON.stringify(pp).includes(`${TAG} Home shirt`) && !JSON.stringify(pp).includes('Alex'), 'the public page offers items and prices and names no child')
  }

  // ============================================================ 9. screens
  head('9. The screens at 375px, light and dark')
  {
    // The owner: More → Kit orders (1), Mark as sent (2), confirm (3). Something new first.
    const gus = await kid('Gus')
    await admin.from('program_registrations').insert({ academy_id: DEMO_ACADEMY, program_id: squad.id, player_id: gus, submitted_by: famId, status: 'approved' })
    const g = await order(gus, [{ item_id: shirt, size: '14' }, { item_id: shorts, size: '12' }, { item_id: socks, size: '2-7' }])
    check(g.error == null, 'a fourth child orders after both orders went', g.error?.message)
    const o = await phone(sessionCookie(owner))
    await o.go('/more', '[data-more-row="kit_orders"]')
    check(await has(o.page, '[data-more-row="kit_orders"]'), 'More has a "Kit orders" row')
    await tap(o.page, '[data-more-row="kit_orders"]')
    await o.page.waitForSelector('[data-kit-orders]', { timeout: 30000 }).catch(() => null)
    await sleep(600)
    const t = await words(o.page, '[data-kit-orders]')
    check(/new since KIT-/i.test(t) && /By item and size/i.test(t) && /By team/i.test(t) && /Orders sent/i.test(t), 'tap 1: the order list — what is new since the last order, by item and size, by team, the orders sent', t.slice(0, 200))
    check(await fits(o.page), 'it fits a 375px phone')
    await o.page.$eval('[data-kit-teams] details', (d) => { d.open = true }).catch(() => {})
    await shots(o.page, 'orders')
    check((await o.page.$$('[data-kit-paid]')).length > 0, 'each line carries whether it is paid')
    await o.page.$eval('[data-kit-columns] details', (d) => { d.open = true })
    const cols = await words(o.page, '[data-kit-columns]')
    check(SUPPLIER_COLUMNS.every((c) => cols.includes(c.header)), 'the screen documents every column of the supplier’s file')
    await shots(o.page, 'supplier-columns', '[data-kit-columns]')
    await tap(o.page, '[data-kit-mark]')
    await o.page.waitForSelector('[data-kit-confirm]', { timeout: 10000 }).catch(() => null)
    await sleep(300)
    check(await has(o.page, '[data-kit-confirm-sent]'), 'tap 2: "Mark as sent" asks once')
    await shots(o.page, 'mark-sent', '[data-kit-confirm]')
    await setValue(o.page, '[data-kit-confirm] input', `${TAG} from the screen`)
    await tap(o.page, '[data-kit-confirm-sent]')
    await sleep(1800)
    check(/marked as sent/.test(await words(o.page, '[data-kit-orders]')) && (await o.page.$eval('[data-kit-new]', (e) => e.getAttribute('data-kit-new'))) === '0', 'tap 3: it is sent, and nothing is new — three taps from More')
    await tap(o.page, '[data-kit-tab="items"]')
    await o.page.waitForSelector('[data-kit-items]', { timeout: 15000 }).catch(() => null)
    await sleep(500)
    const it = await words(o.page, '[data-kit-items]')
    check(/Home shirt/i.test(it) && /\$45\.00/.test(it) && /Included in the fee/i.test(it) && /Who orders kit/i.test(it), 'Items: the club’s kit with prices, and the programs that order it', it.slice(0, 200))
    check(await fits(o.page), 'it fits')
    await shots(o.page, 'items')
    await tap(o.page, '[data-kit-add]')
    await o.page.waitForSelector('[data-kit-item-form]', { timeout: 10000 }).catch(() => null)
    await sleep(300)
    await shots(o.page, 'item-form', '[data-kit-item-form]')
    await setValue(o.page, '[data-kit-name]', `${TAG} Training top`)
    await setValue(o.page, '[data-kit-price-input]', '49.90')
    await tap(o.page, '[data-kit-flag="required"]') // optional: a new item is "every player needs one" unless unticked
    await tap(o.page, '[data-kit-save]')
    await sleep(1500)
    const { data: top } = await admin.from('kit_items').select('price_cents, sizes').eq('academy_id', DEMO_ACADEMY).eq('name', `${TAG} Training top`).maybeSingle()
    check(top?.price_cents === 4990, 'an item added on the screen: $49.90 typed is 4990 cents kept', JSON.stringify(top))
    await tap(o.page, '[data-kit-tab="sizes"]')
    await sleep(900)
    check(/Every player/i.test(await words(o.page)), 'Sizes is the kit list the club already had')
    await o.context.close()

    // The family: Payments says what is inside the total.
    const f = await phone(fam.browserCookies)
    await f.go('/payments', '[data-kit-in-fee]')
    const pt = await words(f.page)
    check(/Includes kit — /.test(pt) && /Home shirt \(1[24]\)/.test(pt), 'the family’s Payments row says what kit is inside its total', pt.slice(0, 300))
    check(await fits(f.page), 'it fits')
    await shots(f.page, 'payments-includes-kit')
    await f.context.close()

    // The public form: the picker, and the review's one total.
    const n = await phone(fam2.browserCookies, { org: null })
    await n.go('/demo-academy/register', 'button[data-program-option]')
    await n.page.$$eval('button[data-program-option]', (bs, name) => bs.find((b) => b.textContent.includes(name))?.click(), `${TAG} U10 Blue 2099`)
    await sleep(300)
    await n.page.evaluate((name) => {
      const label = [...document.querySelectorAll('label')].find((l) => l.textContent.trim().startsWith('Their full name'))
      const i = label?.querySelector('input')
      if (!i) return
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, name)
      i.dispatchEvent(new Event('input', { bubbles: true }))
    }, `${TAG} Finn`)
    await setValue(n.page, 'input[type=date]', '2016-08-08')
    await sleep(300)
    await tapText(n.page, 'Continue', 'button')
    await sleep(900)
    check(await has(n.page, '[data-kit-picker]'), 'the public form shows the kit picker for the program')
    const pk = await words(n.page, '[data-kit-picker]')
    check(/\$45\.00 · Needed for every player/i.test(pk) && /Included · Optional/i.test(pk), 'each item with its price or "Included", and whether it is needed', pk.slice(0, 200))
    await n.page.$$eval('input[type=checkbox]', (bs) => bs.forEach((b) => { if (!b.checked) b.click() }))
    await sleep(200)
    const blocked = await n.page.$$eval('button', (bs) => { const b = bs.find((x) => x.textContent.trim() === 'Choose the kit sizes'); return b ? b.disabled : null })
    check(blocked === true, 'and will not continue until the required sizes are chosen ("Choose the kit sizes")')
    await n.page.$eval(`[data-kit-item="${shirt}"] [data-kit-size="10"]`, (b) => { b.scrollIntoView({ block: 'center' }); b.click() })
    await n.page.$eval(`[data-kit-item="${shorts}"] [data-kit-size="10"]`, (b) => b.click())
    await sleep(300)
    check(/Kit adds \$70\.00 to the fee/.test(await words(n.page, '[data-kit-picker]')), 'chosen, it says what the kit adds: $70.00')
    check(await has(n.page, '[data-kit-print-number]'), 'and asks the number to print on the shirt')
    check(await fits(n.page), 'it fits')
    await shots(n.page, 'register-kit', '[data-kit-picker]')
    const went = await n.page.$$eval('button', (bs) => { const b = bs.filter((x) => !x.closest('[data-kit-picker]')).find((x) => x.textContent.trim() === 'Continue'); if (b && !b.disabled) { b.scrollIntoView({ block: 'center' }); b.click(); return true } return false })
    await sleep(900)
    check(went, 'then continues', (await n.page.$$eval('button', (bs) => bs.filter((x) => !x.closest('[data-kit-picker]')).map((b) => `${b.textContent.trim().slice(0, 40)}${b.disabled ? ' (off)' : ''}`).join(' | '))))
    const rv = await words(n.page)
    check(/\$370(\.00)?\b/.test(rv) && /\$300(\.00)? fee \+ \$70(\.00)? kit — one total/.test(rv), 'the review shows ONE total: $370 ($300 fee + $70 kit)', (rv.match(/.{0,40}one total.{0,40}/) ?? [rv.slice(-300)])[0])
    await shots(n.page, 'register-total', '[data-review-total]')
    await n.context.close()

    // Switch off: none of it is drawn.
    await setSwitch(KEY, false)
    const o2 = await phone(sessionCookie(owner))
    await o2.go('/more', '[data-more]')
    check(!(await has(o2.page, '[data-more-row="kit_orders"]')), 'switch off: no "Kit orders" in More')
    await o2.go('/admin/kit', 'select')
    check(!(await has(o2.page, '[data-kit-tabs]')) && !(await has(o2.page, '[data-kit-orders]')), 'the Kit screen is the sizes list alone, no tabs')
    await o2.go('/more/features', 'body')
    check(/Kit ordering/i.test(await words(o2.page)), 'and More → Add features offers "Kit ordering"')
    await shots(o2.page, 'add-features')
    await o2.context.close()
    const n2 = await phone(fam2.browserCookies, { org: null })
    await n2.go('/demo-academy/register', 'button[data-program-option]')
    await n2.page.$$eval('button[data-program-option]', (bs, name) => bs.find((b) => b.textContent.includes(name))?.click(), `${TAG} U10 Blue 2099`)
    await sleep(300)
    check(!(await has(n2.page, '[data-kit-picker]')) && (await pub()).programs.every((p) => !('kit' in p)), 'the public form is as it was: no kit to choose')
    check((await quote(bo)).kit_cents > 0, 'kit already on a fee stays on its total — a family that chose it still owes it')
    await n2.context.close()
  }
} catch (e) {
  s.bad(`the suite stopped: ${e.stack ?? e.message}`)
} finally {
  await s.finish()
  await tidy()
  await s.restoreSwitches()
  const { count: left } = await admin.from('kit_items').select('id', { count: 'exact', head: true }).eq('academy_id', DEMO_ACADEMY).like('name', `${TAG}%`)
  const { count: left2 } = await admin.from('kit_order_batches').select('id', { count: 'exact', head: true }).eq('academy_id', DEMO_ACADEMY).like('note', `${TAG}%`)
  check(left === 0 && left2 === 0, 'and nothing of the suite’s is left in the demo')
}
s.verdict()

function ravensId() {
  return '00000000-0000-0000-0000-0000000a0002'
}
