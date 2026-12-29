'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useFeatures, type FeatureKey } from '@/lib/features'
import { StandDownCard } from '@/components/standdown'
import { DevelopmentPlan } from './development-plan'
import { FitnessCard } from '@/components/fitness/player-fitness'
import { LoadCard } from '@/components/load/charts'
import { CareerRecord } from './career'

/**
 * The Coach Pro sections of a child's card (hiro items 29–34), for the
 * child's own family and the club's coaches. Nothing is asked of the server
 * — not even which squad the child is in — unless the club has added one of
 * these features, so the lean card is exactly the card it was.
 */
const KEYS: FeatureKey[] = ['concussion_standdown', 'idp', 'fitness_testing', 'training_load', 'career_record']

export function ProSections({ playerId }: { playerId: string }) {
  const { on, loaded } = useFeatures()
  const any = loaded && KEYS.some((k) => on(k))
  const [row, setRow] = useState<{ academy_id: string; team_id: string | null } | null>(null)
  useEffect(() => {
    if (!any) return
    let live = true
    void createClient().from('players').select('academy_id, team_id').eq('id', playerId).maybeSingle().then(({ data }) => {
      if (live && data) setRow(data)
    })
    return () => {
      live = false
    }
  }, [any, playerId])
  if (!any || !row) return null
  return (
    <>
      <StandDownCard playerId={playerId} teamId={row.team_id} orgId={row.academy_id} />
      <DevelopmentPlan playerId={playerId} teamId={row.team_id} orgId={row.academy_id} />
      <FitnessCard playerId={playerId} teamId={row.team_id} orgId={row.academy_id} />
      <LoadCard playerId={playerId} teamId={row.team_id} orgId={row.academy_id} />
      <CareerRecord playerId={playerId} teamId={row.team_id} orgId={row.academy_id} />
    </>
  )
}
