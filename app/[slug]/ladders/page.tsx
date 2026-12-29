import type { Metadata } from 'next'
import Link from 'next/link'
import { loadLadders, loadSite, siteMeta } from '../site/load'
import { NotFound, SectionHead, SiteFrame } from '../site/site-frame'

/** The table of every division a club's teams are in, where the league keeps one in public. The club's own teams are marked. */
export const revalidate = 60

export async function generateMetadata(ctx: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const site = await loadSite((await ctx.params).slug)
  return siteMeta(site, '/ladders', 'Ladders', site ? `Where ${site.club.name}'s teams sit on their ladders.` : '')
}

export default async function Page(props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params
  const [site, ladders] = await Promise.all([loadSite(slug), loadLadders(slug)])
  if (!site) return <NotFound />
  const list = ladders ?? []
  return (
    <SiteFrame site={site} current="ladders">
      {list.length === 0 && <p className="mt-7 text-sm text-ink-2">No ladder to show: none of the teams is in a published competition that keeps a public table.</p>}
      {list.map((l) => (
        <section key={`${l.competition_slug}:${l.division}`} data-site-ladder={l.division}>
          <SectionHead title={l.division} href={`/c/${l.competition_slug}`} more={l.competition} />
          <table className="mt-2 w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-ink-3">
                <th className="w-7 py-1.5 font-normal">#</th>
                <th className="py-1.5 font-normal">Team</th>
                <th className="w-8 py-1.5 text-right font-normal">P</th>
                <th className="w-8 py-1.5 text-right font-normal">W</th>
                <th className="w-8 py-1.5 text-right font-normal">D</th>
                <th className="w-8 py-1.5 text-right font-normal">L</th>
                <th className="w-9 py-1.5 text-right font-normal">GD</th>
                <th className="w-10 py-1.5 text-right font-normal">Pts</th>
              </tr>
            </thead>
            <tbody>
              {l.rows.map((r) => (
                <tr key={r.pos} className="border-t" style={{ borderColor: 'var(--line-2)', background: r.ours ? 'var(--surface-2)' : undefined }} data-site-ladder-row={r.ours ? 'ours' : 'other'}>
                  <td className="py-2 tabular-nums text-ink-3">{r.pos}</td>
                  <td className={`max-w-0 truncate py-2 ${r.ours ? 'font-semibold' : ''}`}>{r.team}</td>
                  <td className="py-2 text-right tabular-nums">{r.played}</td>
                  <td className="py-2 text-right tabular-nums">{r.won}</td>
                  <td className="py-2 text-right tabular-nums">{r.drawn}</td>
                  <td className="py-2 text-right tabular-nums">{r.lost}</td>
                  <td className="py-2 text-right tabular-nums">{r.gd > 0 ? `+${r.gd}` : r.gd}</td>
                  <td className="display py-2 text-right text-lg tabular-nums">{r.points}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Link href={`/c/${l.competition_slug}`} className="tap mt-1 inline-block text-xs text-ink-2 underline underline-offset-2">
            How every point was earned, on the league&apos;s page
          </Link>
        </section>
      ))}
    </SiteFrame>
  )
}
