/**
 * Hosted events (Joey's master brief, 22 Dec 2026; 0561–0563): the shapes
 * the database's functions answer with, and the few words shared by the
 * screens. No imports, so a suite can read it directly.
 */
export type EventTicket = { id: string; name: string; who: 'adult' | 'child'; price_cents: number }
export type EventLine = { ticket_id: string; name: string; who: 'adult' | 'child'; qty: number; price_cents: number }
export type MyBooking = {
  id: string
  status: 'going' | 'not_going' | 'waitlist'
  adults: number
  kids: number
  lines: EventLine[]
  amount_cents: number
  pay_status: 'none' | 'due' | 'paid' | 'refund_due' | 'refunded'
  hold_until: string | null
  check_code: string | null
  arrived: boolean
  position: number | null
}
export type ClubEvent = {
  id: string
  title: string
  description: string | null
  starts_at: string
  ends_at: string | null
  venue: string | null
  address: string | null
  photo_path: string | null
  public: boolean
  capacity: number | null
  places_left: number | null
  rsvp_closes_at: string | null
  guests_allowed: boolean
  max_party: number
  cancelled_at: string | null
  cancel_reason: string | null
  org: { id: string; name: string; slug: string | null; logo_url: string | null; timezone: string; type: string }
  tickets: EventTicket[]
  mine: MyBooking | null
  updates: { id: string; body: string; sent_at: string }[]
  can_host: boolean
}
export type HostBooking = {
  id: string
  name: string
  status: 'going' | 'not_going' | 'waitlist'
  adults: number
  kids: number
  lines: EventLine[]
  amount_cents: number
  pay_status: MyBooking['pay_status']
  arrived_adults: number
  arrived_kids: number
  checked_in_at: string | null
  check_code: string | null
  answered_at: string
  waitlisted_at: string | null
}
export type HostView = {
  event: { id: string; title: string; starts_at: string; venue: string | null; capacity: number | null; cancelled_at: string | null; last_nudged_at: string | null; public: boolean }
  counts: { going: number; adults: number; kids: number; waitlist: number; not_going: number; arrived: number; invited: number; not_answered: number }
  money: { paid_cents: number; paid: number; due_cents: number; due: number; refund_due_cents: number; refund_due: number; refunded_cents: number }
  bookings: HostBooking[]
  /** Names, or null where the people are other clubs' (a number only). */
  not_answered: string[] | null
  updates: { id: string; body: string; sent_at: string }[]
  audience: { club: boolean; staff: boolean; public: boolean; league_clubs: boolean; teams: string[]; age_groups: string[] }
}
export type ComingEvent = {
  id: string
  title: string
  starts_at: string
  venue: string | null
  org: string
  timezone: string
  cancelled: boolean
  host: boolean
  status: 'going' | 'not_going' | 'waitlist' | null
  adults: number | null
  kids: number | null
  pay_status: MyBooking['pay_status'] | null
  going: number | null
  capacity: number | null
}

/** "2 adults, 1 child" — the words for a party. */
export function partyWords(adults: number, kids: number): string {
  const a = adults ? `${adults} ${adults === 1 ? 'adult' : 'adults'}` : ''
  const k = kids ? `${kids} ${kids === 1 ? 'child' : 'children'}` : ''
  return [a, k].filter(Boolean).join(', ') || 'nobody'
}

/** The address a shared event opens at: short, and public when the event is. */
export function eventLink(origin: string, id: string): string {
  return `${origin.replace(/\/$/, '')}/e/${id}`
}

/** The ready-to-send text. It names the event, never a person. */
export function eventShareText(x: { title: string; when: string; venue?: string | null; link: string }): string {
  return `${x.title} — ${x.when}${x.venue ? `, ${x.venue}` : ''}. Tap to say if you're coming: ${x.link}`
}

/** One CSV cell: quoted when it needs to be, and never a formula in a spreadsheet. */
export function csvCell(v: string | number | null | undefined): string {
  let s = v == null ? '' : String(v)
  if (/^[=+\-@]/.test(s)) s = `'${s}`
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}
