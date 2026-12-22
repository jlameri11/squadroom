import { NextResponse } from 'next/server'
import { createClient, getUserId } from '@/lib/supabase/server'
import { toCsv, csvHeaders } from '@/lib/csv'
import { complianceTable, type ExportRow } from '@/lib/compliance'

/**
 * The compliance list for the association (hiro item 12; 0373): everyone
 * who needs a check, with their roles and teams, the check's number, expiry
 * and state, who verified it and when, and when they were last reminded.
 * Authorisation is the database's (`compliance_export`: owners, admins, the
 * President, the Secretary, the Welfare officer; the club's switch).
 */
export async function GET(request: Request) {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  const academyId = new URL(request.url).searchParams.get('academyId')
  if (!academyId) return NextResponse.json({ error: 'Which club?' }, { status: 400 })
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('compliance_export' as never, { p_academy: academyId } as never)
  if (error) return NextResponse.json({ error: error.message }, { status: error.code === '42501' ? 403 : 500 })
  const file = data as unknown as { club: string; licences_on: boolean; rows: ExportRow[] }
  const today = new Date().toISOString().slice(0, 10)
  return new NextResponse(toCsv(complianceTable(file.club, file.rows ?? [], file.licences_on)), { headers: csvHeaders(`compliance-${today}.csv`) })
}
