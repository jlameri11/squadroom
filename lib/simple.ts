'use client'

import { useSyncExternalStore } from 'react'

/**
 * The switch for the simplicity rebuild (Joey, 30 Nov 2026).
 *
 * The lean app — four tabs at most, a Home of three blocks, every feature
 * outside the core added from More — is the app (Joey, 1 Dec 2026: "Lean
 * app ON for everyone now… Keep ?simple=off as a per-phone escape hatch for
 * a while"). A phone that wants the five tabs and the long Home back:
 *
 *   /?simple=off   the old layout here        /?simple=on   the lean app again
 *
 * The hatch changes the layout only. What an organisation has is one list
 * either way: a feature outside the core is there once it is added (0321).
 * NEXT_PUBLIC_SIMPLE=off would make the old layout a deployment's default.
 */
const KEY = 'squadroom.simple'
const EVENT = 'squadroom:simple'

const byDefault = () => process.env.NEXT_PUBLIC_SIMPLE !== 'off'

export function isSimple(): boolean {
  if (typeof window === 'undefined') return byDefault()
  try {
    const v = localStorage.getItem(KEY)
    if (v === 'on') return true
    if (v === 'off') return false
  } catch {}
  return byDefault()
}

export function setSimple(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off')
  } catch {}
  window.dispatchEvent(new Event(EVENT))
}

function subscribe(fn: () => void) {
  window.addEventListener(EVENT, fn)
  window.addEventListener('storage', fn)
  return () => {
    window.removeEventListener(EVENT, fn)
    window.removeEventListener('storage', fn)
  }
}

/** True while this phone shows the lean app. */
export function useSimple(): boolean {
  return useSyncExternalStore(subscribe, isSimple, byDefault)
}
