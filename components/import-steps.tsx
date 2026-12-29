'use client'

import Link from 'next/link'

const KINDS = [
  { key: 'games', label: 'Games', href: '/admin/import' },
  { key: 'players', label: 'Players', href: '/admin/import/players' },
  { key: 'playfootball', label: 'PlayFootball', href: '/admin/import/playfootball' },
] as const
const STEPS = ['Upload', 'Check', 'Done'] as const

export type ImportKind = (typeof KINDS)[number]['key']

/**
 * Hiro item 4: every file a club brings in goes through the same one screen in
 * the same three steps — upload, check, done. This is the top of all three
 * importers: what is in the file (a draw, a roster, the club's PlayFootball
 * export), and where the person is. The switcher is there only before a file
 * is chosen: once somebody is checking columns, a link out is a way to lose
 * their work.
 */
export function ImportSteps({ kind, step }: { kind: ImportKind; step: 1 | 2 | 3 }) {
  return (
    <div className="mb-3" data-import-steps={step} data-import-kind={kind}>
      {step === 1 && (
        <nav aria-label="What is in the file" className="mb-3 flex gap-1.5" data-import-kinds>
          {KINDS.map((k) => (
            <Link
              key={k.key}
              href={k.href}
              aria-current={k.key === kind ? 'page' : undefined}
              className="min-w-fit flex-1 rounded-md border px-3 py-2 text-center text-sm font-semibold"
              style={k.key === kind ? { background: 'var(--brand)', color: 'var(--brand-ink)', borderColor: 'var(--brand)' } : { borderColor: 'var(--line)' }}
              data-import-kind-link={k.key}
            >
              {k.label}
            </Link>
          ))}
        </nav>
      )}
      <ol className="flex items-center gap-2 text-xs" aria-label="Steps">
        {STEPS.map((s, i) => {
          const n = i + 1
          const state = n < step ? 'done' : n === step ? 'now' : 'next'
          return (
            <li key={s} className="flex min-w-0 flex-1 flex-col gap-1" aria-current={state === 'now' ? 'step' : undefined} data-import-step={state}>
              <span className="h-1 rounded-full" style={{ background: state === 'next' ? 'var(--line)' : 'var(--brand)' }} />
              <span className={state === 'next' ? 'text-ink-3' : 'font-semibold'}>{n}. {s}</span>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
