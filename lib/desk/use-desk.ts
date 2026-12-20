'use client'

import { useSyncExternalStore } from 'react'
import { usePathname } from 'next/navigation'
import { useLeanRole } from '@/lib/lean'
import { isPublicPage } from '@/lib/routes'
import { useSimple } from '@/lib/simple'

/**
 * Is this the Club desk? (Joey's brief, 20 Dec 2026.)
 *
 * The desk is the desktop layout — a rail, a "Do anything" bar, the week as
 * a board — for the people who run a club (owner, admin, committee) or a
 * league, on a screen 1024px and wider. Everybody else, and every phone,
 * keeps the app exactly as it is: a coach or a parent on a wide screen sees
 * the phone layout, and so does an owner on a narrow one.
 *
 * Two things decide it and both are the browser's: the width (matchMedia,
 * which the server cannot know — its snapshot is "not wide", so the first
 * frame is always the phone's and nothing is fetched for the desk until the
 * browser has said it is wide), and who is looking (`useLeanRole`, the same
 * answer the tabs use: on a phone it is not even asked here). The hat counts:
 * an owner wearing their parent hat is a parent.
 */
export const DESK_QUERY = '(min-width: 1024px)'

export type DeskKind = 'club' | 'league'

function subscribeWide(fn: () => void) {
  const mq = window.matchMedia(DESK_QUERY)
  mq.addEventListener('change', fn)
  return () => mq.removeEventListener('change', fn)
}
const isWide = () => window.matchMedia(DESK_QUERY).matches
const notWide = () => false

/** True on a screen wide enough for the desk. Always false on the server and on the first frame. */
export function useWide(): boolean {
  return useSyncExternalStore(subscribeWide, isWide, notWide)
}

export function useDesk(): {
  /** The desk is showing. */
  on: boolean
  kind: DeskKind | null
  /** Wide, and who is looking is not known yet: draw neither layout's content. */
  pending: boolean
  org: string | null
  persona: string | null
} {
  const wide = useWide()
  const simple = useSimple()
  const pathname = usePathname()
  const open = wide && simple && !isPublicPage(pathname)
  const lean = useLeanRole(open)
  const kind: DeskKind | null = !open ? null : lean.role === 'owner' ? 'club' : lean.role === 'organiser' ? 'league' : null
  return { on: kind !== null, kind, pending: open && lean.role === null, org: lean.org, persona: lean.persona }
}
