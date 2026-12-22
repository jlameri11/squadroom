import { NextResponse } from 'next/server'
import { createClient, getUserId } from '@/lib/supabase/server'
import { rewriteFacts, seasonSummary, type SeasonAnalysis } from '@/lib/season-summary'

/**
 * "Rewrite with AI" for the season analysis (hiro item 16; 0385) — OPTIONAL.
 * The written summary on the screen is made by rule and needs none of this.
 *
 *   · only when ANTHROPIC_API_KEY is set (GET says whether it is);
 *   · staff only: the numbers are read through the caller's own session
 *     (`season_analysis` answers null to anyone else) and never taken from
 *     the request;
 *   · what is sent: the rule-made summary and the same numbers — squad names
 *     and figures. No name of a child or an adult exists in that answer;
 *   · limited by the DATABASE (`season_ai_take`: five a club a day), taken
 *     before anything is spent;
 *   · never called from a suite (Joey: no money on API keys in tests).
 *
 * Raw fetch, as app/api/scan and app/api/translate do; no SDK in this
 * project. A refusal, an error or a cut-off answer gives nothing back: the
 * screen keeps the written summary.
 */
const MODEL = 'claude-opus-5-5'

export async function GET() {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  return NextResponse.json({ available: Boolean(process.env.ANTHROPIC_API_KEY) })
}

export async function POST(request: Request) {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  const body = (await request.json().catch(() => null)) as { academyId?: string; places?: number } | null
  if (!body?.academyId) return NextResponse.json({ error: 'Which club?' }, { status: 400 })
  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) return NextResponse.json({ error: 'The AI rewrite is not set up. The written summary is always there.' }, { status: 503 })

  const supabase = await createClient()
  const places = Number.isInteger(body.places) ? (body.places as number) : 4
  const { data, error } = await supabase.rpc('season_analysis' as never, { p_academy: body.academyId, p_places: places } as never)
  if (error) return NextResponse.json({ error: error.message }, { status: 400 })
  const analysis = data as unknown as SeasonAnalysis | null
  if (!analysis) return NextResponse.json({ error: 'The season analysis is for the club’s committee.' }, { status: 403 })

  // The limit is the database's, and is taken before anything is spent.
  const { data: left, error: limit } = await supabase.rpc('season_ai_take' as never, { p_academy: body.academyId } as never)
  if (limit) return NextResponse.json({ error: limit.message }, { status: limit.code === '42501' ? 403 : 429 })

  const written = seasonSummary(analysis).join('\n\n')
  try {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'anthropic-beta': 'server-side-fallback-2026-07-01',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 8000,
        fallbacks: 'default',
        output_config: { effort: 'low' },
        system:
          'You rewrite a junior football club’s season summary for its volunteer committee. Write plain Australian English in short sentences, three or four short paragraphs, 150 to 230 words, no headings, no bullet points, no jargon. Use only facts and numbers that are in the notes: add nothing, estimate nothing, and never state a probability or a prediction — the finals outlook is arithmetic and must be said as such. Name squads, never people. If the notes say a figure is missing, say it is missing.',
        messages: [
          {
            role: 'user',
            content: `Here is the summary written by rule from the club’s numbers:\n\n${written}\n\nHere are the same numbers, squad by squad:\n\n${rewriteFacts(analysis)}\n\nRewrite the summary so it reads well aloud at a committee meeting.`,
          },
        ],
      }),
    })
    if (!response.ok) throw new Error(`model returned ${response.status}`)
    const raw = (await response.json()) as { stop_reason?: string; model?: string; content?: { type: string; text?: string }[] }
    if (raw.stop_reason !== 'end_turn') throw new Error(`stopped: ${raw.stop_reason}`)
    const text = (raw.content ?? []).filter((b) => b.type === 'text').map((b) => b.text ?? '').join('\n').trim()
    if (!text) throw new Error('no text')
    return NextResponse.json({ text, model: raw.model ?? MODEL, left: Number(left ?? 0) })
  } catch {
    return NextResponse.json({ error: 'The AI rewrite did not come back. The written summary above is unchanged.' }, { status: 502 })
  }
}
