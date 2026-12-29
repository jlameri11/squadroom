// Run: BASE_URL=http://localhost:3102 node --env-file=.env.local scripts/test-hiro-22-video-moments.mjs
//   (needs the app running). SHOTS=0 skips the screenshots.
//
// hiro item 22 (0604): "Match video and highlight clips (upgrade the existing
// game video)."
//
//   1. The gate: the club's switches `match_video` AND `video_clips`.
//   2. The coach says where kick-off is in the video; the goals and cards
//      tapped on the day then sit on the video's clock (8 seconds of lead-in).
//      The coach marks moments by hand and takes them off. A parent, another
//      club and a stranger mark nothing.
//   3. The squad's people read the moments; another club and a stranger read
//      nothing.
//   4. A clip is People's highlight (0580), not a second store: each reader
//      is told who they may make one for — a coach any player of the squad,
//      a parent their own child — and "Clip" opens the highlight maker on
//      this game's video at that moment.
//   5. In a browser at 375px: the moments under the video for the coach and
//      for a parent; the hand-off.
//
// A squad of its own; the video is a link written straight to the table, so
// nobody is told "video is up". The demo is left as found.
import { hiro, MARCUS, sleep } from './_hiro.mjs'

const h = await hiro({ item: '22', hold: { match_video: true, video_clips: true } })
const { admin, anon, coach, parent, other, check, head, DEMO_ACADEMY } = h

try {
  await h.holdAll()
  const sq = await h.squad('video22')
  const [ADA, BEA] = sq.players.map((p) => p.id)
  const G = await h.game(sq.id, 'TEST:: video22 game', -26 * 60, { our_score: 1, their_score: 0 })
  const t0 = Date.now() - 26 * 3600e3
  const tap = (kind, minutes, extra = {}) => ({ academy_id: DEMO_ACADEMY, event_id: G, kind, created_by: MARCUS, created_at: new Date(t0 + minutes * 60e3).toISOString(), ...extra })
  const tk = await admin.from('event_ticker').insert([tap('kick_off', 0), tap('goal_for', 5, { player_id: BEA, minute: 5 }), tap('yellow', 12, { player_id: ADA, minute: 12 }), tap('full_time', 40)])
  if (tk.error) throw new Error(tk.error.message)
  const { data: vid, error: ve } = await admin.from('event_videos').insert({ academy_id: DEMO_ACADEMY, event_id: G, kind: 'link', url: 'https://www.youtube.com/watch?v=hiro22probe', title: 'TEST:: video22', added_by: MARCUS }).select('id').single()
  if (ve) throw new Error(ve.message)
  const V = vid.id
  const stored = async () => (await admin.from('event_videos').select('kickoff_ms, second_half_ms, marks').eq('id', V).single()).data

  head('1. The gate: both switches')
  await h.setSwitch('video_clips', false)
  let r = await coach.client.rpc('video_moments', { p_video: V })
  check(h.refused(r), 'with video moments off (game video on) the coach has none', r.error?.message)
  r = await coach.client.rpc('mark_video', { p_video: V, p_at_ms: 1000, p_label: 'x' })
  check(h.refused(r) && (await stored()).marks.length === 0, 'and marks nothing')
  await h.setSwitch('video_clips', true)
  await h.setSwitch('match_video', false)
  r = await coach.client.rpc('video_moments', { p_video: V })
  check(h.refused(r), 'nor with game video off: there is no video to mark')
  await h.setSwitch('match_video', true)

  head('2. Kick-off, the game\'s taps, and the coach\'s marks')
  r = await coach.client.rpc('video_moments', { p_video: V })
  check(!r.error && r.data.coach === true && r.data.aligned === false && r.data.moments.length === 0, 'before kick-off is placed: no moments (the taps have nowhere to sit)', r.error?.message)
  r = await coach.client.rpc('set_video_timeline', { p_video: V, p_kickoff_ms: -5 })
  check(r.error?.code === '22023', 'kick-off is a time in the video')
  r = await coach.client.rpc('set_video_timeline', { p_video: V, p_kickoff_ms: 60000 })
  check(!r.error && (await stored()).kickoff_ms === 60000, 'kick-off placed at 1:00', r.error?.message)
  r = await coach.client.rpc('mark_video', { p_video: V, p_at_ms: 500000, p_label: 'Great save from the corner', p_kind: 'save' })
  const markId = r.data?.id
  check(!r.error && markId && (await stored()).marks.length === 1, 'the coach marks a moment', r.error?.message)
  r = await coach.client.rpc('mark_video', { p_video: V, p_at_ms: 1000, p_label: 'x', p_kind: 'tantrum' })
  const r2 = await coach.client.rpc('mark_video', { p_video: V, p_at_ms: 1000, p_label: '   ' })
  check(r.error?.code === '22023' && r2.error?.code === '22023', 'a mark is a kind from the list and a few words')
  r = await parent.client.rpc('mark_video', { p_video: V, p_at_ms: 1000, p_label: 'mine' })
  const p2 = await parent.client.rpc('set_video_timeline', { p_video: V, p_kickoff_ms: 0 })
  const p3 = await parent.client.rpc('unmark_video', { p_video: V, p_mark: markId })
  const p4 = await parent.client.from('event_videos').update({ kickoff_ms: 0 }).eq('id', V).select('id')
  const now = await stored()
  check(h.refused(r) && h.refused(p2) && h.refused(p3) && (p4.error || p4.data.length === 0) && now.kickoff_ms === 60000 && now.marks.length === 1, 'a parent marks, moves and removes nothing, by a function or by the table')

  head('3. Who reads the moments')
  r = await parent.client.rpc('video_moments', { p_video: V })
  const ms = r.data?.moments ?? []
  const at = (kind) => ms.find((m) => m.kind === kind)?.at_ms
  check(!r.error && r.data.coach === false && r.data.aligned === true && ms.length === 5, `a parent of the squad reads ${ms.length} moments: four from the game, one mark`, r.error?.message)
  check(at('kick_off') === 52000 && at('goal_for') === 352000 && at('yellow') === 772000 && at('full_time') === 2452000, 'each tap sits on the video\'s clock, 8 seconds early: kick-off 0:52, the goal 5:52, the card 12:52', JSON.stringify(ms.map((m) => [m.kind, m.at_ms])))
  check(ms.find((m) => m.kind === 'goal_for')?.player_id === BEA && ms.find((m) => m.source === 'mark')?.label === 'Great save from the corner' && at('save') === 500000, 'the goal knows its scorer; the coach\'s mark is where the coach put it')
  check(ms.every((m, i) => i === 0 || ms[i - 1].at_ms <= m.at_ms), 'in the video\'s order')
  r = await other.client.rpc('video_moments', { p_video: V })
  check(h.refused(r), 'another club reads nothing')
  r = await anon.rpc('video_moments', { p_video: V })
  check(Boolean(r.error), 'nor a stranger')

  head('4. A clip is a highlight, for who may have one')
  r = await parent.client.rpc('video_moments', { p_video: V })
  check(r.data.clip_for.length === 1 && r.data.clip_for[0].id === ADA, 'a parent may make a clip for their own child, and only theirs')
  r = await coach.client.rpc('video_moments', { p_video: V })
  check(r.data.clip_for.length === 3, 'the coach for any player of the squad')
  const clips = await admin.from('player_highlights').select('id', { count: 'exact', head: true }).eq('event_id', G)
  check(!clips.error && clips.count === 0, 'marking makes no highlight by itself: there is one clip store, People\'s, and it is empty for this game', clips.error?.message)

  head('5. In a browser at 375px')
  {
    const { context, page } = await h.open(coach, `/calendar/${G}#sheet`)
    await page.waitForSelector('[data-video-moments]', { timeout: 30000 })
    const words = await h.text(page, '[data-video-moments]')
    check(/5:52/.test(words) && /Goal · Bea/.test(words) && /12:52/.test(words) && /Yellow card/.test(words) && /Great save from the corner/.test(words), 'the coach: the game\'s moments on the video\'s clock, and the mark')
    const href = await page.$eval('[data-moment-kind="goal_for"] [data-moment-open]', (a) => a.getAttribute('href'))
    check(/[?&]t=352s/.test(href), `a link opens at the moment where the service can (${href.split('?')[1]})`)
    const clip = await page.$eval('[data-moment-kind="goal_for"] [data-moment-clip]', (a) => a.getAttribute('href'))
    check(clip === `/highlights/new?player=${BEA}&game=${G}&video=${V}&at=352000`, 'the goal\'s "Clip" is for its scorer, on this game\'s video, at that moment')
    await h.type(page, '[data-mark-at]', '20:00')
    await h.type(page, '[data-mark-label]', 'Lovely passing move')
    await page.select('[data-mark-kind]', 'skill')
    await h.tap(page, '[data-mark-save]')
    await sleep(2000)
    const saved = (await stored()).marks
    check(saved.length === 2 && saved.some((m) => m.at_ms === 1200000 && m.kind === 'skill'), 'a time, a few words, a kind: marked')
    check(await h.fits(page), 'fits 375px')
    await page.$eval('[data-match-video]', (el) => el.scrollIntoView({ block: 'start' }))
    await h.shot(page, 'moments-coach', true)
    await h.tap(page, '[data-timeline-edit]')
    await page.waitForSelector('[data-timeline-form]')
    check((await page.$eval('[data-timeline-kickoff]', (el) => el.value)) === '1:00', 'kick-off can be moved: the form opens on where it is')
    await context.close()
  }
  {
    const { context, page } = await h.open(parent, `/calendar/${G}#sheet`)
    await page.waitForSelector('[data-video-moments]', { timeout: 30000 })
    check(!(await page.$('[data-mark-form]')) && !(await page.$('[data-timeline-edit]')) && !(await page.$('[data-moment-remove]')), 'a parent: the moments, nothing to mark or move')
    const clipsFor = await page.$$eval('[data-moment-clip]', (as) => as.map((a) => a.getAttribute('href')))
    check(clipsFor.length > 0 && clipsFor.every((c) => c.includes(`player=${ADA}`)), 'every "Clip" a parent has is for their own child')
    await page.$eval('[data-match-video]', (el) => el.scrollIntoView({ block: 'start' }))
    await h.shot(page, 'moments-parent')
    await context.close()
  }
  {
    const { context, page } = await h.open(parent, `/highlights/new?player=${ADA}&game=${G}&video=${V}&at=772000`)
    await sleep(3000)
    const words = await h.text(page)
    check(!/can’t add a highlight|can't add a highlight/.test(words) && /12:52/.test(JSON.stringify(await page.$$eval('input', (els) => els.map((e) => e.value))) + words), 'the highlight maker opens for that child with the start already at 12:52')
    await h.shot(page, 'clip-hand-off')
    await context.close()
  }
  r = await coach.client.rpc('unmark_video', { p_video: V, p_mark: markId })
  check(!r.error && (await stored()).marks.length === 1, 'the coach takes a mark off')
} catch (e) {
  h.stopped(e)
} finally {
  await h.finish()
}
