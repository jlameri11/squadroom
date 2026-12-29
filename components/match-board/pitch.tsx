'use client'

/**
 * The pitch's pieces, shared by the live match board (hiro item 25) and the
 * line-up planner (item 27): a player's chip and the pitch's lines. Where a
 * player stands comes from `slotsFor` / `FORMATIONS` in
 * lib/match-board/derive.ts, so a shape planned on Thursday is the shape the
 * board opens with on Saturday.
 */
export function Chip({ id, name, number, where, selected, hot, badge, under, yellow, dim, mark, onTap, dragProps }: {
  id: string; name: string; number: number | string | null; where: 'on' | 'bench'; selected: boolean; hot: boolean
  badge: string | null; under?: string | null; yellow: boolean; dim?: boolean
  /** The planner's private flag on a player (a family said no, a card to serve): a dot, staff only. */
  mark?: 'no' | 'maybe' | null
  onTap: () => void; dragProps: Record<string, unknown>
}) {
  const ring = selected ? 'var(--brand)' : hot ? 'var(--accent)' : 'transparent'
  return (
    <button type="button" onClick={(e) => { e.stopPropagation(); onTap() }} {...dragProps}
      data-chip={id} data-where={where} data-drop={`player:${id}`} data-hot={hot ? '' : undefined} aria-pressed={selected}
      aria-label={`${typeof number === 'number' ? `${number} ` : ''}${name}, ${where === 'on' ? 'on the pitch' : 'on the bench'}${badge ? `, ${badge.replace("'", '')} minutes` : ''}${hot ? ', longest on' : ''}`}
      className="flex w-[3.9rem] select-none flex-col items-center rounded-xl" style={{ touchAction: 'none', opacity: dim ? 0.35 : 1 }}>
      <span className="relative grid h-11 w-11 place-items-center rounded-full text-sm font-bold tabular-nums"
        style={{
          background: selected ? 'var(--brand)' : 'var(--surface)', color: selected ? 'var(--brand-ink)' : 'var(--ink)',
          boxShadow: `0 0 0 3px ${ring}, 0 0 0 1px var(--edge)`,
        }}>
        {number ?? name[0]}
        {badge && (
          <span className="absolute -right-2 -top-1.5 rounded-full px-1 text-[0.625rem] font-bold leading-4 tabular-nums"
            style={hot ? { background: 'var(--accent)', color: 'var(--accent-ink)' } : { background: 'var(--ink)', color: 'var(--surface)' }} data-chip-minutes>{badge}</span>
        )}
        {mark && <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2" style={{ background: mark === 'no' ? 'var(--no)' : 'var(--accent)', borderColor: 'var(--surface)' }} data-chip-mark={mark} aria-hidden />}
        {yellow && <span className="absolute -bottom-0.5 -left-1 h-3.5 w-2.5 rounded-[2px] border" style={{ background: 'var(--card-yellow)', borderColor: 'var(--surface)' }} aria-hidden />}
      </span>
      <span className="mt-0.5 block w-full truncate text-center text-[0.6875rem] font-semibold leading-tight" style={where === 'on' ? { color: 'var(--pitch-ink)' } : undefined}>{name}</span>
      {under && <span className="block w-full truncate text-center text-[0.625rem] leading-tight text-ink-3">{under}</span>}
    </button>
  )
}

export function PitchLines() {
  const c = 'var(--pitch-line)'
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 opacity-50">
      <div className="absolute inset-x-0 top-1/2 border-t" style={{ borderColor: c }} />
      <div className="absolute left-1/2 top-1/2 h-16 w-16 -translate-x-1/2 -translate-y-1/2 rounded-full border" style={{ borderColor: c }} />
      <div className="absolute bottom-0 left-1/2 h-[13%] w-[46%] -translate-x-1/2 border border-b-0" style={{ borderColor: c }} />
      <div className="absolute left-1/2 top-0 h-[13%] w-[46%] -translate-x-1/2 border border-t-0" style={{ borderColor: c }} />
    </div>
  )
}
