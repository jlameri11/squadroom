import { Suspense } from 'react'
import { Reel } from './reel'

/** A player's reel: every highlight, played through (0580). With Analysis Pro; one calm line without. */
export const metadata = { title: 'Reel' }

export default function ReelPage() {
  return (
    <Suspense fallback={null}>
      <Reel />
    </Suspense>
  )
}
