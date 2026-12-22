import { NextResponse } from 'next/server'
import { createClient, getUserId } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { clubMailContext } from '@/lib/mail/club-email'
import { siteUrl } from '@/lib/stripe/client'
import { CLUB_EMAIL_KINDS, renderClubEmail, SAMPLE_FIELDS, type ClubEmailKind } from '@/lib/mail/club-templates'

/**
 * A club's email as a family would get it (hiro item 8): the crest, the
 * colour and the wording being typed, filled with made-up people. Nothing
 * is sent. The club's owner and admins only — the database says who.
 */
export async function POST(request: Request) {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  const body = (await request.json().catch(() => null)) as { academyId?: string; kind?: string; subject?: string; body?: string } | null
  const kind = body?.kind as ClubEmailKind
  if (!body?.academyId || !CLUB_EMAIL_KINDS.some((k) => k.kind === kind)) return NextResponse.json({ error: 'Bad request' }, { status: 400 })
  const supabase = await createClient()
  const { data: mine } = await supabase.rpc('email_templates' as never, { p_academy: body.academyId } as never)
  if (mine === null) return NextResponse.json({ error: 'Only the club’s owner or an admin sees this.' }, { status: 403 })
  const { club, templates } = await clubMailContext(createAdminClient(), body.academyId)
  const typed = body.subject?.trim() && body.body?.trim() ? { subject: body.subject, body: body.body } : null
  const out = renderClubEmail({ kind, template: typed ?? templates[kind] ?? null, club, fields: SAMPLE_FIELDS, link: `${siteUrl()}/offer/example`, site: siteUrl() })
  return NextResponse.json(out)
}
