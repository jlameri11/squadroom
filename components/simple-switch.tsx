'use client'

import { useEffect } from 'react'
import { setSimple } from '@/lib/simple'

/**
 * `?simple=on` / `?simple=off` on any page turns the lean app on or off for
 * this phone (lib/simple.ts) and takes the word out of the address, so a
 * link Joey taps once does not keep saying it.
 */
export function SimpleSwitch() {
  useEffect(() => {
    const url = new URL(window.location.href)
    const v = url.searchParams.get('simple')
    if (v !== 'on' && v !== 'off') return
    setSimple(v === 'on')
    url.searchParams.delete('simple')
    window.history.replaceState(null, '', url.pathname + (url.search ? url.search : '') + url.hash)
  }, [])
  return null
}
