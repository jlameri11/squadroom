import { NextResponse } from 'next/server'
import { createClient, getUserId } from '@/lib/supabase/server'
import { toCsv, csvHeaders } from '@/lib/csv'
import { xeroFiles, kindLabel, type XeroMapping, type XeroRows } from '@/lib/xero'

/**
 * A Xero import file for a date range (hiro item 11; 0370).
 * `?academyId=…&from=YYYY-MM-DD&to=YYYY-MM-DD&file=invoices|bank|bills`
 *
 * The rows and the mapping are the database's (`xero_rows`, `xero_mapping`:
 * the money role of an organisation that added the switch, nobody else);
 * the shaping is `lib/xero.ts`, the same function the screen's preview
 * calls. A kind of money with no account code or tax type stops the file —
 * Xero would refuse the import half-way through.
 */
export async function GET(request: Request) {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  const url = new URL(request.url)
  const academyId = url.searchParams.get('academyId')
  const from = url.searchParams.get('from') ?? ''
  const to = url.searchParams.get('to') ?? ''
  const file = url.searchParams.get('file')
  if (!academyId) return NextResponse.json({ error: 'Which club?' }, { status: 400 })
  if (file !== 'invoices' && file !== 'bank' && file !== 'bills') return NextResponse.json({ error: 'Which file?' }, { status: 400 })
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) return NextResponse.json({ error: 'Choose a first and a last day.' }, { status: 400 })

  const supabase = await createClient()
  const { data: rows, error } = await supabase.rpc('xero_rows' as never, { p_academy: academyId, p_from: from, p_to: to } as never)
  if (error) return NextResponse.json({ error: error.message }, { status: error.code === '42501' ? 403 : error.code === '22023' ? 400 : 500 })
  const { data: settings } = await supabase.rpc('xero_mapping' as never, { p_academy: academyId } as never)
  const mapping = ((settings as unknown as { mapping?: XeroMapping } | null)?.mapping ?? {}) as XeroMapping
  const files = xeroFiles(rows as unknown as XeroRows, mapping)
  if (files.missing.length > 0) {
    return NextResponse.json({ error: `Set an account code and a tax type first for: ${files.missing.map(kindLabel).join(', ')}.` }, { status: 409 })
  }
  return new NextResponse(toCsv(files[file]), { headers: csvHeaders(`xero-${file}-${from}-to-${to}.csv`) })
}
