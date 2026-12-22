'use client'

import { useEffect, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { WhenPro } from '@/components/coach-pro-lock'
import { useFeatures, type FeatureKey } from '@/lib/features'
import { useCoachPro } from '@/lib/coach-pro'

/**
 * The way into a squad's Coach Pro screen (fitness testing, training load,
 * the coach dashboard): nothing if the club has not added the feature, one
 * line and "Add Coach Pro" if the team has none, the screen when both are
 * there. Who may open it is still the database's answer.
 */
export function ProTeamGate({ teamId, feature, name, children }: { teamId: string; feature: FeatureKey; name: string; children: (orgId: string) => ReactNode }) {
  const [orgId, setOrgId] = useState<string | null>(null)
  const [missing, setMissing] = useState(false)
  useEffect(() => {
    let live = true
    void createClient().from('teams').select('academy_id').eq('id', teamId).maybeSingle().then(({ data }) => {
      if (!live) return
      if (data) setOrgId(data.academy_id)
      else setMissing(true)
    })
    return () => {
      live = false
    }
  }, [teamId])
  const features = useFeatures(orgId)
  const pro = useCoachPro(orgId)
  const back = <Link href={`/admin/teams/${teamId}`} className="text-sm font-semibold underline underline-offset-4">← The squad</Link>
  const say = (text: string, mark: string) => (
    <main className="mx-auto flex min-h-[60dvh] max-w-md flex-col items-center justify-center gap-3 p-6 text-center" data-pro-gate={mark}>
      <p className="text-sm text-ink-2">{text}</p>
      {back}
    </main>
  )
  const skeleton = <div className="p-4" data-skeleton><div className="h-40 animate-pulse rounded-xl" style={{ background: 'var(--surface-2)' }} /></div>
  if (missing) return say(`${name} is for this squad’s coach or manager.`, 'refused')
  if (!orgId || !features.loaded) return skeleton
  if (!features.on(feature)) return say('Your club hasn’t added this.', 'off')
  if (!pro.loaded) return skeleton
  if (!pro.has(teamId)) {
    return (
      <main className="mx-auto grid w-full max-w-md gap-4 p-4" data-pro-gate="lock">
        <WhenPro teamId={teamId} feature={feature} orgId={orgId}>{null}</WhenPro>
        <p className="text-center">{back}</p>
      </main>
    )
  }
  return <>{children(orgId)}</>
}

/** A card on the squad's page that opens one of its Coach Pro screens. */
export function ProEntry({ teamId, orgId, feature, href, title, what, line, mark }: { teamId: string; orgId?: string | null; feature: FeatureKey; href: string; title: string; what: string; line: string; mark: string }) {
  return (
    <div className="mt-3 empty:mt-0">
      <WhenPro teamId={teamId} feature={feature} orgId={orgId} staffOnly line={line}>
        <Link href={href} prefetch className="card flex items-center gap-3 px-3.5 py-3" data-pro-entry={mark}>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold">{title}</span>
            <span className="block text-xs text-ink-2">{what}</span>
          </span>
          <span className="flex-none rounded-full px-3.5 py-2 text-sm font-semibold" style={{ background: 'var(--brand)', color: 'var(--brand-ink)' }}>Open</span>
        </Link>
      </WhenPro>
    </div>
  )
}
