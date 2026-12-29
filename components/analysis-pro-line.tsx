'use client'

import Link from 'next/link'
import { paywallLine } from '@/lib/analysis-pro/rules'

/**
 * THE PAYWALL (Joey, 20 Dec 2026): "one calm line plus Upgrade on the locked
 * screen, never a pop-up; nothing core is ever locked."
 *
 * One line saying what is part of Analysis Pro, and one link. It opens
 * nothing by itself, covers nothing, and is only ever drawn in the place the
 * Analysis Pro thing would be — never over a fixture, a chat, an answer or
 * anything else a family already has. `href` is where Upgrade goes (the
 * child's Analysis Pro screen, where the price and the button are);
 * `note` replaces Upgrade with a plain line when there is nothing to buy
 * (not on sale yet; a child who is not theirs).
 */
export function AnalysisProLine({ name, what, href, note }: { name?: string | null; what?: string; href?: string; note?: string | null }) {
  return (
    <div className="card flex flex-wrap items-center gap-x-3 gap-y-2 px-3.5 py-3 text-sm" data-analysis-pro-line>
      <span className="min-w-0 flex-1 basis-48 text-ink-2">{paywallLine(name, what)}{note ? ` ${note}` : ''}</span>
      {href && !note && (
        <Link href={href} className="min-w-fit flex-none rounded-full border px-3 py-2 text-sm font-semibold" style={{ borderColor: 'var(--line)', color: 'var(--brand-text)' }} data-analysis-pro-upgrade>
          Upgrade
        </Link>
      )}
    </div>
  )
}
