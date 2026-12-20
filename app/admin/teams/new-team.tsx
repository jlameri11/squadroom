'use client'

import { Sheet } from '@/components/sheet'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { useDo } from '@/lib/desk/do'

// Joey, 10 Nov 2026 (0240): a category first — Junior (U5–U18), Youth
// (U19–U23), Open/Seniors, Over-35, Over-45, Over-55 — then the gender in
// five plain words, and a label of the club's own.
const CATEGORIES: { id: string; label: string; groups: string[] }[] = [
  { id: 'junior', label: 'Junior', groups: ['U5','U6','U7','U8','U9','U10','U11','U12','U13','U14','U15','U16','U17','U18'] },
  { id: 'youth', label: 'Youth', groups: ['U19','U20','U21','U23'] },
  { id: 'open', label: 'Open / Seniors', groups: ['Open'] },
  { id: 'over35', label: 'Over-35', groups: ['Over-35'] },
  { id: 'over45', label: 'Over-45', groups: ['Over-45'] },
  { id: 'over55', label: 'Over-55', groups: ['Over-55'] },
]
type TeamGender = 'boys' | 'girls' | 'mixed' | 'men' | 'women'
const GENDERS: { value: '' | TeamGender; label: string; adult?: boolean }[] = [
  { value: '', label: 'Not set' },
  { value: 'boys', label: 'Boys' },
  { value: 'girls', label: 'Girls' },
  { value: 'mixed', label: 'Mixed' },
  { value: 'men', label: 'Men', adult: true },
  { value: 'women', label: 'Women', adult: true },
]

/**
 * Who may add a team here, and where (0299).
 *
 * `all` for the people who run the club (owners, admins, the President and
 * Secretary); a coordinator gets the age groups and streams they coordinate
 * and may add a team in those; everyone else — a coach, a team manager, a
 * Treasurer, a parent, a player — gets null, and the button is not drawn.
 * The database decides (teams_insert → may_add_team); this is only so the
 * screen offers what will be accepted. Undefined while it is being asked.
 */
export type TeamAdder = { all: true } | { all: false; ageGroups: string[]; streams: string[] }

type ClubAccess = { areas?: string[]; scopes?: { role: string; scope_kind: string; stream_id: string | null; age_group: string | null }[] }

/** The same answer from a `my_club_access` reply somebody already holds (the lean Home's one request carries it). */
export function teamAdderFrom(access: ClubAccess | null | undefined): TeamAdder | null {
  const areas = access?.areas ?? []
  if (areas.includes('staff') || areas.includes('club')) return { all: true }
  // 'teams' is how two-step is honoured for a coordinator: without it the scopes are not theirs to use.
  const mine = areas.includes('teams') ? (access?.scopes ?? []).filter((x) => x.role === 'coordinator') : []
  const ageGroups = mine.filter((x) => x.scope_kind === 'age_group' && x.age_group).map((x) => x.age_group as string)
  const streams = mine.filter((x) => x.scope_kind === 'stream' && x.stream_id).map((x) => x.stream_id as string)
  return ageGroups.length + streams.length > 0 ? { all: false, ageGroups, streams } : null
}

export function useTeamAdder(academyId: string | null | undefined): TeamAdder | null | undefined {
  const [adder, setAdder] = useState<TeamAdder | null | undefined>(undefined)
  useEffect(() => {
    if (!academyId) return
    let live = true
    ;(async () => {
      const { data } = await createClient().rpc('my_club_access', { p_academy: academyId })
      if (!live) return
      setAdder(teamAdderFrom(data as unknown as ClubAccess | null))
    })()
    return () => {
      live = false
    }
  }, [academyId])
  return adder
}

/**
 * The one way to add a team: the same form from the Team tab, from Home (a
 * club with no teams yet) and from Admin → Teams and players. After it is
 * made the person lands on the new team's page, ready to add players.
 */
export function NewTeam({
  academyId,
  onCreated,
  variant = 'bar',
  label = '+ Add team',
  adder,
}: {
  academyId: string
  /** Told once the team exists, before the move to its page. */
  onCreated?: () => void
  /** 'bar': the ＋ in the app bar. 'button': a full-width button on the page, reading `label`. 'text': a small text button beside a heading (the lean Home). */
  variant?: 'bar' | 'button' | 'text'
  label?: string
  /** A coordinator's limits; omitted (or `all`) for the people who run the club. */
  adder?: TeamAdder | null
}) {
  const router = useRouter()
  const limited = adder && !adder.all ? adder : null
  // A coordinator of age groups only is offered those age groups; one with a
  // stream may add any age group in it, so the stream is what is asked.
  const onlyGroups = limited && limited.streams.length === 0 ? limited.ageGroups : null
  const onlyStreams = limited && limited.ageGroups.length === 0 ? limited.streams : null
  const categories = onlyGroups
    ? CATEGORIES.map((c) => ({ ...c, groups: c.groups.filter((g) => onlyGroups.includes(g)) })).filter((c) => c.groups.length > 0)
    : CATEGORIES
  const [open, setOpen] = useState(false)
  // The Club desk's "add a team" lands on Teams with the form open (/teams?do=team).
  useDo('team', () => setOpen(true))
  const [name, setName] = useState('')
  const [category, setCategory] = useState(categories[0]?.id ?? 'junior')
  const [ageGroup, setAgeGroup] = useState(onlyGroups ? (categories[0]?.groups[0] ?? 'U8') : 'U8')
  const [ownLabel, setOwnLabel] = useState('')
  const [season, setSeason] = useState(String(new Date().getFullYear()))
  const [gender, setGender] = useState<'' | TeamGender>('')
  const [streamId, setStreamId] = useState('')
  const [streams, setStreams] = useState<{ id: string; name: string }[]>([])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  // The club's streams (0236), if it has any; an academy with none sees no picker.
  useEffect(() => {
    let live = true
    ;(async () => {
      const { data } = await createClient().from('streams').select('id, name').eq('academy_id', academyId).order('sort_order').order('name')
      if (!live) return
      const all = (data as { id: string; name: string }[] | null) ?? []
      const offered = onlyStreams ? all.filter((st) => onlyStreams.includes(st.id)) : all
      setStreams(offered)
      if (onlyStreams && offered[0]) setStreamId((was) => was || offered[0].id)
    })()
    return () => {
      live = false
    }
    // onlyStreams is derived from `adder`, which does not change while the form is up.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [academyId])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)

    const supabase = createClient()
    const { data: made, error } = await supabase.from('teams').insert({
      academy_id: academyId,
      name: name.trim(),
      age_group: ageGroup,
      season,
      gender: gender || null,
      label: ownLabel.trim() || null,
      stream_id: streamId || null,
    }).select('id').single()

    setBusy(false)
    if (error) {
      // The unique constraint is on (academy, name, season), so this is the
      // likely one and deserves a human sentence rather than a Postgres one.
      return setError(
        error.code === '23505'
          ? `You already have a team called “${name.trim()}” this season.`
          : error.code === '42501'
            ? limited
              ? 'You can add a team only in the age groups or streams you coordinate.'
              : 'Only the people who run the club can add a team.'
            : error.message
      )
    }
    setName('')
    setOpen(false)
    onCreated?.()
    // Straight to the new team, ready to add players.
    if (made?.id) router.push(`/admin/teams/${made.id}`)
    else router.refresh()
  }

  if (!open && variant === 'text') {
    return (
      <button onClick={() => setOpen(true)} className="tap text-xs font-semibold underline underline-offset-2" style={{ color: 'var(--brand-text)' }} data-add-team>
        {label}
      </button>
    )
  }

  if (!open && variant === 'button') {
    return (
      <button
        onClick={() => setOpen(true)}
        className="w-full rounded-xl px-4 py-3 text-center font-semibold text-brand-ink"
        style={{ background: 'var(--brand)' }}
        data-add-team
      >
        {label}
      </button>
    )
  }

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="grid h-9 w-9 flex-none place-items-center rounded-[10px] text-xl"
        style={{ background: 'color-mix(in srgb, var(--bar-ink) 16%, transparent)', color: 'var(--bar-ink)' }}
        aria-label="Add a team"
      >
        ＋
      </button>
    )
  }

  return (
    <Sheet onClose={() => setOpen(false)}><form onSubmit={submit}>
        <h2 className="display mb-3 text-xl">Add a team</h2>
        <div className="flex flex-col gap-3">
      <label className="flex flex-col gap-1.5">
        <span className="text-xs font-semibold uppercase tracking-wide text-ink-2">Team name</span>
        <input
          required
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="U8 SPL"
          className="rounded-xl border border-[var(--line)] px-3 py-3"
        />
      </label>

      <div className="flex gap-3">
        <label className="flex flex-1 flex-col gap-1.5">
          <span className="text-xs font-semibold uppercase tracking-wide text-ink-2">Category</span>
          <select
            value={category}
            onChange={(e) => {
              const next = categories.find((c) => c.id === e.target.value) ?? categories[0]
              setCategory(next.id)
              setAgeGroup(next.groups[0])
              if (next.id !== 'junior' && next.id !== 'youth' && (gender === 'boys' || gender === 'girls')) setGender('')
            }}
            className="rounded-xl border border-[var(--line)] px-3 py-3"
            data-team-category
          >
            {categories.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
        </label>
        {(categories.find((c) => c.id === category)?.groups.length ?? 0) > 1 && (
          <label className="flex flex-1 flex-col gap-1.5">
            <span className="text-xs font-semibold uppercase tracking-wide text-ink-2">Age group</span>
            <select
              value={ageGroup}
              onChange={(e) => setAgeGroup(e.target.value)}
              className="rounded-xl border border-[var(--line)] px-3 py-3"
              data-team-age-group
            >
              {(categories.find((c) => c.id === category)?.groups ?? []).map((g) => <option key={g}>{g}</option>)}
            </select>
          </label>
        )}
      </div>

      <div className="flex gap-3">
        <label className="flex flex-1 flex-col gap-1.5">
          <span className="text-xs font-semibold uppercase tracking-wide text-ink-2">Season</span>
          <input
            value={season}
            onChange={(e) => setSeason(e.target.value)}
            className="rounded-xl border border-[var(--line)] px-3 py-3"
          />
        </label>
      </div>

      <div className="flex gap-3">
        <label className="flex flex-1 flex-col gap-1.5">
          <span className="text-xs font-semibold uppercase tracking-wide text-ink-2">Who plays</span>
          <select value={gender} onChange={(e) => setGender(e.target.value as '' | TeamGender)} className="rounded-xl border border-[var(--line)] px-3 py-3" data-team-gender>
            {GENDERS.filter((g) => !g.value || (category === 'junior' || category === 'youth' ? !g.adult : g.value !== 'boys' && g.value !== 'girls')).map((g) => <option key={g.value} value={g.value}>{g.label}</option>)}
          </select>
        </label>
        {streams.length > 0 && (
          <label className="flex flex-1 flex-col gap-1.5">
            <span className="text-xs font-semibold uppercase tracking-wide text-ink-2">Stream</span>
            <select value={streamId} onChange={(e) => setStreamId(e.target.value)} className="rounded-xl border border-[var(--line)] px-3 py-3" data-team-stream>
              {!onlyStreams && <option value="">None</option>}
              {streams.map((st) => <option key={st.id} value={st.id}>{st.name}</option>)}
            </select>
          </label>
        )}
      </div>

      <label className="flex flex-col gap-1.5">
        <span className="text-xs font-semibold uppercase tracking-wide text-ink-2">Your own label <span className="font-normal normal-case text-ink-3">(optional)</span></span>
        <input
          value={ownLabel}
          onChange={(e) => setOwnLabel(e.target.value.slice(0, 60))}
          className="rounded-xl border border-[var(--line)] px-3 py-3"
          placeholder="Women’s Premier League"
          data-team-label
        />
      </label>

      </div>

      {error && <p className="mt-3 text-sm" style={{ color: 'var(--no)' }}>{error}</p>}

      <div className="mt-3 flex gap-2">
        <button
          type="submit"
          disabled={busy}
          className="flex-1 rounded-xl px-4 py-3 font-medium text-brand-ink disabled:opacity-50"
          style={{ background: 'var(--brand)' }}
        >
          {busy ? 'Creating…' : 'Create team'}
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="rounded-xl border border-[var(--line)] px-4 py-3"
        >
          Cancel
        </button>
      </div>
      <p className="mt-3 text-xs text-ink-2">
        Its channel is created automatically, and coaches join it as hosts.
      </p>
      </form>
    </Sheet>
  )
}
