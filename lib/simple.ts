'use client'

import { useSyncExternalStore } from 'react'

/**
 * The switch for the simplicity rebuild (Joey, 30 Nov 2026).
 *
 * The lean app — four tabs at most, a Home of three blocks, every feature
 * outside the core added from More — is built beside the app that is live,
 * and this decides which one a phone shows. It is per device, so Joey can
 * look at the lean app on his own phone while every club still sees the app
 * they know:
 *
 *   /?simple=on   turn it on here        /?simple=off   turn it off here
 *
 * (also Settings → Help). With no choice made, NEXT_PUBLIC_SIMPLE=on makes it
 * the default for a whole deployment — the day Joey says so, that is the one
 * line that changes.
 */
const KEY = 'squadroom.simple'
const EVENT = 'squadroom:simple'

const byDefault = () => process.env.NEXT_PUBLIC_SIMPLE === 'on'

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
