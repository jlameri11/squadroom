/**
 * A club's own domain (hiro item 36; 0486–0487): what `proxy.ts` does with a
 * request that arrives on a host that is not Squadroom's. No imports, so a
 * suite checks the decisions directly.
 *
 * Netlify serves ONE site; a club's domain is an alias of it (added by hand
 * in Netlify — docs/CLUB_SITE.md). The host says which club:
 * `public_club_by_domain(host)` answers a slug only for a domain whose DNS
 * record was seen and whose club has its website on.
 */
export const CLUB_SITE_PATHS = ['teams', 'fixtures', 'ladders', 'news', 'sponsors', 'about']

/** Squadroom's own hosts: the site itself, Netlify's deploy addresses, a developer's machine. */
export function isOwnHost(host: string, siteUrl: string | undefined): boolean {
  const h = host.toLowerCase().split(':')[0]
  if (!h || h === 'localhost' || h === '127.0.0.1' || h === '[::1]') return true
  if (h.endsWith('.netlify.app') || h.endsWith('.netlify.live')) return true
  try {
    if (siteUrl && new URL(siteUrl).hostname.toLowerCase() === h) return true
  } catch {
    /* an unreadable site address owns nothing */
  }
  return false
}

export type DomainDecision =
  | { kind: 'pass' }
  /** Serve the club's page for this path without changing the address bar. */
  | { kind: 'rewrite'; path: string }
  /** Send the reader to Squadroom's own address (accounts live there). */
  | { kind: 'redirect'; path: string }

/**
 * A request on a club's domain. `/` and the site's sections are the club's
 * pages; a path that already names the club passes; Register and everything
 * else that is the app goes to Squadroom's own address, where an account can
 * be made and a session lives.
 */
export function decideForClubDomain(pathname: string, slug: string): DomainDecision {
  const segs = pathname.split('/').filter(Boolean)
  if (segs.length === 0) return { kind: 'rewrite', path: `/${slug}` }
  // Next's own files, the public folder, and anything with an extension.
  if (segs[0] === '_next' || /\.[a-z0-9]{2,5}$/i.test(segs[segs.length - 1])) return { kind: 'pass' }
  if (segs[0] === slug) {
    if (segs.length === 1 || CLUB_SITE_PATHS.includes(segs[1])) return { kind: 'pass' }
    return { kind: 'redirect', path: pathname }
  }
  if (CLUB_SITE_PATHS.includes(segs[0])) return { kind: 'rewrite', path: `/${slug}${pathname}` }
  if (segs[0] === 'register') return { kind: 'redirect', path: `/${slug}/register` }
  // The league's public pages a fixture or a ladder links to are public and cookie-less: served here too.
  if (segs[0] === 'c') return { kind: 'pass' }
  if (segs[0] === 'api' && segs[1] === 'sponsor-seen') return { kind: 'pass' }
  return { kind: 'redirect', path: pathname }
}

/** The DNS record a club adds, and what the check accepts. */
export function dnsSteps(domain: string, target: string): { record: 'CNAME' | 'A'; name: string; value: string; note: string } {
  const labels = domain.split('.')
  // yourclub.com.au and yourclub.com are bare domains; www.yourclub.com.au is not.
  const bare = labels.length === 2 || (labels.length === 3 && labels[1].length <= 3 && labels[2].length === 2)
  return bare
    ? { record: 'A', name: '@', value: '75.2.60.5', note: `A bare domain cannot take a CNAME. Add an A record for ${domain} to Netlify's load balancer, or use www.${domain} with a CNAME instead.` }
    : { record: 'CNAME', name: labels[0], value: target, note: `In your domain's DNS settings, add a CNAME record for "${labels[0]}" that points to ${target}.` }
}
