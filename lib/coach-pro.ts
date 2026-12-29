'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { getOrg } from '@/lib/org'
import { PRO_FEATURES, useFeatures } from '@/lib/features'
import type { CoachProPrice } from '@/lib/coach-pro-rules'

/**
 * Coach Pro, for the screens that mention it (Joey, 20 Dec 2026; 0450).
 *
 * Coach Pro is a paid add-on PER TEAM: the coaching and development features
 * (PRO_FEATURES in lib/features.ts). A Coach Pro feature shows only when the
 * club added its switch (More → Add features) AND the team has Coach Pro.
 *
 * HOW A BUILDER GATES A FEATURE (hiro items 25–35):
 *   · a screen:   <WhenPro teamId={team.id} feature="match_board">…</WhenPro>
 *                 (components/coach-pro-lock.tsx) — the feature when both are
 *                 on, one line and "Add Coach Pro" when only the club's
 *                 switch is, NOTHING when the switch is off;
 *   · the database: app_private.pro_feature_on(team, 'match_board') — or the
 *                 two halves, app_private.feature_on(academy, key) and
 *                 app_private.coach_pro_on(team);
 *   · a suite:    scripts/_coach-pro.mjs `lendCoachPro(admin, teamId)`.
 *
 * This hook asks NOTHING of the server for a club that has added no Coach
 * Pro feature (so the lean app with nothing switched on makes no extra
 * request), unless `always` is passed — the Coach Pro screen itself does.
 * One request per club (`coach_pro_state`) and one per tab for whether it
 * can be bought here, shared by everyone asking.
 *
 * The contract the Club desk's rail reads (components/desk/desk-chrome.tsx)
 * is `on` and `available`, kept as booleans.
 */
export type CoachProTeam = {
  team_id: string
  team_name: string
  is_on: boolean
  /** active · past_due · cancelled · comped, or null when the team never had it. */
  status: 'active' | 'past_due' | 'cancelled' | 'comped' | null
  until: string | null
  cancel_at_period_end: boolean
  can_manage: boolean
  /** stripe (its own subscription) · bill (a line on the club's Squadroom bill) · comp; null when the team never had it. (0608) */
  source?: 'stripe' | 'bill' | 'comp' | null
  /** The day the card first failed, while it is still failed. (0608) */
  failed_at?: string | null
  /** The day Coach Pro stops unless it is paid: seven days after the card failed. In the past once it has stopped. (0608) */
  stops_at?: string | null
}

export type CoachPro = {
  /** This organisation has Coach Pro on for at least one team. */
  on: boolean
  /** The same, under the name the brief uses. */
  anyOn: boolean
  /** Coach Pro can be offered here: the club added a Coach Pro feature, a price is set, and Stripe is in test mode. */
  available: boolean
  /** The answer has arrived (always true for a club that added no Coach Pro feature: there is nothing to wait for). */
  loaded: boolean
  /** The club has added at least one Coach Pro feature. */
  wanted: boolean
  /** Does this team have Coach Pro now? */
  has: (teamId: string | null | undefined) => boolean
  /** May the person looking add (or cancel) it for this team? The database's answer; a parent never may. */
  mayAdd: (teamId: string | null | undefined) => boolean
  /** The price, from the platform's setting. Never written in a component. */
  price: CoachProPrice | null
  /** The teams this person may manage Coach Pro for (empty for a parent). */
  teams: CoachProTeam[]
}

type State = { price: CoachProPrice | null; on: string[]; teams: CoachProTeam[] }

const STATE = new Map<string, Promise<State>>()
let SALE: Promise<boolean> | null = null
const EVENT = 'squadroom:coach-pro'

function stateOf(org: string): Promise<State> {
  let p = STATE.get(org)
  if (!p) {
    p = Promise.resolve(createClient().rpc('coach_pro_state', { p_academy: org })).then(({ data }) => {
      const s = (data ?? {}) as unknown as Partial<State>
      return { price: s.price ?? null, on: s.on ?? [], teams: s.teams ?? [] }
    })
    STATE.set(org, p)
    void p.catch(() => STATE.delete(org))
  }
  return p
}

function onSale(): Promise<boolean> {
  if (!SALE) {
    SALE = fetch('/api/coach-pro/status').then((r) => r.json()).then((j: { available?: boolean }) => j.available === true).catch(() => false)
  }
  return SALE
}

/** After Coach Pro was added or cancelled, so every open screen re-reads. */
export function forgetCoachPro(orgId?: string | null) {
  const org = orgId ?? getOrg()
  if (org) STATE.delete(org)
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(EVENT))
}

export function useCoachPro(orgId?: string | null, opts?: { always?: boolean }): CoachPro {
  const org = orgId ?? getOrg()
  const features = useFeatures(org)
  const wanted = PRO_FEATURES.some((f) => features.on(f.key))
  const ask = Boolean(org) && (wanted || opts?.always === true)
  const [got, setGot] = useState<{ org: string; state: State; sale: boolean } | null>(null)

  useEffect(() => {
    if (!ask || !org) return
    let live = true
    const read = () => {
      void Promise.all([stateOf(org), onSale()]).then(([state, sale]) => {
        if (live) setGot({ org, state, sale })
      }).catch(() => {})
    }
    read()
    window.addEventListener(EVENT, read)
    return () => {
      live = false
      window.removeEventListener(EVENT, read)
    }
  }, [ask, org])

  const mine = ask && got && got.org === org ? got : null
  const onSet = new Set(mine?.state.on ?? [])
  const teams = mine?.state.teams ?? []
  return {
    on: onSet.size > 0,
    anyOn: onSet.size > 0,
    available: Boolean(mine && mine.sale && mine.state.price),
    loaded: ask ? mine !== null : features.loaded,
    wanted,
    has: (teamId) => Boolean(teamId && onSet.has(teamId)),
    mayAdd: (teamId) => Boolean(teamId && teams.some((t) => t.team_id === teamId && t.can_manage)),
    price: mine?.state.price ?? null,
    teams,
  }
}
