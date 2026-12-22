import { Suspense } from 'react'
import { MakeHighlight } from './make-highlight'

/** Make a highlight: trim the game's video, or upload a clip (0580). */
export const metadata = { title: 'Make a highlight' }

export default function NewHighlightPage() {
  // useSearchParams (which player) needs a Suspense boundary.
  return (
    <Suspense fallback={null}>
      <MakeHighlight />
    </Suspense>
  )
}
