'use client'

import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { CONDUCT_AUDIENCES, starterConduct, type ConductAudience } from '@/lib/conduct-starter'

type Doc = {
  id: string
  audience: ConductAudience
  title: string
  body: string
  version: number
  live_at: string
  retired_at: string | null
  signed: number
}

const day = (iso: string) => new Date(iso).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' })

/**
 * The club writes its Code of Conduct (hiro item 9, 0364): a title and plain
 * text with paragraphs — one for everyone, or separate ones for parents,
 * players and coaches. Publishing makes a new version; the one before it is
 * kept, with everyone who signed it still pointing at it.
 */
export function ConductEditor({ academyId }: { academyId: string }) {
  const [docs, setDocs] = useState<Doc[] | null>(null)
  const [audience, setAudience] = useState<ConductAudience>('everyone')
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [older, setOlder] = useState(false)

  const load = useCallback(async () => {
    const { data } = await createClient().rpc('conduct_documents' as never, { p_academy: academyId } as never)
    const list = ((data as unknown as { documents?: Doc[] } | null)?.documents ?? []) as Doc[]
    setDocs(list)
    return list
  }, [academyId])

  const live = (list: Doc[] | null, a: ConductAudience) => (list ?? []).find((d) => d.audience === a && !d.retired_at) ?? null

  function show(list: Doc[] | null, a: ConductAudience) {
    const cur = live(list, a)
    setAudience(a)
    setTitle(cur?.title ?? '')
    setBody(cur?.body ?? '')
    setNote(null)
    setError(null)
    setOlder(false)
  }

  useEffect(() => {
    ;(async () => {
      const list = await load()
      show(list, 'everyone')
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load])

  const current = live(docs, audience)
  const dirty = title.trim() !== (current?.title ?? '') || body.trim() !== (current?.body ?? '')
  const past = (docs ?? []).filter((d) => d.audience === audience && d.retired_at)

  async function publish() {
    setBusy(true)
    setError(null)
    setNote(null)
    const { data, error } = await createClient().rpc('publish_conduct' as never, { p_academy: academyId, p_audience: audience, p_title: title, p_body: body } as never)
    setBusy(false)
    if (error) return setError(error.message)
    const r = data as unknown as { version: number; changed: boolean }
    const list = await load()
    show(list, audience)
    setNote(r.changed ? `Version ${r.version} is live. New registrations sign this one; earlier signatures keep the version they signed.` : 'Nothing changed, so it is still the same version.')
  }

  async function retire() {
    setBusy(true)
    setError(null)
    const { error } = await createClient().rpc('retire_conduct' as never, { p_academy: academyId, p_audience: audience } as never)
    setBusy(false)
    if (error) return setError(error.message)
    const list = await load()
    show(list, audience)
    setNote(audience === 'everyone' ? 'Nobody is asked to sign it now.' : 'They sign the one for everyone now.')
  }

  if (docs === null) return null
  const who = CONDUCT_AUDIENCES.find((a) => a.key === audience)!

  return (
    <section data-conduct-editor>
      <h2 className="font-semibold">Code of Conduct</h2>
      <p className="mt-0.5 text-sm text-ink-2">
        Signed with a typed name on every registration. Publishing a change makes a new version; nobody&apos;s earlier
        signature is altered.
      </p>

      <div className="mt-2 flex flex-wrap gap-1.5" role="tablist" aria-label="Who signs it">
        {CONDUCT_AUDIENCES.map((a) => {
          const has = live(docs, a.key)
          return (
            <button
              key={a.key}
              role="tab"
              aria-selected={audience === a.key}
              onClick={() => show(docs, a.key)}
              className="min-w-fit rounded-full border px-3 py-1.5 text-xs font-semibold"
              style={audience === a.key ? { borderColor: 'var(--brand)', background: 'var(--brand-faint)', color: 'var(--brand-text)' } : { borderColor: 'var(--line)', color: 'var(--ink-2)' }}
              data-conduct-audience={a.key}
            >
              {a.label}
              {has ? ` · v${has.version}` : ''}
            </button>
          )
        })}
      </div>
      <p className="mt-1.5 text-xs text-ink-3">
        {who.who}
        {current ? ` Version ${current.version}, live since ${day(current.live_at)}, signed ${current.signed} ${current.signed === 1 ? 'time' : 'times'}.` : ' Nothing written yet.'}
      </p>

      <label className="mt-2 block text-sm">
        <span className="text-ink-2">Title</span>
        <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} className="mt-0.5 w-full rounded-lg border border-[var(--line)] p-2" data-conduct-title />
      </label>
      <label className="mt-2 block text-sm">
        <span className="text-ink-2">The words (a blank line starts a new paragraph)</span>
        <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={10} className="mt-0.5 w-full rounded-lg border border-[var(--line)] p-2 text-sm" data-conduct-body />
      </label>
      {!current && !body.trim() && (
        <button
          onClick={async () => {
            const { data } = await createClient().from('academies').select('name').eq('id', academyId).maybeSingle()
            const s = starterConduct(audience, data?.name ?? '')
            setTitle(s.title)
            setBody(s.body)
          }}
          className="tap mt-1 text-sm underline underline-offset-2"
          style={{ color: 'var(--brand-text)' }}
          data-conduct-starter
        >
          Start from general wording
        </button>
      )}
      {!current && (
        <p className="mt-1 text-xs text-ink-3">The general wording is a starting point, not your club&apos;s or your association&apos;s policy. Read it and make it yours before publishing.</p>
      )}

      {error && <p className="mt-2 rounded-lg p-2.5 text-sm" style={{ background: 'var(--no-bg)', color: 'var(--no)' }} role="alert">{error}</p>}
      {note && <p className="mt-2 rounded-lg p-2.5 text-sm" style={{ background: 'var(--yes-bg)', color: 'var(--yes)' }} data-conduct-note>{note}</p>}

      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button
          onClick={publish}
          disabled={busy || !dirty || title.trim().length < 3 || body.trim().length < 20}
          className="min-w-fit rounded-xl px-4 py-2.5 text-sm font-semibold text-brand-ink disabled:opacity-50"
          style={{ background: 'var(--brand)' }}
          data-conduct-publish
        >
          {busy ? 'Publishing…' : current ? `Publish version ${current.version + 1}` : 'Publish'}
        </button>
        {current && (
          <button onClick={retire} disabled={busy} className="tap text-sm underline underline-offset-2 text-ink-2" data-conduct-retire>
            {audience === 'everyone' ? 'Stop asking for it' : 'Stop keeping a separate one'}
          </button>
        )}
      </div>

      {past.length > 0 && (
        <div className="mt-2">
          <button onClick={() => setOlder(!older)} className="tap text-sm underline underline-offset-2 text-ink-2" aria-expanded={older}>
            {older ? 'Hide earlier versions' : `Earlier versions (${past.length})`}
          </button>
          {older && (
            <ul className="mt-1.5 flex flex-col gap-1.5 text-sm" data-conduct-history>
              {past.map((d) => (
                <li key={d.id} className="rounded-lg border border-[var(--line)] p-2.5">
                  <b>
                    Version {d.version} · {d.title}
                  </b>
                  <span className="block text-xs text-ink-3">
                    {day(d.live_at)} to {d.retired_at ? day(d.retired_at) : 'now'} · signed {d.signed} {d.signed === 1 ? 'time' : 'times'}
                  </span>
                  <p className="mt-1 max-h-32 overflow-y-auto whitespace-pre-wrap text-xs text-ink-2">{d.body}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  )
}
