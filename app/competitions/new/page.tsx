'use client'

import { useState } from 'react'
import { useSimple } from '@/lib/simple'
import { useFeatures } from '@/lib/features'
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
  // Hiro item 4: "we run it elsewhere" (a league on Dribl or another system) is one tap from the wizard too.
  const [league, setLeague] = useState<false | 'managed' | 'comms_only'>(false)
  // Behind the organisation's `imports` switch, like the rest of item 4: with nothing added the wizard is the wizard it was.
  const elsewhere = useFeatures().on('imports')
  return simple && !league
    ? <TournamentWizard onLeague={() => setLeague('managed')} onElsewhere={elsewhere ? () => setLeague('comms_only') : undefined} />
    : <ClassicNewCompetition initialMode={league || 'managed'} />
}
