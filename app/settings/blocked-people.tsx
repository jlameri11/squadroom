'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { blocksChanged } from '@/components/block-person'

type Blocked = { profile_id: string; full_name: string; created_at: string }

/**
 * Settings → Sign-in & security → Blocked people (0337).
 *
 * Every block is undone here, one tap, no confirmation: unblocking deletes
 * nothing and can itself be undone by blocking again. Shown even when the
 * list is empty, so a person who wonders where blocks live finds the place.
 */
export function BlockedPeople() {
  const [rows, setRows] = useState<Blocked[] | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    createClient().rpc('my_blocks').then(({ data }) => {
      if (live) setRows((data ?? []) as Blocked[])
    })
    return () => {
      live = false
    }
  }, [])

  async function unblock(p: Blocked) {
    setBusy(p.profile_id)
    setError(null)
    const { error } = await createClient().rpc('unblock_person', { p_profile: p.profile_id })
    setBusy(null)
    if (error) return setError(error.message)
    setRows((prev) => (prev ?? []).filter((r) => r.profile_id !== p.profile_id))
    blocksChanged()
  }

  return (
    <section className="mt-5 rounded-xl border p-4" style={{ borderColor: 'var(--line)' }} data-blocked-people>
      <h2 className="font-semibold">Blocked people</h2>
      <p className="mt-1 text-sm text-ink-2">
        You don&apos;t see their messages and you can&apos;t message each other privately. Your club&apos;s coaches
        and staff always show in team chats. To block someone, tap Block under one of their messages.
      </p>
      {rows === null ? (
        <p className="mt-3 text-sm text-ink-3">Loading…</p>
      ) : rows.length === 0 ? (
        <p className="mt-3 text-sm text-ink-3" data-blocked-none>You haven&apos;t blocked anyone.</p>
      ) : (
        <ul className="mt-3 flex flex-col gap-2">
          {rows.map((p) => (
            <li key={p.profile_id} className="flex items-center justify-between gap-3" data-blocked-row>
              <span className="min-w-0 truncate font-medium">{p.full_name}</span>
              <button
                onClick={() => unblock(p)}
                disabled={busy === p.profile_id}
                data-unblock
                className="flex-none rounded-xl border px-3 py-2 text-sm font-semibold disabled:opacity-50"
                style={{ borderColor: 'var(--line)' }}
              >
                {busy === p.profile_id ? 'Unblocking…' : 'Unblock'}
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && (
        <p className="mt-3 text-sm" style={{ color: 'var(--no)' }}>
          {error}
        </p>
      )}
    </section>
  )
}
