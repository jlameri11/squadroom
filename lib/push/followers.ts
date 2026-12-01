/**
 * The followers' half of the drain (0327; Joey, 1 Dec 2026): a parent who
 * follows a team from a tournament's shared link, with no account, hears on
 * their phone when a game moves, is called off or has its result.
 *
 * Not a second sender. `drainNotificationQueue` calls this with the same
 * Supabase client and the same web-push `sendNotification` it uses for
 * members; the only thing that differs is the queue, because a follower is
 * not a person in the database — `follower_pushes` holds a browser, never a
 * profile, so it cannot live in `notification_queue`.
 *
 * The sender is passed in rather than imported so the suite can run this
 * exact function against a recording one (scripts/test-follower-push.mjs).
 * Keep it free of runtime imports for that reason.
 */

export type FollowerDrainResult = { claimed: number; sent: number; retired: number; failed: number }

type Subscription = { endpoint: string; keys: { p256dh: string; auth: string } }
export type FollowerSend = (subscription: Subscription, payload: string) => Promise<unknown>

type Claimed = {
  id: string
  follower_id: string
  title: string
  body: string
  url: string
  tag: string
  endpoint: string
  p256dh: string
  auth: string
}

type Rpc = {
  rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }>
}

export async function drainFollowerPushes(supabase: Rpc, send: FollowerSend): Promise<FollowerDrainResult> {
  const totals: FollowerDrainResult = { claimed: 0, sent: 0, retired: 0, failed: 0 }

  // In batches until it is empty, as the members' queue is.
  for (let pass = 0; pass < 10; pass++) {
    const { data, error } = await supabase.rpc('claim_follower_pushes', { p_limit: 200 })
    if (error) throw new Error(`follower claim failed: ${error.message}`)
    const rows = (data ?? []) as Claimed[]
    if (rows.length === 0) break

    const sent: string[] = []
    const gone = new Set<string>()
    const failed = new Set<string>()

    await Promise.all(
      rows.map(async (row) => {
        try {
          await send(
            { endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } },
            // The service worker shows title and body, opens `url` on a tap,
            // and replaces an older line with the same `tag` — the game's, so
            // "new time" then "called off" for one game is one entry, and two
            // games are two.
            JSON.stringify({ title: row.title, body: row.body, url: row.url, tag: row.tag })
          )
          sent.push(row.id)
        } catch (err) {
          const status = (err as { statusCode?: number }).statusCode
          // 404 and 410: the browser threw the subscription away. The row is
          // removed, not retried — there is nobody to ask to subscribe again.
          if (status === 404 || status === 410) gone.add(row.follower_id)
          else failed.add(row.follower_id)
        }
      })
    )

    for (const id of gone) failed.delete(id)
    const { error: doneError } = await supabase.rpc('follower_pushes_done', {
      p_sent: sent,
      p_gone: [...gone],
      p_failed: [...failed],
    })
    if (doneError) throw new Error(`follower done failed: ${doneError.message}`)

    totals.claimed += rows.length
    totals.sent += sent.length
    totals.retired += gone.size
    totals.failed += failed.size
    if (rows.length < 200) break
  }
  return totals
}
