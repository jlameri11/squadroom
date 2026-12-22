'use client'

import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useFeatures } from '@/lib/features'
import type { KitChoice, KitFor } from '@/lib/kit'

/**
 * A program's kit for a family (hiro item 10; 0367). Asks nothing unless the
 * club has added Kit ordering (`enabled` false, or the switch off: no
 * request, `kit` null). `save` writes one child's choice as a whole and
 * returns the database's refusal, in its own words, or null.
 */
export function useKit(academyId: string | null | undefined, programId: string | null | undefined, playerId?: string | null, enabled = true) {
  const { on } = useFeatures(academyId)
  const wanted = Boolean(enabled && academyId && programId && on('kit_orders'))
  const [kit, setKit] = useState<KitFor | null>(null)

  const load = useCallback(async () => {
    if (!wanted || !programId) return null
    const { data } = await createClient().rpc('kit_for' as never, { p_program: programId, ...(playerId ? { p_player: playerId } : {}) } as never)
    const next = (data as unknown as KitFor | null) ?? null
    setKit(next)
    return next
  }, [wanted, programId, playerId])

  useEffect(() => {
    queueMicrotask(() => {
      void load()
    })
  }, [load])

  const save = useCallback(
    async (player: string, lines: KitChoice[]): Promise<string | null> => {
      if (!programId) return null
      const { data, error } = await createClient().rpc('set_kit_order' as never, { p_program: programId, p_player: player, p_lines: lines.filter((l) => l.size) } as never)
      if (error) return error.message
      if (player === playerId) setKit((data as unknown as KitFor | null) ?? null)
      return null
    },
    [programId, playerId]
  )

  return { kit: wanted ? kit : null, save, reload: load }
}
