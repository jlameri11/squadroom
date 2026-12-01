/**
 * /c/{slug}/follow.webmanifest?team={entry} — what "Add to Home Screen" reads
 * when a follower has to install the page before an iPhone will let it show a
 * notification (0327). The site's own manifest starts at "/", which for
 * somebody with no account is the sign-in screen; this one starts on the team
 * they were looking at. `follow-push.tsx` points the page's manifest link here
 * only on an iPhone that is not yet installed.
 *
 * Built from the address alone: no read, no cookie, nothing about anybody.
 */
export async function GET(request: Request, ctx: { params: Promise<{ slug: string }> }) {
  const { slug } = await ctx.params
  const team = (new URL(request.url).searchParams.get('team') ?? '').toLowerCase()
  if (!/^[a-z0-9][a-z0-9-]{0,80}$/.test(slug) || !/^[0-9a-f-]{36}$/.test(team)) {
    return new Response('Not found', { status: 404 })
  }
  const start = `/c/${slug}?team=${team}`
  return Response.json(
    {
      id: start,
      name: 'Squadroom',
      short_name: 'Squadroom',
      start_url: start,
      scope: '/',
      display: 'standalone',
      background_color: '#101012',
      theme_color: '#101012',
      icons: [
        { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
        { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
        { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      ],
    },
    { headers: { 'Content-Type': 'application/manifest+json', 'Cache-Control': 'public, max-age=300' } }
  )
}
