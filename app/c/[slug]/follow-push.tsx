'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@supabase/supabase-js'
import { pushState, urlBase64ToUint8Array } from '@/lib/adapters/push'
import { isNative } from '@/lib/adapters/native'

/**
 * "Get notifications" for somebody who follows a team from a shared link and
 * has no account (0327; Joey, 1 Dec 2026): game time or field changes, called
 * off, results — on this phone, by web push.
 *
 * What leaves the phone is this browser's push subscription (an address at
 * the browser maker's push service and its two keys) and which team it is
 * for. No session is read and none is made: the client here is the anonymous
 * one, as on the rest of the public page. The address is also remembered on
 * the phone, because it is what "Stop notifications" has to present — the
 * database never reads it back out to anybody.
 *
 * Where the browser cannot do it — an iPhone outside an installed web app, a
 * site that was told no — one plain line says what to do, and the optional
 * account sign-in stays underneath, small.
 */

const PUSH = 'squadroom.follow.push'

function readPush(): Record<string, string> {
  try {
    const v = JSON.parse(localStorage.getItem(PUSH) ?? '{}')
    return v && typeof v === 'object' ? (v as Record<string, string>) : {}
  } catch {
    return {}
  }
}
function writePush(entry: string, endpoint: string | null) {
  try {
    const all = readPush()
    if (endpoint) all[entry] = endpoint
    else delete all[entry]
    localStorage.setItem(PUSH, JSON.stringify(all))
  } catch {
    // A private window keeps nothing; the choice lasts as long as the page.
  }
}

function anon() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
}

/** Our own sentences are shown; anything else is not a parent's problem to read. */
const OURS = /^(too many phones follow this team already|this phone already follows twenty teams|this competition has finished)$/
function plain(message: string | undefined): string {
  if (message && OURS.test(message)) return message.charAt(0).toUpperCase() + message.slice(1) + '.'
  if (message === 'no such team') return 'Notifications are not on for this competition.'
  return 'Could not turn notifications on. Try again.'
}

/**
 * Stops this phone's pushes for a team. Also called when the reader stops
 * following: a team nobody follows here must not keep buzzing.
 * The browser's own subscription is left alone — a signed-in account on this
 * phone, or another followed team, may be using the same one.
 */
export async function stopTeamPush(entry: string): Promise<void> {
  const endpoint = readPush()[entry]
  if (!endpoint) return
  writePush(entry, null)
  try {
    await anon().rpc('unfollow_team_push', { p_entry: entry, p_endpoint: endpoint })
  } catch {
    // No signal: the phone has forgotten it; the row goes when the competition ends.
  }
}

type State = 'checking' | 'off' | 'on' | 'needs-install' | 'denied' | 'unsupported' | 'native'

export function FollowPush({ slug, team, signInHref }: { slug: string; team: { id: string; name: string }; signInHref: string }) {
  const [state, setState] = useState<State>('checking')
  const [busy, setBusy] = useState(false)
  const [said, setSaid] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    void (async () => {
      if (isNative()) return void (live && setState('native'))
      const s = pushState()
      if (s === 'needs-install') {
        // Add to Home Screen should open THIS team, not the app's front door:
        // the installed copy starts with empty storage and no account.
        const manifest = document.querySelector<HTMLLinkElement>('link[rel="manifest"]')
        if (manifest) manifest.href = `/c/${slug}/follow.webmanifest?team=${team.id}`
        return void (live && setState('needs-install'))
      }
      if (s === 'unsupported' || s === 'denied') return void (live && setState(s))
      const kept = readPush()[team.id]
      if (!kept || s !== 'on') return void (live && setState('off'))
      // Remembered as on: still true only if the browser still holds that subscription.
      const registration = await navigator.serviceWorker.getRegistration().catch(() => undefined)
      const subscription = await registration?.pushManager.getSubscription().catch(() => null)
      if (!subscription || subscription.endpoint !== kept) {
        writePush(team.id, null)
        return void (live && setState('off'))
      }
      if (live) setState('on')
      // Once a visit, say it again: asked twice it is one row, and a browser
      // that changed its keys is kept deliverable.
      try {
        const memo = `squadroom.follow.push.seen.${team.id}`
        if (!sessionStorage.getItem(memo)) {
          sessionStorage.setItem(memo, '1')
          const json = subscription.toJSON()
          await anon().rpc('follow_team_push', {
            p_slug: slug, p_entry: team.id, p_endpoint: subscription.endpoint,
            p_p256dh: json.keys?.p256dh ?? '', p_auth: json.keys?.auth ?? '',
          })
        }
      } catch {
        // Nothing to say: it is on as far as this phone knows.
      }
    })()
    return () => { live = false }
  }, [slug, team.id])

  const turnOn = async () => {
    setBusy(true)
    setSaid(null)
    try {
      const permission = await Notification.requestPermission()
      if (permission !== 'granted') {
        setState(permission === 'denied' ? 'denied' : 'off')
        return
      }
      const registration = await navigator.serviceWorker.register('/sw.js')
      await navigator.serviceWorker.ready
      const subscription =
        (await registration.pushManager.getSubscription()) ??
        (await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!),
        }))
      const json = subscription.toJSON()
      const { error } = await anon().rpc('follow_team_push', {
        p_slug: slug, p_entry: team.id, p_endpoint: subscription.endpoint,
        p_p256dh: json.keys?.p256dh ?? '', p_auth: json.keys?.auth ?? '',
      })
      if (error) {
        setSaid(plain(error.message))
        return
      }
      writePush(team.id, subscription.endpoint)
      setState('on')
    } catch {
      setSaid('Could not turn notifications on. Try again.')
    } finally {
      setBusy(false)
    }
  }

  const turnOff = async () => {
    setBusy(true)
    await stopTeamPush(team.id)
    setBusy(false)
    setState('off')
  }

  const cannot =
    state === 'needs-install' ? 'On iPhone: Add to Home Screen first, then open it from there.'
    : state === 'denied' ? 'Notifications are blocked for this site — allow them in your browser’s settings.'
    : state === 'unsupported' ? 'This browser cannot show notifications.'
    : null

  return (
    <div className="mt-5 px-1" data-follow-push={state}>
      {state === 'off' && (
        <>
          <button onClick={turnOn} disabled={busy} className="btn btn-quiet w-full" data-push-on>
            {busy ? 'Turning on…' : 'Get notifications'}
          </button>
          <p className="mt-2 text-center text-xs text-ink-3">Time or field changes, games called off, results. No account needed.</p>
        </>
      )}
      {state === 'on' && (
        <p className="text-center text-sm" data-push-is-on>
          <span className="font-semibold">Notifications on for {team.name}.</span>{' '}
          <button onClick={turnOff} disabled={busy} className="tap text-ink-2 underline underline-offset-4" data-push-off>Stop notifications</button>
        </p>
      )}
      {cannot && <p className="text-center text-sm text-ink-2" data-push-cannot>{cannot}</p>}
      {said && <p className="mt-2 text-center text-sm" style={{ color: 'var(--no)' }} role="alert" data-push-said>{said}</p>}
      <p className="mt-2 text-center text-xs text-ink-3" data-push-kept>
        {state === 'on' ? 'No name, no account: only this browser’s notification address is kept, until you stop.' : 'Kept on this phone only.'}
      </p>
      {/* Small, optional: an account does the same and more, for whoever wants one. */}
      <p className="mt-2.5 text-center text-sm">
        <a href={signInHref} className="tap text-ink-2 underline underline-offset-4" data-get-notifications>
          {state === 'native' ? 'Sign in for notifications' : 'Or sign in to an account'}
        </a>
      </p>
    </div>
  )
}
