import { NextResponse } from 'next/server'
import { createClient, getUserId } from '@/lib/supabase/server'
import { toCsv, csvHeaders } from '@/lib/csv'
import { supplierTable, type SupplierRow } from '@/lib/kit'

/**
 * The supplier's file for a kit order (hiro item 10; 0368) — "ready for
 * Libero Apparel". `?order=<id>` is an order as it was sent; without it, what
 * is new since the last one, marked NOT SENT. One row per line of the order;
 * the columns are `SUPPLIER_COLUMNS` in lib/kit.ts, printed on the Kit screen
 * and in docs/KIT_ORDERS.md.
 *
 * Authorisation is the database's: `kit_supplier_rows` refuses anyone but
 * the people who run the club's kit, and a club without the switch.
 */
export async function GET(request: Request) {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  const url = new URL(request.url)
  const academyId = url.searchParams.get('academyId')
  const order = url.searchParams.get('order')
  if (!academyId) return NextResponse.json({ error: 'Which club?' }, { status: 400 })

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('kit_supplier_rows' as never, { p_academy: academyId, ...(order ? { p_order: order } : {}) } as never)
  if (error) return NextResponse.json({ error: error.message }, { status: error.code === '42501' ? 403 : 500 })
  const file = data as unknown as { club: string; reference: string; rows: SupplierRow[] }
  const today = new Date().toISOString().slice(0, 10)
  const name = file.reference === 'NOT SENT' ? `kit-order-not-sent-${today}.csv` : `kit-order-${file.reference}.csv`
  return new NextResponse(toCsv(supplierTable(file.rows ?? [])), { headers: csvHeaders(name) })
}
