'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { prefetchScreen } from '@/lib/hooks/use-screen'
import { useInViewOnce } from '@/lib/hooks/use-in-view'
import { DEFAULT_TZ } from '@/lib/time'
import { useSimple } from '@/lib/simple'
import { useFeatures } from '@/lib/features'
import { Icon, AppMark, appLine } from '@/components/icons'

type Row = {
  channel_id: string
  name: string | null
  type: string
  status: string
  muted: boolean
  unread_count: number
  last_message_at: string | null
  last_message_body: string | null
  last_sender_name: string | null
}

type Found = {
  messages: {
    id: string
    channel_id: string
    body: string
    created_at: string
    channel_name: string | null
    sender_name: string | null
  }[]
  people: { profile_id: string; full_name: string; role: string }[]
  // 0130. DRIBL_INTEL ranks "finding teams" and "search is broken" among
  // the top complaints against Dribl, and a search that returned only
  // messages answered neither: typing "Gladesville" found the chat about
  // the game rather than the game.
  fixtures: {
    id: string
    title: string
    starts_at: string
    venue: string | null
    team_name: string | null
    cancelled_at: string | null
  }[]
  squads: { id: string; name: string; age_group: string | null; players: number }[]
}

export function ChannelList({ channels }: { channels: Row[] }) {
  const simple = useSimple()
  const pastSeasons = useFeatures().on('past_seasons')
  const [query, setQuery] = useState('')
  const [found, setFound] = useState<Found | null>(null)
  const [searching, setSearching] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Debounced, because a search box that fires on every keystroke sends nine
  // queries to Sydney to answer a five-letter word.
  useEffect(() => {
    if (timer.current) clearTimeout(timer.current)
    const q = query.trim()
    // Every state change waits for the timer, even the reset: a setState
    // straight inside an effect re-renders in a cascade (react-hooks lint).
    timer.current = setTimeout(() => {
      if (q.length < 2) {
        setFound(null)
        setSearching(false)
        return
      }
      setSearching(true)
      createClient()
        .rpc('search_chat', { p_query: q })
        .then(({ data }) => {
          setFound((data ?? null) as unknown as Found | null)
          setSearching(false)
        })
    }, q.length < 2 ? 0 : 280)
    return () => {
      if (timer.current) clearTimeout(timer.current)
    }
  }, [query])

  // One list, newest first — the way every messenger a parent already
  // uses is read (Joey's usability pass, 29 Nov 2026). It used to be four
  // groups in a fixed order, "Competitions" first: an owner's ten empty
  // Notices and Clubs rooms filled the first screen and a half, and the
  // team chat with this morning's message sat under them.
  //
  //   · Chats: every room with a message — team channels, Announcements,
  //     direct messages, a competition's Notices / Clubs / Referees rooms —
  //     by its latest message, most recent first.
  //   · Nothing posted yet: rooms nobody has written in. A person's own
  //     channels and direct chats first, a competition's empty rooms last.
  //   · Archived: an ended season, read-only, as before.
  //
  // What stays: a competition's rooms keep their own marks (the megaphone,
  // the ground, the card) and now say "Competition" on the row, so the
  // league speaking is never mistaken for a team chat (0213, 0235); muted
  // rooms still count; nothing was ever pinned in this list, and
  // Announcements sorts with the rest (its pinned message is inside it).
  const GROUPS = ['notices', 'clubs', 'referees']
  const live = channels.filter((c) => c.status === 'active')
  const newest = (a: Row, b: Row) => (b.last_message_at ?? '').localeCompare(a.last_message_at ?? '')
  const byName = (a: Row, b: Row) => (a.name ?? '').localeCompare(b.name ?? '')
  const chats = live.filter((c) => c.last_message_at).sort(newest)
  const quiet = [
    ...live.filter((c) => !c.last_message_at && !GROUPS.includes(c.type as string)).sort(byName),
    ...live.filter((c) => !c.last_message_at && GROUPS.includes(c.type as string)).sort(byName),
  ]
  const archived = channels.filter((c) => c.status === 'archived')

  return (
    <div className="p-3.5">
      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search games, squads, people and messages"
        aria-label="Search games, squads, people and messages"
        type="search"
        className="w-full rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3.5 py-2.5 text-sm"
      />

      {query.trim().length >= 2 ? (
        <Results found={found} searching={searching} query={query.trim()} />
      ) : channels.length === 0 ? (
        <p className="card mt-4 p-6 text-center text-sm text-ink-3">
          No channels yet. Create a team and its channel appears automatically.
        </p>
      ) : (
        <>
          {simple ? (
            <>
              {/* The lean app: the chats people are using. The rest are one
                  tap away, folded, so a new team's empty room is still
                  there to post the first message in. */}
              <Group title="Chats" rows={chats.length > 0 ? chats : quiet} />
              {chats.length > 0 && quiet.length > 0 && (
                <details className="mt-4" data-chat-quiet>
                  <summary className="tap cursor-pointer px-1 text-sm font-semibold" style={{ color: 'var(--brand-text)' }}>
                    {quiet.length} more
                  </summary>
                  <Group title="Nothing posted yet" rows={quiet} />
                </details>
              )}
              {pastSeasons && <Group title={`Archived · past seasons`} rows={archived} />}
            </>
          ) : (
            <>
              <Group title="Chats" rows={chats} />
              <Group title="Nothing posted yet" rows={quiet} />
              <Group title={`Archived · past seasons`} rows={archived} />
            </>
          )}
        </>
      )}
    </div>
  )
}

function Group({ title, rows }: { title: string; rows: Row[] }) {
  if (rows.length === 0) return null
  return (
    <section className="mt-5" data-chat-group={title}>
      <h2 className="eyebrow px-1 pb-2">{title}</h2>
      <div className="card overflow-hidden">
        {rows.map((c) => (
          <ChannelRow key={c.channel_id} c={c} />
        ))}
      </div>
    </section>
  )
}

function Results({
  found,
  searching,
  query,
}: {
  found: Found | null
  searching: boolean
  query: string
}) {
  if (searching && !found) {
    return <p className="mt-6 text-center text-sm text-ink-3">Searching…</p>
  }
  const messages = found?.messages ?? []
  const people = found?.people ?? []
  const fixtures = found?.fixtures ?? []
  const squads = found?.squads ?? []

  if (messages.length === 0 && people.length === 0 && fixtures.length === 0 && squads.length === 0) {
    return (
      <p className="card mt-4 p-6 text-center text-sm text-ink-3">
        Nothing matching “{query}”.
      </p>
    )
  }

  return (
    <>
      {/* Games first. "When do we play" is the question this app exists to
          answer, and a message about a game is not an answer to it. */}
      {fixtures.length > 0 && (
        <section className="mt-5">
          <h2 className="eyebrow px-1 pb-2">Games</h2>
          <div className="card overflow-hidden">
            {fixtures.map((f) => (
              <Link
                key={f.id}
                href={`/calendar/${f.id}`}
                className={`row items-start ${f.cancelled_at ? 'opacity-50' : ''}`}
              >
                <span className="display mt-0.5 w-14 flex-none text-[0.9375rem] tabular-nums text-ink-3">
                  {new Date(f.starts_at).toLocaleDateString('en-AU', { timeZone: DEFAULT_TZ,
                    day: 'numeric',
                    month: 'short',
                  })}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{f.title}</span>
                  <span className="block truncate text-xs text-ink-3">
                    {[
                      new Date(f.starts_at).toLocaleTimeString('en-AU', { timeZone: DEFAULT_TZ,
                        hour: 'numeric',
                        minute: '2-digit',
                      }),
                      f.team_name,
                      f.venue,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {squads.length > 0 && (
        <section className="mt-5">
          <h2 className="eyebrow px-1 pb-2">Squads</h2>
          <div className="card overflow-hidden">
            {squads.map((t) => (
              // To the FIXTURES, filtered to that squad — not to the admin
              // team page, which is staff-only and would be a wall for the
              // person most likely to search a squad name. "U10" is asked
              // by a parent who wants to know when the U10s play.
              <Link
                key={t.id}
                href={`/calendar?squad=${encodeURIComponent(t.name)}`}
                className="row"
              >
                <span className="av alt">{initials(t.name)}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{t.name}</span>
                  <span className="block truncate text-xs text-ink-3">
                    {t.players} {t.players === 1 ? 'player' : 'players'}
                    {t.age_group ? ` · ${t.age_group}` : ''}
                  </span>
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {people.length > 0 && (
        <section className="mt-5">
          <h2 className="eyebrow px-1 pb-2">People</h2>
          <div className="card overflow-hidden">
            {people.map((p) => (
              <div key={p.profile_id} className="row">
                <span className="av alt">{initials(p.full_name)}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{p.full_name}</span>
                  <span className="badge">{p.role}</span>
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {messages.length > 0 && (
        <section className="mt-5">
          <h2 className="eyebrow px-1 pb-2">
            {messages.length} {messages.length === 1 ? 'message' : 'messages'}
          </h2>
          <div className="card overflow-hidden">
            {messages.map((m) => (
              <Link key={m.id} href={`/chat/${m.channel_id}`} className="row items-start">
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-sm font-semibold">
                      {m.channel_name ?? 'Direct message'}
                    </span>
                    <span className="flex-none text-xs text-ink-3">{shortTime(m.created_at)}</span>
                  </span>
                  <span className="mt-0.5 block text-sm text-ink-2">
                    {m.sender_name ? <b className="font-medium">{m.sender_name.split(' ')[0]}: </b> : null}
                    <Highlight text={m.body} term={query} />
                  </span>
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}
    </>
  )
}

/**
 * Shows the match in context rather than the start of the message.
 *
 * A search result that always begins at the first word is useless for the
 * thing people actually search a team chat for: a detail buried in the
 * middle of a long message about something else.
 */
function Highlight({ text, term }: { text: string; term: string }) {
  const at = text.toLowerCase().indexOf(term.toLowerCase())
  if (at < 0) return <>{text.slice(0, 90)}</>

  const from = Math.max(0, at - 28)
  const before = (from > 0 ? '…' : '') + text.slice(from, at)
  const hit = text.slice(at, at + term.length)
  const after = text.slice(at + term.length, at + term.length + 50)

  return (
    <>
      {before}
      <mark style={{ background: 'var(--brand-soft)', color: 'var(--ink)', fontWeight: 600, borderRadius: 3, padding: '0 2px' }}>
        {hit}
      </mark>
      {after}
      {text.length > at + term.length + 50 ? '…' : ''}
    </>
  )
}

function ChannelRow({ c }: { c: Row }) {
  // A row in view warms its chat (0273's one call) while the list is still
  // being read, so the tap paints at once (the "Feels instant" pass).
  const ref = useInViewOnce<HTMLAnchorElement>(() => prefetchScreen('channel_screen', { p_channel: c.channel_id }))
  const last = c.last_message_body ? appLine(c.last_message_body) : null
  return (
    <Link ref={ref} href={`/chat/${c.channel_id}`} className="chan active:bg-[var(--surface-3)]">
      <span
        className={`av ${c.status === 'archived' || c.unread_count === 0 ? 'alt' : ''}`}
        data-notices={(c.type as string) === 'notices' ? '' : undefined}
        data-group={['clubs', 'referees'].includes(c.type as string) ? (c.type as string) : undefined}
      >
        {(c.type as string) === 'notices' ? <span aria-hidden><Icon name="megaphone" /></span>
          : (c.type as string) === 'clubs' ? <span aria-hidden><Icon name="ground" /></span>
          : (c.type as string) === 'referees' ? <span aria-hidden><Icon name="whistle" /></span>
          : (c.type as string) === 'committee' ? <span aria-hidden><Icon name="committee" /></span>
          : (c.type as string) === 'managers' ? <span aria-hidden><Icon name="clipboard" /></span>
          : (c.type as string) === 'stream' ? <span aria-hidden><Icon name="megaphone" /></span>
          : initials(c.name ?? '··')}
      </span>

      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className="truncate text-sm font-semibold">{c.name ?? 'Direct message'}</span>
          {['notices', 'clubs', 'referees'].includes(c.type as string) && c.status === 'active' && <span className="badge flex-none">Competition</span>}
          {c.muted && <span className="badge">muted</span>}
        </span>
        <span className="block truncate text-xs text-ink-2">
          {last
            ? <>{c.last_sender_name ? c.last_sender_name.split(' ')[0] + ': ' : ''}{last.mark && <AppMark mark={last.mark} />}{last.text}</>
            : c.status === 'archived'
              ? 'Read-only · season ended'
              : 'No messages yet'}
        </span>
      </span>

      <span className="flex flex-none flex-col items-end gap-1.5">
        {c.last_message_at && (
          <span className="text-xs text-ink-3">{shortTime(c.last_message_at)}</span>
        )}
        {c.unread_count > 0 && (
          // Muted still counts. Muting says "don't buzz me", not "hide this
          // from me" — a parent who muted the U10s still wants to know there
          // are fourteen messages waiting.
          <span
            className="grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-xs font-bold"
            style={{
              background: c.muted ? 'var(--ink-3)' : 'var(--accent)',
              // --accent-ink, not white. In dark the accent is a light
              // orange so it reads on a dark ground, which left white on it
              // at 2.59:1 — the count was the least readable text here. The
              // muted badge keeps white, which --ink-3 carries at 5:1.
              color: c.muted ? 'var(--surface)' : 'var(--accent-ink)',
            }}
          >
            {c.unread_count > 99 ? '99+' : c.unread_count}
          </span>
        )}
      </span>
    </Link>
  )
}

function initials(name: string) {
  return (
    name
      .replace(/[^A-Za-z0-9 ]/g, '')
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0])
      .join('')
      .toUpperCase() || '··'
  )
}

function shortTime(iso: string) {
  const d = new Date(iso)
  const days = (Date.now() - d.getTime()) / 864e5
  if (days < 1) return d.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' })
  if (days < 7) return d.toLocaleDateString('en-AU', { weekday: 'short' })
  return d.toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })
}
