import { load, loadTeamLink } from '../../load'
import { siteUrl } from '@/lib/site'

/**
 * /c/{slug}/calendar/{entry}.ics — one team's games as a calendar file
 * (0317; the simplicity rebuild: "add to calendar" from a shared link).
 *
 * Public on purpose and built only from the two public reads the page itself
 * makes: club names, field, times. No child, no person, no token, no cookie —
 * so the same file serves everybody who follows that team, and a cache may
 * keep it for a few minutes. Times are instants (UTC), which every calendar
 * shows in its owner's own clock; the venue's timezone is named for the ones
 * that ask.
 */
export const revalidate = 300

export async function GET(_request: Request, ctx: { params: Promise<{ slug: string; entry: string }> }) {
  const { slug, entry: raw } = await ctx.params
  const entryId = raw.replace(/\.ics$/i, '').toLowerCase()
  if (!/^[0-9a-f-]{36}$/.test(entryId)) return new Response('Not found', { status: 404 })

  const [centre, link] = await Promise.all([load(slug), loadTeamLink(slug)])
  const team = link?.entries.find((e) => e.id === entryId)
  // An unpublished competition, a wrong slug and a team that is not in it are one answer.
  if (!centre || !link || !team) return new Response('Not found', { status: 404 })

  const games = centre.fixtures.filter(
    (f) => (f.home_entry_id === entryId || f.away_entry_id === entryId) && f.starts_at && !['cancelled', 'bye'].includes(f.status)
  )
  const page = `${siteUrl()}/c/${slug}?${new URLSearchParams({ division: team.division, team: team.id }).toString()}`
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Squadroom//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${esc(`${team.name} — ${centre.competition.name}`)}`,
    `X-WR-TIMEZONE:${link.timezone}`,
  ]
  const stamp = ical(new Date())
  for (const f of games) {
    const start = new Date(f.starts_at as string)
    // The draw does not publish a game's length; an hour holds a junior game and its handshake.
    const end = new Date(start.getTime() + 60 * 60_000)
    const where = [f.field, f.venue].filter(Boolean).join(', ')
    lines.push(
      'BEGIN:VEVENT',
      `UID:${f.id}-${entryId}@squadroom.app`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${ical(start)}`,
      `DTEND:${ical(end)}`,
      `SUMMARY:${esc(`${f.home ?? 'TBC'} v ${f.away ?? 'TBC'}`)}`,
      ...(where ? [`LOCATION:${esc(where)}`] : []),
      `DESCRIPTION:${esc([centre.competition.name, [f.division, f.round].filter(Boolean).join(' · '), page].filter(Boolean).join('\n'))}`,
      f.status === 'postponed' ? 'STATUS:TENTATIVE' : 'STATUS:CONFIRMED',
      'END:VEVENT'
    )
  }
  lines.push('END:VCALENDAR')

  return new Response(fold(lines.join('\r\n')) + '\r\n', {
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': `attachment; filename="${team.name.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'team'}.ics"`,
      'Cache-Control': 'public, max-age=300, s-maxage=300',
    },
  })
}

function ical(d: Date): string {
  return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
}

function esc(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')
}

/** RFC 5545 folds at 75 octets; some clients drop a longer line silently. */
function fold(text: string): string {
  return text
    .split('\r\n')
    .map((line) => {
      if (Buffer.byteLength(line, 'utf8') <= 75) return line
      const out: string[] = []
      let current = ''
      for (const char of line) {
        if (Buffer.byteLength(current + char, 'utf8') > (out.length === 0 ? 75 : 74)) {
          out.push(current)
          current = ''
        }
        current += char
      }
      if (current) out.push(current)
      return out.join('\r\n ')
    })
    .join('\r\n')
}
