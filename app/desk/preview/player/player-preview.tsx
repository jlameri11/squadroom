'use client'

import { useEffect, useState, useSyncExternalStore } from 'react'
import Link from 'next/link'
import { AppBar, Screen } from '@/components/app-shell'
import { ScreenSkeleton } from '@/components/screen-skeleton'
import { useDesk, type DeskKind } from '@/lib/desk/use-desk'

const never = () => () => {}

/**
 * /desk/preview/player — the dark player frame and its Home, fed by sample
 * data that says so on the screen (lib/desk/player.ts `playerSample`).
 *
 * Only for the people who run the club, on a screen 1024px and wider:
 * `useDesk` turns the frame into the player's here for them alone. Anybody
 * else, and any phone, gets one plain line and a way home — never somebody
 * else's dashboard, and never sample numbers dressed as their own.
 */
export function PlayerPreview() {
  const desk = useDesk()
  const hydrated = useSyncExternalStore(never, () => true, () => false)
  const [Desk, setDesk] = useState<React.ComponentType<{ kind: DeskKind; preview?: boolean }> | null>(null)
  const show = desk.preview && desk.kind === 'player'
  useEffect(() => {
    if (!show) return
    let live = true
    void import('@/app/desk/desk-home').then((m) => {
      if (live) setDesk(() => m.default)
    })
    return () => {
      live = false
    }
  }, [show])

  if (!hydrated || desk.pending) return <ScreenSkeleton />
  if (show) return Desk ? <Desk kind="player" preview /> : <ScreenSkeleton />
  return (
    <>
      <AppBar title="Player dashboard" back="/" />
      <Screen>
        <p className="px-4 pt-5 text-sm text-ink-2" data-desk-preview-closed>
          This preview of the player dashboard is for the people who run a club, on a computer screen. <Link href="/" className="tap underline underline-offset-2">Home</Link>
        </p>
      </Screen>
    </>
  )
}
