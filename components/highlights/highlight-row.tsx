import Link from 'next/link'
import { clock, kindWord, reactionWord } from '@/lib/highlights/clip'
import type { HiddenHighlight, Highlight } from '@/lib/highlights/types'

/** One highlight in a list: what it is, the game, and where it is up to with the coach. */
export function HighlightRow({ h, showPlayer = false }: { h: Highlight | HiddenHighlight; showPlayer?: boolean }) {
  if ('hidden' in h && h.hidden === true && !('source' in h)) {
    return (
      <Link href={`/highlights/${h.id}`} className="row min-h-[3rem] px-3.5 py-2" data-highlight-row={h.id} data-highlight-hidden>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[0.9375rem] font-medium">{kindWord(h.kind)}</span>
          <span className="block truncate text-xs text-ink-3">Hidden by your coach{h.hidden_reason ? `: ${h.hidden_reason}` : ''}</span>
        </span>
        <span className="flex-none text-lg text-ink-3" aria-hidden>›</span>
      </Link>
    )
  }
  const x = h as Highlight
  const state = x.hidden ? 'Hidden' : x.feedback.length > 0 ? 'Coach feedback' : x.reaction ? reactionWord(x.reaction) : x.reviewed ? 'Watched by coach' : 'Waiting for coach'
  return (
    <Link href={`/highlights/${x.id}`} className="row min-h-[3rem] px-3.5 py-2" data-highlight-row={x.id}>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[0.9375rem] font-medium">
          {showPlayer ? `${x.player} · ` : ''}{kindWord(x.kind)}{x.minute != null ? ` · ${x.minute}'` : ''}
        </span>
        <span className="block truncate text-xs text-ink-3">
          {[x.event?.title, clock(x.duration_ms), x.shared_with_team ? 'shared with the team' : null].filter(Boolean).join(' · ')}
        </span>
      </span>
      <span
        className="flex-none rounded-full px-2.5 py-1 text-xs font-semibold"
        style={x.feedback.length > 0 || x.reaction ? { background: 'var(--yes-bg)', color: 'var(--yes)' } : { background: 'var(--surface-2)', color: 'var(--ink-2)' }}
        data-highlight-state
      >
        {state}
      </span>
      <span className="flex-none text-lg text-ink-3" aria-hidden>›</span>
    </Link>
  )
}
