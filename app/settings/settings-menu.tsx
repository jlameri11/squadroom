'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { getOrg } from '@/lib/org'
import { SignOut } from '@/components/sign-out'
import { useSimple } from '@/lib/simple'
import { MoreBody } from '@/app/more/more'

/**
 * Settings is a short menu (Joey's usability pass, 29 Nov 2026).
 *
 * It was one page about 4,000px tall — a name form, an email, a language, an
 * appearance picker, seven links, a password, two-step, push, a calendar
 * feed and a data export, in the order they had been built. Six headings a
 * person would look under, each opening its own short page; nothing was
 * removed. The two extra rows are shown only to those who have them.
 */
type RowDef = { href: string; label: string; hint: string; key: string }

const ROWS: RowDef[] = [
  { key: 'me', href: '/settings/me', label: 'Me', hint: 'Name, mobile, email, language, how the app looks' },
  { key: 'family', href: '/settings/family', label: 'My family', hint: 'Your children: medical, emergency contacts, agreements, kit sizes' },
  { key: 'payments', href: '/settings/payments', label: 'Payments', hint: 'Fees, receipts, registrations' },
  { key: 'notifications', href: '/settings/notifications', label: 'Notifications', hint: 'Pushes on this phone, fixtures in your calendar' },
  { key: 'security', href: '/settings/security', label: 'Sign-in & security', hint: 'Password, two-step, blocked people, your data' },
  { key: 'help', href: '/settings/help', label: 'Help', hint: 'Ask Squadroom, report a concern, offer to help the club' },
]

export function SettingsMenu({ isReferee }: { isReferee: boolean }) {
  // The lean app keeps one list for everything that is not a tab (More).
  const simple = useSimple()
  return simple ? <MoreBody /> : <SettingsMenuFull isReferee={isReferee} />
}

function SettingsMenuFull({ isReferee }: { isReferee: boolean }) {
  // Club settings is the owners' and admins' screen (academy-loader refuses
  // anyone else), for the organisation the browser is showing.
  const [runsClub, setRunsClub] = useState(false)
  useEffect(() => {
    let live = true
    ;(async () => {
      const supabase = createClient()
      const { data: claims } = await supabase.auth.getClaims()
      const me = claims?.claims?.sub
      if (!me) return
      let q = supabase.from('academy_members').select('role').eq('profile_id', me).eq('status', 'active')
      const org = getOrg()
      if (org) q = q.eq('academy_id', org)
      const { data } = await q.limit(1).maybeSingle()
      if (live) setRunsClub(data?.role === 'owner' || data?.role === 'admin')
    })()
    return () => {
      live = false
    }
  }, [])

  const rows: RowDef[] = [
    ...ROWS,
    ...(isReferee ? [{ key: 'referee', href: '/referee', label: 'Refereeing', hint: "Your games, check-in, reports, dates you can't do" }] : []),
    ...(runsClub ? [{ key: 'club', href: '/settings/academy', label: 'Club settings', hint: 'Colours, privacy, safeguarding, features' }] : []),
  ]

  return (
    <div className="p-4" data-settings-menu>
      <ul className="card overflow-hidden">
        {rows.map((r) => (
          <li key={r.key}>
            <Link href={r.href} className="row justify-between" data-settings-row={r.key}>
              <span className="min-w-0">
                <span className="block truncate font-medium">{r.label}</span>
                <span className="block truncate text-sm text-ink-3">{r.hint}</span>
              </span>
              <span className="flex-none text-lg text-ink-3" aria-hidden>›</span>
            </Link>
          </li>
        ))}
      </ul>
      <div className="mt-6">
        <SignOut variant="button" />
      </div>
    </div>
  )
}

/** The same row, for a section that is itself a short list (Payments, Help). */
export function SettingsLinks({ rows }: { rows: { href: string; label: string; hint: string }[] }) {
  return (
    <ul className="card overflow-hidden">
      {rows.map((r) => (
        <li key={r.href}>
          <Link href={r.href} className="row justify-between">
            <span className="min-w-0">
              <span className="block truncate font-medium">{r.label}</span>
              <span className="block truncate text-sm text-ink-3">{r.hint}</span>
            </span>
            <span className="flex-none text-lg text-ink-3" aria-hidden>›</span>
          </Link>
        </li>
      ))}
    </ul>
  )
}
