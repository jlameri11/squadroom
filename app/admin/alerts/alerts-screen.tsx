'use client'

import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { ScreenSkeleton } from '@/components/screen-skeleton'
import { Icon, type IconName } from '@/components/icons'
import { ask } from '@/lib/ask'
import { useCurrentOrg } from '@/lib/use-current-org'
import { useFeatures } from '@/lib/features'
import { gameDayShort, kickOff } from '@/lib/time'

type Kind = 'weather' | 'ground' | 'reminder'
type Targets = {
  club: string
  teams: { id: string; name: string }[]
  events: { id: string; title: string; type: string; starts_at: string; team: string | null }[]
  grounds: { venue_id: string; name: string; on: string; squads: number }[]
  sent: { id: string; kind: Kind; title: string; body: string; sent_at: string; people: number; teams: string[] | null }[]
}
type Scope = { event_id: string } | { venue_id: string; on: string } | { team_id: string }

const KINDS: { key: Kind; label: string; icon: IconName; hint: string }[] = [
  { key: 'weather', label: 'Weather call', icon: 'warn', hint: 'Training is off tonight: the ground is closed after the rain.' },
  { key: 'ground', label: 'Ground change', icon: 'pin', hint: 'Saturday’s game has moved to Field 2. Same time.' },
  { key: 'reminder', label: 'Reminder', icon: 'megaphone', hint: 'Photo day on Saturday: full kit, please, and be there 15 minutes early.' },
]
const line = { borderColor: 'var(--line)' }

export function AlertsScreen() {
  const org = useCurrentOrg()
  const { on, loaded } = useFeatures(org?.id)
  const asked = useSearchParams().get('team')
  const [t, setT] = useState<Targets | null | undefined>(undefined)
  const [kind, setKind] = useState<Kind>('weather')
  const [target, setTarget] = useState('')
  const [body, setBody] = useState('')
  const [preview, setPreview] = useState<{ teams: string[] | null; people: number } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const enabled = Boolean(org) && loaded && on('branded_alerts')

  const load = useCallback(async () => {
    if (!org) return
    const { data } = await ask<Targets>('club_alert_targets', { p_academy: org.id })
    setT(data)
  }, [org])
  useEffect(() => {
    if (enabled) queueMicrotask(() => void load())
  }, [enabled, load])
  // Arriving from a squad's page, that squad is already chosen.
  useEffect(() => {
    if (asked && t?.teams.some((x) => x.id === asked)) queueMicrotask(() => setTarget((cur) => cur || `team:${asked}`))
  }, [asked, t])

  const scope: Scope | null = !target ? null
    : target.startsWith('event:') ? { event_id: target.slice(6) }
    : target.startsWith('team:') ? { team_id: target.slice(5) }
    : { venue_id: target.slice(7).split('@')[0], on: target.split('@')[1] }
  const scopeKey = scope ? JSON.stringify(scope) : ''
  // Who it would reach, asked of the database before anything is sent.
  useEffect(() => {
    if (!org || !scopeKey) return queueMicrotask(() => setPreview(null))
    let live = true
    void ask<{ teams: string[] | null; people: number }>('preview_club_alert', { p_academy: org.id, p_scope: JSON.parse(scopeKey) }).then(({ data, error }) => {
      if (!live) return
      setPreview(data)
      setError(error)
    })
    return () => {
      live = false
    }
  }, [org, scopeKey])

  if (!org || !loaded) return <ScreenSkeleton />
  if (!on('branded_alerts')) return null
  if (t === undefined) return <ScreenSkeleton />
  if (t === null) return <p className="card m-5 p-5 text-center text-sm text-ink-2" data-alerts-refused>Club alerts are sent by the club’s staff and by a squad’s coach.</p>

  async function send() {
    if (!org || !scope) return
    setBusy(true)
    setError(null)
    setDone(null)
    const { data, error } = await ask<{ people: number; teams: number }>('send_club_alert', { p_academy: org.id, p_kind: kind, p_scope: scope, p_body: body })
    setBusy(false)
    if (error || !data) return setError(error ?? 'That didn’t send. Try again.')
    setDone(`Sent to ${data.people} ${data.people === 1 ? 'person' : 'people'} in ${data.teams} ${data.teams === 1 ? 'squad' : 'squads'}.`)
    setBody('')
    await load()
  }

  const hint = KINDS.find((k) => k.key === kind)!.hint
  return (
    <div className="px-4 pb-10 pt-3" data-alerts>
      <p className="text-sm text-ink-2">An alert arrives as a notification from <b>{t.club}</b>, to the parents, players and coaches of the squads it affects and nobody else.</p>

      <div className="sect mt-5"><span className="eyebrow">What it is</span></div>
      <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Kind of alert">
        {KINDS.map((k) => (
          <button key={k.key} type="button" role="radio" aria-checked={kind === k.key} onClick={() => setKind(k.key)} data-alert-kind={k.key}
                  className="flex flex-col items-center gap-1 rounded-lg border px-2 py-3 text-xs font-semibold"
                  style={kind === k.key ? { background: 'var(--ink)', borderColor: 'var(--ink)', color: 'var(--paper)' } : line}>
            <Icon name={k.icon} />
            {k.label}
          </button>
        ))}
      </div>

      <div className="sect mt-5"><span className="eyebrow">Who it affects</span></div>
      <select value={target} onChange={(e) => setTarget(e.target.value)} aria-label="Who it affects" className="w-full rounded-lg border bg-transparent px-3 py-2.5 text-base" style={line} data-alert-target>
        <option value="">Choose a game, a ground or a squad</option>
        {t.events.length > 0 && (
          <optgroup label="A game or session in the next week">
            {t.events.map((e) => <option key={e.id} value={`event:${e.id}`}>{gameDayShort(e.starts_at)} {kickOff(e.starts_at)} · {e.team ? `${e.team}: ` : ''}{e.title}</option>)}
          </optgroup>
        )}
        {t.grounds.length > 0 && (
          <optgroup label="Everything at a ground on a day">
            {t.grounds.map((g) => <option key={`${g.venue_id}@${g.on}`} value={`ground:${g.venue_id}@${g.on}`}>{g.name} · {gameDayShort(`${g.on}T12:00:00`)} · {g.squads} {g.squads === 1 ? 'squad' : 'squads'}</option>)}
          </optgroup>
        )}
        <optgroup label="A squad">
          {t.teams.map((x) => <option key={x.id} value={`team:${x.id}`}>{x.name}</option>)}
        </optgroup>
      </select>
      {preview && (
        <p className="mt-2 text-sm" data-alert-preview>
          Goes to <b>{preview.people}</b> {preview.people === 1 ? 'person' : 'people'}{preview.teams?.length ? `: ${preview.teams.join(', ')}` : ''}.
        </p>
      )}

      <div className="sect mt-5"><span className="eyebrow">What to say</span><span className="text-xs text-ink-3">{body.length}/400</span></div>
      <textarea value={body} onChange={(e) => setBody(e.target.value.slice(0, 400))} rows={4} placeholder={hint} aria-label="What to say"
                className="w-full rounded-lg border bg-transparent px-3 py-2.5 text-base" style={line} data-alert-body />
      <p className="mt-1 text-xs text-ink-3" data-alert-rule>It shows on a lock screen, so it names no child. The database checks before it sends.</p>

      {error && <p className="mt-3 text-sm" role="alert" style={{ color: 'var(--no)' }} data-alert-error>{error}</p>}
      {done && <p className="mt-3 text-sm" role="status" style={{ color: 'var(--yes)' }} data-alert-done>{done}</p>}
      <button type="button" className="btn mt-4 w-full" disabled={busy || !scope || !preview || body.trim().length === 0} onClick={() => void send()} data-alert-send>
        {busy ? 'Sending…' : preview ? `Send to ${preview.people} ${preview.people === 1 ? 'person' : 'people'}` : 'Send the alert'}
      </button>

      {t.sent.length > 0 && (
        <>
          <div className="sect mt-7"><span className="eyebrow">Sent</span></div>
          <ul className="stack" data-alerts-sent>
            {t.sent.map((s) => (
              <li key={s.id} className="card p-3.5" data-alert-sent={s.id}>
                <p className="text-sm font-semibold">{s.title}</p>
                <p className="text-sm text-ink-2">{s.body}</p>
                <p className="mt-1 text-xs text-ink-3">{gameDayShort(s.sent_at)} {kickOff(s.sent_at)} · {s.people} {s.people === 1 ? 'person' : 'people'}{s.teams?.length ? ` · ${s.teams.join(', ')}` : ''}</p>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
