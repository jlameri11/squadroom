'use client'

import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useFeatures } from '@/lib/features'
import type { ConductDoc } from '@/components/conduct-sign'

export type ConductRow = {
  player_id: string
  player: string
  academy_id: string
  club: string
  mine: boolean
  current: ConductDoc | null
  signed: { name: string; at: string; version: number; title: string; body: string; by_me: boolean; current: boolean } | null
  signed_by_other: { name: string; at: string; version: number } | null
}

/**
 * The signed-in person's Code of Conduct, child by child (hiro item 9,
 * `my_conduct`, 0364) — asked only where the club has added the switch, so a
 * club without it costs no request. `needs(playerId)` is the document still
 * to sign for that child, or null.
 */
export function useConduct(academyId: string | null | undefined) {
  const { on } = useFeatures(academyId)
  const active = on('conduct_deposits')
  const [rows, setRows] = useState<ConductRow[]>([])

  const load = useCallback(async () => {
    if (!active) return [] as ConductRow[]
    const { data } = await createClient().rpc('my_conduct' as never)
    const list = ((data ?? []) as unknown as ConductRow[]).filter((r) => !academyId || r.academy_id === academyId)
    setRows(list)
    return list
  }, [active, academyId])

  useEffect(() => {
    if (!active) return
    ;(async () => {
      await load()
    })()
  }, [active, load])

  const needs = (playerId: string): ConductDoc | null => {
    const r = rows.find((x) => x.player_id === playerId)
    if (!r?.current) return null
    return r.signed?.current ? null : r.current
  }

  /** Sign for each child that still needs it. Returns the first refusal, or null. */
  async function sign(playerIds: string[], name: string): Promise<string | null> {
    for (const id of playerIds) {
      const r = rows.find((x) => x.player_id === id)
      if (!r || !needs(id)) continue
      const { error } = await createClient().rpc('sign_conduct' as never, { p_academy: r.academy_id, p_player: id, p_name: name } as never)
      if (error) return error.message
    }
    await load()
    return null
  }

  return { active, rows, needs, sign, reload: load }
}
