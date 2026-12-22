import type { Config } from '@netlify/functions'

/**
 * Once a day: the work the database queued for Stripe that nobody was there
 * to do (a deleted team's subscription cancelled, a club's bill counted
 * again, a child's Analysis Pro ended and refunded because the team now has
 * Coach Pro), every club's subscription read back as the safety net for a
 * webhook that never landed, and the email beside each overdue reminder.
 *
 * It only knocks on the app's own door (app/api/billing/drain), which holds
 * the code and the keys; the door opens to the service-role key and nothing
 * else. With billing dormant the queue is empty and this is one cheap call
 * a day. 22:50 UTC is 09:50 in Sydney, ten minutes after the reminders are
 * queued (0520) — a weekday morning's email, never a Saturday dawn's push.
 */
export default async function handler() {
  const site = process.env.URL ?? process.env.NEXT_PUBLIC_SITE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!site || !key) return new Response('Missing configuration', { status: 500 })
  const res = await fetch(`${site}/api/billing/drain`, {
    method: 'POST',
    headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify({ resync: true, email: true }),
  })
  return new Response(await res.text(), { status: res.ok || res.status === 503 ? 200 : 500, headers: { 'Content-Type': 'application/json' } })
}

export const config: Config = {
  schedule: '50 22 * * *',
}
