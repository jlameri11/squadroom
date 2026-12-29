'use client'

import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { CLUB_EMAIL_KINDS, DEFAULT_CLUB_EMAILS, MERGE_FIELDS, type ClubEmailKind } from '@/lib/mail/club-templates'

type Saved = Partial<Record<ClubEmailKind, { subject: string; body: string }>>

/**
 * The club's own wording for the six emails a trial sends (hiro item 8,
 * 0361): invite, confirmed, unsuccessful, offer, reminder, accepted. Each
 * starts from the standard wording, can be reworded, previewed with the
 * club's crest and colour, and put back.
 */
export function EmailTemplates({ academyId }: { academyId: string }) {
  const [saved, setSaved] = useState<Saved | null>(null)
  const [kind, setKind] = useState<ClubEmailKind | null>(null)
  const [subject, setSubject] = useState('')
  const [body, setBody] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [preview, setPreview] = useState<{ subject: string; html: string } | null>(null)

  const load = useCallback(async () => {
    const { data } = await createClient().rpc('email_templates' as never, { p_academy: academyId } as never)
    const s = (data as unknown as Saved | null) ?? {}
    setSaved(s)
    return s
  }, [academyId])

  useEffect(() => {
    ;(async () => {
      await load()
    })()
  }, [load])

  function open(k: ClubEmailKind, from: Saved | null = saved) {
    const t = from?.[k] ?? DEFAULT_CLUB_EMAILS[k]
    setKind(k)
    setSubject(t.subject)
    setBody(t.body)
    setError(null)
    setNote(null)
    setPreview(null)
  }

  async function save() {
    if (!kind) return
    setBusy(true)
    setError(null)
    setNote(null)
    const { error } = await createClient().rpc('save_email_template' as never, { p_academy: academyId, p_kind: kind, p_subject: subject, p_body: body } as never)
    setBusy(false)
    if (error) return setError(error.message)
    await load()
    setNote('Saved. This is what families get from now on.')
  }

  async function reset() {
    if (!kind) return
    setBusy(true)
    setError(null)
    const { error } = await createClient().rpc('reset_email_template' as never, { p_academy: academyId, p_kind: kind } as never)
    setBusy(false)
    if (error) return setError(error.message)
    const s = await load()
    open(kind, s)
    setNote('Back to the standard wording.')
  }

  async function show() {
    if (!kind) return
    setBusy(true)
    setError(null)
    const res = await fetch('/api/offers/preview', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ academyId, kind, subject, body }) })
    const out = await res.json().catch(() => ({}))
    setBusy(false)
    if (!res.ok) return setError(out.error ?? 'Could not draw the preview.')
    setPreview(out)
  }

  if (saved === null) return null
  const meta = kind ? CLUB_EMAIL_KINDS.find((k) => k.kind === kind)! : null
  const childInSubject = /\{\{\s*child/i.test(subject)

  return (
    <section data-email-templates>
      <h2 className="font-semibold">Trial and offer emails</h2>
      <p className="mt-0.5 text-sm text-ink-2">
        What families are emailed when you invite, confirm, decline or offer a place, with your crest and colour. Each
        also gets a short message in the app.
      </p>
      <ul className="mt-2 flex flex-wrap gap-1.5">
        {CLUB_EMAIL_KINDS.map((k) => (
          <li key={k.kind}>
            <button
              onClick={() => open(k.kind)}
              aria-pressed={kind === k.kind}
              className="min-w-fit rounded-full border px-3 py-1.5 text-xs font-semibold"
              style={kind === k.kind ? { borderColor: 'var(--brand)', background: 'var(--brand-faint)', color: 'var(--brand-text)' } : { borderColor: 'var(--line)', color: 'var(--ink-2)' }}
              data-template-kind={k.kind}
            >
              {k.label}
              {saved[k.kind] ? ' · yours' : ''}
            </button>
          </li>
        ))}
      </ul>

      {kind && meta && (
        <div className="mt-2" data-template-editor={kind}>
          <p className="text-xs text-ink-3">
            {meta.when} {saved[kind] ? 'You have reworded this one.' : 'This is the standard wording.'}
          </p>
          <label className="mt-2 block text-sm">
            <span className="text-ink-2">Subject</span>
            <input value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={150} className="mt-0.5 w-full rounded-lg border border-[var(--line)] p-2" data-template-subject />
          </label>
          {childInSubject && (
            <p className="mt-1 text-xs" style={{ color: 'var(--no)' }} data-template-subject-warning>
              Keep the child&apos;s name out of the subject line: it can show on a lock screen. Use it in the message.
            </p>
          )}
          <label className="mt-2 block text-sm">
            <span className="text-ink-2">Message</span>
            <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={10} className="mt-0.5 w-full rounded-lg border border-[var(--line)] p-2 text-sm" data-template-body />
          </label>
          <p className="mt-1 text-xs text-ink-3">
            Filled in for each family:{' '}
            {MERGE_FIELDS.map((f, i) => (
              <span key={f.key}>
                {i > 0 ? ', ' : ''}
                <button type="button" onClick={() => setBody(`${body}{{${f.key}}}`)} className="underline underline-offset-2" title={f.what} aria-label={`Add ${f.what} to the message`}>
                  {`{{${f.key}}}`}
                </button>
              </span>
            ))}
            .
          </p>

          {error && <p className="mt-2 rounded-lg p-2.5 text-sm" style={{ background: 'var(--no-bg)', color: 'var(--no)' }} role="alert">{error}</p>}
          {note && <p className="mt-2 rounded-lg p-2.5 text-sm" style={{ background: 'var(--yes-bg)', color: 'var(--yes)' }} data-template-note>{note}</p>}

          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button onClick={save} disabled={busy || childInSubject || subject.trim().length < 3 || body.trim().length < 10} className="min-w-fit rounded-xl px-4 py-2.5 text-sm font-semibold text-brand-ink disabled:opacity-50" style={{ background: 'var(--brand)' }} data-template-save>
              Save
            </button>
            <button onClick={show} disabled={busy} className="min-w-fit rounded-xl border px-4 py-2.5 text-sm font-semibold disabled:opacity-50" style={{ borderColor: 'var(--line)' }} data-template-preview>
              Preview
            </button>
            {saved[kind] && (
              <button onClick={reset} disabled={busy} className="tap text-sm underline underline-offset-2 text-ink-2" data-template-reset>
                Reset to the standard wording
              </button>
            )}
          </div>

          {preview && (
            <div className="mt-3" data-template-preview-pane>
              <p className="text-xs text-ink-3">
                As a family gets it (the names are made up). Subject: <b>{preview.subject}</b>
              </p>
              <iframe title="Email preview" srcDoc={preview.html} sandbox="" className="mt-1 h-[28rem] w-full rounded-lg border" style={{ borderColor: 'var(--line)', background: 'var(--surface-2)' }} />
            </div>
          )}
        </div>
      )}
    </section>
  )
}
