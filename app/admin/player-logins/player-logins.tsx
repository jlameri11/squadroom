'use client'

import { useCallback, useEffect, useState } from 'react'
import { AppBar, Screen } from '@/components/app-shell'
import { ScreenSkeleton } from '@/components/screen-skeleton'
import { createClient } from '@/lib/supabase/client'
import { useCurrentOrg } from '@/lib/use-current-org'

type Row = { player_id: string; name: string; team: string | null; status: 'waiting' | 'approved'; since: string | null }
type Data = { on: boolean; logins: Row[] } | null

/**
 * Player logins, for the people who run the club (0570): every player of 13
 * to 17 with their own login, and End. "Either can revoke" — a parent from
 * their child's card, the club from here. Ending asks once, stops the
 * login at once on every phone, and tells the family in a line that names
 * no child. The list is a name, a squad and a state: never the address the
 * teenager signs in with.
 */
export function PlayerLogins() {
  const org = useCurrentOrg()
  const [data, setData] = useState<Data | undefined>(undefined)
  const [confirming, setConfirming] = useState<Row | null>(null)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!org) return
    const { data } = await createClient().rpc('club_player_logins' as never, { p_academy: org.id } as never)
    setData((data as unknown as Data) ?? null)
  }, [org])
  useEffect(() => {
    ;(async () => {
      await load()
    })()
  }, [load])

  async function end(row: Row) {
    setBusy(true)
    const { error } = await createClient().rpc('club_end_player_login' as never, { p_player: row.player_id } as never)
    setBusy(false)
    setConfirming(null)
    setNote(error ? (/^[A-Z]/.test(error.message) ? error.message : "That didn't go through.") : `${row.name}'s login is ended. Their family has been told.`)
    await load()
  }

  if (!org || data === undefined) return <ScreenSkeleton />
  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col" data-player-logins>
      <AppBar title="Player logins" back="/more" />
      <Screen>
        <div className="stack px-3.5 pb-8 pt-4">
          {data === null ? (
            <p className="text-sm text-ink-2">Only the people who run the club see this.</p>
          ) : (
            <>
              <p className="text-sm text-ink-2">
                Players of 13 to 17 whose parent has given them their own login. They see their games, answer Going or Out and use the team chat. They can&apos;t pay, register, see contact details or message anyone privately.
              </p>
              {note && <p className="rounded-xl px-3.5 py-3 text-sm" style={{ background: 'var(--surface-2)' }} role="status" data-logins-note>{note}</p>}
              {data.logins.length === 0 ? (
                <p className="card p-5 text-center text-sm text-ink-2" data-logins-empty>No player has their own login yet. A parent starts it from their child&apos;s card.</p>
              ) : (
                <div className="card overflow-hidden">
                  {data.logins.map((r) => (
                    <div key={r.player_id} className="row min-h-[3rem] px-3.5 py-2" data-login-row={r.player_id}>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[0.9375rem] font-medium">{r.name}</span>
                        <span className="block truncate text-xs text-ink-3">{[r.team, r.status === 'waiting' ? 'waiting for a parent' : 'approved by a parent'].filter(Boolean).join(' · ')}</span>
                      </span>
                      <button onClick={() => setConfirming(r)} className="tap flex-none text-sm underline underline-offset-4" style={{ color: 'var(--no)' }} data-login-end-club>
                        End
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </Screen>
      {confirming && (
        <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" style={{ background: 'rgb(0 0 0 / 0.55)' }} role="dialog" aria-modal="true">
          <div className="w-full max-w-sm rounded-t-2xl p-5 sm:rounded-2xl" style={{ background: 'var(--paper)', color: 'var(--ink)' }}>
            <h2 className="display text-[1.375rem] leading-tight">End {confirming.name}&apos;s login?</h2>
            <p className="mt-1 text-sm text-ink-2">It stops at once on every phone. Their parent keeps everything and can set it up again.</p>
            <button onClick={() => void end(confirming)} disabled={busy} className="mt-4 w-full rounded-xl px-4 py-3 font-semibold disabled:opacity-50" style={{ background: 'var(--no)', color: 'var(--no-ink)' }} data-confirm-end>
              {busy ? 'Ending…' : 'End the login'}
            </button>
            <button onClick={() => setConfirming(null)} className="mt-2 w-full rounded-xl border px-4 py-3 font-medium" style={{ borderColor: 'var(--line)' }}>
              Keep it
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
