'use client'

import { useState } from 'react'
import { useSimple } from '@/lib/simple'
import { ClassicNewCompetition } from './classic-form'
import { TournamentWizard } from './wizard/wizard'

/**
 * New competition. Thin: in the lean app (lib/simple.ts) a tournament is the
 * four-step wizard, with "League season instead" one tap away; everywhere
 * else, and for a league season, it is the form it always was
 * (classic-form.tsx, unchanged).
 */
export default function NewCompetition() {
  const simple = useSimple()
  const [league, setLeague] = useState(false)
  return simple && !league ? <TournamentWizard onLeague={() => setLeague(true)} /> : <ClassicNewCompetition />
}
