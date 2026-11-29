/**
 * "To answer", said quietly (Joey's usability pass, 29 Nov 2026).
 *
 * The solid orange pill is the product's loudest mark, and a parent's
 * Fixtures carried thirty of them down the right-hand edge — every row
 * shouting the same thing. This is the same pill and the same orange, as an
 * outline on a faint wash of itself: still the only colour on the row, still
 * clear what is owed, no longer a column of alarms. The solid pill stays for
 * counts (unread, Home's one orange card).
 */
export function ToAnswer({ children = 'To answer', className = '' }: { children?: React.ReactNode; className?: string }) {
  return (
    <span
      className={`pill ${className}`}
      data-to-answer
      style={{
        background: 'color-mix(in srgb, var(--accent) 10%, transparent)',
        color: 'var(--accent-text, var(--accent))',
        boxShadow: 'inset 0 0 0 1px color-mix(in srgb, var(--accent) 35%, transparent)',
        fontWeight: 600,
      }}
    >
      {children}
    </span>
  )
}
