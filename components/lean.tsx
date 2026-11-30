'use client'

import type { ReactNode } from 'react'
import { useSimple } from '@/lib/simple'

/**
 * Three small wrappers for a screen that is drawn on the server and so
 * cannot ask which app the phone is showing (lib/simple.ts).
 *
 *   <FullOnly>  only in the app that is live today
 *   <LeanOnly>  only in the lean app
 *   <LeanFold>  as it is in the full app; in the lean app, one line that opens
 */
export function FullOnly({ children }: { children: ReactNode }) {
  return useSimple() ? null : <>{children}</>
}

export function LeanOnly({ children }: { children: ReactNode }) {
  return useSimple() ? <>{children}</> : null
}

export function LeanFold({ title, children }: { title: string; children: ReactNode }) {
  if (!useSimple()) return <>{children}</>
  return (
    <details className="mt-4 rounded-xl border" style={{ borderColor: 'var(--line)' }} data-lean-fold={title}>
      <summary className="cursor-pointer px-3.5 py-3 text-sm font-semibold" style={{ color: 'var(--brand-text)' }}>
        {title}
      </summary>
      <div className="px-3.5 pb-3.5">{children}</div>
    </details>
  )
}
