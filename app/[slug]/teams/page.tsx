import type { Metadata } from 'next'
import Link from 'next/link'
import { loadSite, siteMeta } from '../site/load'
import { NotFound, SiteFrame, SectionHead } from '../site/site-frame'

/** A club's teams, for anyone: names and age groups, training times only if the club chose, and "Follow this team" with no account. Never a roster. */
export const revalidate = 60
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const clock = (hm: string) => {
  const [h, m] = hm.split(':').map(Number)
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`
}

export async function generateMetadata(ctx: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const site = await loadSite((await ctx.params).slug)
  return siteMeta(site, '/teams', 'Teams', site ? `The teams of ${site.club.name}, by age group.` : '')
}

export default async function Page(props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params
  const site = await loadSite(slug)
  if (!site) return <NotFound />
  const ages = [...new Set(site.teams.map((t) => t.age_group ?? 'Other'))]
  return (
    <SiteFrame site={site} current="teams">
      {site.teams.length === 0 && <p className="mt-7 text-sm text-ink-2">No teams yet this season.</p>}
      {ages.map((age) => (
        <section key={age} data-site-age={age}>
          <SectionHead title={age} />
          <ul className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-2">
            {site.teams.filter((t) => (t.age_group ?? 'Other') === age).map((t) => (
              <li key={t.id} className="rounded-md border p-3.5" style={{ borderColor: 'var(--line)' }} data-site-team={t.id}>
                <p className="display text-lg uppercase leading-tight">{t.name}</p>
                {t.training && t.training.length > 0 && (
                  <p className="mt-1 text-sm text-ink-2" data-site-training>
                    Training: {t.training.map((s) => `${s.days.map((d) => DAYS[d] ?? '').filter(Boolean).join(' and ')} ${clock(s.at)}${s.ground ? `, ${s.ground}` : ''}`).join(' · ')}
                  </p>
                )}
                {t.follow ? (
                  <Link
                    href={`/c/${t.follow.slug}?division=${encodeURIComponent(t.follow.division)}&team=${t.follow.entry}`}
                    className="mt-2.5 inline-block rounded-md border px-3 py-2 text-sm font-semibold"
                    style={{ borderColor: 'var(--brand)', color: 'var(--brand-text)' }}
                    data-site-follow
                  >
                    Follow this team
                  </Link>
                ) : (
                  <p className="mt-1 text-xs text-ink-3">Fixtures appear when this team is in a published competition.</p>
                )}
                {t.follow && <p className="mt-1 text-xs text-ink-3">Games, results and the ladder in {t.follow.competition} — no account needed.</p>}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </SiteFrame>
  )
}
