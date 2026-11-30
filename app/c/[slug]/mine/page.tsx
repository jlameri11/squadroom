import { load, loadBrand, loadTeamLink } from '../load'
import { ClaimTeam } from './claim-team'

/**
 * /c/{slug}/mine?team=<entry> — "This is my team" (0317; the simplicity
 * rebuild). Where the quiet button on a shared link's team header leads: a
 * coach signs in or makes an account, the claim waits for the organiser, and
 * once it is approved this is where they land — their team, "Add players",
 * "Invite parents".
 *
 * Thin, and the server reads no session: the team's name comes from the same
 * public read the page it came from uses; who is asking is the browser's
 * business and the database's.
 */
export default async function MyTeamPage(ctx: {
  params: Promise<{ slug: string }>
  searchParams: Promise<{ team?: string }>
}) {
  const { slug } = await ctx.params
  const { team: teamId } = await ctx.searchParams
  const [centre, link, brand] = await Promise.all([load(slug), loadTeamLink(slug), loadBrand(slug)])
  const team = link?.entries.find((e) => e.id === teamId) ?? null

  if (!centre || !link || !team) {
    return (
      <main className="grid min-h-dvh place-items-center px-6" style={{ background: 'var(--paper)' }}>
        <div className="max-w-sm text-center">
          <p className="display text-[1.625rem] leading-tight">No team here</p>
          <p className="mt-2 text-sm text-ink-2">Ask the organiser for the link again.</p>
        </div>
      </main>
    )
  }
  return <ClaimTeam slug={slug} team={team} competition={centre.competition.name} organiser={centre.competition.organiser} brand={brand} />
}
