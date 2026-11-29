/**
 * Money, written one way everywhere: $15,996.00 — never $15996.00
 * (Joey's usability pass, 29 Nov 2026).
 *
 * Amounts are integer cents (CLAUDE.md, Payments). There were eleven little
 * helpers that glued a dollar sign to `toFixed(2)` and four Intl ones, and a
 * club's season total read as a phone number in half of them. Every screen,
 * email, receipt and share card formats through here; the SQL side uses
 * to_char(x, 'FM999,999,990.00') to the same end (0305).
 *
 * A CSV export is NOT formatted with `money`: a number cell stays a plain
 * number (`plainDollars`), or a spreadsheet reads "15,996.00" as text.
 */
const formatters = new Map<string, Intl.NumberFormat>()

function formatter(currency: string): Intl.NumberFormat {
  const code = (currency || 'aud').toUpperCase()
  let f = formatters.get(code)
  if (!f) {
    f = new Intl.NumberFormat('en-AU', { style: 'currency', currency: code })
    formatters.set(code, f)
  }
  return f
}

/** $15,996.00 (Australian dollars unless told otherwise). */
export function money(cents: number, currency: string = 'aud'): string {
  return formatter(currency).format((cents ?? 0) / 100)
}

/** $1,250 where there are no cents, $1,250.50 where there are — for a price on a card. */
export function moneyShort(cents: number, currency: string = 'aud'): string {
  return money(cents, currency).replace(/\.00$/, '')
}

/** 15996.00 — no symbol, no separators: a CSV cell, or the value of a field somebody types into. */
export function plainDollars(cents: number): string {
  return ((cents ?? 0) / 100).toFixed(2)
}
