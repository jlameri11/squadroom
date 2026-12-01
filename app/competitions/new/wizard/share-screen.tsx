'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useSimple } from '@/lib/simple'
import { count } from '@/lib/plural'
import { ShareCards } from './share-cards'
import { datesLabel, sortDivisions, type SavedDivision } from './lib'

type Loaded = { name: string; slug: string | null; when: string; divisions: SavedDivision[]; games: number }

/**
 * Where Publish lands, and the links again whenever they are wanted — the
 * step after Publish, and the only place a link is shown. A tournament that
 * is not published has no address (0330) and this says so. A
 * short "Published", each division's link and each team's text, and the way
 * on to the tournament itself — where referees, fees and rules wait as
 * things to add if and when the organiser wants them.
 */
export function ShareScreen({ competitionId, justPublished }: { competitionId: string; justPublished: boolean }) {
  const [data, setData] = useState<Loaded | null | undefined>(undefined)

  useEffect(() => {
    ;(async () => {
      const supabase = createClient()
      const [{ data: c }, { data: entries }, { data: ranked }, { count: games }] = await Promise.all([
        supabase.from('competitions').select('name, public_slug, starts_on, ends_on, wizard_draft').eq('id', competitionId).maybeSingle(),
        supabase.from('competition_entries').select('id, display_name, division, group_label, seed').eq('competition_id', competitionId).is('withdrawn_at', null).order('seed').order('display_name'),
        supabase.from('competition_divisions').select('division, rank').eq('competition_id', competitionId).order('rank'),
        supabase.from('fixtures').select('id', { count: 'exact', head: true }).eq('competition_id', competitionId),
      ])
      if (!c) return setData(null)
      // The days the wizard was given; for a competition made another way, its first and last day.
      const days = ((c.wizard_draft as { days?: { date: string }[] } | null)?.days ?? []).map((d) => d.date).sort()
      const dates = days.length > 0 ? days : [c.starts_on, c.ends_on].filter((d): d is string => Boolean(d))
      const names = [...new Set([...(ranked ?? []).map((d) => d.division), ...(entries ?? []).map((e) => e.division)])]
      const divisions = names
        .map((name) => ({ name, entries: (entries ?? []).filter((e) => e.division === name).map((e) => ({ id: e.id, name: e.display_name, group: e.group_label })) }))
        .filter((d) => d.entries.length > 0)
      setData({ name: c.name, slug: c.public_slug, when: datesLabel([...new Set(dates)]), divisions: (ranked ?? []).length > 0 ? divisions : sortDivisions(divisions), games: games ?? 0 })
    })()
  }, [competitionId])

  if (data === undefined) return <div className="p-4" data-skeleton><div className="card h-48 animate-pulse" /></div>
  if (data === null || !data.slug) {
    return <p className="m-4 rounded-xl p-5 text-center text-sm text-ink-2" style={{ background: 'var(--surface-2)' }} data-not-published>Nothing to share yet. The links come once the draw is published.</p>
  }

  return (
    <div className="stack grid-cols-1 p-4" data-share-screen>
      {justPublished && (
        <section className="card flex items-center gap-3 p-3.5" style={{ borderColor: 'var(--yes)' }} role="status" data-published>
          <span className="grid h-10 w-10 flex-none place-items-center rounded-full text-lg font-bold" style={{ background: 'var(--yes)', color: 'var(--yes-ink)' }} aria-hidden>✓</span>
          <span className="min-w-0">
            <span className="block text-lg font-semibold">Published</span>
            <span className="block truncate text-sm text-ink-2">{data.name} · {count(data.games, 'game')}</span>
          </span>
        </section>
      )}

      <ShareCards name={data.name} when={data.when} slug={data.slug} divisions={data.divisions} />

      <Link href={`/competitions/${competitionId}?tab=run`} className="grid min-h-13 place-items-center rounded-xl px-4 py-3.5 text-base font-semibold text-brand-ink" style={{ background: 'var(--brand)' }} data-open-tournament>
        Open the tournament
      </Link>

      <section>
        <div className="sect"><span className="eyebrow">Optional</span></div>
        <div className="card">
          <Link href={`/competitions/${competitionId}?tab=referees`} className="flex min-h-13 items-center justify-between px-3.5 py-3 font-medium" style={{ borderColor: 'var(--line-2)' }}>Referees <span className="text-ink-3" aria-hidden>›</span></Link>
          <Link href={`/competitions/${competitionId}?tab=clubs`} className="flex min-h-13 items-center justify-between border-t px-3.5 py-3 font-medium" style={{ borderColor: 'var(--line-2)' }}>Fees and rules <span className="text-ink-3" aria-hidden>›</span></Link>
        </div>
      </section>
    </div>
  )
}

/**
 * On the competition's own page, in the lean app: the way back to the links
 * for a tournament the wizard made. Draws nothing for any other competition,
 * and nothing at all with the switch off.
 */
export function ShareLinksRow({ competitionId }: { competitionId: string }) {
  const simple = useSimple()
  const [show, setShow] = useState(false)
  useEffect(() => {
    if (!simple) return
    ;(async () => {
      const { data } = await createClient().from('competitions').select('public_slug, wizard_draft').eq('id', competitionId).maybeSingle()
      setShow(Boolean(data?.public_slug && data.wizard_draft))
    })()
  }, [simple, competitionId])
  if (!simple || !show) return null
  return (
    <Link href={`/competitions/${competitionId}/share`} className="mx-4 mt-3 flex min-h-12 items-center justify-between rounded-xl border px-3.5 font-semibold" style={{ borderColor: 'var(--line)' }} data-share-links>
      Share links <span className="text-ink-3" aria-hidden>›</span>
    </Link>
  )
}
