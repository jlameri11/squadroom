import { ImageResponse } from 'next/og'
import { NextResponse } from 'next/server'
import { createClient, getUserId } from '@/lib/supabase/server'
import { Eyebrow, Frame, inkOn, logoDataUri, safeColour, sizeOf } from '@/lib/share/card'

/**
 * The game, minute by minute, as a picture a club can post (hiro item 25).
 *
 * From `board_share_timeline` (0454), which gives minutes, score changes and
 * the cards as counts and reads no player: there is no name on this card
 * because none ever reaches this route. "Goal — 23'", never who.
 *
 * Signed in, like the result card: it is the club's image to post. The
 * function decides who may have it (the squad's people, a team with the
 * match board) and this route only draws what it answers.
 */
type Moment = { kind: string; minute: number | null; stoppage: number | null; ours: number | null; theirs: number | null }
type Timeline = {
  team: string | null; opponent: string | null; starts_at: string; scores_shown: boolean; finished: boolean
  score: { ours: number; theirs: number } | null
  pens: { ours: number; theirs: number } | null
  cards: { ours: { yellow: number; red: number; blue: number }; theirs: { yellow: number; red: number; blue: number } }
  moments: Moment[]
}

export async function GET(request: Request, ctx: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await ctx.params
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  const supabase = await createClient()

  const { data, error } = await supabase.rpc('board_share_timeline' as never, { p_event: eventId } as never)
  const t = data as unknown as Timeline | null
  if (error || !t) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  if (!t.finished) return NextResponse.json({ error: 'The timeline is ready at full time.' }, { status: 409 })

  const { data: event } = await supabase.from('events').select('academy_id').eq('id', eventId).maybeSingle()
  if (!event) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const [{ data: academy }, { data: sponsors }] = await Promise.all([
    supabase.from('academies').select('*').eq('id', event.academy_id).maybeSingle(),
    supabase.rpc('card_sponsors', { p_academy: event.academy_id }),
  ])
  const thanks = ((sponsors as unknown as { name: string }[] | null) ?? []).map((s) => s.name)
  const footer = (academy?.name ?? 'Squadroom') + (thanks.length ? ` · with thanks to ${thanks.join(', ')}` : '')

  const { width, height } = sizeOf(new URL(request.url).searchParams.get('size'))
  const brand = safeColour(academy?.primary_colour)
  const ink = inkOn(brand)
  const accent = safeColour((academy as { secondary_colour?: string | null } | null)?.secondary_colour, '') || null
  const logo = await logoDataUri(academy?.logo_url)

  const minute = (m: Moment) => (m.minute == null ? '' : `${m.minute}${m.stoppage ? `+${m.stoppage}` : ''}'`)
  const room = height > 1500 ? 12 : height > 1200 ? 8 : 6
  const goals = t.moments.filter((m) => m.kind === 'goal_for' || m.kind === 'goal_against' || m.kind === 'half_time')
  const rows = goals.slice(0, room)
  const more = goals.length - rows.length
  const cardLine = (c: { yellow: number; red: number; blue: number }) =>
    [c.yellow ? `${c.yellow} yellow` : null, c.red ? `${c.red} red` : null, c.blue ? `${c.blue} blue` : null].filter(Boolean).join(', ')
  const cards = [cardLine(t.cards.ours) ? `Us: ${cardLine(t.cards.ours)}` : null, cardLine(t.cards.theirs) ? `Them: ${cardLine(t.cards.theirs)}` : null].filter(Boolean).join('  ·  ')

  return new ImageResponse(
    (
      <Frame brand={brand} width={width} height={height} footer={footer} logo={logo} accent={accent}>
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <Eyebrow ink={ink}>Full time</Eyebrow>
          {t.score ? (
            <div style={{ display: 'flex', alignItems: 'center', marginTop: height * 0.02, fontSize: height * 0.12, fontWeight: 700, letterSpacing: -4 }}>
              {t.score.ours}
              <span style={{ fontSize: height * 0.06, opacity: 0.45, paddingLeft: 28, paddingRight: 28 }}>–</span>
              {t.score.theirs}
            </div>
          ) : (
            <div style={{ display: 'flex', marginTop: height * 0.02, fontSize: 84, fontWeight: 700 }}>Well played</div>
          )}
          {t.pens && <div style={{ display: 'flex', fontSize: 38, opacity: 0.85 }}>{`${t.pens.ours}–${t.pens.theirs} on penalties`}</div>}
          <div style={{ display: 'flex', marginTop: 10, fontSize: 50, fontWeight: 600, lineHeight: 1.15 }}>
            {`${t.team ?? 'Us'}${t.opponent ? ` v ${t.opponent}` : ''}`}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', marginTop: height * 0.035 }}>
            {rows.map((m, i) => (
              <div key={i} style={{ display: 'flex', alignItems: 'center', fontSize: 40, lineHeight: 1.5 }}>
                <div style={{ display: 'flex', width: 150, opacity: 0.7 }}>{m.kind === 'half_time' ? '' : minute(m)}</div>
                <div style={{ display: 'flex', flex: 1, fontWeight: m.kind === 'goal_for' ? 700 : 400, opacity: m.kind === 'half_time' ? 0.7 : 1 }}>
                  {m.kind === 'goal_for' ? 'Goal' : m.kind === 'goal_against' ? `${t.opponent ?? 'They'} score` : 'Half time'}
                </div>
                {m.ours != null && m.theirs != null && <div style={{ display: 'flex', fontWeight: 700 }}>{`${m.ours}–${m.theirs}`}</div>}
              </div>
            ))}
            {more > 0 && <div style={{ display: 'flex', fontSize: 34, opacity: 0.7, marginTop: 6 }}>{`and ${more} more`}</div>}
          </div>
          {cards && <div style={{ display: 'flex', marginTop: height * 0.025, fontSize: 34, opacity: 0.8 }}>{cards}</div>}
        </div>
      </Frame>
    ),
    { width, height }
  )
}
