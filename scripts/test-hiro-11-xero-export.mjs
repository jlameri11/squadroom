// Run: BASE_URL=http://localhost:3101 node --env-file=.env.local scripts/test-hiro-11-xero-export.mjs
//   (needs the app running)
//
// hiro item 11 (docs/HIRO_BUILD.md): "Xero export: payments, refunds, fees,
// referee and casual-staff pay by date range in Xero's import format."
// Switch: `xero_export`, off by default. Migration 0370.
//
//   1. switch off — nothing answers, nothing downloads, no row in More;
//   2. the mapping: account codes, tax types and tracking per kind of
//      money, by the money role only;
//   3. casual-staff pay: a record (who, the day, hours or sessions, a rate,
//      the amount, paid when) — tracking only;
//   4. a club's rows by date range: a fee raised, a payment with its card
//      fee apart, a refund as a minus; nothing outside the range;
//   5. the three files in Xero's templates: the header rows, a line of each,
//      day-first dates, the mapping applied; a file waits for its mapping;
//   6. a league's rows: an entry fee received and a referee run marked paid;
//   7. names: no date of birth, phone or address in any file;
//   8. a coach, a parent, another club and a stranger;
//   9. the screens at 375px, light and dark (.shots/hiro/11-*.png).
//
// The column layouts are Xero's templates as known to the builder; nobody
// browsed to confirm them (NEEDS JOEY). Demo organisations only; everything
// made here is tagged and removed.
import { hiroSuite, DEMO_ACADEMY, DEMO_LEAGUE, sleep } from './_hiro-suite.mjs'
import { createAccount, deleteAccount, accountId } from './_account.mjs'
import { xeroFiles, INVOICE_COLUMNS, BILL_COLUMNS, BANK_COLUMNS, XERO_FILES, kindLabel } from '../lib/xero.ts'

const KEY = 'xero_export'
const TAG = 'ZZ-hiro11'
const FAM_EMAIL = 'zz.hiro11.family@squadroom-demo.test'
const s = await hiroSuite({ item: '11', switches: [KEY, 'programs'], people: ['owner', 'coach', 'parent', 'ravens', 'organiser'] })
const { BASE, admin, stranger, check, head, who, cookieOf, sessionCookie, get, setSwitch, phone, has, words, fits, tap, setValue, shots } = s
const { owner, coach, parent, ravens, organiser } = who
const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Australia/Sydney' })
const daysAgo = (n) => new Date(Date.now() - n * 864e5).toLocaleDateString('en-CA', { timeZone: 'Australia/Sydney' })
const dmy = (ymd) => ymd.split('-').reverse().join('/')

async function tidy() {
  const famId = await accountId(admin, FAM_EMAIL).catch(() => null)
  await admin.from('casual_staff_pay').delete().in('academy_id', [DEMO_ACADEMY, DEMO_LEAGUE]).like('person_name', `${TAG}%`)
  await admin.from('xero_settings').delete().in('academy_id', [DEMO_ACADEMY, DEMO_LEAGUE])
  const { data: kids } = await admin.from('players').select('id').eq('academy_id', DEMO_ACADEMY).like('full_name', `${TAG}%`)
  const kidIds = (kids ?? []).map((k) => k.id)
  if (kidIds.length) {
    await admin.from('refunds').delete().in('player_id', kidIds)
    await admin.from('payments').delete().in('player_id', kidIds)
  }
  const { data: progs } = await admin.from('programs').select('id').eq('academy_id', DEMO_ACADEMY).like('name', `${TAG}%`)
  for (const p of progs ?? []) await admin.from('programs').delete().eq('id', p.id)
  await admin.from('payment_requests').delete().eq('academy_id', DEMO_ACADEMY).like('title', `${TAG}%`)
  if (kidIds.length) {
    await admin.from('player_guardians').delete().in('player_id', kidIds)
    await admin.from('players').delete().in('id', kidIds)
  }
  const { data: comps } = await admin.from('competitions').select('id').eq('organiser_id', DEMO_LEAGUE).like('name', `${TAG}%`)
  for (const c of comps ?? []) {
    await admin.from('referee_payment_runs').delete().eq('competition_id', c.id)
    await admin.from('entry_fees').delete().eq('competition_id', c.id)
    await admin.from('competitions').delete().eq('id', c.id)
  }
  await admin.from('referees').delete().eq('academy_id', DEMO_LEAGUE).like('full_name', `${TAG}%`)
  if (famId) {
    await admin.from('notification_queue').delete().eq('profile_id', famId)
    await admin.from('academy_members').delete().eq('profile_id', famId)
  }
  await deleteAccount(admin, FAM_EMAIL).catch(() => {})
}
await tidy()

try {
  await setSwitch('programs', true)
  await setSwitch(KEY, false)
  await setSwitch(KEY, false, DEMO_LEAGUE)
  const rows = (c, from, to, academy = DEMO_ACADEMY) => c.rpc('xero_rows', { p_academy: academy, p_from: from, p_to: to })
  const file = (which, from, to, cookie, academy = DEMO_ACADEMY) => get(`/api/export/xero?academyId=${academy}&from=${from}&to=${to}&file=${which}`, cookie)

  // ============================================================ 1. switch off
  head('1. Switch off: nothing answers and nothing downloads')
  {
    check((await owner.client.rpc('xero_mapping', { p_academy: DEMO_ACADEMY })).data === null, 'the owner has no mapping to open')
    check((await rows(owner.client, daysAgo(7), today)).error?.code === '42501', 'no rows')
    check((await owner.client.rpc('staff_pay', { p_academy: DEMO_ACADEMY })).data === null, 'no casual-staff record')
    check((await owner.client.rpc('save_staff_pay', { p_academy: DEMO_ACADEMY, p_id: null, p_data: { person_name: `${TAG} Casey`, worked_on: today, quantity: 1, rate_cents: 100 } })).error?.code === '42501', 'and none can be added')
    check((await file('bank', daysAgo(7), today, cookieOf(owner))).status === 403, 'the file route refuses')
  }

  // ============================================================ what it works on
  await setSwitch(KEY, true)
  const fam = await createAccount(BASE, { first: TAG, last: 'Payer', email: FAM_EMAIL, mobile: '0400 911 001' })
  const famId = await accountId(admin, FAM_EMAIL)
  await admin.from('academy_members').insert({ academy_id: DEMO_ACADEMY, profile_id: famId, role: 'parent', status: 'active' })
  const { data: kid } = await admin.from('players').insert({ academy_id: DEMO_ACADEMY, full_name: `${TAG} Robin`, dob: '2015-03-09' }).select('id').single()
  await admin.from('player_guardians').insert({ academy_id: DEMO_ACADEMY, player_id: kid.id, profile_id: famId, relationship: 'parent' })
  const { data: fee } = await admin.from('payment_requests').insert({ academy_id: DEMO_ACADEMY, title: `${TAG} Holiday camp`, amount_cents: 18000, per_player: true }).select('id').single()
  const { data: camp } = await admin.from('programs').insert({ academy_id: DEMO_ACADEMY, name: `${TAG} Holiday camp`, kind: 'camp', status: 'open', season: '2099', payment_request_id: fee.id, payment_required: true }).select('id').single()
  await admin.from('payment_requests').update({ program_id: camp.id }).eq('id', fee.id)
  const { data: rego } = await admin.from('program_registrations').insert({ academy_id: DEMO_ACADEMY, program_id: camp.id, player_id: kid.id, submitted_by: famId, status: 'approved' }).select('id').single()
  const { data: pay, error: payErr } = await admin.from('payments').insert({ academy_id: DEMO_ACADEMY, request_id: fee.id, profile_id: famId, player_id: kid.id, amount_cents: 18000, card_fee_cents: 336, currency: 'aud', status: 'paid', instalment_seq: 1, paid_at: new Date().toISOString(), stripe_payment_intent: 'pi_zzhiro11' }).select('id').single()
  if (payErr) throw new Error(`payment: ${payErr.message}`)
  const { error: rfErr } = await admin.from('refunds').insert({ academy_id: DEMO_ACADEMY, registration_id: rego.id, player_id: kid.id, payment_id: pay.id, amount_cents: 4000, reason: 'withdrawn', status: 'issued', requested_by: famId, issued_at: new Date().toISOString(), stripe_refund_id: 're_zzhiro11' })
  if (rfErr) throw new Error(`refund: ${rfErr.message}`)

  // ============================================================ 2. the mapping
  head('2. The mapping: account codes, tax types and tracking, by the money role')
  const save = (mapping, c = owner.client, academy = DEMO_ACADEMY) => c.rpc('save_xero_settings', { p_academy: academy, p_mapping: mapping })
  const MAP = {
    tracking_name: 'Team',
    kinds: {
      'program:camp': { account: '210', tax: 'GST Free Income', tracking: 'program' },
      card_fee: { account: '270', tax: 'BAS Excluded', tracking: 'none' },
      staff_pay: { account: '477', tax: 'BAS Excluded', tracking: 'fixed', tracking_option: 'Club' },
      // Whatever else the demo was paid in these days (another suite's fee, a seeded levy) has somewhere to go.
      ...Object.fromEntries(['program:squad', 'program:development', 'program:trial', 'program:term_class', 'program:tournament', 'program:other', 'team_fee', 'club_fee', 'kit', 'entry_fee'].map((k) => [k, { account: '200', tax: 'GST Free Income' }])),
    },
  }
  {
    check((await owner.client.rpc('xero_mapping', { p_academy: DEMO_ACADEMY })).data?.mapping != null, 'switch on: the owner opens an empty mapping')
    for (const [name, c] of [['a parent', parent], ['a coach', coach], ['another club', ravens]]) {
      check((await save(MAP, c.client)).error?.code === '42501' && (await c.client.rpc('xero_mapping', { p_academy: DEMO_ACADEMY })).data === null, `${name} can neither read nor save it`)
    }
    check((await save({ kinds: { 'program:camp': { account: 'two hundred', tax: 'GST Free Income' } } })).error != null, 'an account code that is not a code is refused')
    check((await save({ kinds: { 'program:camp': { account: '210', tax: 'GST maybe' } } })).error != null, 'and a tax type that is not one of Xero’s')
    // Before any mapping: a file with money in it waits.
    const early = await file('bank', daysAgo(1), today, cookieOf(owner))
    const eb = await early.json().catch(() => ({}))
    check(early.status === 409 && /Set an account code and a tax type first for: .*Holiday camp fees/.test(eb.error ?? ''), 'a file with unmapped money in it is not produced — it says which kind to map', `${early.status} ${eb.error}`)
    check((await save(MAP)).error == null, 'the owner saves: camps to 210 GST free, the card fee to 270, staff pay to 477')
    const back = (await owner.client.rpc('xero_mapping', { p_academy: DEMO_ACADEMY })).data
    check(back.mapping.kinds['program:camp'].account === '210' && back.mapping.tracking_name === 'Team' && back.club === 'Demo Academy', 'and it reads back as saved')
  }

  // ============================================================ 3. casual-staff pay
  head('3. Casual-staff pay: a record, never a payment')
  let staffId
  {
    const add = (data, c = owner.client, id = null) => c.rpc('save_staff_pay', { p_academy: DEMO_ACADEMY, p_id: id, p_data: data })
    check((await add({ person_name: `${TAG} Casey`, worked_on: today, quantity: 1, rate_cents: 100 }, parent.client)).error?.code === '42501', 'a parent cannot add a record')
    check((await add({ person_name: `${TAG} Casey`, worked_on: today, quantity: 1, rate_cents: 100 }, coach.client)).error?.code === '42501', 'nor a coach')
    check((await add({ person_name: 'x', worked_on: today, quantity: 1, rate_cents: 100 })).error != null, 'a record needs a name')
    check((await add({ person_name: `${TAG} Casey`, worked_on: today, quantity: 0, rate_cents: 100 })).error != null, 'and a number of hours or sessions')
    const made = await add({ person_name: `${TAG} Casey Jones`, worked_on: today, unit: 'hours', quantity: 2.5, rate_cents: 3050, amount_cents: 1, note: 'Holiday camp coaching' })
    staffId = made.data
    const list = (await owner.client.rpc('staff_pay', { p_academy: DEMO_ACADEMY, p_from: daysAgo(1), p_to: today })).data
    const row = list.rows.find((r) => r.id === staffId)
    check(made.error == null && row?.amount_cents === 7625 && row.paid_on === null && list.unpaid_cents >= 7625, '2.5 hours at $30.50 is $76.25 — the database’s own sum, whatever the screen sent — and not yet paid', made.error?.message ?? JSON.stringify(row))
    check((await owner.client.rpc('mark_staff_pay', { p_id: staffId, p_paid_on: today })).error == null && (await owner.client.rpc('staff_pay', { p_academy: DEMO_ACADEMY })).data.rows.find((r) => r.id === staffId).paid_on === today, 'the Treasurer marks it paid today')
    check((await parent.client.rpc('mark_staff_pay', { p_id: staffId, p_delete: true })).error?.code === '42501', 'a parent cannot remove it')
    const sess = await add({ person_name: `${TAG} Sam Lee`, worked_on: daysAgo(40), unit: 'sessions', quantity: 3, rate_cents: 4000 })
    check(sess.error == null, 'a second record: three sessions at $40, forty days ago')
    check((await parent.client.rpc('staff_pay', { p_academy: DEMO_ACADEMY })).data === null && (await ravens.client.rpc('staff_pay', { p_academy: DEMO_ACADEMY })).data === null, 'a parent and another club read no record')
  }

  // ============================================================ 4. the rows
  head('4. A club’s money by date range')
  let data
  {
    const r = await rows(owner.client, daysAgo(1), today)
    data = r.data
    check(r.error == null && data.club === 'Demo Academy', 'the owner reads the range', r.error?.message)
    const f = data.fees.filter((x) => x.description.startsWith(TAG))
    check(f.length === 1 && f[0].kind === 'program:camp' && f[0].amount_cents === 18000 && f[0].contact === `${TAG} Payer` && f[0].description === `${TAG} Holiday camp — ${TAG} Robin` && /^SQ-[0-9A-F]{8}$/.test(f[0].number), 'FEES: one invoice for the camp — the paying adult as the contact, the fee and the player in the description', JSON.stringify(f))
    const b = data.bank.filter((x) => x.description.includes(TAG))
    const paid = b.find((x) => x.reference === 'pi_zzhiro11' && x.kind === 'program:camp')
    const cardFee = b.find((x) => x.kind === 'card_fee')
    const refund = b.find((x) => x.refund)
    check(paid?.amount_cents === 18000 && paid.payee === `${TAG} Payer` && paid.date === today, 'BANK: the payment in, on the day it was paid, with Stripe’s reference', JSON.stringify(paid))
    check(cardFee?.amount_cents === 336 && cardFee.reference === 'pi_zzhiro11', 'the card fee passed on is its own line')
    check(refund?.amount_cents === -4000 && refund.reference === 're_zzhiro11' && /^Refund: /.test(refund.description), 'the refund is money out: a minus, with its own reference')
    const bl = data.bills.filter((x) => x.contact.startsWith(TAG))
    check(bl.length === 1 && bl[0].kind === 'staff_pay' && bl[0].quantity === 2.5 && bl[0].unit_cents === 3050 && bl[0].amount_cents === 7625 && /^STAFF-/.test(bl[0].number) && bl[0].due === today, 'BILLS: the casual-staff record in the range (the one forty days ago is not)', JSON.stringify(bl))
    const old = (await rows(owner.client, daysAgo(60), daysAgo(30))).data
    check(!JSON.stringify(old.fees).includes(TAG) && !JSON.stringify(old.bank).includes(TAG) && old.bills.filter((x) => x.contact.startsWith(TAG)).length === 1, 'another range holds only what happened in it: no fee, no payment, the older staff record')
    check((await rows(owner.client, today, daysAgo(3))).error != null && (await rows(owner.client, daysAgo(900), today)).error != null, 'a range that ends before it starts, or runs past a year, is refused')
  }

  // ============================================================ 5. the files
  head('5. The three files, in Xero’s templates')
  {
    const mine = { ...data, fees: data.fees.filter((x) => x.description.startsWith(TAG)), bank: data.bank.filter((x) => x.description.includes(TAG)), bills: data.bills.filter((x) => x.contact.startsWith(TAG)) }
    const files = xeroFiles(mine, MAP)
    check(files.missing.length === 0 && files.counts.invoices === 1 && files.counts.bank === 3 && files.counts.bills === 1, 'the app shapes the rows with the mapping: one invoice, three bank lines, one bill, nothing unmapped')
    check(files.totals.invoiced_cents === 18000 && files.totals.received_cents === 18336 && files.totals.refunded_cents === 4000 && files.totals.paid_out_cents === 7625, 'and totals them: $180.00 raised, $183.36 received, $40.00 refunded, $76.25 paid out')
    const inv = Object.fromEntries(INVOICE_COLUMNS.map((c, i) => [c, files.invoices[1][i]]))
    check(inv['*ContactName'] === `${TAG} Payer` && inv['*InvoiceDate'] === dmy(today) && inv['*Quantity'] === 1 && inv['*UnitAmount'] === '180.00' && inv['*AccountCode'] === '210' && inv['*TaxType'] === 'GST Free Income' && inv['TrackingName1'] === 'Team' && inv['TrackingOption1'] === `${TAG} Holiday camp` && inv['Currency'] === 'AUD', 'an invoice line: contact, day-first date, quantity 1, 180.00, account 210, GST Free Income, tracked by the program', JSON.stringify(inv))
    const bill = Object.fromEntries(BILL_COLUMNS.map((c, i) => [c, files.bills[1][i]]))
    check(bill['*ContactName'] === `${TAG} Casey Jones` && bill['*Quantity'] === 2.5 && bill['*UnitAmount'] === '30.50' && bill['*AccountCode'] === '477' && bill['*TaxType'] === 'BAS Excluded' && bill['TrackingOption1'] === 'Club' && /2\.5 hours — Holiday camp coaching/.test(bill['Description']), 'a bill line: who, 2.5 × 30.50, account 477, BAS Excluded, the fixed tracking option', JSON.stringify(bill))
    const unm = xeroFiles(mine, { kinds: {} })
    check(unm.missing.includes('program:camp') && unm.missing.includes('card_fee') && unm.missing.includes('staff_pay'), 'without a mapping every kind in the range is listed as needing one')

    // The route: the same rows as CSV.
    for (const [which, cols] of [['invoices', INVOICE_COLUMNS], ['bank', BANK_COLUMNS], ['bills', BILL_COLUMNS]]) {
      const res = await file(which, daysAgo(1), today, cookieOf(owner))
      const text = await res.text()
      const lines = text.trim().split('\r\n')
      if (res.status === 409) { check(false, `${which}: other demo money in the range needs mapping first`, text.slice(0, 200)); continue }
      check(res.status === 200 && lines[0] === cols.join(',') && new RegExp(`xero-${which}-${daysAgo(1)}-to-${today}\\.csv`).test(res.headers.get('content-disposition') ?? ''), `${which}.csv downloads with Xero’s header row: ${lines[0].slice(0, 70)}…`, `${res.status} ${text.slice(0, 120)}`)
      const hit = lines.find((l) => l.includes(TAG))
      check(Boolean(hit), `and holds the suite’s line: ${String(hit).slice(0, 110)}`)
      if (which === 'bank') {
        check(lines.some((l) => l.startsWith(`${dmy(today)},180.00,${TAG} Payer,`) && l.endsWith(',pi_zzhiro11,,210,GST Free Income')), 'a payment line reads date, amount, payee, description, reference, account, tax')
        check(lines.some((l) => l.startsWith(`${dmy(today)},-40.00,`) && l.includes('Refund: ')), 'a refund line is a minus')
        check(lines.some((l) => l.startsWith(`${dmy(today)},3.36,`) && l.endsWith(',270,BAS Excluded')), 'the card fee goes to its own account')
      }
    }
    check((await file('everything', daysAgo(1), today, cookieOf(owner))).status === 400 && (await file('bank', 'yesterday', today, cookieOf(owner))).status === 400, 'an unknown file or a date that is not one is a 400')
    check(XERO_FILES.every((f) => /template|statement/i.test(f.template) && /Xero → /.test(f.where)), 'each file names the Xero template it follows and where in Xero to import it')
  }

  // ============================================================ 6. a league
  head('6. A league: an entry fee received, and a referee run marked paid')
  {
    await setSwitch(KEY, true, DEMO_LEAGUE)
    const { data: comp, error: cErr } = await admin.from('competitions').insert({ organiser_id: DEMO_LEAGUE, name: `${TAG} Cup`, type: 'season', season: '2099', status: 'active', mode: 'managed', visibility: 'participants', created_by: organiser.session.user.id }).select('id').single()
    if (cErr) throw new Error(`competition: ${cErr.message}`)
    const { data: entries, error: eErr } = await admin.from('competition_entries').insert([
      { competition_id: comp.id, academy_id: null, team_id: null, display_name: `${TAG} Rovers`, division: 'U10' },
      { competition_id: comp.id, academy_id: null, team_id: null, display_name: `${TAG} United`, division: 'U10' },
    ]).select('id')
    if (eErr) throw new Error(`entries: ${eErr.message}`)
    const { data: fx, error: fErr } = await admin.from('fixtures').insert({ competition_id: comp.id, division: 'U10', round: 'R1', home_entry_id: entries[0].id, away_entry_id: entries[1].id, starts_at: new Date(Date.now() - 3 * 864e5).toISOString(), status: 'final', home_score: 1, away_score: 0, stage: 'group' }).select('id').single()
    if (fErr) throw new Error(`fixture: ${fErr.message}`)
    const { data: ref } = await admin.from('referees').insert({ academy_id: DEMO_LEAGUE, full_name: `${TAG} Pat Whistle`, grade: 'Level 3' }).select('id').single()
    const { data: appt, error: aErr } = await admin.from('referee_appointments').insert({ competition_id: comp.id, fixture_id: fx.id, referee_id: ref.id, academy_id: DEMO_LEAGUE, role: 'referee', status: 'accepted' }).select('id').single()
    if (aErr) throw new Error(`appointment: ${aErr.message}`)
    const { data: run, error: rErr } = await admin.from('referee_payment_runs').insert({ competition_id: comp.id, academy_id: DEMO_LEAGUE, period_from: daysAgo(7), period_to: today, status: 'paid', total_cents: 4500, paid_at: new Date().toISOString(), paid_method: 'bank' }).select('id').single()
    if (rErr) throw new Error(`run: ${rErr.message}`)
    await admin.from('referee_payment_items').insert({ run_id: run.id, appointment_id: appt.id, referee_id: ref.id, academy_id: DEMO_LEAGUE, amount_cents: 4500, status: 'paid', paid_at: new Date().toISOString() })
    const { error: efErr } = await admin.from('entry_fees').upsert({ competition_id: comp.id, entry_id: entries[0].id, academy_id: DEMO_LEAGUE, amount_cents: 12000, status: 'paid', paid_at: new Date().toISOString(), method: 'bank' }, { onConflict: 'entry_id' })
    if (efErr) throw new Error(`entry fee: ${efErr.message}`)

    const r = await rows(organiser.client, daysAgo(1), today, DEMO_LEAGUE)
    check(r.error == null, 'the league’s organiser reads the league’s range', r.error?.message)
    const bill = r.data.bills.find((x) => x.kind === 'referee_pay' && x.contact === `${TAG} Pat Whistle`)
    check(bill?.amount_cents === 4500 && /^REF-/.test(bill.number) && /Referee fees .* — 1 game/.test(bill.description), 'BILLS: the referee’s share of the run marked paid — one bill, $45.00, one game', JSON.stringify(bill))
    const ef = r.data.bank.find((x) => x.kind === 'entry_fee' && x.description.includes(`${TAG} Cup`))
    check(ef?.amount_cents === 12000 && ef.payee === `${TAG} Rovers`, 'BANK: the entry fee received from a club', JSON.stringify(ef))
    check((await rows(owner.client, daysAgo(1), today, DEMO_LEAGUE)).error?.code === '42501', 'a club’s owner cannot read the league’s money')
    check(!JSON.stringify(data).includes('Pat Whistle') && !JSON.stringify(r.data).includes('Holiday camp'), 'and neither organisation’s rows hold the other’s')
    await save({ kinds: { referee_pay: { account: '478', tax: 'BAS Excluded' }, entry_fee: { account: '205', tax: 'GST on Income' } } }, organiser.client, DEMO_LEAGUE)
    const res = await file('bills', daysAgo(1), today, cookieOf(organiser), DEMO_LEAGUE)
    const text = await res.text()
    check(res.status === 200 && text.includes(`${TAG} Pat Whistle`) && /,1,45\.00,478,BAS Excluded,/.test(text), 'the league’s bills file carries the referee at 45.00 to account 478', `${res.status} ${text.slice(0, 200)}`)
    check(kindLabel('referee_pay') === 'Referee pay' && kindLabel('program:tour') === 'Tour fees', 'every kind has a plain name, an unknown program kind included')
  }

  // ============================================================ 7. names
  head('7. Names: what the finance export already carries, and no more')
  {
    const all = JSON.stringify(data)
    check(!all.includes('2015-03-09') && !/0400 ?911 ?001|61400911001/.test(all), 'no date of birth and no phone number in the rows')
    check(!all.includes(FAM_EMAIL), 'no email address')
    const withName = data.fees.concat(data.bank).filter((x) => JSON.stringify(x).includes(`${TAG} Robin`))
    check(withName.length > 0 && withName.every((x) => x.description.includes(`${TAG} Robin`) && x.contact !== `${TAG} Robin` && x.payee !== `${TAG} Robin`), 'a player is named only in a line’s description (as the finance export names them), never as the contact or payee')
  }

  // ============================================================ 8. strangers
  head('8. A stranger')
  {
    for (const [fn, args] of [['xero_mapping', { p_academy: DEMO_ACADEMY }], ['xero_rows', { p_academy: DEMO_ACADEMY, p_from: daysAgo(1), p_to: today }], ['staff_pay', { p_academy: DEMO_ACADEMY }]]) {
      check((await stranger.rpc(fn, args)).error != null, `cannot call ${fn}`)
    }
    for (const t of ['xero_settings', 'casual_staff_pay']) {
      const r = await stranger.from(t).select('*').limit(1)
      const r2 = await owner.client.from(t).select('*').limit(1)
      check((r.error != null || (r.data ?? []).length === 0) && (r2.error != null || (r2.data ?? []).length === 0), `${t} is read by no browser, the owner’s included`)
    }
    check((await file('bank', daysAgo(1), today)).status === 401, 'a signed-out download is refused')
    for (const [name, c] of [['a parent', parent], ['a coach', coach], ['another club', ravens]]) check((await file('bank', daysAgo(1), today, cookieOf(c))).status === 403, `${name} cannot download a file`)
  }

  // ============================================================ 9. screens
  head('9. The screens at 375px, light and dark')
  {
    const o = await phone(sessionCookie(owner))
    await o.go('/more', '[data-more-row="xero_export"]')
    check(await has(o.page, '[data-more-row="xero_export"]'), 'More has a "Xero export" row')
    await tap(o.page, '[data-more-row="xero_export"]')
    await o.page.waitForSelector('[data-xero-files]', { timeout: 30000 }).catch(() => null)
    await tap(o.page, '[data-xero-preset="this"]')
    await sleep(1500)
    const t = await words(o.page, '[data-xero]')
    check(/Try a small import first/i.test(t), 'the screen says to try a small import first')
    check(/sales invoices import template/i.test(t) && /bank statement import/i.test(t) && /bills import template/i.test(t), 'and names the Xero template each file follows')
    check(/Fees raised/i.test(t) && /Received/i.test(t) && /Refunded/i.test(t), 'the range’s totals are on top')
    check(await has(o.page, '[data-xero-kind="program:camp"]') && (await o.page.$eval('[data-xero-kind="program:camp"] [data-xero-account]', (i) => i.value)) === '210', 'the mapping shows each kind of money with its saved account code')
    check(await fits(o.page), 'it fits a 375px phone (the preview scrolls inside its own box)')
    await shots(o.page, 'xero')
    await o.page.$eval('[data-xero-file="bank"] [data-xero-preview]', (d) => { d.open = true }).catch(() => {})
    await sleep(300)
    check(/\*Date/.test(await words(o.page, '[data-xero-file="bank"]')), 'a preview shows the first rows as they will be in the file')
    check(await fits(o.page), 'and the page still fits')
    await shots(o.page, 'xero-preview', '[data-xero-file="bank"]')
    await shots(o.page, 'xero-mapping', '[data-xero-mapping]')
    // Add a staff record from the screen.
    await tap(o.page, '[data-staff-add]')
    await o.page.waitForSelector('[data-staff-form]', { timeout: 10000 }).catch(() => null)
    await setValue(o.page, '[data-staff-name]', `${TAG} Screen Person`)
    await setValue(o.page, '[data-staff-quantity]', '2')
    await setValue(o.page, '[data-staff-rate]', '49.90')
    await sleep(200)
    await shots(o.page, 'staff-pay-form', '[data-staff-form]')
    await tap(o.page, '[data-staff-save]')
    await sleep(1800)
    const { data: made } = await admin.from('casual_staff_pay').select('amount_cents, rate_cents').eq('academy_id', DEMO_ACADEMY).eq('person_name', `${TAG} Screen Person`).maybeSingle()
    check(made?.rate_cents === 4990 && made.amount_cents === 9980, 'a record added on the screen: two hours at $49.90 is $99.80', JSON.stringify(made))
    check(/Screen Person/.test(await words(o.page, '[data-staff-pay]')) && /Not paid yet/i.test(await words(o.page, '[data-staff-pay]')), 'and it is on the list, not yet paid')
    await shots(o.page, 'staff-pay', '[data-staff-pay]')
    await o.context.close()

    const c = await phone(sessionCookie(coach))
    await c.go('/admin/xero', 'body')
    await sleep(1200)
    check(await has(c.page, '[data-xero-refused]') && !(await has(c.page, '[data-xero-files]')), 'a coach who opens the address is told it is for the people who look after the money')
    await c.context.close()

    await setSwitch(KEY, false)
    const o2 = await phone(sessionCookie(owner))
    await o2.go('/more', '[data-more]')
    check(!(await has(o2.page, '[data-more-row="xero_export"]')), 'switch off: no "Xero export" in More')
    await o2.go('/admin/xero', 'body')
    await sleep(1200)
    check(!(await has(o2.page, '[data-xero]')) && !(await has(o2.page, '[data-staff-pay]')), 'and the address draws nothing')
    await o2.go('/more/features', 'body')
    check(/Xero export/i.test(await words(o2.page)), 'More → Add features offers "Xero export"')
    await shots(o2.page, 'add-features')
    await o2.context.close()
  }
} catch (e) {
  s.bad(`the suite stopped: ${e.stack ?? e.message}`)
} finally {
  await s.finish()
  await tidy()
  await s.restoreSwitches()
  const { count: left } = await admin.from('casual_staff_pay').select('id', { count: 'exact', head: true }).like('person_name', `${TAG}%`)
  const { count: left2 } = await admin.from('xero_settings').select('academy_id', { count: 'exact', head: true }).in('academy_id', [DEMO_ACADEMY, DEMO_LEAGUE])
  check(left === 0 && left2 === 0, 'and nothing of the suite’s is left in the demo')
}
s.verdict()
