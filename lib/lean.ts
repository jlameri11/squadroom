'use client'

import { useEffect, useState, useSyncExternalStore } from 'react'
import { usePathname } from 'next/navigation'
import { getOrg, useOrg } from '@/lib/org'
import { useScreen } from '@/lib/hooks/use-screen'
import { useSimple } from '@/lib/simple'

/**
 * Who is looking, for the lean app (the simplicity rebuild, 30 Nov 2026).
 *
 * The app that is live knows twelve hats (app/home-jobs.tsx). The lean app
 * has four people, because Joey's brief has four: the owner or admin, the
 * coach or manager, the parent, the league organiser. Each of the twelve is
 * one of the four here — the tabs, Home and More all ask this, so they can
 * never disagree about who somebody is.
 *
 * The answer comes from `home_jobs`, with the same arguments Home uses, so
 * it is the request Home already makes and not a second one; the last answer
 * is kept per organisation so the tab bar paints the right tabs at once.
 */
export type LeanRole = 'owner' | 'coach' | 'parent' | 'organiser'

export function leanRoleOf(persona: string | null | undefined): LeanRole | null {
  switch (persona) {
    case 'owner': case 'president': case 'registrar': case 'treasurer': case 'welfare': case 'volunteers':
      return 'owner'
    case 'coach': case 'manager': case 'coordinator':
      return 'coach'
    case 'parent': case 'player':
      return 'parent'
    case 'league':
      return 'organiser'
    default:
      return null
  }
}

// The hat worn on an organisation's Home (0237) — the same key app/home-jobs.tsx keeps.
const hatKey = (org: string) => `squadroom.hat:${org}`
const roleKey = (org: string) => `squadroom.lean-role:${org}`
const HAT_EVENT = 'squadroom:hat'

export function hatFor(org: string | null | undefined): string | undefined {
  try {
    return (org && localStorage.getItem(hatKey(org))) || undefined
  } catch {
    return undefined
  }
}

/** Wear another hat here: Home, the tabs and More all follow. */
export function wearHat(org: string | null | undefined, hat: string) {
  try {
    if (org) localStorage.setItem(hatKey(org), hat)
  } catch {}
  window.dispatchEvent(new Event(HAT_EVENT))
}

function subscribeHat(fn: () => void) {
  window.addEventListener(HAT_EVENT, fn)
  return () => window.removeEventListener(HAT_EVENT, fn)
}

type Who = { academy_id?: string; academy?: { id: string } | null; persona: string; hats?: string[] }

function rememberedRole(org: string | null): LeanRole | null {
  try {
    // Somebody in one organisation never has it remembered (lib/org): 'default' is theirs.
    return (localStorage.getItem(roleKey(org ?? 'default')) as LeanRole | null) || null
  } catch {
    return null
  }
}

/**
 * The lean role of whoever is signed in, for the organisation the browser
 * shows. `null` until known.
 *
 * One request at most, and usually none. On Home it joins the request Home
 * itself makes (`simple_home`, same arguments, so the same cache entry — it
 * was asking `home_jobs` beside it, which doubled the slowest part of a
 * Treasurer's Home); anywhere else the role remembered from Home is used and
 * nothing is asked, and only a phone that has never seen Home asks `home_jobs`.
 */
export function useLeanRole(enabled = true): { role: LeanRole | null; persona: string | null; hats: string[]; org: string | null } {
  const simple = useSimple()
  const pathname = usePathname()
  const org = useOrg()
  const hat = useSyncExternalStore(subscribeHat, () => hatFor(getOrg()) ?? null, () => null)
  const [remembered, setRemembered] = useState<LeanRole | null>(null)
  const [checked, setChecked] = useState(false)
  useEffect(() => {
    const kept = rememberedRole(org)
    queueMicrotask(() => {
      setRemembered(kept)
      setChecked(true)
    })
  }, [org, hat])
  const on = enabled && simple
  const atHome = pathname === '/'
  // The same argument lists the lean Home and the old Home use, so each joins their request.
  const home = useScreen<Who>('simple_home', { p_academy: org, p_persona: hat ?? undefined }, { enabled: on && atHome })
  const jobs = useScreen<Who>('home_jobs', { p_academy: org ?? undefined, p_persona: hat ?? undefined }, { enabled: on && !atHome && checked && !remembered })
  const data = home.data ?? jobs.data
  const id = data?.academy_id ?? data?.academy?.id ?? org
  const fresh = leanRoleOf(data?.persona)
  useEffect(() => {
    if (!id || !fresh) return
    try {
      localStorage.setItem(roleKey(id), fresh)
      if (!org) localStorage.setItem(roleKey('default'), fresh)
    } catch {}
    queueMicrotask(() => setRemembered(fresh))
  }, [id, fresh, org])
  return { role: fresh ?? remembered, persona: data?.persona ?? null, hats: data?.hats ?? [], org: id ?? null }
}
