'use client'

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { SignOut } from '@/components/sign-out'
import { Icon } from '@/components/icons'
import { PRO_FEATURES } from '@/lib/features'
import { currentItem, deskMenu, type MenuFacts, type MenuItem } from '@/lib/desk/menu'
import { matchCommands, type DeskAction } from '@/lib/desk/commands'
import { resultsToEnter, useCommandContext, useDeskData, type DeskData } from '@/lib/desk/use-desk-data'
import { PLAYER_PREVIEW, type DeskKind } from '@/lib/desk/use-desk'
import { playerSample } from '@/lib/desk/player'
import { invalidateScreen } from '@/lib/hooks/use-screen'
import { wearHat } from '@/lib/lean'
import { getOrg, setOrg } from '@/lib/org'
import { hatWordFor } from '@/lib/role-word'
import { teamAdderFrom } from '@/app/admin/teams/new-team'
import { DeskActionSheet, type DeskTask } from './desk-actions'

/**
 * The desktop frame (the Club desk of 20 Dec 2026, redrawn by the look brief
 * of 22 Dec): a WHITE side menu — condensed capitals, a bar of the club's
 * colour on the current item, counts in black — and, for the people who run
 * a club or a league, the bar across the top: "Do anything", + New, the
 * person. It is mounted by the root layout only on a screen 1024px and wider
 * (components/desk/desk-mount), and it stays put while the screens change
 * beside it: every menu item is one of the app's own screens, drawn in the
 * column to its right.
 *
 * Three kinds of people, three menus (lib/desk/menu.ts): club staff (a coach
 * gets it trimmed; a league its own version), a family, and a player's own
 * login — whose frame is dark whatever the theme, as designed.
 */


export default function DeskChrome({ kind }: { kind: DeskKind }) {
  const data = useDeskData(kind)
  const [task, setTask] = useState<DeskTask | null>(null)
  const runs = kind === 'club' || kind === 'league'

  // The frame's CSS (globals.css) hangs off this attribute, and only inside a
  // min-width query: it is set while the desk is mounted and never otherwise.
  useLayoutEffect(() => {
    document.documentElement.dataset.desk = kind
    return () => {
      delete document.documentElement.dataset.desk
    }
  }, [kind])

  // The player's frame is dark, whatever the phone or the person chose: the dark tokens are the
  // theme's own, so it is the theme that is set while this frame is up, and put back after.
  useEffect(() => {
    if (kind !== 'player') return
    const root = document.documentElement
    const was = root.dataset.theme
    const hold = () => {
      if (root.dataset.theme !== 'dark') root.dataset.theme = 'dark'
    }
    hold()
    const watch = new MutationObserver(hold)
    watch.observe(root, { attributes: true, attributeFilter: ['data-theme'] })
    return () => {
      watch.disconnect()
      if (was) root.dataset.theme = was
      else delete root.dataset.theme
    }
  }, [kind])

  // To do (on the desk's Home) asks for the same sheets through an event, so there is one of each.
  useEffect(() => {
    const on = (e: Event) => setTask((e as CustomEvent<DeskTask>).detail)
    window.addEventListener('squadroom:desk-task', on)
    return () => window.removeEventListener('squadroom:desk-task', on)
  }, [])

  return (
    <>
      <SideMenu kind={kind} data={data} />
      {runs && <TopBar kind={kind} data={data} onTask={setTask} />}
      {task && <DeskActionSheet task={task} data={data} onClose={() => setTask(null)} />}
    </>
  )
}

/** Ask the frame to open one of its confirm sheets (from the desk's Home). */
export function askDesk(task: DeskTask) {
  window.dispatchEvent(new CustomEvent('squadroom:desk-task', { detail: task }))
}

// --------------------------------------------------------------- side menu
const MENU_NAME: Record<DeskKind, string> = { club: 'Club menu', coach: 'Coach menu', league: 'League menu', family: 'Family menu', player: 'Player menu' }

function SideMenu({ kind, data }: { kind: DeskKind; data: DeskData }) {
  const pathname = usePathname()
  const home = data.home
  // A hat's word here: the `owner` hat is an owner's or an admin's, and this membership's role says which.
  const hatWord = (persona: string) => hatWordFor(persona, home?.role)
  const academy = home?.academy
  const unread = (data.chat?.channels ?? []).reduce((n, c) => n + (c.muted ? 0 : c.unread_count), 0)

  const facts: MenuFacts = { unread }
  if (kind === 'league') {
    const weekend = data.games.state === 'ready' ? weekendGames(data.games.data.games, data.league?.today, data.league?.timezone) : []
    facts.competition = data.games.state === 'ready' ? data.games.data.current ?? data.games.data.competitions[0]?.id ?? null : home?.organiser?.current ?? null
    facts.results = resultsToEnter(data)
    facts.referees = data.on('referees')
    facts.discipline = data.on('discipline')
    facts.noReferee = weekend.filter((g) => !g.has_referee).length
  } else if (kind === 'club') {
    const areas = home?.owner?.access?.areas ?? []
    facts.waiting = home?.owner?.waiting?.count ?? 0
    facts.money = areas.includes('staff') || areas.includes('money')
    facts.registrations = Boolean(home?.owner?.may_register)
  } else if (kind === 'coach') {
    facts.coachPro = PRO_FEATURES.some((f) => data.on(f.key))
    const coming = (home?.coach?.squads ?? []).map((q) => q.event).filter((e): e is NonNullable<typeof e> => Boolean(e)).sort((a, b) => a.starts_at.localeCompare(b.starts_at))
    facts.nextEvent = coming[0]?.id ?? null
    facts.nextGame = coming.find((e) => e.type !== 'training')?.id ?? null
    facts.matchBoard = data.on('match_board')
    facts.team = coming[0] ? (home?.coach?.squads ?? []).find((q) => q.event?.id === coming[0].id)?.team_id ?? null : home?.coach?.squads?.[0]?.team_id ?? null
    facts.playbook = data.on('playbook')
    facts.dashboard = data.on('coach_dashboard')
    facts.review = data.on('match_video')
    facts.toReview = data.review?.count ?? 0
  } else if (kind === 'family') {
    facts.fees = home?.parent?.todo?.find((t) => t.kind === 'fees')?.count ?? 0
  } else {
    facts.teamChat = (data.chat?.channels ?? []).find((c) => c.type === 'team' && c.status === 'active')?.channel_id ?? null
    facts.highlights = Boolean(data.highlights?.on)
  }
  // The staff's preview of the player dashboard: the sample player, and every item of the design (each
  // goes to its part of the preview, so none is a dead link).
  const sample = kind === 'player' && pathname.startsWith(PLAYER_PREVIEW) ? playerSample() : null
  if (sample) facts.has = sample.links
  const sections = deskMenu(kind, facts)
  const current = sample ? 'home' : currentItem(sections, pathname)

  // Who the menu is: the club (its crest) for the people who run it, the person for a family, the player's own name.
  const personal = kind === 'family' || kind === 'player' || kind === 'coach'
  const self = kind === 'player' && !sample ? data.player?.player ?? null : null
  const name = sample ? sample.player.full_name : self ? self.name : personal ? home?.me?.name ?? '' : academy?.name ?? ''
  const initials = sample?.player.number != null ? String(sample.player.number) : self?.number != null ? String(self.number) : name.split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join('').toUpperCase()
  const under = sample
    ? [sample.player.team_name, sample.player.position].filter(Boolean).join(' · ')
    : self ? [self.team, academy?.name].filter(Boolean).join(' · ')
    : !home ? ' ' : kind === 'coach' ? [home.coach?.squads?.[0]?.team_name ?? hatWord(home.persona), academy?.name].filter(Boolean).join(' · ')
      : personal ? [hatWord(home.persona), academy?.name].filter(Boolean).join(' · ') : hatWord(home.persona)

  // "You're also …": another hat here, one tap away (the lean app's one-tap switch).
  const hats = sample ? [] : (home?.hats ?? []).filter((h) => h !== home?.persona)
  function wear(next: string) {
    if (!home?.academy) return
    if (!getOrg()) setOrg(home.academy.id)
    invalidateScreen()
    wearHat(home.academy.id, next)
  }
  function goTo(id: string) {
    setOrg(id)
    invalidateScreen()
    window.location.replace('/')
  }
  const elsewhere = sample ? [] : home?.switch ?? []

  return (
    <nav aria-label={MENU_NAME[kind]} data-desk-rail={kind} data-desk-menu={kind} className="desk-menu">
      <div className="desk-menu-head">
        <span className={`display desk-menu-crest${kind === 'family' || kind === 'coach' ? ' desk-menu-crest-person' : ''}`} data-desk-crest>
          {!personal && academy?.logo_url ? (
            // eslint-disable-next-line @next/next/no-img-element -- a club's own file from its bucket, any format
            <img src={academy.logo_url} alt="" className="h-full w-full bg-white object-contain p-0.5" data-club-logo />
          ) : (
            initials || ' '
          )}
        </span>
        <span className="min-w-0">
          {/* A long name takes a second line, the two balanced, and is cut only past that; a short one is the one line it was. */}
          <span className="display line-clamp-2 break-words text-xl leading-none [text-wrap:balance]" data-desk-club>{name || ' '}</span>
          <span className="mt-1 block truncate text-xs text-ink-3">{under}</span>
        </span>
      </div>

      {sections.filter((s) => !s.foot).map((s, i) => (
        <div key={s.label ?? i} className="flex flex-col gap-0.5">
          {s.label && <div className="eyebrow desk-menu-label">{s.label}</div>}
          {s.items.map((it) => <MenuLink key={it.key} item={it} on={current === it.key} />)}
        </div>
      ))}
      <div className="flex-1" />
      {sections.filter((s) => s.foot).flatMap((s) => s.items).map((it) => <MenuLink key={it.key} item={it} on={current === it.key} />)}

      {(hats.length > 0 || elsewhere.length > 0 || kind === 'family') && (
        <div className="desk-menu-also" data-desk-also>
          {hats.length > 0 && (
            <>
              <div className="eyebrow mb-1">You&rsquo;re also</div>
              {hats.map((h) => (
                <div key={h}>
                  {hatWord(h)} · <button type="button" onClick={() => wear(h)} className="tap font-semibold underline underline-offset-2" data-hat={h}>Switch</button>
                </div>
              ))}
            </>
          )}
          {(elsewhere.length > 0 || kind === 'family') && (
            <>
              <div className={`eyebrow mb-1${hats.length > 0 ? ' mt-3' : ''}`}>Your clubs</div>
              <div><i className="desk-menu-dot" aria-hidden /> {academy?.name ?? ' '}</div>
              {elsewhere.map((o) => (
                <div key={o.id} className="truncate">
                  {o.name} · <button type="button" onClick={() => goTo(o.id)} className="tap font-semibold underline underline-offset-2" data-switch={o.id}>Switch</button>
                </div>
              ))}
              {kind === 'family' && <Link href="/clubs" className="tap font-semibold underline underline-offset-2" data-desk-find-club>Find another</Link>}
            </>
          )}
        </div>
      )}

      {kind === 'player' && (
        <p className="desk-menu-also text-xs leading-normal text-ink-2" data-desk-player-note>
          Your account was approved by your parent and your club. Your parents see what you see.
        </p>
      )}
    </nav>
  )
}

function MenuLink({ item, on }: { item: MenuItem; on: boolean }) {
  return (
    <Link href={item.href} prefetch aria-current={on ? 'page' : undefined} className="desk-menu-link" data-desk-nav={item.key}>
      <Icon name={item.icon} className="desk-menu-icon" />
      <span className="min-w-0 truncate">{item.label}</span>
      {item.count ? <b className="desk-menu-count" data-desk-count={item.count} aria-label={`${item.count} waiting`}>{item.count > 99 ? '99+' : item.count}</b> : null}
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
        <Icon name="plus" className="h-[1.125rem] w-[1.125rem]" />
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
        className="desk-new"
        data-round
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
  // A hat's word here: the `owner` hat is an owner's or an admin's, and this membership's role says which.
  const hatWord = (persona: string) => hatWordFor(persona, home?.role)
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
        className="display desk-person"
        data-round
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
                <span className="block truncate text-xs font-normal text-ink-3">{hatWordFor(o.persona, o.role)}</span>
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
