// Run: BASE_URL=http://localhost:3102 node --env-file=.env.local scripts/test-hiro-20-squad-vote.mjs
//   (needs the app running). SHOTS=0 skips the screenshots.
//
// hiro item 20 (0603): "Player of the Match voting by players and parents,
// kept on the profile."
//
//   1. The gate: the club's switch `potm_voting`.
//   2. The coach opens the vote; the squad is told, and the note names no
//      player. A parent, another club and a stranger open and close nothing.
//   3. Parents vote. A PLAYER votes too: a 14-year-old with their own login
//      (People's 0570: linked in player_logins, found by teen_player) — is
//      not offered themselves and is refused a vote for themselves.
//   4. A voter never sees the count; the coach does, split by who voted.
//   5. The coach closes it: a tie is the coach's to settle; the winner is the
//      game's Player of the Match and stays on the player's profile.
//   6. In a browser at 375px: the vote for a parent, the count for the coach,
//      the profile.
//
// A squad of its own and a throwaway teenager's account. The demo is left as
// found.
import { hiro, SAM, MARCUS, OWNER, sleep } from './_hiro.mjs'
import { createAccount, deleteAccount, accountId } from './_account.mjs'
import { signInBoth } from './_auth.mjs'

const TEEN_EMAIL = 'hiro20.teen@squadroom-demo.test'
const h = await hiro({ item: '20', hold: { potm_voting: true, player_of_match: true, player_accounts: true } })
const { admin, anon, coach, parent, other, check, head, DEMO_ACADEMY } = h
const tidy = async () => {
  const id = await accountId(admin, TEEN_EMAIL).catch(() => null)
  if (id) {
    await admin.from('potm_votes').delete().eq('voter_id', id)
    await admin.from('notification_queue').delete().eq('profile_id', id)
    await admin.from('player_logins').delete().eq('profile_id', id)
    await admin.from('team_members').delete().eq('profile_id', id)
    await admin.from('academy_members').delete().eq('profile_id', id)
    await deleteAccount(admin, TEEN_EMAIL).catch(() => {})
  }
}
h.tidies.push(tidy)
await tidy()

try {
  await h.holdAll()
  // Tee is fourteen and Sam's; Ada, Bea and Cy are the team-mates.
  const sq = await h.squad('vote20', { kids: ['Tee Probe', 'Ada Probe', 'Bea Probe', 'Cy Probe'], age: 14 })
  const [TEE, ADA, BEA] = sq.players.map((p) => p.id)
  const G = await h.game(sq.id, 'TEST:: vote20 game', -40)
  const ownerBefore = (await admin.from('notification_queue').select('id', { count: 'exact', head: true }).eq('profile_id', OWNER)).count

  // The teenager's own login, the way a family makes one.
  await createAccount(h.BASE, { first: 'Tee', last: 'Probe', email: TEEN_EMAIL, mobile: '0400 000 620' })
  const teen = await signInBoth(admin, TEEN_EMAIL)
  const TEEN = await accountId(admin, TEEN_EMAIL)
  const inv = await parent.client.rpc('give_player_login', { p_player: TEE, p_email: null, p_phone: '0400 000 620' })
  await teen.client.rpc('claim_player_invite', { p_token: inv.data?.token })
  const yes = await parent.client.rpc('decide_player_login', { p_player: TEE, p_approve: true })
  const linked = (await admin.from('players').select('profile_id').eq('id', TEE).single()).data
  check(yes.data?.status === 'approved' && linked.profile_id === null, 'a 14-year-old has their own login, linked in player_logins and not on the player\'s row', yes.error?.message ?? inv.error?.message)

  head('1. The gate: the club\'s switch')
  await h.setSwitch('potm_voting', false)
  let r = await coach.client.rpc('open_squad_vote', { p_event: G })
  check(h.refused(r), 'with the switch off the coach opens no squad vote', r.error?.message)
  r = await parent.client.rpc('player_potm', { p_player: TEE })
  check(!r.error && r.data === null, 'and a profile has no section')
  await h.setSwitch('potm_voting', true)

  head('2. The coach opens it and the squad is told')
  r = await parent.client.rpc('open_squad_vote', { p_event: G })
  check(h.refused(r), 'a parent opens nothing')
  r = await other.client.rpc('potm_vote', { p_event: G })
  check(h.refused(r), 'another club reads nothing')
  r = await anon.rpc('potm_vote', { p_event: G })
  check(Boolean(r.error), 'nor a stranger')
  r = await coach.client.rpc('open_squad_vote', { p_event: G })
  check(!r.error && r.data.told === 2, `opened: ${r.data?.told} told (the parent and the player)`, r.error?.message)
  const told = [...(await h.queued('potm_vote', SAM)), ...(await h.queued('potm_vote', TEEN))].filter((n) => n.payload?.event_id === G)
  check(told.length === 2 && told.every((n) => n.url === `/calendar/${G}#sheet`), 'each has a note that opens the game\'s sheet')
  check(told.every((n) => !/\b(Tee|Ada|Bea|Cy)\b/.test(`${n.title} ${n.body}`)), `and it names no player ("${told[0]?.title}")`)
  check((await h.queued('potm_vote', MARCUS)).filter((n) => n.payload?.event_id === G).length === 0, 'the coach who opened it is not told')

  head('3. Parents vote, and players vote')
  r = await parent.client.rpc('potm_vote', { p_event: G })
  check(r.data?.open === true && r.data.players.length === 4 && r.data.i_am === null, 'a parent is offered the whole squad')
  r = await parent.client.rpc('vote_player_of_match', { p_event: G, p_player: ADA })
  check(!r.error, 'a parent votes', r.error?.message)
  r = await teen.client.rpc('potm_vote', { p_event: G })
  check(r.data?.i_am === TEE && r.data.players.length === 3 && !r.data.players.some((p) => p.id === TEE), 'the player is known as themselves and is not offered themselves', r.error?.message)
  r = await teen.client.rpc('vote_player_of_match', { p_event: G, p_player: TEE })
  check(Boolean(r.error) && /can't vote for yourself/.test(r.error.message), `a vote for themselves is refused: "${r.error?.message}"`)
  r = await teen.client.rpc('vote_player_of_match', { p_event: G, p_player: BEA })
  check(!r.error, 'the player votes for a team-mate', r.error?.message)

  head('4. Only the coach sees the count')
  r = await parent.client.rpc('potm_vote', { p_event: G })
  check(r.data?.my_vote === ADA && r.data.tally === null, 'a voter sees their own vote and no count')
  r = await teen.client.rpc('potm_vote', { p_event: G })
  check(r.data?.my_vote === BEA && r.data.tally === null, 'nor does the player')
  r = await coach.client.rpc('potm_vote', { p_event: G })
  const row = (id) => r.data?.tally?.find((t) => t.id === id)
  check(r.data?.votes === 2 && row(ADA)?.parents === 1 && row(ADA)?.players === 0 && row(BEA)?.players === 1 && row(BEA)?.parents === 0, 'the coach sees it, split: one from a parent, one from a player', JSON.stringify(r.data?.tally))

  head('6a. In a browser at 375px, while it is open')
  {
    const { context, page } = await h.open(parent, `/calendar/${G}#sheet`)
    await page.waitForSelector('[data-squad-vote]', { timeout: 30000 })
    const words = await h.text(page, '[data-squad-vote]')
    check(/Who was your Player of the Match/.test(words) && /Only the coach sees the count/.test(words) && !(await page.$('[data-vote-tally]')), 'a parent: the squad to choose from, their vote in, no count')
    await h.tap(page, `[data-vote-for="${BEA}"]`)
    await sleep(1500)
    check((await admin.from('potm_votes').select('player_id').eq('event_id', G).eq('voter_id', SAM).single()).data?.player_id === BEA, 'a tap changes their vote')
    await parent.client.rpc('vote_player_of_match', { p_event: G, p_player: ADA })
    check(await h.fits(page), 'fits 375px')
    await page.$eval('[data-squad-vote]', (el) => el.scrollIntoView({ block: 'start' }))
    await h.shot(page, 'vote-parent')
    await context.close()
  }
  {
    const { context, page } = await h.open(coach, `/calendar/${G}#sheet`)
    await page.waitForSelector('[data-vote-tally]', { timeout: 30000 })
    const words = await h.text(page, '[data-vote-tally]')
    check(/only you see this/.test(words) && /1 from players, 0 from parents/.test(words), 'the coach: the count, by who voted')
    await page.$eval('[data-squad-vote]', (el) => el.scrollIntoView({ block: 'start' }))
    await h.shot(page, 'vote-coach')
    await h.tap(page, '[data-vote-close]')
    await page.waitForSelector('[data-vote-tie]', { timeout: 20000 })
    check(/It’s a tie/.test(await h.text(page, '[data-vote-tie]')), 'closing a level vote asks the coach to choose')
    await h.shot(page, 'vote-tie')
    await context.close()
  }

  head('5. Closing it')
  r = await parent.client.rpc('close_squad_vote', { p_event: G })
  check(h.refused(r), 'a parent closes nothing')
  r = await coach.client.rpc('close_squad_vote', { p_event: G })
  check(!r.error && r.data.ok === false && r.data.tie?.length === 2, 'a tie is returned to the coach, undecided', r.error?.message)
  r = await coach.client.rpc('close_squad_vote', { p_event: G, p_player: BEA })
  const star = (await admin.from('event_player_stats').select('player_id').eq('event_id', G).eq('potm', true)).data ?? []
  check(!r.error && r.data.winner === BEA && star.length === 1 && star[0].player_id === BEA, 'the coach settles it: the game\'s Player of the Match', r.error?.message)
  r = await parent.client.rpc('vote_player_of_match', { p_event: G, p_player: ADA })
  check(Boolean(r.error), 'the vote is over: no more votes')
  r = await coach.client.rpc('player_potm', { p_player: BEA })
  check(r.data?.games?.length === 1 && r.data.games[0].event_id === G && r.data.games[0].voted === true, 'it is on the winner\'s profile, marked as the squad\'s vote', r.error?.message)
  r = await parent.client.rpc('player_potm', { p_player: BEA })
  check(h.refused(r), 'a parent does not read another child\'s profile')
  r = await teen.client.rpc('player_potm', { p_player: TEE })
  check(!r.error && r.data?.games?.length === 0, 'a player reads their own')
  const ownerAfter = (await admin.from('notification_queue').select('id', { count: 'exact', head: true }).eq('profile_id', OWNER)).count
  check(ownerAfter === ownerBefore, 'nothing was queued for Joey\'s account by any of it')

  head('6b. The profile')
  {
    const { context, page } = await h.open(coach, `/card/${BEA}`)
    await page.waitForSelector('[data-player-potm]', { timeout: 30000 })
    check(/v Probe FC/.test(await h.text(page, '[data-player-potm]')) && /voted by the squad/.test(await h.text(page, '[data-player-potm]')), 'the card: Player of the Match, the game, "voted by the squad"')
    await page.$eval('[data-player-potm]', (el) => el.scrollIntoView({ block: 'start' }))
    check(await h.fits(page), 'fits 375px')
    await h.shot(page, 'profile')
    await context.close()
  }
} catch (e) {
  h.stopped(e)
} finally {
  await h.finish()
}
