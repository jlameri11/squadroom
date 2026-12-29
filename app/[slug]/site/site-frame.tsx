import Link from 'next/link'
import { clubThemeCss } from '@/lib/brand/colour'
import { gameDayShort, kickOff } from '@/lib/time'
import { registerUrl, type ClubSite, type SiteFixture, type SiteNews } from './load'

/**
 * The frame of a club's website (hiro item 36): the crest and the name on
 * the club's own colour, a row of sections, the page, and Register. Drawn on
 * the server with the app's own tokens — the club's colour is the only
 * accent, headings are the display face in capitals, corners are small and
 * rules are thin — so a restyle of the tokens restyles these pages with no
 * change here. No hooks: it is the same on the server and in the browser.
 *
 * Nothing here is a person: team names, fixtures, scores, ladders, the news
 * a member of staff published, sponsors.
 */
export const SECTIONS: { key: string; label: string; path: string }[] = [
  { key: 'home', label: 'Home', path: '' },
  { key: 'teams', label: 'Teams', path: '/teams' },
  { key: 'fixtures', label: 'Fixtures', path: '/fixtures' },
  { key: 'ladders', label: 'Ladders', path: '/ladders' },
  { key: 'news', label: 'News', path: '/news' },
  { key: 'sponsors', label: 'Sponsors', path: '/sponsors' },
  { key: 'about', label: 'About', path: '/about' },
]

export function SiteFrame({ site, current, children }: { site: ClubSite; current: string; children: React.ReactNode }) {
  const { club } = site
  const css = clubThemeCss(club.primary_colour, club.secondary_colour, '[data-club-scope]')
  const base = `/${club.slug}`
  return (
    <main className="mx-auto min-h-dvh w-full max-w-2xl pb-10" data-club-scope data-club-site={club.slug}>
      {css && <style>{css}</style>}
      <header style={{ background: 'var(--bar)', color: 'var(--bar-ink)' }}>
        <Link href={base} className="flex items-center gap-3.5 px-4 pb-4 pt-5">
          {club.logo_url && (
            // eslint-disable-next-line @next/next/no-img-element -- one small file from the club's own bucket
            <img src={club.logo_url} alt="" width={56} height={56} className="h-14 w-14 flex-none rounded-md bg-white object-contain p-1" data-club-logo />
          )}
          <span className="min-w-0 flex-1">
            <span className="display block text-[1.625rem] uppercase leading-none" style={{ textWrap: 'balance' }} data-site-name>
              {club.name}
            </span>
            {site.tagline && <span className="mt-1 block text-sm" style={{ opacity: 0.8 }}>{site.tagline}</span>}
          </span>
        </Link>
        <nav aria-label={club.name} className="flex gap-1 overflow-x-auto px-3 pb-0" style={{ borderTop: '1px solid var(--bar-line)' }} data-site-nav>
          {SECTIONS.map((s) => {
            const on = s.key === current
            return (
              <Link
                key={s.key}
                href={`${base}${s.path}`}
                aria-current={on ? 'page' : undefined}
                className="display flex-none px-2.5 py-3 text-sm uppercase tracking-wide"
                style={{ borderBottom: on ? '3px solid var(--bar-ink)' : '3px solid transparent', opacity: on ? 1 : 0.75 }}
                data-site-link={s.key}
              >
                {s.label}
              </Link>
            )
          })}
        </nav>
      </header>

      <div className="px-4">{children}</div>

      <footer className="mt-10 px-4">
        <div className="rounded-md border p-4" style={{ borderColor: 'var(--line)', borderTop: '4px solid var(--brand)' }} data-site-register>
          <p className="display text-xl uppercase">{site.register_open ? 'Registration is open' : 'Want to play here?'}</p>
          <p className="mt-1 text-sm text-ink-2">
            {site.register_open
              ? `${site.programs === 1 ? 'One program is' : `${site.programs} programs are`} open at ${club.name}.`
              : `Nothing is open right now. Ask ${club.name} when the next intake is.`}
          </p>
          {site.register_open && (
            <a href={registerUrl(site)} className="mt-3 block rounded-md px-4 py-3 text-center font-semibold" style={{ background: 'var(--brand)', color: 'var(--brand-ink)' }} data-site-register-link>
              Register
            </a>
          )}
        </div>
        <p className="mt-5 text-center text-xs text-ink-3">
          Team names, fixtures and scores only. No child is named or pictured here.
          <br />
          {club.name} runs on Squadroom.
        </p>
      </footer>
    </main>
  )
}

export function NotFound() {
  return (
    <main className="mx-auto min-h-dvh w-full max-w-lg p-5">
      <h1 className="display text-xl">Not found</h1>
      <p className="mt-1 text-sm text-ink-2">Check the link with your club — this one does not point at a page we have.</p>
    </main>
  )
}

export function SectionHead({ title, href, more }: { title: string; href?: string; more?: string }) {
  return (
    <div className="mt-7 flex items-baseline justify-between gap-3 border-b pb-1.5" style={{ borderColor: 'var(--ink)' }}>
      <h2 className="display text-xl uppercase">{title}</h2>
      {href && (
        <Link href={href} className="tap flex-none text-sm underline underline-offset-2">
          {more ?? 'All'}
        </Link>
      )}
    </div>
  )
}

/** A game to come, like a ticket: the day and the time on the stub, the two sides, where. */
export function FixtureTicket({ f, tz }: { f: SiteFixture; tz: string }) {
  const off = f.state === 'called_off' || f.state === 'postponed'
  return (
    <Link href={`/c/${f.competition_slug}/game/${f.id}`} className="flex overflow-hidden rounded-md border" style={{ borderColor: 'var(--line)' }} data-site-fixture={f.id}>
      <span className="flex w-[5.25rem] flex-none flex-col items-center justify-center px-2 py-3 text-center" style={{ background: 'var(--brand)', color: 'var(--brand-ink)' }}>
        <span className="display text-sm uppercase leading-tight">{gameDayShort(f.starts_at, tz)}</span>
        <span className="display text-xl leading-tight tabular-nums">{off ? (f.state === 'called_off' ? 'OFF' : 'PPD') : kickOff(f.starts_at, tz)}</span>
      </span>
      <span className="min-w-0 flex-1 border-l border-dashed px-3 py-2.5" style={{ borderColor: 'var(--line)' }}>
        <span className="block truncate text-sm font-semibold">{f.home ?? 'To be decided'}</span>
        <span className="block truncate text-sm font-semibold">{f.away ?? 'To be decided'}</span>
        <span className="mt-0.5 block truncate text-xs text-ink-2">
          {[f.ground, f.field].filter(Boolean).join(' · ') || 'Ground to come'}
        </span>
        <span className="block truncate text-xs text-ink-3">{[f.competition, f.division].filter(Boolean).join(' · ')}</span>
      </span>
    </Link>
  )
}

/** A result, like a line of a scoreboard: the sides down the left, the score in the display face down the right. */
export function ScoreRow({ f, tz }: { f: SiteFixture; tz: string }) {
  const side = (name: string | null, score: number | null, ours: boolean) => (
    <span className="flex items-center justify-between gap-3">
      <span className={`min-w-0 truncate text-sm ${ours ? 'font-semibold' : ''}`}>{name ?? '—'}</span>
      <span className="display w-8 flex-none text-right text-xl tabular-nums">{f.scores_hidden ? '' : (score ?? '–')}</span>
    </span>
  )
  return (
    <Link href={`/c/${f.competition_slug}/game/${f.id}`} className="block border-b py-2.5" style={{ borderColor: 'var(--line-2)' }} data-site-result={f.id}>
      {side(f.home, f.home_score, f.our_side === 'home')}
      {side(f.away, f.away_score, f.our_side === 'away')}
      <span className="mt-0.5 block truncate text-xs text-ink-3">
        {gameDayShort(f.starts_at, tz)} · {[f.competition, f.division].filter(Boolean).join(' · ')}
        {f.scores_hidden ? ' · played (scores are not kept for this age group)' : ''}
      </span>
    </Link>
  )
}

export function NewsCard({ n, slug }: { n: SiteNews; slug: string }) {
  return (
    <Link href={`/${slug}/news/${n.id}`} className="flex gap-3 border-b py-3" style={{ borderColor: 'var(--line-2)' }} data-site-news={n.id}>
      {n.image_url && (
        // eslint-disable-next-line @next/next/no-img-element -- the club's own picture, sized so the row does not move
        <img src={n.image_url} alt="" width={96} height={72} loading="lazy" className="h-[4.5rem] w-24 flex-none rounded-md object-cover" style={{ background: 'var(--surface-2)' }} />
      )}
      <span className="min-w-0 flex-1">
        <span className="display block text-lg uppercase leading-tight">{n.title}</span>
        {n.excerpt && <span className="mt-0.5 line-clamp-2 block text-sm text-ink-2">{n.excerpt}</span>}
        <span className="mt-0.5 block text-xs text-ink-3">{newsDay(n.published_at)}</span>
      </span>
    </Link>
  )
}

/** A post's day, in Sydney whoever draws it (the server is in UTC). */
export function newsDay(iso: string): string {
  return new Date(iso).toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Australia/Sydney' })
}
