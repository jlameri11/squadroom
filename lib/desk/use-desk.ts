'use client'

import { useEffect, useSyncExternalStore } from 'react'
import { usePathname } from 'next/navigation'
import { useLeanRole } from '@/lib/lean'
import { isPublicPage } from '@/lib/routes'
import { useSimple } from '@/lib/simple'

/**
 * Is this the desktop frame, and whose? (The Club desk of 20 Dec 2026, made
 * everybody's by the look brief of 22 Dec: a WHITE side menu for three kinds
 * of people.)
 *
 * On a screen 1024px and wider:
 *   club    the people who run a club (owner, admin, committee): the club menu;
 *   coach   a coach, manager or coordinator: the club menu trimmed to what
 *           they may see (no Money, no Do anything);
 *   league  a league's organiser: the league's version;
 *   family  a parent (and an adult player): the family menu;
 *   player  a player's own login (13+): the dark player menu.
 * Every phone, and every screen under 1024px, keeps the app exactly as it
 * is: the bottom tabs, the phone layout, nothing of this downloaded.
 *
 * Two things decide it and both are the browser's: the width (matchMedia,
 * which the server cannot know — its snapshot is "not wide", so the first
 * frame is always the phone's and nothing is fetched for the desk until the
 * browser has said it is wide), and who is looking (`useLeanRole`, the same
 * answer the tabs use: on a phone it is not even asked here). The hat counts:
 * an owner wearing their parent hat is a parent.
 */
export const DESK_QUERY = '(min-width: 1024px)'

export type DeskKind = 'club' | 'coach' | 'league' | 'family' | 'player'

/** The player dashboard's preview, fed by sample data, for the club's staff only (until 13+ logins exist). */
export const PLAYER_PREVIEW = '/desk/preview/player'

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

// Whether the account here is a player's own login, remembered per organisation: off Home the
// lean role says "parent" for both (lib/lean.ts) and nothing is asked again.
const playerKey = (org: string | null) => `squadroom.desk-player:${org ?? 'default'}`
function rememberedPlayer(org: string | null): boolean {
  try {
    return localStorage.getItem(playerKey(org)) === '1'
  } catch {
    return false
  }
}

export function kindOf(role: string | null, isPlayer: boolean): DeskKind | null {
  switch (role) {
    case 'owner': return 'club'
    case 'coach': return 'coach'
    case 'organiser': return 'league'
    case 'parent': return isPlayer ? 'player' : 'family'
    default: return null
  }
}

export function useDesk(): {
  /** The desk is showing. */
  on: boolean
  kind: DeskKind | null
  /** Wide, and who is looking is not known yet: draw neither layout's content. */
  pending: boolean
  org: string | null
  persona: string | null
  /** The player dashboard shown to the club's staff with sample data. */
  preview: boolean
} {
  const wide = useWide()
  const simple = useSimple()
  const pathname = usePathname()
  const open = wide && simple && !isPublicPage(pathname)
  const lean = useLeanRole(open)
  // A player's own login is the persona 'player' (Home says so); remembered for the other screens.
  const said = lean.persona === null ? null : lean.persona === 'player'
  useEffect(() => {
    if (said === null) return
    try {
      if (said) localStorage.setItem(playerKey(lean.org), '1')
      else localStorage.removeItem(playerKey(lean.org))
    } catch {}
  }, [said, lean.org])
  const isPlayer = said ?? (open ? rememberedPlayer(lean.org) : false)
  const own = !open ? null : kindOf(lean.role, isPlayer)
  // The preview is for the people who run the club; anybody else on that address gets their own frame.
  const preview = open && pathname.startsWith(PLAYER_PREVIEW) && own === 'club'
  const kind = preview ? 'player' : own
  return { on: kind !== null, kind, pending: open && lean.role === null, org: lean.org, persona: lean.persona, preview }
}
