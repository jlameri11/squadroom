import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import type { Database } from '@/lib/database.types'
import { decideForClubDomain, isOwnHost } from '@/lib/club-domain'

/**
 * Keeps the Supabase session fresh on every request.
 *
 * Named `proxy`, not `middleware`: Next 16 renamed the file convention and
 * the exported function. It runs on the Node runtime only — the edge runtime
 * is not supported here.
 *
 * Parents are meant never to sign in again after the coach approves them, so
 * silent refresh is not a nicety. If this stops working they get bounced to a
 * login screen that, by design, does not exist for them.
 */
/**
 * A club's own domain (hiro item 36; lib/club-domain.ts). The host → the
 * club, remembered for five minutes a server so a club's mailing list is one
 * lookup, not a thousand. A host nobody verified is remembered as nobody.
 */
const DOMAINS = new Map<string, { slug: string | null; at: number }>()
async function clubOfHost(host: string): Promise<string | null> {
  const key = host.toLowerCase().split(':')[0]
  const hit = DOMAINS.get(key)
  if (hit && Date.now() - hit.at < 300_000) return hit.slug
  let slug: string | null = null
  try {
    const res = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/rpc/public_club_by_domain`, {
      method: 'POST',
      headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, 'content-type': 'application/json' },
      body: JSON.stringify({ p_host: key }),
    })
    const answer = res.ok ? await res.json() : null
    slug = typeof answer === 'string' && answer ? answer : null
  } catch {
    return null // not remembered: asked again next time
  }
  if (DOMAINS.size > 500) DOMAINS.clear()
  DOMAINS.set(key, { slug, at: Date.now() })
  return slug
}

/** The paths that read the session on the server (the matcher's list before item 36). */
const SESSION_PATHS = ['/api', '/auth', '/join', '/join-competition', '/admin', '/settings', '/competitions', '/payments', '/scan', '/platform', '/start']

export async function proxy(request: NextRequest) {
  // A request on a host that is not Squadroom's own: a club's domain, or nobody's.
  const host = request.headers.get('host') ?? ''
  if (!isOwnHost(host, process.env.NEXT_PUBLIC_SITE_URL || process.env.SITE_URL || process.env.URL)) {
    const slug = await clubOfHost(host)
    const main = (process.env.NEXT_PUBLIC_SITE_URL || process.env.SITE_URL || process.env.URL || '').replace(/\/$/, '')
    // A domain nobody verified shows nothing of anybody's: Squadroom's own front page, on Squadroom's address.
    if (!slug) return main ? NextResponse.redirect(`${main}/for-clubs`, 307) : NextResponse.next({ request })
    const decision = decideForClubDomain(request.nextUrl.pathname, slug)
    if (decision.kind === 'rewrite') {
      const to = request.nextUrl.clone()
      to.pathname = decision.path
      return NextResponse.rewrite(to)
    }
    if (decision.kind === 'redirect' && main) return NextResponse.redirect(`${main}${decision.path}${request.nextUrl.search}`, 307)
    return NextResponse.next({ request })
  }
  // On Squadroom's own host only the paths that read the session on the server go any further.
  const path = request.nextUrl.pathname
  if (!SESSION_PATHS.some((p) => path === p || path.startsWith(`${p}/`))) return NextResponse.next({ request })

  let response = NextResponse.next({ request })

  const supabase = createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          for (const { name, value } of cookiesToSet) {
            request.cookies.set(name, value)
          }
          response = NextResponse.next({ request })
          for (const { name, value, options } of cookiesToSet) {
            response.cookies.set(name, value, options)
          }
        },
      },
    }
  )

  // Refreshes the token when it is near expiry and rewrites the cookies. Do
  // not remove: parents are meant never to see a sign-in screen again after
  // their coach approves them.
  //
  // getClaims rather than getUser. getUser calls Supabase on EVERY request,
  // and with each page doing the same that was two round trips to Sydney
  // before a single query ran. getClaims verifies the signature locally
  // against cached JWKS and still refreshes an expiring token.
  await supabase.auth.getClaims()

  return response
}

export const config = {
  /**
   * Deliberately NOT every request.
   *
   * This runs a token check against Supabase, which from Netlify's us-east-2
   * to a Sydney database costs about 300ms. It was running on every page, and
   * the pages that also checked for themselves paid it twice — 667ms to draw
   * a shell with no data in it.
   *
   * Home, chat and fixtures are now static shells whose data the browser
   * fetches directly, so none of them needs a server session and none of them
   * runs this. The browser's own client refreshes the token perfectly well;
   * this exists for the routes that genuinely read the session server-side —
   * the API handlers, the join flow, and the admin pages that still render
   * their data on the server.
   */
  /**
   * hiro item 36: two matchers. The first is the old list — the paths that
   * read the session on the server. The second is EVERY page request that
   * arrives on a host which is not Squadroom's own: a club's domain (an
   * alias of this one site in Netlify) has to be turned into that club's
   * pages. `missing` keeps it off Squadroom's own hosts, so a static shell
   * there is still served without this running at all. The hosts are
   * written out because a matcher must be a constant: when the site itself
   * gets an address of its own (NEEDS JOEY), add it here — until then such
   * a host only costs a pass through `isOwnHost`, which knows
   * NEXT_PUBLIC_SITE_URL. SESSION_PATHS above stays in step with the first
   * list.
   */
  matcher: [
    '/api/:path*',
    '/auth/:path*',
    '/join/:path*',
    '/join-competition/:path*',
    '/admin/:path*',
    '/settings/:path*',
    '/competitions/:path*',
    '/payments/:path*',
    '/scan/:path*',
    '/platform/:path*',
    '/start/:path*',
    {
      source: '/((?!_next/static|_next/image|favicon.ico).*)',
      missing: [
        { type: 'host', value: 'localhost(?::\\d+)?' },
        { type: 'host', value: '127\\.0\\.0\\.1(?::\\d+)?' },
        { type: 'host', value: '.*\\.netlify\\.app' },
        { type: 'host', value: '.*\\.netlify\\.live' },
      ],
    },
  ],
}
