'use client'

import { useEffect, useState } from 'react'
import { useDesk, type DeskKind } from '@/lib/desk/use-desk'

/**
 * Mounts the Club desk's frame (the rail and the top bar) — on a screen
 * 1024px and wider, for somebody who runs a club or a league, and nowhere
 * else (lib/desk/use-desk.ts). On a phone, and for a coach or a parent at
 * any width, this renders nothing, asks for nothing and loads nothing, so
 * the app is exactly what it was.
 *
 * The frame's code is a plain import() made only once the desk is showing
 * (not next/dynamic, which the bundler lists with the page: a phone then
 * downloads the file unasked).
 */
export function DeskMount() {
  const desk = useDesk()
  const [Chrome, setChrome] = useState<React.ComponentType<{ kind: DeskKind }> | null>(null)
  const on = desk.on
  useEffect(() => {
    if (!on) return
    let live = true
    void import('./desk-chrome').then((m) => {
      if (live) setChrome(() => m.default)
    })
    return () => {
      live = false
    }
  }, [on])
  if (!desk.on || !desk.kind || !Chrome) return null
  return <Chrome kind={desk.kind} />
}
