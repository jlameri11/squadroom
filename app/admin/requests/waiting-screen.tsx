'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { AppBar, Screen } from '@/components/app-shell'
import { ScreenSkeleton } from '@/components/screen-skeleton'
import { WhenOn } from '@/components/when-on'
import { createClient } from '@/lib/supabase/client'
import { useCurrentOrg } from '@/lib/use-current-org'
import { RequestList, type PendingRequest } from './request-list'
import { RoleRequests } from './role-requests'

type ProgramWaiting = { id: string; name: string; waiting: number; names: string[] }
type Waiting = { joins: PendingRequest[]; programs: ProgramWaiting[]; signups: number }

const firstOf = <T,>(value: T | T[] | null | undefined): T | null => (Array.isArray(value) ? (value[0] ?? null) : (value ?? null))

/**
 * Everyone waiting on the club, in one place (the usability pass, 29 Nov
 * 2026).
 *
 * There were four doors to this on the Admin hub — an orange banner for
 * families, another for registrations, "Requests", "Programs" (which hid a
 * count in its hint) and "Sign-ups from your register link" — and a club
 * admin had to know which kind of waiting they were looking for before they
 * could find it. Now the hub has one row with one number, and it opens this:
 * every kind, each under a plain heading, with nothing shown for a kind
 * nobody is waiting in.
 *
 * Nothing is decided by new code. A family asking to join and a member
 * asking for a role are approved right here by the components that always
 * did it (RequestList, RoleRequests); a registration is decided on its
 * program's page and a sign-up from the public link in its queue, where the
 * checks that go with each (places left, PlayFootball, a squad, a Working
 * With Children Check) already live — a row here is one tap from each.
 *
 * Every read is the person's own, through the same policies as before: a
 * coach sees their squads' families, a Registrar the registrations, and a
 * parent nothing.
 */
export function WaitingScreen() {
  const org = useCurrentOrg()
  const [data, setData] = useState<Waiting | null>(null)

  useEffect(() => {
    if (!org) return
    let live = true
    const supabase = createClient()
    ;(async () => {
      const [joins, regs, signups] = await Promise.all([
        supabase
          .from('join_requests')
          .select('id, full_name, phone, children_names, message, join_link_id, created_at, status, teams(name), academies(name)')
          .eq('academy_id', org.id)
          .eq('status', 'pending')
          .order('created_at', { ascending: true }),
        supabase
          .from('program_registrations')
          .select('id, program_id, created_at, programs(name), players(full_name)')
          .eq('academy_id', org.id)
          .eq('status', 'pending')
          .order('created_at', { ascending: true })
          .limit(500),
        supabase
          .from('registration_requests')
          .select('id', { count: 'exact', head: true })
          .eq('academy_id', org.id)
          .eq('status', 'pending'),
      ])
      if (!live) return

      const programs = new Map<string, ProgramWaiting>()
      for (const r of (regs.data ?? []) as unknown as { program_id: string; programs: unknown; players: unknown }[]) {
        const row = programs.get(r.program_id) ?? {
          id: r.program_id,
          name: firstOf(r.programs as { name?: string } | { name?: string }[] | null)?.name ?? 'A program',
          waiting: 0,
          names: [],
        }
        row.waiting += 1
        const child = firstOf(r.players as { full_name?: string } | { full_name?: string }[] | null)?.full_name
        if (child) row.names.push(child)
        programs.set(r.program_id, row)
      }

      setData({
        joins: (joins.data ?? []).map((r) => ({
          id: r.id,
          fullName: r.full_name,
          phone: r.phone,
          children: r.children_names ?? [],
          team: firstOf(r.teams)?.name ?? null,
          academy: firstOf(r.academies)?.name ?? null,
          // Only an ask from Find my club (no link) carries words for the club; a link's request never did.
          message: r.join_link_id ? null : r.message,
        })),
        programs: [...programs.values()],
        signups: signups.count ?? 0,
      })
    })()
    return () => {
      live = false
    }
  }, [org])

  if (!org || !data) return <ScreenSkeleton />

  const registrations = data.programs.reduce((n, p) => n + p.waiting, 0)
  const total = data.joins.length + registrations + data.signups

  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col" data-org={org.id} data-waiting={total}>
      <AppBar
        title="Waiting on you"
        meta={total === 0 ? `Nobody waiting · ${org.name}` : `${total} waiting · ${org.name}`}
        back="/admin"
      />
      <Screen>
        <div className="p-4">
          {/* 0256: members asking for a role — the committee's to decide. Draws nothing for those who decide none. */}
          <WhenOn feature="role_requests"><RoleRequests hideEmpty /></WhenOn>

          {registrations > 0 && (
            <section className="mb-5" data-waiting-programs={registrations}>
              <div className="sect">
                <span className="eyebrow">Registrations</span>
                <span className="text-xs text-ink-3">{registrations} waiting</span>
              </div>
              <ul className="card overflow-hidden">
                {data.programs.map((p) => (
                  <li key={p.id}>
                    <Link href={`/admin/programs/${p.id}`} className="row justify-between" data-waiting-program={p.id}>
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{p.name}</span>
                        {/* The names only for those who may read the players (a Registrar reads the registrations, not every child). */}
                        {p.names.length > 0 && (
                          <span className="block truncate text-sm text-ink-3">
                            {p.names.slice(0, 3).join(', ')}
                            {p.names.length > 3 ? ` and ${p.names.length - 3} more` : ''}
                          </span>
                        )}
                      </span>
                      <span className="flex flex-none items-center gap-2">
                        <span className="pill">{p.waiting}</span>
                        <span className="text-lg text-ink-3">›</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
              <p className="mt-2 px-1 text-xs text-ink-3">Families see &ldquo;pending&rdquo; until somebody decides. Open a program to approve, waitlist or decline.</p>
            </section>
          )}

          {data.signups > 0 && (
            <section className="mb-5" data-waiting-signups={data.signups}>
              <div className="sect">
                <span className="eyebrow">Sign-ups from your register link</span>
                <span className="text-xs text-ink-3">{data.signups} waiting</span>
              </div>
              <ul className="card overflow-hidden">
                <li>
                  <Link href="/admin/registrations" className="row justify-between">
                    <span className="min-w-0">
                      <span className="block truncate font-medium">
                        {data.signups === 1 ? 'A family who found you themselves' : `${data.signups} families who found you themselves`}
                      </span>
                      <span className="block truncate text-sm text-ink-3">Check their details, pick a squad, approve</span>
                    </span>
                    <span className="flex flex-none items-center gap-2">
                      <span className="pill">{data.signups}</span>
                      <span className="text-lg text-ink-3">›</span>
                    </span>
                  </Link>
                </li>
              </ul>
            </section>
          )}

          {data.joins.length > 0 && (
            <section className="mb-5" data-waiting-joins={data.joins.length}>
              <div className="sect">
                <span className="eyebrow">Families asking to join</span>
                <span className="text-xs text-ink-3">{data.joins.length} waiting</span>
              </div>
              <RequestList initial={data.joins} />
            </section>
          )}

          {total === 0 && (
            <p className="card p-6 text-center text-sm text-ink-2" data-waiting-none>
              Nobody is waiting. A family asking to join, a registration or a sign-up lands here the moment it is made.
            </p>
          )}

          {/* The queues themselves stay one tap away when they are empty:
              the decided ones, the spreadsheet and the club's register link
              live there. */}
          <p className="mt-6 px-1 text-xs text-ink-3">
            Already decided, or looking for your register link?{' '}
            <Link href="/admin/registrations" className="tap underline underline-offset-4">Sign-ups and the link</Link>
            {' · '}
            <Link href="/admin/programs" className="tap underline underline-offset-4">Programs</Link>
          </p>
        </div>
      </Screen>
    </div>
  )
}
