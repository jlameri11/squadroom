import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { billingStripe, syncClubQuantities, type Db } from '@/lib/billing/server'

/**
 * Coach Pro for a team as a line on the club's own Squadroom bill (0521):
 * on, or off. For a club that already pays Squadroom — one bill, one way to
 * pay. Only the club's owners and Treasurer (a coach buying for their own
 * team still uses More → Coach Pro, a subscription of its own). The price is
 * the setting's; the request carries a team and on/off and nothing else.
 */
export async function POST(request: Request) {
  const s = billingStripe()
  if (!s.stripe) return NextResponse.json({ error: s.error }, { status: 503 })
  const body = (await request.json().catch(() => null)) as { teamId?: string; on?: boolean } | null
  const teamId = body?.teamId
  if (!teamId || !/^[0-9a-f-]{36}$/i.test(teamId)) return NextResponse.json({ error: 'Bad request' }, { status: 400 })

  const supabase = (await createClient()) as unknown as Db
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  const admin = createAdminClient() as unknown as Db
  const { data: team } = await admin.from('teams').select('id, academy_id, name').eq('id', teamId).maybeSingle()
  if (!team) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const { data: may } = await supabase.rpc('i_may_run_billing', { p_academy: team.academy_id })
  if (may !== true) return NextResponse.json({ error: 'Ask your club’s owner or Treasurer: they look after the Squadroom bill.' }, { status: 403 })

  const { data: action, error } = await admin.rpc('coach_pro_bill', { p_team: teamId, p_on: body?.on !== false, p_profile: auth.user.id })
  if (error) return NextResponse.json({ error: 'That did not save. Try again in a moment.' }, { status: 500 })
  if (action === 'no_bill') return NextResponse.json({ error: 'Your club is not paying Squadroom by subscription yet. Add Coach Pro from More → Coach Pro instead.' }, { status: 409 })
  if (action === 'already') return NextResponse.json({ error: `${team.name} already has Coach Pro.` }, { status: 409 })
  if (action === 'no_team' || action === 'not_on_bill') return NextResponse.json({ error: 'Coach Pro for that team is not on your club’s bill.' }, { status: 409 })
  const counted = await syncClubQuantities(s.stripe, admin, team.academy_id as string)
  return NextResponse.json({ ok: true, action, coach_pro_teams: counted?.coachPro ?? null })
}
