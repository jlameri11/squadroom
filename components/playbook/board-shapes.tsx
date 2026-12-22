'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useFeatures } from '@/lib/features'
import { useCoachPro } from '@/lib/coach-pro'
import type { FormationData } from './diagram'

type Shape = { id: string; name: string; data: FormationData }

/**
 * A squad's playbook formations, offered on the match board's Shape sheet
 * before kick-off (hiro item 30): one tap loads it through the board's own
 * set-up. Nothing — no row, no request — unless the club added the playbook
 * and the team has Coach Pro.
 */
export function PlaybookShapes({ teamId, orgId, onPick }: { teamId: string; orgId: string; onPick: (shape: Shape) => void }) {
  const { on } = useFeatures(orgId)
  const pro = useCoachPro(orgId)
  const ready = on('playbook') && pro.loaded && pro.has(teamId)
  const [shapes, setShapes] = useState<Shape[] | null>(null)
  useEffect(() => {
    if (!ready) return
    let live = true
    void createClient().rpc('playbook' as never, { p_team: teamId } as never).then(({ data }) => {
      if (!live) return
      const items = ((data as unknown as { items: { id: string; kind: string; name: string; data: FormationData }[] } | null)?.items ?? [])
      setShapes(items.filter((i) => i.kind === 'formation'))
    })
    return () => {
      live = false
    }
  }, [ready, teamId])
  if (!ready || !shapes || shapes.length === 0) return null
  return (
    <div className="mt-4" data-playbook-shapes>
      <span className="eyebrow">From your playbook</span>
      <ul className="mt-1 grid gap-1">
        {shapes.map((s) => (
          <li key={s.id}>
            <button type="button" onClick={() => onPick(s)} className="flex w-full items-baseline gap-2 rounded-xl border px-3 py-2.5 text-left text-sm" style={{ borderColor: 'var(--line)' }} data-playbook-shape={s.id}>
              <span className="min-w-0 flex-1 truncate font-semibold">{s.name}</span>
              <span className="flex-none text-xs text-ink-3">{s.data.format} a side · {s.data.formation === 'free' ? 'free' : s.data.formation}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
