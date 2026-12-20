'use client'

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { SignOut } from '@/components/sign-out'
import { useCoachPro } from '@/lib/coach-pro'
import { matchCommands, type DeskAction } from '@/lib/desk/commands'
import { useCommandContext, useDeskData, type DeskData } from '@/lib/desk/use-desk-data'
import type { DeskKind } from '@/lib/desk/use-desk'
import { invalidateScreen } from '@/lib/hooks/use-screen'
import { wearHat } from '@/lib/lean'
import { getOrg, setOrg } from '@/lib/org'
import { roleWordFor } from '@/lib/role-word'
import { teamAdderFrom } from '@/app/admin/teams/new-team'
import { DeskActionSheet, type DeskTask } from './desk-actions'

/**
 * The desk's frame (the Club desk, Joey 20 Dec 2026): the rail down the left
 * in the club's colours, and the bar across the top — "Do anything", + New,
 * the person. It is mounted by the root layout only on a screen 1024px and
 * wider for somebody who runs a club or a league (components/desk/desk-mount),
 * and it stays put while the screens change beside it: every rail item is one
 * of the app's own screens, drawn in the column to its right.
 *
 * The rail wears `--bar`, which IS the club's colour where the person's
 * Appearance is Club colours (lib/brand/colour.ts) and Squadroom's near-black
 * where it is not — never a colour painted by hand. A count is the orange
 * pill and nothing else: orange means "needs you".
 */

const HAT_WORD: Record<string, string> = { parent: 'Parent', player: 'Player', coach: 'Coach', owner: 'Owner', league: 'Organiser' }
const hatWord = (persona: string) => roleWordFor(persona, HAT_WORD[persona] ?? 'Member')

type Item = { key: string; href: string; label: string; count?: number; icon: React.ReactNode; also?: string[] }

const ICON = {
  home: <path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />,
  chat: <path d="M21 12a8 8 0 0 1-11.6 7.1L4 21l1.9-5.4A8 8 0 1 1 21 12z" />,
  people: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5M16 4.5a3.5 3.5 0 0 1 0 7M18.5 14.8c1.7.8 2.7 2.6 3 5.2" />
    </>
  ),
  fixtures: (
    <>
      <rect x="3" y="4.5" width="18" height="16" rx="2" />
      <path d="M3 9.5h18M8 2.5v4M16 2.5v4" />
    </>
  ),
  forms: (
    <>
      <path d="M5 3h10l4 4v14H5z" />
      <path d="M9 12h6M9 16h6" />
    </>
  ),
  money: (
    <>
      <rect x="2.5" y="6" width="19" height="13" rx="2" />
      <path d="M2.5 10.5h19" />
    </>
  ),
  cup: <path d="M8 4h8v5a4 4 0 0 1-8 0zM4 5h4v2a3 3 0 0 1-4 0zM16 5h4v2a3 3 0 0 1-4 0zM12 13v4M8 21h8M10 17h4v4h-4z" />,
  score: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="M12 5v14M7 10v4M16.5 10h1.5v4h-1.5z" />
    </>
  ),
  whistle: (
    <>
      <circle cx="9" cy="14" r="5" />
      <path d="M13 11l8-3v4l-7 2M9 9V6" />
    </>
  ),
  more: (
    <>
      <circle cx="5" cy="12" r="1.5" />
      <circle cx="12" cy="12" r="1.5" />
      <circle cx="19" cy="12" r="1.5" />
    </>
  ),
}

export default function DeskChrome({ kind }: { kind: DeskKind }) {
  const data = useDeskData(kind)
  const [task, setTask] = useState<DeskTask | null>(null)

  // The frame's CSS (globals.css) hangs off this attribute, and only inside a
  // min-width query: it is set while the desk is mounted and never otherwise.
  useLayoutEffect(() => {
    document.documentElement.dataset.desk = kind
    return () => {
      delete document.documentElement.dataset.desk
    }
  }, [kind])

  // Needs you (on the desk's Home) asks for the same sheets through an event, so there is one of each.
  useEffect(() => {
    const on = (e: Event) => setTask((e as CustomEvent<DeskTask>).detail)
    window.addEventListener('squadroom:desk-task', on)
    return () => window.removeEventListener('squadroom:desk-task', on)
  }, [])

  return (
    <>
      <Rail kind={kind} data={data} />
      <TopBar kind={kind} data={data} onTask={setTask} />
      {task && <DeskActionSheet task={task} data={data} onClose={() => setTask(null)} />}
    </>
  )
}

/** Ask the frame to open one of its confirm sheets (from the desk's Home). */
export function askDesk(task: DeskTask) {
  window.dispatchEvent(new CustomEvent('squadroom:desk-task', { detail: task }))
}

// -------------------------------------------------------------------- rail
function Rail({ kind, data }: { kind: DeskKind; data: DeskData }) {
  const pathname = usePathname()
  const home = data.home
  const academy = home?.academy
  const pro = useCoachPro(data.org)
  const unread = (data.chat?.channels ?? []).reduce((n, c) => n + (c.muted ? 0 : c.unread_count), 0)

  let items: Item[]
  if (kind === 'league') {
    const comp = data.games.state === 'ready' ? data.games.data.current ?? data.games.data.competitions[0]?.id ?? null : home?.organiser?.current ?? null
    const base = comp ? `/competitions/${comp}` : '/competitions'
    const weekend = data.games.state === 'ready' ? weekendGames(data.games.data.games, data.league?.today, data.league?.timezone) : []
    const noRef = weekend.filter((g) => !g.has_referee).length
    items = [
      { key: 'home', href: '/', label: 'This weekend', icon: ICON.home },
      { key: 'chat', href: '/chat', label: 'Chat', count: unread, icon: ICON.chat },
      { key: 'teams', href: '/teams', label: 'Clubs & teams', icon: ICON.people },
      { key: 'fixtures', href: '/calendar', label: 'Fixtures', icon: ICON.fixtures },
      { key: 'results', href: `${base}?tab=run`, label: 'Results', count: data.league?.results.length ?? home?.organiser?.results?.count ?? 0, icon: ICON.score },
      ...(data.on('referees') ? [{ key: 'referees', href: `${base}?tab=referees`, label: 'Referees', count: noRef, icon: ICON.whistle }] : []),
      { key: 'competitions', href: '/competitions', label: 'Competitions', icon: ICON.cup },
    ]
  } else {
    const waiting = home?.owner?.waiting?.count ?? 0
    const areas = home?.owner?.access?.areas ?? []
    const money = areas.includes('staff') || areas.includes('money')
    const registrations = Boolean(home?.owner?.may_register)
    items = [
      { key: 'home', href: '/', label: 'This week', icon: ICON.home },
      { key: 'chat', href: '/chat', label: 'Chat', count: unread, icon: ICON.chat },
      { key: 'teams', href: '/teams', label: 'Teams & people', icon: ICON.people, also: ['/admin/teams', '/directory', '/admin/members'] },
      { key: 'fixtures', href: '/calendar', label: 'Fixtures', icon: ICON.fixtures },
      ...(registrations ? [{ key: 'registrations', href: '/admin/requests', label: 'Registrations', count: waiting, icon: ICON.forms, also: ['/admin/registrations', '/admin/programs'] }] : []),
      ...(money ? [{ key: 'money', href: '/admin/payments', label: 'Money', icon: ICON.money }] : []),
      { key: 'competitions', href: '/competitions', label: 'Competitions', icon: ICON.cup },
    ]
  }
  const more: Item = { key: 'more', href: '/more', label: 'More', icon: ICON.more, also: ['/settings', '/admin'] }

  // The most specific item wins: /admin/payments is Money, not More.
  const path = (href: string) => href.split('?')[0]
  const matches = (it: Item) => {
    const p = path(it.href)
    if (p === '/') return pathname === '/' ? 1 : 0
    return [p, ...(it.also ?? [])].reduce((n, root) => (pathname === root || pathname.startsWith(root + '/') ? Math.max(n, root.length) : n), 0)
  }
  // Two league items share a screen (Results and Referees are tabs of the competition): neither is lit by the path alone.
  const candidates = [...items, more].filter((it) => !it.href.includes('?tab='))
  const current = candidates.reduce<Item | null>((best, it) => (matches(it) > (best ? matches(best) : 0) ? it : best), null)

  const name = academy?.name ?? ''
  return (
    <nav aria-label={kind === 'league' ? 'League' : 'Club'} data-desk-rail={kind} className="desk-rail">
      <div className="flex items-center gap-3 px-2.5 pb-5 pt-1">
        <span className="display grid h-[2.625rem] w-[2.625rem] flex-none place-items-center overflow-hidden rounded-xl text-[0.9375rem]" style={{ background: 'var(--bar-ink)', color: 'var(--bar)' }} data-desk-crest>
          {academy?.logo_url ? (
            // eslint-disable-next-line @next/next/no-img-element -- a club's own file from its bucket, any format
            <img src={academy.logo_url} alt="" className="h-full w-full bg-white object-contain p-0.5" data-club-logo />
          ) : (
            name.slice(0, 2).toUpperCase()
          )}
        </span>
        <span className="min-w-0">
          <span className="block truncate text-[0.9375rem] font-semibold leading-tight" data-desk-club>{name || ' '}</span>
          <span className="block truncate text-xs" style={{ opacity: 0.7 }}>{home ? hatWord(home.persona) : ' '}</span>
        </span>
      </div>

      {items.map((it) => <RailLink key={it.key} item={it} on={current?.key === it.key} />)}
      <div className="flex-1" />
      <RailLink item={more} on={current?.key === 'more'} />

      {/* Coach Pro is being built separately (lib/coach-pro.ts): until it says the club can add it, nothing is drawn. */}
      {kind === 'club' && pro.available && !pro.on && (
        <div className="mx-1.5 mt-3 rounded-[14px] p-3.5 text-xs leading-normal" style={{ background: 'color-mix(in srgb, var(--bar-ink) 8%, transparent)' }} data-desk-coach-pro>
          <span style={{ opacity: 0.8 }}>Turn on Coach Pro for the match board, time on field and development plans.</span>
          <Link href="/more/features" className="mt-2 block font-semibold underline underline-offset-2">Add Coach Pro</Link>
        </div>
      )}
    </nav>
  )
}

function RailLink({ item, on }: { item: Item; on: boolean }) {
  return (
    <Link href={item.href} prefetch aria-current={on ? 'page' : undefined} className="desk-rail-link" data-desk-nav={item.key}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={on ? 2.3 : 2} strokeLinecap="round" strokeLinejoin="round" aria-hidden className="flex-none">
        {item.icon}
      </svg>
      <span className="min-w-0 truncate">{item.label}</span>
      {item.count ? <span className="pill ml-auto flex-none" data-desk-count={item.count} aria-label={`${item.count} waiting`}>{item.count > 99 ? '99+' : item.count}</span> : null}
    </Link>
  )
}

/** This weekend's games (today to Sunday, in the league's time), byes and called-off ones left out. */
export function weekendGames<T extends { starts_at: string; status: string }>(games: T[], today: string | undefined, tz: string | undefined): T[] {
  if (!today) return []
  const [y, m, d] = today.split('-').map(Number)
  const base = new Date(Date.UTC(y, m - 1, d))
  const sunday = new Date(base.getTime() + ((7 - base.getUTCDay()) % 7) * 864e5).toISOString().slice(0, 10)
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: tz || 'Australia/Sydney', year: 'numeric', month: '2-digit', day: '2-digit' })
  return games.filter((g) => {
    const day = fmt.format(new Date(g.starts_at))
    return day >= today && day <= sunday && !['bye', 'cancelled', 'postponed'].includes(g.status)
  })
}

// ----------------------------------------------------------------- top bar
function TopBar({ kind, data, onTask }: { kind: DeskKind; data: DeskData; onTask: (t: DeskTask) => void }) {
  return (
    <div className="desk-top" data-desk-top>
      <CommandBar kind={kind} data={data} onTask={onTask} />
      <NewMenu kind={kind} data={data} onTask={onTask} />
      <PersonMenu data={data} />
    </div>
  )
}

/**
 * "Do anything": plain words in, the right screen out (lib/desk/commands.ts —
 * a list of intents and the club's own names; nothing typed leaves the
 * browser). The answers are listed as you type; Enter takes the first (or
 * the one the arrows chose). Opening a screen happens at once; anything that
 * changes data opens its one confirm first. ⌘K or Ctrl+K from anywhere.
 */
function CommandBar({ kind, data, onTask }: { kind: DeskKind; data: DeskData; onTask: (t: DeskTask) => void }) {
  const router = useRouter()
  const ctx = useCommandContext(kind, data)
  const [text, setText] = useState('')
  const [open, setOpen] = useState(false)
  const [at, setAt] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const actions = matchCommands(text, ctx)
  const chosen = Math.min(at, Math.max(actions.length - 1, 0))

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        input.current?.focus()
        input.current?.select()
      }
    }
    const onDown = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', onDown)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('mousedown', onDown)
    }
  }, [])

  function take(a: DeskAction | undefined) {
    if (!a) return
    setOpen(false)
    setText('')
    setAt(0)
    input.current?.blur()
    if (a.run) onTask({ ...a.run, confirm: a.confirm })
    else if (a.href) router.push(a.href)
  }

  return (
    <div ref={box} className="relative min-w-0 flex-1" data-desk-command>
      <label className="desk-command">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden className="flex-none">
          <circle cx="11" cy="11" r="7" />
          <path d="M20 20l-3.5-3.5" />
        </svg>
        <input
          ref={input}
          value={text}
          onChange={(e) => { setText(e.target.value); setAt(0); setOpen(true) }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setAt(Math.min(chosen + 1, actions.length - 1)) }
            else if (e.key === 'ArrowUp') { e.preventDefault(); setAt(Math.max(chosen - 1, 0)) }
            else if (e.key === 'Enter') { e.preventDefault(); take(actions[chosen]) }
            else if (e.key === 'Escape') { setOpen(false); input.current?.blur() }
          }}
          role="combobox"
          aria-expanded={open}
          aria-controls="desk-command-list"
          aria-autocomplete="list"
          aria-label="Do anything"
          autoComplete="off"
          spellCheck={false}
          placeholder={kind === 'league' ? 'Do anything: “enter results”, “send a notice”, “invite a club”' : 'Do anything: “message U12 parents”, “add a team”, “who owes?”'}
          className="min-w-0 flex-1 bg-transparent text-[0.9375rem] outline-none placeholder:text-ink-3"
          data-desk-command-input
        />
        <kbd className="flex-none rounded-md border px-1.5 py-0.5 font-sans text-xs" style={{ borderColor: 'var(--line)' }}>⌘K</kbd>
      </label>

      {open && (
        <ul id="desk-command-list" role="listbox" aria-label="What that could be" className="card absolute left-0 right-0 top-full z-40 mt-2 overflow-hidden" style={{ boxShadow: 'var(--shadow)' }} data-desk-command-list>
          {actions.length === 0 ? (
            <li className="px-4 py-3 text-sm text-ink-3" data-desk-command-none>
              Nothing matches that. Try “{kind === 'league' ? 'enter results' : 'add a team'}” or “{kind === 'league' ? 'send a notice' : 'who owes?'}”.
            </li>
          ) : (
            actions.map((a, i) => (
              <li key={a.id} role="option" aria-selected={i === chosen}>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => take(a)}
                  className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-[0.9375rem]"
                  style={i === chosen ? { background: 'var(--surface-2)' } : undefined}
                  data-desk-action={a.id}
                  data-desk-action-kind={a.run ? 'run' : 'open'}
                >
                  <span className="min-w-0 flex-1 truncate font-medium">{a.label}</span>
                  {a.hint && <span className="hidden flex-none truncate text-xs text-ink-3 xl:block">{a.hint}</span>}
                  <span className="flex-none text-xs text-ink-3">{a.confirm ? 'Asks first' : i === chosen ? 'Enter ↵' : ''}</span>
                </button>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  )
}

/** A small menu under a button: opens on a click, closes on a click outside or Escape. Never on hover. */
function useMenu() {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const pathname = usePathname()
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])
  // A tap on a row goes somewhere: the menu does not follow it there.
  const [was, setWas] = useState(pathname)
  if (was !== pathname) {
    setWas(pathname)
    setOpen(false)
  }
  return { open, setOpen, ref }
}

const MENU_ROW = 'flex w-full items-center gap-3 px-4 py-2.5 text-left text-[0.9375rem] font-medium'

function NewMenu({ kind, data, onTask }: { kind: DeskKind; data: DeskData; onTask: (t: DeskTask) => void }) {
  const { open, setOpen, ref } = useMenu()
  const adder = teamAdderFrom(data.home?.owner?.access)
  const comp = data.games.state === 'ready' ? data.games.data.current ?? data.games.data.competitions[0]?.id ?? null : data.home?.organiser?.current ?? null
  const base = comp ? `/competitions/${comp}` : '/competitions'
  const staff = Boolean(data.club?.may.staff)
  type Row = { key: string; label: string; href?: string; task?: DeskTask }
  const rows: Row[] =
    kind === 'league'
      ? [
          { key: 'tournament', label: 'Tournament', href: '/competitions/new' },
          ...(data.home?.organiser?.can_enter ? [{ key: 'team', label: 'Team', task: { kind: 'enter_team' as const } }] : []),
          { key: 'notice', label: 'Notice', href: `${base}?tab=send` },
          { key: 'invite', label: 'Invite a club', href: `${base}?tab=clubs` },
        ]
      : [
          ...(adder ? [{ key: 'team', label: 'Team', href: '/teams?do=team' }] : []),
          ...(data.club?.may.coach ? [{ key: 'training', label: 'Training', href: '/calendar?do=training' }, { key: 'game', label: 'Game', task: { kind: 'new_game' as const } }] : []),
          { key: 'notice', label: 'Notice', href: '/admin/message' },
          ...(staff && data.on('programs') ? [{ key: 'program', label: 'Program', href: '/admin/programs?do=new' }] : []),
          ...(staff ? [{ key: 'invite', label: 'Invite', href: '/admin/registrations' }] : []),
        ]
  return (
    <div ref={ref} className="relative flex-none">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-haspopup="menu"
        aria-expanded={open}
        className="rounded-full px-5 py-3 text-sm font-semibold text-brand-ink"
        style={{ background: 'var(--brand)' }}
        data-desk-new
      >
        + New
      </button>
      {open && (
        <div role="menu" className="card absolute right-0 top-full z-40 mt-2 w-52 overflow-hidden" style={{ boxShadow: 'var(--shadow)' }} data-desk-new-menu>
          {rows.map((r) =>
            r.href ? (
              <Link key={r.key} href={r.href} role="menuitem" className={MENU_ROW} data-desk-new-item={r.key}>{r.label}</Link>
            ) : (
              <button key={r.key} type="button" role="menuitem" className={MENU_ROW} onClick={() => { setOpen(false); if (r.task) onTask(r.task) }} data-desk-new-item={r.key}>{r.label}</button>
            )
          )}
        </div>
      )}
    </div>
  )
}

/** The person: who they are here, another hat or organisation if they have one, their details, sign out. */
function PersonMenu({ data }: { data: DeskData }) {
  const { open, setOpen, ref } = useMenu()
  const home = data.home
  const name = home?.me?.name ?? ''
  const initials = name.split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join('').toUpperCase() || '·'
  const hats = home?.hats ?? []
  const elsewhere = home?.switch ?? []

  function wear(next: string) {
    setOpen(false)
    if (!home?.academy || next === home.persona) return
    // As on the lean Home: the hat is kept per organisation, under the one the browser remembers.
    if (!getOrg()) setOrg(home.academy.id)
    invalidateScreen()
    wearHat(home.academy.id, next)
  }
  function goTo(id: string) {
    setOrg(id)
    invalidateScreen()
    window.location.replace('/')
  }

  return (
    <div ref={ref} className="relative flex-none">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={name ? `${name}: your account` : 'Your account'}
        className="display grid h-11 w-11 place-items-center rounded-full text-[0.9375rem]"
        style={{ background: 'var(--highlight)', color: 'var(--highlight-ink)' }}
        data-desk-person
      >
        {initials}
      </button>
      {open && (
        <div role="menu" className="card absolute right-0 top-full z-40 mt-2 w-64 overflow-hidden" style={{ boxShadow: 'var(--shadow)' }} data-desk-person-menu>
          <div className="border-b px-4 py-3" style={{ borderColor: 'var(--line-2)' }}>
            <span className="block truncate font-semibold">{name || 'You'}</span>
            <span className="block truncate text-xs text-ink-3">{home ? `${hatWord(home.persona)} · ${home.academy?.name ?? ''}` : ''}</span>
          </div>
          {hats.length > 1 && (
            <div className="border-b px-4 py-3" style={{ borderColor: 'var(--line-2)' }}>
              <span className="eyebrow mb-2 block">You are</span>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Which hat">
                {hats.map((h) => (
                  <button
                    key={h}
                    type="button"
                    aria-pressed={h === home?.persona}
                    onClick={() => wear(h)}
                    className="min-w-fit rounded-full border px-3 py-1.5 text-sm font-semibold"
                    style={h === home?.persona ? { background: 'var(--brand)', color: 'var(--brand-ink)', borderColor: 'var(--brand)' } : { borderColor: 'var(--line)', color: 'var(--ink-2)' }}
                    data-hat={h}
                  >
                    {hatWord(h)}
                  </button>
                ))}
              </div>
            </div>
          )}
          {elsewhere.map((o) => (
            <button key={o.id} type="button" role="menuitem" onClick={() => goTo(o.id)} className={MENU_ROW} data-switch={o.id}>
              <span className="min-w-0 flex-1">
                <span className="block truncate">{o.name}</span>
                <span className="block truncate text-xs font-normal text-ink-3">{hatWord(o.persona)}</span>
              </span>
            </button>
          ))}
          <Link href="/settings/me" role="menuitem" className={MENU_ROW}>Me</Link>
          <Link href="/settings/help" role="menuitem" className={MENU_ROW}>Help</Link>
          <div className="border-t px-4 py-3" style={{ borderColor: 'var(--line-2)' }}>
            <SignOut variant="button" />
          </div>
        </div>
      )}
    </div>
  )
}
