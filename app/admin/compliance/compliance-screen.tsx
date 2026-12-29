'use client'

import Link from 'next/link'
import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useCurrentOrg } from '@/lib/use-current-org'
import { useFeatures } from '@/lib/features'
import { ScreenSkeleton } from '@/components/screen-skeleton'
import { Sheet } from '@/components/sheet'
import { count } from '@/lib/plural'
import { STATE_ORDER, STATE_SHORT, STATE_WORDS, stateTone, type CheckState } from '@/lib/compliance'

type Licence = { title: string; expires_on: string; days_left: number; state: CheckState }
type Person = {
  profile_id: string
  name: string
  roles: string[]
  teams: string[]
  team_ids: string[]
  is_coach: boolean
  me: boolean
  wwcc: { state: CheckState; exemption: boolean; expires_on: string | null; days_left: number | null; verified_at: string | null; reminded_at: string | null }
  licence: { state: CheckState; list: Licence[]; reminded_at: string | null } | null
}
type Dashboard = {
  licences_on: boolean
  people_count: number
  wwcc: Record<CheckState, number>
  licences: Record<CheckState, number> | null
  people: Person[]
  teams: { id: string; name: string; age_group: string | null; people: number; problems: number }[]
}

const tone = (s: CheckState) => {
  const t = stateTone(s)
  return t === 'yes' ? { background: 'var(--yes-bg)', color: 'var(--yes)' } : t === 'no' ? { background: 'var(--no-bg)', color: 'var(--no)' } : { background: 'var(--maybe-bg)', color: 'var(--maybe)' }
}
const dayOf = (s: string) => {
  const [y, m, d] = s.slice(0, 10).split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' })
}
const when = (iso: string) => new Date(iso).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })
const inDays = (n: number | null) => (n == null ? '' : n < 0 ? `${Math.abs(n)} ${Math.abs(n) === 1 ? 'day' : 'days'} ago` : n === 0 ? 'today' : `in ${n} ${n === 1 ? 'day' : 'days'}`)

/**
 * The committee's one view of who is cleared to be around children and who
 * is not: every person who needs a check, by team and role, worst first;
 * one tap reminds a person, one more reminds everyone missing; and the
 * list goes to the association as a spreadsheet.
 */
export function ComplianceScreen() {
  const org = useCurrentOrg()
  const { on, loaded } = useFeatures(org?.id)
  const [data, setData] = useState<Dashboard | null | undefined>(undefined)
  const [what, setWhat] = useState<'wwcc' | 'licence'>('wwcc')
  const [state, setState] = useState<CheckState | 'all'>('all')
  const [team, setTeam] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [said, setSaid] = useState<Record<string, string>>({})
  const [confirmAll, setConfirmAll] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const enabled = Boolean(org) && loaded && on('compliance')

  const load = useCallback(async () => {
    if (!org) return
    const { data: d } = await createClient().rpc('compliance_dashboard' as never, { p_academy: org.id } as never)
    setData((d as unknown as Dashboard | null) ?? null)
  }, [org])
  useEffect(() => {
    if (!enabled) return
    queueMicrotask(() => {
      void load()
    })
  }, [enabled, load])

  if (!org || !loaded) return <ScreenSkeleton />
  if (!on('compliance')) return null
  if (data === undefined) return <ScreenSkeleton />
  if (data === null) {
    return <p className="card m-5 p-5 text-center text-sm text-ink-2" data-compliance-refused>The compliance dashboard is for the club&apos;s owners and admins, the President, the Secretary and the Welfare officer.</p>
  }

  const licence = what === 'licence' && data.licences_on
  const counts = (licence ? data.licences : data.wwcc) ?? data.wwcc
  const pool = data.people.filter((p) => (licence ? p.licence != null : true)).filter((p) => !team || p.team_ids.includes(team))
  const stateOf = (p: Person): CheckState => (licence ? p.licence!.state : p.wwcc.state)
  const shown = pool.filter((p) => state === 'all' || stateOf(p) === state)
  const missing = data.people.filter((p) => (licence ? p.licence?.state === 'missing' : p.wwcc.state === 'missing')).length
  const kind = licence ? 'licence' : 'wwcc'

  async function remind(p: Person) {
    setBusy(p.profile_id)
    const { data: r, error } = await createClient().rpc('compliance_remind' as never, { p_academy: org!.id, p_profile: p.profile_id, p_what: kind } as never)
    setBusy(null)
    const result = (r as unknown as { result?: string } | null)?.result
    setSaid((s) => ({ ...s, [`${kind}:${p.profile_id}`]: error ? error.message : result === 'sent' ? 'Reminded just now' : result === 'today' ? 'Already reminded today' : 'Nothing to remind them of' }))
    if (!error && result === 'sent') await load()
  }
  async function remindAll() {
    setBusy('all')
    const { data: r, error } = await createClient().rpc('compliance_remind_all' as never, { p_academy: org!.id, p_what: kind, p_states: ['missing'] } as never)
    setBusy(null)
    setConfirmAll(false)
    const out = r as unknown as { sent: number; already_today: number } | null
    setNote(error ? error.message : `${count(out?.sent ?? 0, 'reminder')} sent${out?.already_today ? ` · ${out.already_today} already reminded today` : ''}.`)
    await load()
  }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 p-4 pb-10" data-compliance>
      {data.licences_on && (
        <div className="flex gap-1.5" role="tablist" aria-label="What to look at">
          {([['wwcc', 'Working With Children'], ['licence', 'Coaching certificates']] as const).map(([k, label]) => (
            <button key={k} role="tab" aria-selected={what === k} onClick={() => { setWhat(k); setState('all'); setNote(null) }} className="min-w-fit flex-1 rounded-md border px-3 py-2 text-sm font-semibold" style={what === k ? { background: 'var(--brand)', color: 'var(--brand-ink)', borderColor: 'var(--brand)' } : { borderColor: 'var(--line)' }} data-compliance-what={k}>
              {label}
            </button>
          ))}
        </div>
      )}

      {/* The counts, worst first; each is a filter. */}
      <section data-compliance-counts>
        <span className="eyebrow">{licence ? `${count(pool.length, 'coach', 'coaches')}` : `${count(data.people_count, 'person', 'people')} who need a check`}</span>
        <div className="mt-1.5 grid grid-cols-3 gap-1.5">
          {STATE_ORDER.filter((s) => (licence ? s !== 'unverified' && s !== 'barred' : s !== 'barred' || counts.barred > 0)).map((s) => (
            <button
              key={s}
              onClick={() => setState(state === s ? 'all' : s)}
              aria-pressed={state === s}
              className="rounded-md border p-2 text-left"
              style={{ borderColor: state === s ? 'var(--brand)' : 'var(--line)', background: state === s ? 'var(--surface-2)' : 'transparent' }}
              data-compliance-count={s}
              data-n={counts[s] ?? 0}
            >
              <span className="display block text-2xl tabular-nums" style={{ color: (counts[s] ?? 0) > 0 && stateTone(s) === 'no' ? 'var(--no)' : 'var(--ink)' }}>{counts[s] ?? 0}</span>
              <span className="block text-xs text-ink-2">{STATE_SHORT[s]}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="flex flex-wrap gap-2">
        {missing > 0 && (
          <button onClick={() => { setConfirmAll(true); setNote(null) }} className="min-w-fit flex-1 rounded-md px-4 py-3 text-sm font-semibold text-brand-ink" style={{ background: 'var(--brand)' }} data-compliance-remind-all>
            Remind all {missing} missing
          </button>
        )}
        <a href={`/api/export/compliance?academyId=${org.id}`} className="min-w-fit flex-1 rounded-md border px-4 py-3 text-center text-sm font-semibold" style={{ borderColor: 'var(--line)' }} data-compliance-export>
          Download for the association
        </a>
      </section>
      {note && <p className="rounded-lg p-2.5 text-sm" style={{ background: 'var(--yes-bg)', color: 'var(--yes)' }} role="status" data-compliance-note>{note}</p>}

      <section>
        <label className="block text-sm">
          <span className="sr-only">Team</span>
          <select value={team} onChange={(e) => setTeam(e.target.value)} className="w-full rounded-lg border px-3 py-2.5 text-sm" style={{ borderColor: 'var(--line)' }} data-compliance-team>
            <option value="">Every team and the committee</option>
            {data.teams.filter((t) => t.people > 0).map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
                {t.problems > 0 ? ` — ${t.problems} to fix` : ''}
              </option>
            ))}
          </select>
        </label>
        {state !== 'all' && (
          <p className="mt-2 text-sm text-ink-2">
            {STATE_WORDS[state]}: {count(shown.length, 'person', 'people')}.{' '}
            <button onClick={() => setState('all')} className="tap underline underline-offset-2">Show everyone</button>
          </p>
        )}
        <ul className="mt-2 grid grid-cols-[minmax(0,1fr)] gap-2" data-compliance-people>
          {shown.map((p) => {
            const s = stateOf(p)
            const reminded = licence ? p.licence!.reminded_at : p.wwcc.reminded_at
            const told = said[`${kind}:${p.profile_id}`]
            return (
              <li key={p.profile_id} className="rounded-lg border p-3" style={{ borderColor: 'var(--line)' }} data-compliance-person={p.profile_id} data-state={s}>
                <div className="flex items-start justify-between gap-3">
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold">{p.name}{p.me ? ' (you)' : ''}</span>
                    <span className="block text-xs text-ink-2">
                      {p.roles.join(', ')}
                      {p.teams.length ? ` · ${p.teams.join(', ')}` : ''}
                    </span>
                  </span>
                  <span className="flex-none rounded-full px-2.5 py-1 text-xs font-semibold" style={tone(s)} data-compliance-state>
                    {STATE_SHORT[s] === '30 days' || STATE_SHORT[s] === '60 days' ? 'Expiring' : STATE_SHORT[s]}
                  </span>
                </div>
                <p className="mt-1.5 text-xs text-ink-2">
                  {licence
                    ? p.licence!.list.length === 0
                      ? 'No coaching certificate on file.'
                      : p.licence!.list.map((l) => `${l.title}: ${l.days_left < 0 ? 'expired' : 'expires'} ${dayOf(l.expires_on)} (${inDays(l.days_left)})`).join(' · ')
                    : s === 'missing'
                      ? 'No check on file.'
                      : s === 'barred'
                        ? 'The register says barred. This person must not work with children: speak to them and to your association.'
                        : `${p.wwcc.exemption ? 'Exemption' : 'Check'} ${p.wwcc.days_left != null && p.wwcc.days_left < 0 ? 'expired' : 'expires'} ${p.wwcc.expires_on ? dayOf(p.wwcc.expires_on) : ''} (${inDays(p.wwcc.days_left)})${s === 'unverified' ? ' — not verified against the register yet' : ''}.`}
                </p>
                {s !== 'current' && s !== 'barred' && (
                  <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">
                    {!p.me && (
                      <button onClick={() => void remind(p)} disabled={busy !== null} className="rounded-md border px-3 py-1.5 font-semibold disabled:opacity-50" style={{ borderColor: 'var(--line)' }} data-compliance-remind>
                        {busy === p.profile_id ? 'Sending…' : 'Remind'}
                      </button>
                    )}
                    <span className="text-xs text-ink-3" data-compliance-reminded>
                      {told ?? (reminded ? `Last reminded ${when(reminded)}` : 'Not reminded yet')}
                    </span>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
        {shown.length === 0 && <p className="mt-3 text-center text-sm text-ink-3">Nobody here.</p>}
      </section>

      <p className="text-xs text-ink-3">
        A reminder goes to the person in the app, once a day at most. To record or verify a check, use{' '}
        <Link href="/admin/clearances" className="underline underline-offset-2">Working With Children Checks</Link>, which is always there.
      </p>

      {confirmAll && (
        <Sheet onClose={() => setConfirmAll(false)}>
          <div className="p-4" data-compliance-confirm>
            <h2 className="display text-xl">Remind {count(missing, 'person', 'people')}?</h2>
            <p className="mt-1 text-sm text-ink-2">
              Everyone with no {licence ? 'coaching certificate' : 'Working With Children Check'} on file gets a message in the app asking for it. Anyone already reminded today is left alone.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <button onClick={() => void remindAll()} disabled={busy !== null} className="min-w-fit flex-1 rounded-md px-4 py-3 font-semibold text-brand-ink disabled:opacity-50" style={{ background: 'var(--brand)' }} data-compliance-confirm-all>
                {busy === 'all' ? 'Sending…' : 'Send the reminders'}
              </button>
              <button data-compliance-confirm-no onClick={() => setConfirmAll(false)} className="min-w-fit rounded-md border px-4 py-3 text-sm font-semibold" style={{ borderColor: 'var(--line)' }}>
                Not now
              </button>
            </div>
          </div>
        </Sheet>
      )}
    </div>
  )
}
