import { NextResponse, type NextRequest } from 'next/server'
import { getUserId } from '@/lib/supabase/server'

/**
 * The chance of rain at a ground, for the Club desk's "Rain on the way" card.
 *
 * The source is Open-Meteo's forecast API: free, no key, no account (Joey's
 * rule: spend no money on API keys). PRIVACY: the only thing that leaves
 * this server is a ground's map pin, rounded to two decimal places (about a
 * kilometre) — never a person, a child, a team, a club's name, a game or the
 * reader's own address: the browser asks this route, and this route asks
 * Open-Meteo, so the forecast service never sees the reader at all.
 *
 * Signed in only (it is not a public weather proxy) and it decides nothing:
 * which grounds a person may see, and whether they may close one, is the
 * database's (venues' policy, `close_ground`). One answer a pin is kept for
 * an hour, so a desk left open all Saturday asks Open-Meteo a handful of
 * times a day.
 *
 * TESTS never depend on the weather: on localhost, outside production, a
 * `squadroom-test-forecast` cookie (a percentage, 0–100) is answered instead
 * of asking anyone. It is ignored everywhere else.
 */
export const runtime = 'nodejs'

type Day = { date: string; chance: number | null }
const HOUR = 3600_000
const kept = new Map<string, { at: number; days: Day[] }>()

function stubbed(request: NextRequest): number | null {
  if (process.env.NODE_ENV === 'production') return null
  const host = request.nextUrl.hostname
  if (host !== 'localhost' && host !== '127.0.0.1') return null
  const raw = request.cookies.get('squadroom-test-forecast')?.value
  if (raw == null || !/^\d{1,3}$/.test(raw)) return null
  return Math.min(100, Number(raw))
}

export async function GET(request: NextRequest) {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: 'Sign in first.' }, { status: 401 })

  const lat = Number(request.nextUrl.searchParams.get('lat'))
  const lng = Number(request.nextUrl.searchParams.get('lng'))
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180 || (lat === 0 && lng === 0)) {
    return NextResponse.json({ error: 'That is not a map pin.' }, { status: 400 })
  }
  const tz = request.nextUrl.searchParams.get('tz') ?? 'Australia/Sydney'
  if (!/^[A-Za-z_]+\/[A-Za-z_+-]+(\/[A-Za-z_]+)?$/.test(tz)) return NextResponse.json({ error: 'That is not a timezone.' }, { status: 400 })

  const stub = stubbed(request)
  if (stub !== null) {
    // Seven days from today, every one with the stubbed chance.
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date())
    const [y, m, d] = today.split('-').map(Number)
    const days = Array.from({ length: 7 }, (_, i) => ({ date: new Date(Date.UTC(y, m - 1, d + i)).toISOString().slice(0, 10), chance: stub }))
    return NextResponse.json({ days, source: 'test' }, { headers: { 'Cache-Control': 'no-store' } })
  }

  // About a kilometre: enough for rain, and nobody's exact gate.
  const pin = `${lat.toFixed(2)},${lng.toFixed(2)}`
  const key = `${pin}|${tz}`
  const hit = kept.get(key)
  if (hit && Date.now() - hit.at < HOUR) {
    return NextResponse.json({ days: hit.days, source: 'open-meteo' }, { headers: { 'Cache-Control': 'private, max-age=900' } })
  }

  const url = new URL('https://api.open-meteo.com/v1/forecast')
  url.searchParams.set('latitude', lat.toFixed(2))
  url.searchParams.set('longitude', lng.toFixed(2))
  url.searchParams.set('daily', 'precipitation_probability_max')
  url.searchParams.set('timezone', tz)
  url.searchParams.set('forecast_days', '8')
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(6000), cache: 'no-store', headers: { 'User-Agent': 'club-desk-forecast' } })
    if (!res.ok) throw new Error(String(res.status))
    const body = (await res.json()) as { daily?: { time?: string[]; precipitation_probability_max?: (number | null)[] } }
    const times = body.daily?.time ?? []
    const chances = body.daily?.precipitation_probability_max ?? []
    const days: Day[] = times.map((date, i) => ({ date, chance: typeof chances[i] === 'number' ? (chances[i] as number) : null }))
    kept.set(key, { at: Date.now(), days })
    if (kept.size > 500) for (const [k, v] of kept) if (Date.now() - v.at > HOUR) kept.delete(k)
    return NextResponse.json({ days, source: 'open-meteo' }, { headers: { 'Cache-Control': 'private, max-age=900' } })
  } catch {
    // No forecast is no card: the desk never invents a chance of rain.
    return NextResponse.json({ days: [], source: 'none' }, { headers: { 'Cache-Control': 'no-store' } })
  }
}
