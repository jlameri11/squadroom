'use client'

import { useMemo, useState } from 'react'
import { useStartingQuery } from '@/lib/desk/do'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

type Person = {
  id: string
  name: string
  role: string
  phone: string | null
  teams: string[]
}

const STAFF = ['owner', 'admin', 'coach']
const MINE = '\u0000mine'
const PAGE = 50

export function DirectoryList({
  academyId, myId, iAmStaff, dmPolicy, people,
}: {
  academyId: string
  myId: string
  iAmStaff: boolean
  dmPolicy: string
  people: Person[]
}) {
  const router = useRouter()
  const [query, setQuery] = useState('')
  // The Club desk's "find …" lands here with the name typed (/directory?q=).
  useStartingQuery(setQuery)
  // Which squads are the viewer's own: the ones on their own row. A parent at
  // a big club opened this tab onto every family in the club — 1,100 rows, a
  // 70,000px page (the usability pass, 29 Nov 2026). It now opens on their
  // own squads; "Everyone" is one tap, and a long list shows fifty at a time.
  const mine = useMemo(() => people.find((p) => p.id === myId)?.teams ?? [], [people, myId])
  const [team, setTeam] = useState<string | null>(mine.length > 0 ? MINE : null)
  const [open, setOpen] = useState<string | null>(null)
  const [limit, setLimit] = useState(PAGE)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const teams = useMemo(
    () => Array.from(new Set(people.flatMap((p) => p.teams))).sort(),
    [people]
  )

  const shown = people.filter((p) => {
    if (query.trim()) return p.name.toLowerCase().includes(query.trim().toLowerCase())
    // My teams: the people in my squads, and the people who run the club.
    if (team === MINE) return p.teams.some((t) => mine.includes(t)) || p.role === 'owner' || p.role === 'admin' || p.id === myId
    if (team && !p.teams.includes(team)) return false
    if (!query.trim()) return true
    return p.name.toLowerCase().includes(query.trim().toLowerCase())
  })

  const staff = shown.filter((p) => STAFF.includes(p.role))
  const others = shown.filter((p) => !STAFF.includes(p.role))

  /** Whether the academy's setting permits a private conversation with them. */
  function canMessage(p: Person) {
    if (p.id === myId) return false
    if (dmPolicy === 'open') return true
    return iAmStaff || STAFF.includes(p.role)
  }

  async function message(p: Person) {
    setBusy(p.id)
    setError(null)
    const supabase = createClient()
    const { data, error } = await supabase.rpc('open_direct_channel', {
      p_academy: academyId,
      p_other: p.id,
    })
    setBusy(null)
    if (error || !data) return setError(error?.message ?? 'Could not open that conversation.')
    router.push(`/chat/${data}`)
  }

  return (
    <div>
      <div className="p-4">
        <input
          value={query}
          onChange={(e) => { setQuery(e.target.value); setLimit(PAGE) }}
          placeholder={mine.length > 0 ? 'Search the whole club' : 'Search people'}
          className="w-full rounded-xl border border-[var(--line)] px-3 py-2.5 text-sm"
        />

        {teams.length > 0 && (
          <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
            {mine.length > 0 && <Chip on={team === MINE} onClick={() => { setTeam(MINE); setLimit(PAGE) }}>{mine.length === 1 ? mine[0] : 'My teams'}</Chip>}
            <Chip on={team === null} onClick={() => { setTeam(null); setLimit(PAGE) }}>Everyone</Chip>
            {teams.filter((t) => !(mine.length === 1 && t === mine[0])).map((t) => (
              <Chip key={t} on={team === t} onClick={() => { setTeam(t); setLimit(PAGE) }}>{t}</Chip>
            ))}
          </div>
        )}
      </div>

      {error && <p className="px-4 pb-2 text-sm ">{error}</p>}

      <Section title="Staff" people={staff} />
      <Section title="Families" people={others.slice(0, limit)} total={others.length} />
      {others.length > limit && (
        <div className="p-4">
          <button onClick={() => setLimit(limit + PAGE * 4)} className="w-full rounded-xl border border-[var(--line)] px-4 py-3 text-sm font-semibold" data-directory-more>
            Show more ({others.length - limit} more) — or search a name
          </button>
        </div>
      )}

      {!iAmStaff && dmPolicy === 'staff_only' && (
        <p className="p-4 text-center text-xs text-ink-2">
          Phone numbers of other families are hidden, and private messages go to coaches only.
          Your academy chose that.
        </p>
      )}
    </div>
  )

  function Section({ title, people: list, total }: { title: string; people: Person[]; total?: number }) {
    if (list.length === 0) return null
    return (
      <section>
        <h2 className="border-b border-[var(--line-2)] bg-[var(--surface-3)] px-4 py-1.5 text-xs font-semibold uppercase tracking-wide text-ink-2">
          {title} · {total ?? list.length}
        </h2>
        {list.map((p) => (
          <div key={p.id} className="border-b border-[var(--line-2)]" data-person={p.id}>
            {/* The row is the name; what you can do with them opens under it,
                in words. Four icon buttons used to sit here and squeeze the
                name to "Aisha Rah…", and nobody could say what 👤 and → did. */}
            <button
              onClick={() => setOpen(open === p.id ? null : p.id)}
              aria-expanded={open === p.id}
              className="flex w-full items-center gap-3 px-4 py-3 text-left"
            >
              <span
                className="grid h-10 w-10 flex-none place-items-center rounded-full text-xs font-bold text-brand-ink"
                style={{ background: STAFF.includes(p.role) ? 'var(--brand)' : 'var(--ink-3)' }}
              >
                {initials(p.name)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5">
                  <span className="truncate font-medium">{p.name}</span>
                  {p.id === myId && <span className="text-xs text-ink-3">you</span>}
                </span>
                <span className="block truncate text-sm text-ink-2">
                  <span className="capitalize">{p.role}</span>
                  {p.teams.length > 0 && ` · ${p.teams.join(', ')}`}
                </span>
              </span>
              <span className="flex-none text-lg text-ink-3" aria-hidden>{open === p.id ? '⌄' : '›'}</span>
            </button>

            {open === p.id && (
              <div className="flex flex-wrap gap-2 px-4 pb-3 pl-[4.25rem]">
                {canMessage(p) && (
                  <button
                    onClick={() => message(p)}
                    disabled={busy === p.id}
                    className="rounded-lg px-3 py-2 text-sm font-semibold text-brand-ink disabled:opacity-50"
                    style={{ background: 'var(--brand)' }}
                    aria-label={`Message ${p.name}`}
                  >
                    {busy === p.id ? 'Opening…' : 'Message'}
                  </button>
                )}
                {/* Call and WhatsApp only appear when a number came back. The
                    directory setting decides that server-side, so an absent
                    number here means the academy withheld it. */}
                {p.phone && (
                  <>
                    <a href={`tel:${p.phone}`} className="rounded-lg border border-[var(--line)] px-3 py-2 text-sm font-medium" aria-label={`Call ${p.name}`}>Call</a>
                    <a
                      href={`https://wa.me/${p.phone.replace(/\D/g, '')}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded-lg border border-[var(--line)] px-3 py-2 text-sm font-medium"
                      aria-label={`WhatsApp ${p.name}`}
                    >
                      WhatsApp
                    </a>
                  </>
                )}
                {/* A plain link, not a fetch: iOS Safari offers "Add to
                    Contacts" for a real text/vcard response and buries a blob
                    in Files. Shown even with no number: the card still
                    carries their name, squad and club. */}
                <a
                  href={`/api/contacts/${p.id}`}
                  className="rounded-lg border border-[var(--line)] px-3 py-2 text-sm font-medium"
                  aria-label={`Save ${p.name} to your phone`}
                >
                  Save to my phone
                </a>
              </div>
            )}
          </div>
        ))}
      </section>
    )
  }
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className="flex-none rounded-full border px-3 py-1 text-xs font-medium"
      style={on
        ? { background: 'var(--brand)', borderColor: 'var(--brand)', color: 'var(--brand-ink)' }
        : { borderColor: 'var(--line)', color: 'var(--ink-2)' }}
    >
      {children}
    </button>
  )
}

function initials(name: string) {
  return name.split(' ').filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '··'
}
