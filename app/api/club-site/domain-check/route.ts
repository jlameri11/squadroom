import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { resolveCname, resolve4 } from 'node:dns/promises'
import { createClient, getUserId } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { siteUrl } from '@/lib/site'
import { dnsSteps } from '@/lib/club-domain'

/**
 * "Check" for a club's own domain (hiro item 36; 0486): the server looks the
 * domain up in DNS and records what it found. A browser cannot say a domain
 * is verified — `record_club_domain_check` is the service role's alone, and
 * only a verified domain is ever routed (`public_club_by_domain`).
 *
 * Verified means: the domain's CNAME is this site's own host, or (a bare
 * domain) its A record is Netlify's load balancer. That proves the club
 * controls the domain's DNS and pointed it here. It does NOT make Netlify
 * answer for the domain: Joey adds the domain alias in Netlify by hand
 * (docs/CLUB_SITE.md) — this route never calls Netlify's API.
 *
 * Suites cannot own a domain: on localhost outside production the cookie
 * `squadroom-test-dns` stands in for the lookup ("cname:<host>", "a:<ip>" or
 * "none"), as the weather route's test cookie does.
 */
const NETLIFY_A = '75.2.60.5'

export async function POST(request: Request) {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  const body = (await request.json().catch(() => null)) as { academyId?: string; domainId?: string } | null
  if (!body?.academyId || !body.domainId) return NextResponse.json({ error: 'Which domain?' }, { status: 400 })

  // The caller's own session decides whether they may see this club's domains at all.
  const supabase = await createClient()
  const { data: site } = await supabase.rpc('club_site_admin' as never, { p_academy: body.academyId } as never)
  const domains = ((site as unknown as { domains?: { id: string; domain: string }[] } | null)?.domains ?? [])
  const row = domains.find((d) => d.id === body.domainId)
  if (!row) return NextResponse.json({ error: 'Only the people who run the club can check its domain.' }, { status: 403 })

  const target = new URL(siteUrl()).hostname.toLowerCase()
  const steps = dnsSteps(row.domain, target)
  let cname: string[] = []
  let a: string[] = []
  const jar = await cookies()
  const stub = process.env.NODE_ENV !== 'production' && /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(request.headers.get('host') ?? '') ? jar.get('squadroom-test-dns')?.value : undefined
  if (stub !== undefined) {
    if (stub.startsWith('cname:')) cname = [stub.slice(6)]
    else if (stub.startsWith('a:')) a = [stub.slice(2)]
  } else {
    cname = await resolveCname(row.domain).catch(() => [])
    a = await resolve4(row.domain).catch(() => [])
  }
  const cnameOk = cname.some((c) => c.toLowerCase().replace(/\.$/, '') === target)
  const aOk = a.includes(NETLIFY_A)
  const verified = cnameOk || aOk
  const result = verified
    ? `Found: ${cnameOk ? `CNAME → ${target}` : `A → ${NETLIFY_A}`}.`
    : cname.length || a.length
      ? `Found ${cname.length ? `CNAME → ${cname[0]}` : `A → ${a[0]}`}, which is not Squadroom. It should be ${steps.record} → ${steps.value}.`
      : `No ${steps.record} record found yet for ${row.domain}. A new record can take up to an hour to be seen.`

  const admin = createAdminClient()
  const { error } = await admin.rpc('record_club_domain_check' as never, { p_domain: row.id, p_verified: verified, p_result: result } as never)
  if (error) return NextResponse.json({ error: 'The check could not be saved.' }, { status: 500 })
  return NextResponse.json({ verified, result, record: steps })
}
