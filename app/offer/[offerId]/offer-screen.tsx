'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { ScreenSkeleton } from '@/components/screen-skeleton'
import { money as fullMoney, moneyShort } from '@/lib/money'
import { ConductSign, depositSplit } from '@/components/conduct-sign'
import { useConduct } from '@/components/use-conduct'
import { KitPicker } from '@/components/kit-picker'
import { useKit } from '@/components/use-kit'
import { kitMissing, type KitChoice } from '@/lib/kit'

export type Offer = {
  id: string
  /** After a trial (R-13), or a returning player's place next season (R-20). */
  kind?: 'trial' | 'returning'
  player_id: string
  player: string
  squad_program: string
  squad_program_id: string
  squad: string | null
  season?: string | null
  trial: string | null
  fee_cents: number | null
  expires_at: string
  state: 'open' | 'accepted' | 'declined' | 'lapsed' | 'awaiting_deposit'
  decided_at: string | null
  registration_id: string | null
  /** 'pending' after accepting where PlayFootball comes first (0221). */
  registration_status?: string | null
  /** hiro item 8 (0362): the club, whether it has added Trial offers, and the fee as one total with its split. */
  academy_id?: string
  club?: string
  offers_on?: boolean
  requires_playfootball?: boolean
  fee_request_id?: string | null
  can_pay?: boolean
  fee?: { net_cents: number; kit_cents?: number; deposit_cents?: number; deposit_status?: string; balance_cents?: number; balance_due_on?: string | null; deposit_non_refundable?: boolean; currency?: string } | null
}

const money = moneyShort

export function when(iso: string) {
  return new Date(iso).toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long' })
}

/**
 * The family's side of an offer: what it is, by when, how much, and two
 * buttons. Accepting makes the squad registration (already approved — the
 * coach decided when they offered), puts the child in the squad so the chat
 * and fixtures follow, and goes straight to the fee if there is one.
 *
 * A returning player's offer (R-20) is the same two buttons for a place the
 * child already has. Saying no to it takes the child off the squad, so that
 * one asks twice. Where PlayFootball comes first, accepting holds the place
 * until the club has confirmed the official registration, and no fee is
 * taken before then.
 */
export function OfferScreen({ offerId }: { offerId: string }) {
  const [offer, setOffer] = useState<Offer | null | undefined>(undefined)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [sure, setSure] = useState(false)
  // hiro item 9 (0364): the club's Code of Conduct, signed with a typed name before the place is accepted.
  const conduct = useConduct(null)
  const [signedName, setSignedName] = useState('')
  // hiro item 8 (0361–0362): the email's link is for one account; a reason is optional; a yes may wait on the deposit.
  const [token, setToken] = useState<string | null>(null)
  const [linkNote, setLinkNote] = useState<string | null>(null)
  const [reason, setReason] = useState('')
  const [note, setNote] = useState<string | null>(null)
  // hiro item 10 (0367): the kit, chosen before the yes so its price is on the one total the deposit is worked from.
  const kitOpen = offer?.state === 'open'
  const { kit, save: saveKit } = useKit(offer?.academy_id, offer?.squad_program_id, offer?.player_id, Boolean(offer))
  const [kitChoice, setKitChoice] = useState<KitChoice[] | null>(null)
  const kitItems = kit?.items ?? []
  const kitValue = kitChoice ?? (kit?.lines ?? []).map((l) => ({ item_id: l.item_id, size: l.size, quantity: l.quantity, print_name: l.print_name, print_number: l.print_number }))
  const kitShort = kitOpen && kitItems.length > 0 && !kit?.locked && kitMissing(kitItems, kitValue) !== null
  const [kitBusy, setKitBusy] = useState(false)
  /** Keep the choice and read the fee again: the total on the page is the server's. */
  async function chooseKit(next: KitChoice[]) {
    setKitChoice(next)
    if (!offer || kitMissing(kitItems, next) !== null) return
    setKitBusy(true)
    const refused = await saveKit(offer.player_id, next)
    if (refused) setError(refused)
    else {
      setError(null)
      await load()
    }
    setKitBusy(false)
  }

  async function load() {
    const { data, error } = await createClient().rpc('my_offers')
    if (error) return setError(error.message)
    const found = ((data ?? []) as unknown as Offer[]).find((o) => o.id === offerId) ?? null
    setOffer(found)
  }

  useEffect(() => {
    ;(async () => {
      // The link, where the email's was followed: is it this account's, and still good?
      const k = new URLSearchParams(window.location.search).get('k')
      if (k) {
        const { error } = await createClient().rpc('open_offer_link' as never, { p_offer: offerId, p_token: k } as never)
        if (error) setLinkNote(error.message)
        else setToken(k)
      }
      await load()
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offerId])

  // The club's "accepted" email, once, when the place is theirs (the route remembers it was sent).
  const acceptedHere = offer?.state === 'accepted' && offer.offers_on === true
  useEffect(() => {
    if (!acceptedHere) return
    void fetch('/api/offers/accepted', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ offerId }) }).catch(() => {})
  }, [acceptedHere, offerId])

  /** The fees' own checkout, for the next part owing — the deposit first. */
  async function checkout(requestId: string, playerId: string): Promise<string | null> {
    const res = await fetch('/api/payments/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requestId, playerId }),
    })
    const body = await res.json().catch(() => ({}))
    if (res.ok && body.url) {
      window.location.href = body.url
      return null
    }
    return body.error ?? 'The payment could not start.'
  }

  async function accept() {
    if (!offer) return
    setBusy('accept')
    setError(null)
    if (kitItems.length > 0 && !kit?.locked) {
      const refused = await saveKit(offer.player_id, kitValue)
      if (refused) {
        setBusy(null)
        return setError(refused)
      }
    }
    if (conduct.needs(offer.player_id)) {
      const refused = await conduct.sign([offer.player_id], signedName.trim())
      if (refused) {
        setBusy(null)
        return setError(refused)
      }
    }
    const { data, error } = await createClient().rpc('accept_offer', { p_offer: offer.id, ...(token ? { p_token: token } : {}) } as never)
    if (error) {
      setBusy(null)
      return setError(error.message)
    }
    const result = data as unknown as { registration_id: string | null; payment_request_id: string | null; player_id: string; waiting_for?: string | null; needs_deposit?: boolean }
    // 0362: the yes is kept; the place is theirs when the deposit is paid.
    if (result.needs_deposit && result.payment_request_id) {
      const refused = offer.can_pay === false ? null : await checkout(result.payment_request_id, result.player_id)
      if (refused === null && offer.can_pay !== false) return
      setBusy(null)
      await load()
      setNote(offer.can_pay === false ? null : `Your yes is recorded. The deposit could not be taken just now: ${refused}`)
      return
    }
    if (result.payment_request_id && !result.waiting_for) {
      // The squad's fee, through the one checkout. The amount is read from
      // the database there, never sent from here.
      const res = await fetch('/api/payments/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requestId: result.payment_request_id, playerId: result.player_id }),
      })
      const body = await res.json().catch(() => ({}))
      if (res.ok && body.url) {
        window.location.href = body.url
        return
      }
      // Accepted all the same: the place is theirs, and the fee is on their
      // payments screen for when the club's card payments are set up.
      setBusy(null)
      await load()
      setError(body.error ? `The place is yours. The payment could not start: ${body.error}` : null)
      return
    }
    setBusy(null)
    await load()
  }

  async function decline() {
    if (!offer) return
    // Saying no to next season takes the child off the squad: ask twice.
    if (offer.kind === 'returning' && !sure) return setSure(true)
    setBusy('decline')
    setError(null)
    const { error } = await createClient().rpc('decline_offer', { p_offer: offer.id, ...(reason.trim() ? { p_reason: reason.trim() } : {}) } as never)
    setBusy(null)
    setSure(false)
    if (error) return setError(error.message)
    await load()
  }

  if (offer === undefined) return error ? <p className="p-6 text-center text-sm" style={{ color: 'var(--no)' }}>{error}</p> : <ScreenSkeleton />
  if (offer === null) {
    return (
      <p className="card m-4 p-6 text-center text-sm text-ink-2" data-offer-missing>
        {linkNote && /different account/.test(linkNote)
          ? 'This offer was sent to a different account. Sign out and sign in with the email it was sent to.'
          : 'That offer isn’t here. It may have been for another family’s child, or the club may have withdrawn it.'}
      </p>
    )
  }

  const first = offer.player.split(' ')[0]
  const squad = offer.squad ?? offer.squad_program
  const returning = offer.kind === 'returning'
  const heldForPlayFootball = offer.state === 'accepted' && offer.registration_status === 'pending'
  const conductDoc = offer.state === 'open' ? conduct.needs(offer.player_id) : null
  // hiro item 8: the fee as ONE total, with the deposit that holds the place.
  const lean = offer.offers_on === true
  const total = offer.fee?.net_cents ?? offer.fee_cents
  const deposit = lean && !offer.requires_playfootball && offer.fee?.deposit_cents && offer.fee.deposit_status !== 'paid' ? offer.fee.deposit_cents : 0
  const waiting = offer.state === 'awaiting_deposit'

  return (
    <div className="p-3.5">
      <article className="card p-4" data-offer-kind={offer.kind ?? 'trial'}>
        <span className="eyebrow">{returning ? `${offer.season ?? 'Next'} season` : `After ${offer.trial}`}</span>
        <h2 className="display mt-1 text-2xl">
          {returning
            ? `${first} has a place in ${squad}${offer.season ? ` for ${offer.season}` : ''}`
            : `${first} has been offered a place in ${squad}`}
        </h2>
        <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
          <dt className="text-ink-3">Program</dt>
          <dd>{offer.squad_program}</dd>
          {lean && offer.club && (
            <>
              <dt className="text-ink-3">Club</dt>
              <dd>{offer.club}</dd>
            </>
          )}
          {lean && offer.season && (
            <>
              <dt className="text-ink-3">Season</dt>
              <dd>{offer.season}</dd>
            </>
          )}
          <dt className="text-ink-3">Fee</dt>
          <dd data-offer-fee>
            {lean && total != null ? fullMoney(total) : offer.fee_cents != null ? money(offer.fee_cents) : 'None'}
            {lean && total != null && offer.fee?.deposit_cents ? (
              <span className="block text-ink-2" data-offer-deposit>
                {depositSplit(total, offer.fee.deposit_cents, offer.fee.balance_due_on)}. One total, paid in two parts.
                {offer.fee.deposit_non_refundable ? ' The club says the deposit is non-refundable.' : ''}
              </span>
            ) : null}
            {lean && offer.fee?.kit_cents ? (
              <span className="block text-ink-2" data-offer-kit>
                Includes {fullMoney(offer.fee.kit_cents)} of kit — one total.
              </span>
            ) : null}
          </dd>
          <dt className="text-ink-3">{offer.state === 'open' ? 'Accept by' : 'Was open until'}</dt>
          <dd>{when(offer.expires_at)}</dd>
        </dl>

        {linkNote && !/different account/.test(linkNote) && offer.state === 'open' && (
          <p className="mt-3 text-xs text-ink-3" data-link-note>
            The emailed link is no longer good ({linkNote}), but you are signed in as {first}&apos;s parent, so you can still answer here.
          </p>
        )}
        {waiting && (
          <div className="mt-3 rounded-lg p-3" style={{ background: 'var(--surface-2)' }} data-awaiting-deposit>
            <p className="text-sm">
              <b>You have said yes.</b> The place is {first}&apos;s as soon as the deposit{offer.fee?.deposit_cents ? ` of ${fullMoney(offer.fee.deposit_cents)}` : ''} is paid
              {offer.fee?.deposit_status === 'processing' ? ' — your bank payment is clearing, which takes two or three business days.' : `, by ${when(offer.expires_at)}.`}
            </p>
            {offer.can_pay === false && (
              <p className="mt-1 text-sm text-ink-2">{offer.club ?? 'The club'} takes the deposit itself (cash or a bank transfer) and records it; the place is confirmed the moment it does.</p>
            )}
            {note && <p className="mt-1 text-sm" style={{ color: 'var(--no)' }}>{note}</p>}
            {error && <p className="mt-1 text-sm" style={{ color: 'var(--no)' }} role="alert">{error}</p>}
            <div className="mt-2.5 flex flex-wrap gap-2">
              {offer.can_pay !== false && offer.fee?.deposit_status !== 'processing' && offer.fee_request_id && (
                <button
                  onClick={async () => {
                    setBusy('accept')
                    setError(null)
                    const refused = await checkout(offer.fee_request_id as string, offer.player_id)
                    if (refused) {
                      setBusy(null)
                      setError(refused)
                    }
                  }}
                  disabled={busy !== null}
                  className="min-w-fit flex-1 rounded-xl px-4 py-3 font-semibold text-yes-ink disabled:opacity-50"
                  style={{ background: 'var(--yes)' }}
                  data-pay-deposit
                >
                  {busy === 'accept' ? 'Opening…' : 'Pay the deposit'}
                </button>
              )}
              <button onClick={decline} disabled={busy !== null} className="min-w-fit rounded-xl border px-4 py-3 text-sm font-semibold disabled:opacity-50" style={{ borderColor: 'var(--line)', color: 'var(--ink-2)' }}>
                {busy === 'decline' ? '…' : 'Changed our mind'}
              </button>
            </div>
          </div>
        )}
        {offer.state === 'open' && (
          <>
            {lean && offer.requires_playfootball && (
              <p className="mt-3 text-xs text-ink-3" data-offer-playfootball>
                PlayFootball comes first: accepting holds the place, and nothing is paid here until the club has confirmed {first}&apos;s PlayFootball registration.
              </p>
            )}
            <p className="mt-3 text-xs text-ink-3">
              {returning
                ? `Accepting keeps ${first}'s place${offer.fee_cents != null ? `, and the ${money(offer.fee_cents)} fee is paid next` : ''}. After the date, the club can give it to someone else.`
                : deposit
                  ? `Accepting and paying the ${fullMoney(deposit)} deposit puts ${first} into the squad — the team chat and fixtures appear at once, and the rest is on your payments screen.`
                  : `Accepting puts ${first} straight into the squad — the team chat and fixtures appear at once${offer.fee_cents != null ? `, and the ${money(offer.fee_cents)} fee is paid next` : ''}.`}
            </p>
            {error && (
              <p className="mt-3 rounded-lg p-2.5 text-sm" style={{ background: 'var(--no-bg)', color: 'var(--no)' }}>
                {error}
              </p>
            )}
            {sure ? (
              <div className="mt-3 rounded-lg p-3" style={{ background: 'var(--no-bg)' }} data-decline-confirm>
                <p className="text-sm" style={{ color: 'var(--no)' }}>
                  {first} comes off {squad}, and the place can go to someone else.
                </p>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  <button
                    onClick={decline}
                    disabled={busy !== null}
                    className="min-w-fit flex-1 rounded-xl px-4 py-2.5 text-sm font-semibold text-no-ink disabled:opacity-50"
                    style={{ background: 'var(--no)' }}
                  >
                    {busy === 'decline' ? 'Telling the club…' : `Yes, ${first} is leaving`}
                  </button>
                  <button
                    onClick={() => setSure(false)}
                    disabled={busy !== null}
                    className="min-w-fit rounded-xl border px-4 py-2.5 text-sm font-semibold disabled:opacity-50"
                    style={{ borderColor: 'var(--line)', color: 'var(--ink-2)' }}
                  >
                    Keep the place
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-3 flex flex-wrap gap-2">
                {lean && !returning && (
                  <label className="mb-1 block w-full text-xs text-ink-3">
                    If it is a no, a reason for the club (optional)
                    <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} className="mt-0.5 w-full rounded-lg border p-2 text-sm" style={{ borderColor: 'var(--line)', color: 'var(--ink)' }} data-decline-reason />
                  </label>
                )}
                {kitItems.length > 0 && (
                  <div className="mb-1 w-full" data-offer-kit-picker>
                    <KitPicker items={kitItems} value={kitValue} onChange={(next) => void chooseKit(next)} disabled={busy !== null || kit?.locked} childName={first} hasFee={kit?.has_fee !== false} />
                  </div>
                )}
                {conductDoc && (
                  <div className="mb-1 w-full">
                    <ConductSign doc={conductDoc} name={signedName} onName={setSignedName} disabled={busy !== null} />
                  </div>
                )}
                <button
                  onClick={accept}
                  disabled={busy !== null || kitBusy || kitShort || (Boolean(conductDoc) && signedName.trim().length < 2)}
                  className="min-w-fit flex-1 rounded-xl px-4 py-3 font-semibold text-yes-ink disabled:opacity-50"
                  style={{ background: 'var(--yes)' }}
                >
                  {busy === 'accept' ? 'Accepting…' : deposit ? 'Accept and pay deposit' : offer.fee_cents != null && !(lean && offer.requires_playfootball) ? 'Accept and pay' : 'Accept the place'}
                </button>
                <button
                  onClick={decline}
                  disabled={busy !== null}
                  className="min-w-fit rounded-xl border px-4 py-3 font-semibold disabled:opacity-50"
                  style={{ borderColor: 'var(--line)', color: 'var(--ink-2)' }}
                >
                  {busy === 'decline' ? '…' : returning ? `${first} won't be back` : 'No thanks'}
                </button>
              </div>
            )}
          </>
        )}

        {offer.state === 'accepted' && !heldForPlayFootball && (
          <p className="mt-3 rounded-lg p-2.5 text-sm" style={{ background: 'var(--yes-bg)', color: 'var(--yes)' }}>
            Accepted{offer.decided_at ? ` on ${when(offer.decided_at)}` : ''}. {first} is in the squad.
            {offer.fee_cents != null ? ' The fee is on your payments screen if it is not paid yet.' : ''}
          </p>
        )}
        {heldForPlayFootball && (
          <p className="mt-3 rounded-lg p-2.5 text-sm" style={{ background: 'var(--yes-bg)', color: 'var(--yes)' }} data-held>
            Accepted{offer.decided_at ? ` on ${when(offer.decided_at)}` : ''}. The place is held for {first}: the club confirms it
            once {first}&apos;s PlayFootball registration{offer.season ? ` for ${offer.season}` : ''} is through. If you
            haven&apos;t registered in PlayFootball yet, do that next.
          </p>
        )}
        {offer.state === 'declined' && (
          <p className="mt-3 text-sm text-ink-2">
            {returning
              ? `You told the club ${first} won't be back, so ${first} is off ${squad}. If that was a mistake, ask the club — they can offer the place again.`
              : 'You declined this one. If that was a mistake, ask the club — they can offer it again.'}
          </p>
        )}
        {offer.state === 'lapsed' && (
          <p className="mt-3 rounded-lg p-2.5 text-sm" style={{ background: 'var(--maybe-bg)', color: 'var(--maybe)' }}>
            This offer lapsed on {when(offer.expires_at)}. Ask the club whether {returning ? `${first}'s` : 'the'} place is still there — they can offer it again.
          </p>
        )}
      </article>
    </div>
  )
}
