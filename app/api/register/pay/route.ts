import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { secretMatches, syntheticEmail } from '@/lib/join'
import { adoptEmail } from '@/lib/account-email'
import { stripeOrNull, siteUrl } from '@/lib/stripe/client'
import { money } from '@/lib/money'

/**
 * Pay now (the registration brief, gap 1; 0262): a program that charges on
 * submit. The family has just sent a registration from the public form and
 * holds its secret; this makes the account their mobile will sign into (the
 * approval would have made the same one), charges the program's fee on
 * Stripe Checkout on the club's own connected account, and writes the
 * payment against the REQUEST — the player does not exist until the club
 * approves. Approval then attaches the player; a decline refunds in full
 * without anyone tapping.
 *
 * Several registrations from the same phone — two children, say — go into
 * ONE Checkout (`requests`, the brief's "all into one checkout"): a line per
 * child, a payments row per registration sharing the session, the card fee
 * once on the whole. One family and one club at a time.
 *
 * The amount is the program's fee as the club set it, never the body's.
 * Nothing here grants anything: an account with no membership sees nothing.
 */
type Item = { requestId: string; secret: string }

export async function POST(request: Request) {
  const body = await request.json().catch(() => null)
  const { requestId, secret, voucher, requests, quote } = (body ?? {}) as {
    /** Ask what the tap would charge, and write nothing (the screen prints this figure, never its own sum). */
    quote?: boolean
    requestId?: string
    secret?: string
    /** 0264: an Active & Creative Kids voucher to take off before the charge (one registration at a time). */
    voucher?: { number?: string; childName?: string }
    /** Several registrations from this phone, paid together. */
    requests?: Partial<Item>[]
  }
  const items = ((Array.isArray(requests) && requests.length > 0 ? requests : [{ requestId, secret }]) as Partial<Item>[])
    .filter((i): i is Item => Boolean(i?.requestId && i?.secret))
  const ids = [...new Set(items.map((i) => i.requestId))]
  if (items.length === 0 || items.length > 10 || ids.length !== items.length) return NextResponse.json({ error: 'Bad request' }, { status: 400 })

  const admin = createAdminClient()
  const { data: found } = await admin
    .from('registration_requests')
    .select('id, academy_id, program_id, status, secret_hash, guardian_name, guardian_phone, guardian_email, child_name, child_dob, profile_id, expires_at')
    .in('id', ids)
  const byId = new Map((found ?? []).map((r) => [r.id, r]))
  // One answer for "no such request" and "wrong secret", for every item.
  if (items.some((i) => !byId.get(i.requestId) || !secretMatches(i.secret, byId.get(i.requestId)!.secret_hash))) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 })
  }
  const rows = items.map((i) => byId.get(i.requestId)!)
  for (const req of rows) {
    if (req.status !== 'pending') return NextResponse.json({ error: `${req.child_name}'s registration is ${req.status}.` }, { status: 409 })
    if (new Date(req.expires_at) < new Date()) return NextResponse.json({ error: `${req.child_name}'s registration has lapsed — register again.` }, { status: 409 })
    // 0267: a role's registration has no program, and nothing to pay.
    if (!req.program_id) return NextResponse.json({ error: 'This registration has nothing to pay.' }, { status: 409 })
  }
  const first = rows[0]
  if (rows.some((r) => r.academy_id !== first.academy_id)) return NextResponse.json({ error: 'One club at a time.' }, { status: 400 })
  if (!first.guardian_phone) return NextResponse.json({ error: 'A mobile number is needed to pay now — the club will take it after approval.' }, { status: 409 })
  if (rows.some((r) => r.guardian_phone !== first.guardian_phone)) return NextResponse.json({ error: 'One family at a time.' }, { status: 400 })

  const programIds = [...new Set(rows.map((r) => r.program_id as string))]
  const { data: programs } = await admin.from('programs').select('id, name, pay_timing, payment_required, payment_request_id').in('id', programIds)
  const feeIds = (programs ?? []).map((p) => p.payment_request_id).filter((f): f is string => Boolean(f))
  const { data: fees } = feeIds.length ? await admin.from('payment_requests').select('id, title, amount_cents, currency, description').in('id', feeIds) : { data: [] }
  type Fee = NonNullable<typeof fees>[number]
  type Program = NonNullable<typeof programs>[number]
  const priced: { req: (typeof rows)[number]; program: Program; fee: Fee; kit: number }[] = []
  for (const req of rows) {
    const program = (programs ?? []).find((p) => p.id === req.program_id)
    const fee = program?.payment_request_id ? (fees ?? []).find((f) => f.id === program.payment_request_id) : undefined
    if (!program || program.pay_timing !== 'now' || !program.payment_required || !fee || fee.amount_cents <= 0) {
      return NextResponse.json({ error: `${req.child_name}'s program is paid once the club accepts the registration.` }, { status: 409 })
    }
    // 0367: the kit chosen on the form joins the one total (0 where the club has no kit ordering).
    const { data: kitCents } = await admin.rpc('kit_cents_for_registration' as never, { p_registration: req.id } as never)
    priced.push({ req, program, fee, kit: Number(kitCents ?? 0) })
  }
  // Paid or paying already: one charge per registration.
  const { data: already } = await admin.from('payments').select('registration_request_id, status').in('registration_request_id', ids).in('status', ['paid', 'processing'])
  if ((already ?? []).length > 0) {
    const name = rows.find((r) => r.id === already![0].registration_request_id)?.child_name ?? 'This'
    return NextResponse.json({ error: `${name}'s registration is already paid.` }, { status: 409 })
  }

  // The figure before the tap: the same sums as below — the voucher off first,
  // then the deposit the database works out on what is left, then the card fee
  // on the whole — with nothing written and nothing asked of Stripe. A typed
  // voucher is taken at its word here; the tap itself checks it.
  if (quote) {
    const quoted: { requestId: string; net_cents: number; charge_cents: number; deposit: boolean; kit_cents: number }[] = []
    for (const { req, fee, kit } of priced) {
      let off = 0
      const { data: held } = await admin.from('vouchers').select('id').eq('registration_request_id', req.id).not('voucher_number', 'is', null).maybeSingle()
      if (held) {
        const { data: red } = await admin.from('voucher_redemptions').select('amount_cents').eq('voucher_id', held.id).maybeSingle()
        off = red?.amount_cents ?? Math.min(5000, fee.amount_cents)
      } else if (items.length === 1 && voucher?.number?.trim()) off = Math.min(5000, fee.amount_cents)
      const net = Math.max(0, fee.amount_cents + kit - off)
      const { data: dep } = await admin.rpc('deposit_cents_for' as never, { p_request: fee.id, p_net: net } as never)
      const deposit = Number(dep ?? 0)
      quoted.push({ requestId: req.id, net_cents: net, charge_cents: deposit > 0 ? deposit : net, deposit: deposit > 0, kit_cents: kit })
    }
    const amount = quoted.reduce((n, q) => n + q.charge_cents, 0)
    const { data: qFee } = amount > 0 ? await admin.rpc('card_fee_cents', { p_academy: first.academy_id, p_amount: amount }) : { data: 0 }
    return NextResponse.json({ quote: true, parts: quoted, kit_cents: quoted.reduce((n, q) => n + q.kit_cents, 0), amount_cents: amount, card_fee_cents: Number(qFee ?? 0), total_cents: amount + Number(qFee ?? 0) })
  }

  const { data: billing } = await admin.from('academy_billing').select('stripe_account_id, charges_enabled').eq('academy_id', first.academy_id).maybeSingle()
  if (!billing?.stripe_account_id || !billing.charges_enabled) {
    return NextResponse.json({ error: 'This club has not finished setting up payments yet — they will take the fee once they accept.' }, { status: 409 })
  }
  const stripe = stripeOrNull()
  if (!stripe) return NextResponse.json({ error: 'Payments are not set up.' }, { status: 503 })

  // The account the family's mobile will sign into — the one approval makes.
  let profileId = rows.find((r) => r.profile_id)?.profile_id ?? null
  if (!profileId) {
    const { data: existing } = await admin.from('profiles').select('id').eq('phone', first.guardian_phone).maybeSingle()
    profileId = existing?.id ?? null
    if (!profileId) {
      const { data: created, error } = await admin.auth.admin.createUser({
        email: first.guardian_email ?? syntheticEmail(first.guardian_phone),
        phone: first.guardian_phone,
        email_confirm: true,
        phone_confirm: true,
        user_metadata: { full_name: first.guardian_name },
      })
      if (error || !created.user) return NextResponse.json({ error: 'Could not create the account to pay from.' }, { status: 500 })
      profileId = created.user.id
      await admin.from('profiles').upsert({ id: profileId, full_name: first.guardian_name, phone: first.guardian_phone })
      await adoptEmail(admin, profileId, first.guardian_email)
    }
  }
  await admin.from('registration_requests').update({ profile_id: profileId }).in('id', ids).is('profile_id', null)

  const { data: club } = await admin.from('academies').select('slug, active_kids_provider').eq('id', first.academy_id).single()

  const parts: { req: (typeof rows)[number]; fee: Fee; program: Program; own: string; charge: number; off: number; deposit: boolean; kit: number }[] = []
  for (const { req, program, fee, kit } of priced) {
    // 0264: an Active & Creative Kids voucher, taken off before the charge.
    // One already on this registration (an earlier tap, a cancelled Checkout)
    // is kept; a new one needs the club to be a provider with the feature on
    // and a number unused anywhere, and is entered one registration at a time.
    let voucherId: string | null = null
    let off = 0
    const { data: held } = await admin.from('vouchers').select('id').eq('registration_request_id', req.id).not('voucher_number', 'is', null).maybeSingle()
    if (held) {
      voucherId = held.id
      const { data: red } = await admin.from('voucher_redemptions').select('amount_cents').eq('voucher_id', held.id).maybeSingle()
      off = red?.amount_cents ?? Math.min(5000, fee.amount_cents)
    } else if (items.length === 1 && voucher?.number?.trim()) {
      const number = voucher.number.replace(/[^A-Za-z0-9]/g, '').toUpperCase()
      if (number.length < 10 || number.length > 24) return NextResponse.json({ error: 'That does not look like a voucher number.' }, { status: 400 })
      // A feature is on once the club added it (0321).
      const { data: added } = await admin.from('academy_extras').select('feature').eq('academy_id', req.academy_id).eq('feature', 'active_kids').maybeSingle()
      if (!club?.active_kids_provider || !added) {
        return NextResponse.json({ error: 'This club does not take Active & Creative Kids vouchers.' }, { status: 409 })
      }
      const { data: used } = await admin.from('vouchers').select('id').eq('voucher_number', number).maybeSingle()
      if (used) return NextResponse.json({ error: 'That voucher has already been used.' }, { status: 409 })
      off = Math.min(5000, fee.amount_cents)
      const { data: made, error: vErr } = await admin
        .from('vouchers')
        .insert({
          academy_id: req.academy_id, code: `AK-${number}`, label: 'Active & Creative Kids', kind: 'government', amount_cents: 5000, max_uses: 1, used_count: 1,
          voucher_number: number, child_name: voucher.childName?.trim() || req.child_name, child_dob: req.child_dob, entered_by: profileId, created_by: profileId, registration_request_id: req.id,
        })
        .select('id')
        .single()
      if (vErr || !made) return NextResponse.json({ error: `Could not keep the voucher: ${vErr?.message ?? ''}` }, { status: 500 })
      voucherId = made.id
    }

    // A fee of this registration's own until the club decides: payments keep
    // one row per request, player and instalment, and two children paid on
    // submit have no player yet. Approval moves the payment onto the program's
    // fee and the child; this stays as the record of what was asked. Archived
    // from the start: it is nobody's bill — a live one would sit in every
    // member's Payments list as owing.
    const { data: own, error: ownErr } = await admin
      .from('payment_requests')
      .insert({ academy_id: req.academy_id, title: `${fee.title} — ${req.child_name}`, description: 'Paid on registration, before the club decided.', amount_cents: fee.amount_cents + kit, currency: fee.currency, per_player: false, created_by: profileId, archived_at: new Date().toISOString() })
      .select('id')
      .single()
    if (ownErr || !own) return NextResponse.json({ error: 'Could not record the fee to pay.' }, { status: 500 })
    if (voucherId) {
      // The redemption sits on this stand-in; approval moves it onto the
      // program's fee and the child (as it moves the payment).
      await admin.from('voucher_redemptions').delete().eq('voucher_id', voucherId)
      const { error: rErr } = await admin
        .from('voucher_redemptions')
        .insert({ academy_id: req.academy_id, voucher_id: voucherId, request_id: own.id, player_id: null, profile_id: profileId, amount_cents: off })
      if (rErr) return NextResponse.json({ error: `Could not record the voucher: ${rErr.message}` }, { status: 500 })
    }
    // 0365: a fee that carries a deposit charges the deposit now — part 1 of
    // the one total; the balance is owed on the same fee once the club has
    // accepted. The database works the figure out (0 without the switch).
    const net = Math.max(0, fee.amount_cents + kit - off)
    const { data: dep } = await admin.rpc('deposit_cents_for' as never, { p_request: fee.id, p_net: net } as never)
    const deposit = Number(dep ?? 0)
    parts.push({ req, fee, program, own: own.id, charge: deposit > 0 ? deposit : net, off, deposit: deposit > 0, kit })
  }

  const charged = parts.filter((p) => p.charge > 0)
  const offTotal = parts.reduce((n, p) => n + p.off, 0)
  if (charged.length === 0) {
    // The voucher covers it: nothing to charge, nothing for Stripe. The
    // registration waits on the club like any other.
    return NextResponse.json({ covered: true, amount_cents: 0, off_cents: offTotal, count: parts.length })
  }
  const chargeTotal = charged.reduce((n, p) => n + p.charge, 0)
  // 0270: the card fee, where the club passes it on — once, on the whole, its own line.
  const { data: feeCents } = await admin.rpc('card_fee_cents', { p_academy: first.academy_id, p_amount: chargeTotal })
  const cardFee = Number(feeCents ?? 0)
  const currency = charged[0].fee.currency
  const session = await stripe.checkout.sessions.create(
    {
      mode: 'payment',
      payment_method_types: ['card'],
      line_items: [
        ...charged.map((p) => ({
          quantity: 1,
          price_data: {
            currency: p.fee.currency,
            unit_amount: p.charge,
            product_data: {
              name: `${p.fee.title} — ${p.req.child_name}${p.deposit ? ' — deposit' : ''}`,
              description: (p.fee.description ?? `${p.program.name}: refunded in full if the club cannot take the registration.`) + (p.off ? ` ${money(p.off)} Active & Creative Kids voucher taken off.` : '') + (p.kit ? ` Includes ${money(p.kit)} of kit.` : ''),
            },
          },
        })),
        ...(cardFee > 0
          ? [{ quantity: 1, price_data: { currency, unit_amount: cardFee, product_data: { name: 'Card processing fee', description: 'Passed on by the club at Stripe’s rate (1.7% + 30c).' } } }]
          : []),
      ],
      success_url: `${siteUrl()}/${club?.slug ?? ''}/register?paid=1`,
      cancel_url: `${siteUrl()}/${club?.slug ?? ''}/register?cancelled=1`,
      metadata: {
        kind: 'registration',
        academy_id: first.academy_id,
        request_id: charged[0].own,
        registration_request_id: charged[0].req.id,
        registration_request_ids: charged.map((p) => p.req.id).join(','),
        profile_id: profileId,
      },
    },
    { stripeAccount: billing.stripe_account_id }
  )
  for (const [i, p] of charged.entries()) {
    const { error: payErr } = await admin.from('payments').insert({
      academy_id: p.req.academy_id,
      request_id: p.own,
      profile_id: profileId,
      player_id: null,
      registration_request_id: p.req.id,
      stripe_session_id: session.id,
      amount_cents: p.charge,
      card_fee_cents: i === 0 ? cardFee : 0,
      currency: p.fee.currency,
      status: 'pending',
      instalment_seq: 1,
    })
    if (payErr) return NextResponse.json({ error: `Could not record the payment: ${payErr.message}` }, { status: 500 })
  }
  return NextResponse.json({ url: session.url, session_id: session.id, amount_cents: chargeTotal, off_cents: offTotal, card_fee_cents: cardFee, total_cents: chargeTotal + cardFee, count: charged.length })
}
