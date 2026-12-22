/**
 * A CSV, written once for the exports that need one (kit orders, Xero,
 * compliance). No imports, so a suite can use it directly.
 *
 * A cell that starts like a formula is one, to a spreadsheet (security pass,
 * A-10): a name of =HYPERLINK(…) would run on the Registrar's computer. A
 * leading apostrophe makes it text; a plain number is left alone.
 */
export type Cell = string | number | null | undefined

export function csvCell(v: Cell): string {
  const raw = v == null ? '' : String(v)
  const s = typeof v !== 'number' && /^[=+\-@\t\r]/.test(raw) && !/^[-+]?\d[\d.,]*$/.test(raw) ? `'${raw}` : raw
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function toCsv(rows: Cell[][]): string {
  return rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n'
}

/** Integer cents as dollars with two places, for a number cell. */
export function csvDollars(cents: number): string {
  return (cents / 100).toFixed(2)
}

export function csvHeaders(filename: string): Record<string, string> {
  return {
    'content-type': 'text/csv; charset=utf-8',
    'content-disposition': `attachment; filename="${filename.replace(/[^A-Za-z0-9._-]+/g, '-')}"`,
    'cache-control': 'no-store',
  }
}
