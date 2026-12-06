'use client'

import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'

type Row = { id: string; created_at: string; name: string; email: string; message: string; handled_at: string | null }
const when = (iso: string) => new Date(iso).toLocaleString('en-AU', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

/** Messages from the public /support form (0336). Platform admins only: the policy returns nothing to anyone else. */
export function ContactInbox() {
  const [rows, setRows] = useState<Row[] | null>(null)
  const [showDone, setShowDone] = useState(false)
  const load = useCallback(async () => {
    const { data } = await createClient().from('contact_messages').select('id, created_at, name, email, message, handled_at').order('created_at', { ascending: false }).limit(100)
    setRows((data as Row[] | null) ?? [])
  }, [])
  useEffect(() => {
    ;(async () => {
      await load()
    })()
  }, [load])

  async function done(id: string, yes: boolean) {
    await createClient().rpc('handle_contact_message', { p_message: id, p_done: yes })
    await load()
  }

  if (!rows) return null
  const shown = rows.filter((r) => showDone || !r.handled_at)
  const line = { borderColor: 'var(--line)' }
  return (
    <div className="mt-7" data-contact-inbox>
      <div className="flex items-center justify-between">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-2">From the support page · {rows.filter((r) => !r.handled_at).length} waiting</h2>
        <label className="flex items-center gap-1.5 text-xs text-ink-3"><input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} /> show done</label>
      </div>
      {shown.length === 0 && <p className="mt-2 text-sm text-ink-3">Nothing waiting.</p>}
      <div className="mt-2 flex flex-col gap-2">
        {shown.map((r) => (
          <article key={r.id} className="rounded-xl border p-3" style={line} data-contact-message={r.id}>
            <p className="font-semibold">{r.name}</p>
            <p className="text-xs text-ink-3"><a href={`mailto:${r.email}`} className="underline underline-offset-2">{r.email}</a> · {when(r.created_at)}</p>
            <p className="mt-2 whitespace-pre-wrap text-sm text-ink-2">{r.message}</p>
            <button onClick={() => done(r.id, !r.handled_at)} className="mt-2 rounded-lg border px-2 py-1.5 text-xs" style={line}>{r.handled_at ? 'Not done' : 'Done'}</button>
          </article>
        ))}
      </div>
    </div>
  )
}
