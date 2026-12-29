'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { AppBar, Screen } from '@/components/app-shell'
import { ScreenSkeleton } from '@/components/screen-skeleton'
import { invalidateScreen } from '@/lib/hooks/use-screen'
import type { HostView, ClubEvent } from '@/lib/events'
import { createClient } from '@/lib/supabase/client'
import { placeParts, zonedToUtc } from '@/lib/time'
import { useCurrentOrg } from '@/lib/use-current-org'

type Team = { id: string; name: string; age_group: string | null }
type TicketDraft = { id?: string; name: string; who: 'adult' | 'child'; dollars: string }

const FIELD = 'mt-1 w-full rounded-xl border px-3.5 py-3 text-base'
const fieldStyle = { borderColor: 'var(--line)', background: 'var(--surface)', color: 'var(--ink)' } as const

/**
 * Host an event, on one screen (Joey's master brief, 22 Dec 2026; 0561).
 *
 * The four things everybody fills in are at the top — name, when, where,
 * who. Everything optional (a photo, words, a limit, a cut-off, guests,
 * tickets) is folded under "More", closed, because most events are a free
 * barbecue for the whole club and should take four fields and a button.
 * Free unless a ticket is given a price; a price needs the club's own
 * Stripe account, and the database says so in words if it is not there.
 *
 * Who a coach may invite is the database's rule (their own teams); the
 * screen simply does not offer them the rest.
 */
export function EventForm({ eventId }: { eventId: string | null }) {
  const router = useRouter()
  const org = useCurrentOrg()
  const [ready, setReady] = useState(false)
  const [orgType, setOrgType] = useState('club')
  const [staff, setStaff] = useState(false)
  const [teams, setTeams] = useState<Team[]>([])

  const [title, setTitle] = useState('')
  const [date, setDate] = useState('')
  const [time, setTime] = useState('18:00')
  const [endTime, setEndTime] = useState('')
  const [venue, setVenue] = useState('')
  const [address, setAddress] = useState('')
  const [description, setDescription] = useState('')
  const [aud, setAud] = useState({ club: false, staff: false, public: false, league_clubs: false })
  const [teamIds, setTeamIds] = useState<string[]>([])
  const [ages, setAges] = useState<string[]>([])
  const [capacity, setCapacity] = useState('')
  const [closeDate, setCloseDate] = useState('')
  const [guests, setGuests] = useState(false)
  const [maxParty, setMaxParty] = useState('10')
  const [tickets, setTickets] = useState<TicketDraft[]>([])
  const [photoPath, setPhotoPath] = useState<string | null>(null)
  const [photoFile, setPhotoFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!org) return
    let live = true
    ;(async () => {
      const supabase = createClient()
      const [{ data: club }, { data: squads }, { data: runs }, { data: mine }] = await Promise.all([
        supabase.from('academies').select('type').eq('id', org.id).maybeSingle(),
        supabase.from('teams').select('id, name, age_group').eq('academy_id', org.id).eq('status', 'active').order('name'),
        supabase.rpc('i_may_run_club', { p_academy: org.id, p_area: 'club' }),
        supabase.from('team_members').select('team_id, role').eq('academy_id', org.id).eq('profile_id', org.userId),
      ])
      if (!live) return
      const runsClub = runs === true
      setOrgType(club?.type ?? 'club')
      setStaff(runsClub)
      const coached = new Set((mine ?? []).filter((m) => m.role === 'coach').map((m) => m.team_id))
      const offered = ((squads ?? []) as Team[]).filter((t) => runsClub || coached.has(t.id))
      setTeams(offered)
      if (eventId) {
        const [{ data: e }, { data: h }] = await Promise.all([
          supabase.rpc('club_event' as never, { p_event: eventId } as never),
          supabase.rpc('club_event_host' as never, { p_event: eventId } as never),
        ])
        const ev = e as unknown as ClubEvent | null
        const host = h as unknown as HostView | null
        if (!live) return
        if (!ev || !host) return router.replace('/calendar')
        const tz = ev.org.timezone
        const start = placeParts(ev.starts_at, tz)
        setTitle(ev.title)
        setDate(start.date)
        setTime(start.time)
        setEndTime(ev.ends_at ? placeParts(ev.ends_at, tz).time : '')
        setVenue(ev.venue ?? '')
        setAddress(ev.address ?? '')
        setDescription(ev.description ?? '')
        setAud({ club: host.audience.club, staff: host.audience.staff, public: host.audience.public, league_clubs: host.audience.league_clubs })
        setTeamIds(host.audience.teams)
        setAges(host.audience.age_groups)
        setCapacity(ev.capacity ? String(ev.capacity) : '')
        setCloseDate(ev.rsvp_closes_at ? placeParts(ev.rsvp_closes_at, tz).date : '')
        setGuests(ev.guests_allowed)
        setMaxParty(String(ev.max_party))
        setTickets(ev.tickets.map((t) => ({ id: t.id, name: t.name, who: t.who, dollars: t.price_cents ? (t.price_cents / 100).toFixed(2) : '' })))
        setPhotoPath(ev.photo_path)
      } else if (!runsClub && offered.length === 1) {
        // A coach with one team: it is already chosen.
        setTeamIds([offered[0].id])
      }
      setReady(true)
    })()
    return () => {
      live = false
    }
  }, [org, eventId, router])

  if (!org || !ready) return <ScreenSkeleton />
  const tz = org.timezone
  const isLeague = orgType === 'league'
  const ageGroups = [...new Set(teams.map((t) => t.age_group).filter((g): g is string => Boolean(g)))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
  const anyone = aud.club || aud.staff || aud.public || aud.league_clubs || teamIds.length > 0 || ages.length > 0
  const toggle = (list: string[], set: (v: string[]) => void, id: string) => set(list.includes(id) ? list.filter((x) => x !== id) : [...list, id])

  function payload(photo: string | null) {
    const starts = zonedToUtc(date, time, tz)
    let ends: Date | null = endTime ? zonedToUtc(date, endTime, tz) : null
    // A finish time earlier than the start is after midnight.
    if (ends && ends < starts) ends = new Date(ends.getTime() + 864e5)
    return {
      title: title.trim(),
      description: description.trim(),
      starts_at: starts.toISOString(),
      ends_at: ends ? ends.toISOString() : '',
      venue: venue.trim(),
      address: address.trim(),
      photo_path: photo ?? '',
      audience: { ...aud, teams: teamIds, age_groups: ages },
      capacity: capacity.trim(),
      // Answers close at the end of that day, in the club's own time.
      rsvp_closes_at: closeDate ? new Date(Math.min(zonedToUtc(closeDate, '23:59', tz).getTime(), starts.getTime())).toISOString() : '',
      guests_allowed: guests,
      max_party: maxParty.trim() || '10',
      tickets: tickets
        .filter((t) => t.name.trim())
        // Dollars typed become whole cents (49.9 * 100 is 4989.999…).
        .map((t) => ({ id: t.id, name: t.name.trim(), who: t.who, price_cents: Math.round((Number(t.dollars) || 0) * 100) })),
    }
  }

  async function save() {
    if (!org) return
    if (!title.trim()) return setError('Give the event a name.')
    if (!date || !time) return setError('When is it?')
    if (!anyone) return setError('Choose who is invited.')
    setBusy(true)
    setError(null)
    const supabase = createClient()
    const { data: id, error: e1 } = await supabase.rpc('save_club_event' as never, { p_academy: org.id, p_event: eventId, p_data: payload(photoPath) } as never)
    if (e1 || !id) {
      setBusy(false)
      return setError(e1 && /^[A-Z]/.test(e1.message) && !/violates|permission denied for|function/.test(e1.message) ? e1.message : "That didn't save. Check the details and try again.")
    }
    const saved = id as unknown as string
    // The photo is named after the event, so it goes up once the event exists, and the event is told where it is.
    if (photoFile) {
      const ext = photoFile.type === 'image/png' ? 'png' : photoFile.type === 'image/webp' ? 'webp' : 'jpg'
      const path = `${org.id}/${saved}/photo-${Date.now()}.${ext}`
      const up = await supabase.storage.from('event-photos').upload(path, photoFile, { contentType: photoFile.type, upsert: true })
      if (!up.error) await supabase.rpc('save_club_event' as never, { p_academy: org.id, p_event: saved, p_data: payload(path) } as never)
    }
    invalidateScreen('my_club_events')
    router.replace(`/calendar/events/${saved}${eventId ? '?tab=host' : '?made=1'}`)
  }

  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col" data-event-form>
      <AppBar title={eventId ? 'Change the event' : 'Host an event'} back={eventId ? `/calendar/events/${eventId}?tab=host` : '/calendar'} />
      <Screen>
        <div className="stack px-3.5 pb-8 pt-4">
          <label className="block">
            <span className="text-sm font-semibold">Name</span>
            <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder="Presentation night" className={FIELD} style={fieldStyle} data-event-title />
          </label>

          <div className="flex flex-wrap gap-2">
            <label className="min-w-[9rem] flex-1">
              <span className="text-sm font-semibold">Date</span>
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={FIELD} style={fieldStyle} data-event-date />
            </label>
            <label className="min-w-[6rem] flex-1">
              <span className="text-sm font-semibold">Starts</span>
              <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className={FIELD} style={fieldStyle} data-event-time />
            </label>
          </div>

          <label className="block">
            <span className="text-sm font-semibold">Where</span>
            <input value={venue} onChange={(e) => setVenue(e.target.value)} maxLength={160} placeholder="The clubhouse" className={FIELD} style={fieldStyle} data-event-venue />
          </label>

          <fieldset>
            <legend className="text-sm font-semibold">Who is invited</legend>
            <div className="mt-1.5 flex flex-wrap gap-2" data-event-audience>
              {staff && !isLeague && <Chip on={aud.club} onClick={() => setAud({ ...aud, club: !aud.club })} id="club">Whole club</Chip>}
              {staff && isLeague && <Chip on={aud.league_clubs} onClick={() => setAud({ ...aud, league_clubs: !aud.league_clubs })} id="league_clubs">Every club</Chip>}
              {staff && <Chip on={aud.staff} onClick={() => setAud({ ...aud, staff: !aud.staff })} id="staff">Staff</Chip>}
              {staff && <Chip on={aud.public} onClick={() => setAud({ ...aud, public: !aud.public })} id="public">Public</Chip>}
            </div>
            {staff && ageGroups.length > 0 && !aud.club && (
              <div className="mt-2 flex flex-wrap gap-2" data-event-ages>
                {ageGroups.map((g) => (
                  <Chip key={g} on={ages.includes(g)} onClick={() => toggle(ages, setAges, g)} id={`age-${g}`}>{g}s</Chip>
                ))}
              </div>
            )}
            {teams.length > 0 && !aud.club && (
              <div className="mt-2 flex flex-wrap gap-2" data-event-teams>
                {teams.map((t) => (
                  <Chip key={t.id} on={teamIds.includes(t.id)} onClick={() => toggle(teamIds, setTeamIds, t.id)} id={`team-${t.id}`}>{t.name}</Chip>
                ))}
              </div>
            )}
            {aud.public && <p className="mt-1.5 text-xs text-ink-3">Public: anyone with the link can read it and answer, and it is listed on the club&apos;s page.</p>}
            {!staff && <p className="mt-1.5 text-xs text-ink-3">You can invite the teams you coach. The club invites everyone else.</p>}
          </fieldset>

          <details className="card p-3.5" data-event-more open={Boolean(eventId) || undefined}>
            <summary className="cursor-pointer text-sm font-semibold" style={{ color: 'var(--brand-text)' }}>
              More: photo, details, a limit, tickets
            </summary>
            <div className="stack mt-3">
              <label className="block">
                <span className="text-sm font-semibold">Photo <span className="font-normal text-ink-3">(optional)</span></span>
                <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setPhotoFile(e.target.files?.[0] ?? null)} className="mt-1 block w-full text-sm" data-event-photo />
                {photoPath && !photoFile && <span className="mt-1 block text-xs text-ink-3">A photo is on this event. Choose another to replace it.</span>}
              </label>
              <label className="block">
                <span className="text-sm font-semibold">Details</span>
                <textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={4000} rows={3} placeholder="What to bring, what is on" className={FIELD} style={fieldStyle} data-event-description />
              </label>
              <div className="flex flex-wrap gap-2">
                <label className="min-w-[6rem] flex-1">
                  <span className="text-sm font-semibold">Ends</span>
                  <input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} className={FIELD} style={fieldStyle} />
                </label>
                <label className="min-w-[9rem] flex-[2]">
                  <span className="text-sm font-semibold">Address</span>
                  <input value={address} onChange={(e) => setAddress(e.target.value)} maxLength={300} className={FIELD} style={fieldStyle} />
                </label>
              </div>
              <div className="flex flex-wrap gap-2">
                <label className="min-w-[7rem] flex-1">
                  <span className="text-sm font-semibold">Room for</span>
                  <input inputMode="numeric" value={capacity} onChange={(e) => setCapacity(e.target.value.replace(/\D/g, ''))} placeholder="No limit" className={FIELD} style={fieldStyle} data-event-capacity />
                </label>
                <label className="min-w-[9rem] flex-1">
                  <span className="text-sm font-semibold">Answers close</span>
                  <input type="date" value={closeDate} onChange={(e) => setCloseDate(e.target.value)} className={FIELD} style={fieldStyle} data-event-closes />
                </label>
              </div>
              <label className="flex items-center gap-2.5 text-sm">
                <input type="checkbox" checked={guests} onChange={(e) => setGuests(e.target.checked)} className="h-5 w-5" data-event-guests />
                <span>People can bring guests</span>
                {guests && (
                  <span className="ml-auto flex items-center gap-1.5 text-ink-2">
                    up to
                    <input inputMode="numeric" value={maxParty} onChange={(e) => setMaxParty(e.target.value.replace(/\D/g, ''))} aria-label="Most people in one answer" className="w-14 rounded-lg border px-2 py-1.5 text-center" style={fieldStyle} />
                  </span>
                )}
              </label>
              {!guests && <p className="-mt-1 text-xs text-ink-3">Off: one answer is a family — two adults and their children.</p>}

              <div data-event-tickets>
                <span className="text-sm font-semibold">Tickets</span>
                <p className="text-xs text-ink-3">None: the event is free and people just say how many are coming. Money goes to the club&apos;s own Stripe account, in full.</p>
                {tickets.map((t, i) => (
                  <div key={i} className="mt-2 flex flex-wrap items-end gap-2" data-ticket-row>
                    <label className="min-w-[7rem] flex-[2]">
                      <span className="sr-only">Ticket name</span>
                      <input value={t.name} onChange={(e) => setTickets((all) => all.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} placeholder="Adult" maxLength={60} className={FIELD} style={fieldStyle} data-ticket-name />
                    </label>
                    <label className="flex-none">
                      <span className="sr-only">Who it is for</span>
                      <select value={t.who} onChange={(e) => setTickets((all) => all.map((x, j) => (j === i ? { ...x, who: e.target.value as 'adult' | 'child' } : x)))} className={FIELD} style={fieldStyle}>
                        <option value="adult">Adult</option>
                        <option value="child">Child</option>
                      </select>
                    </label>
                    <label className="w-24 flex-none">
                      <span className="sr-only">Price in dollars</span>
                      <input inputMode="decimal" value={t.dollars} onChange={(e) => setTickets((all) => all.map((x, j) => (j === i ? { ...x, dollars: e.target.value.replace(/[^\d.]/g, '') } : x)))} placeholder="Free" className={FIELD} style={fieldStyle} data-ticket-price />
                    </label>
                    <button onClick={() => setTickets((all) => all.filter((_, j) => j !== i))} className="tap mb-3 text-sm underline underline-offset-4 text-ink-3" aria-label={`Remove ${t.name || 'this ticket'}`}>
                      Remove
                    </button>
                  </div>
                ))}
                <button onClick={() => setTickets((all) => [...all, { name: all.length ? 'Child' : 'Adult', who: all.length ? 'child' : 'adult', dollars: '' }])} className="tap mt-2 text-sm underline underline-offset-4" style={{ color: 'var(--brand-text)' }} data-ticket-add>
                  Add a ticket type
                </button>
              </div>
            </div>
          </details>

          {error && <p className="text-sm" style={{ color: 'var(--no)' }} role="alert" data-event-error>{error}</p>}
          <button onClick={() => void save()} disabled={busy} className="w-full rounded-xl px-4 py-3.5 text-base font-semibold text-brand-ink disabled:opacity-50" style={{ background: 'var(--brand)' }} data-event-save>
            {busy ? 'Saving…' : eventId ? 'Save' : 'Invite them'}
          </button>
          {!eventId && <p className="text-center text-xs text-ink-3">Everyone invited is told at once, and it appears on their Home and Fixtures.</p>}
        </div>
      </Screen>
    </div>
  )
}

function Chip({ on, onClick, id, children }: { on: boolean; onClick: () => void; id: string; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className="min-w-fit rounded-full border px-3.5 py-2 text-sm font-semibold"
      style={on ? { background: 'var(--brand)', color: 'var(--brand-ink)', borderColor: 'var(--brand)' } : { borderColor: 'var(--line)', background: 'var(--surface)', color: 'var(--ink-2)' }}
      data-audience={id}
    >
      {children}
    </button>
  )
}
