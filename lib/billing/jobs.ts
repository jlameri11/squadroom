import type Stripe from 'stripe'
import { fromAs, escapeHtml, mailConfigured, sendEach, type Mail } from '@/lib/mail/resend'
import { syncSubscription } from '@/lib/coach-pro-server'
import { syncClubBilling, syncClubQuantities, type Db } from '@/lib/billing/server'
import { siteUrl } from '@/lib/site'

/**
 * The work the database queues for the server (`billing_jobs`, 0520): the
 * things only a call to Stripe can do. Queued by triggers — a team ended or
 * was deleted (0521), a club's teams changed, a child's team got Coach Pro
 * (0523) — and done here: by the routes that have just handled money, and
 * by the scheduled sweep (netlify/functions/billing-sweep.mts) for
 * everything nobody was there for.
 *
 * A job is done when Stripe agrees, or when what it asked for is already so
 * (a subscription that is already cancelled is cancelled). A job that fails
 * is kept with its error and tried again, twelve times at most.
 */
type Job = { id: number; kind: string; payload: Record<string, unknown>; attempts: number }
export type JobHandler = (stripe: Stripe, admin: Db, payload: Record<string, unknown>) => Promise<Record<string, unknown> | void>

const gone = (err: unknown) => {
  const e = err as { code?: string; message?: string }
  return e.code === 'resource_missing' || /No such subscription|already been canceled|canceled subscription/i.test(e.message ?? '')
}

const handlers: Record<string, JobHandler> = {
  /** A team ended or was deleted: its own Coach Pro subscription stops being charged, now. */
  async cancel_coach_pro(stripe, admin, p) {
    const id = String(p.subscription ?? '')
    if (!id.startsWith('sub_')) return { skipped: 'no subscription' }
    try {
      await stripe.subscriptions.cancel(id)
    } catch (err) {
      if (!gone(err)) throw err
      return { already: true }
    }
    // The team may be gone (then there is no row to tell); when it is only ended, the row hears it from Stripe.
    await syncSubscription(stripe, admin as never, id).catch(() => null)
    return { cancelled: id }
  },
  /** An organisation was deleted: its Squadroom subscription stops being charged, now. */
  async cancel_club_bill(stripe, _admin, p) {
    const id = String(p.subscription ?? '')
    if (!id.startsWith('sub_')) return { skipped: 'no subscription' }
    try {
      await stripe.subscriptions.cancel(id)
    } catch (err) {
      if (!gone(err)) throw err
      return { already: true }
    }
    return { cancelled: id }
  },
  /** A paying club's teams, or its teams' Coach Pro on the bill, changed: count the bill again. */
  async sync_club_bill(stripe, admin, p) {
    const done = await syncClubQuantities(stripe, admin, String(p.academy_id ?? ''))
    return done ?? { skipped: 'no subscription' }
  },
}

/** Another part of the house adds its own kind of job (Analysis Pro's refund, 0523). */
export function registerBillingJob(kind: string, handler: JobHandler) {
  handlers[kind] = handler
}

/**
 * `only` narrows a drain to one team's jobs of one kind (0608: the screen
 * that has just ended a team asks for that team's cancellation now, and
 * must not be able to start anybody else's work).
 */
export async function drainBillingJobs(stripe: Stripe, admin: Db, limit = 25, only?: { kind: string; teamId: string }): Promise<{ done: number; failed: number; left: number }> {
  let q = admin.from('billing_jobs').select('id, kind, payload, attempts').is('done_at', null).lt('attempts', 12)
  if (only) q = q.eq('kind', only.kind).eq('payload->>team_id', only.teamId)
  const { data: jobs } = await q.order('id').limit(limit)
  let done = 0
  let failed = 0
  // Several "count the bill again" for one club are one count.
  const counted = new Set<string>()
  for (const job of (jobs ?? []) as Job[]) {
    const handler = handlers[job.kind]
    try {
      let result: Record<string, unknown> | void
      if (!handler) result = { skipped: 'unknown kind' }
      else if (job.kind === 'sync_club_bill' && counted.has(String(job.payload.academy_id))) result = { merged: true }
      else {
        result = await handler(stripe, admin, job.payload)
        if (job.kind === 'sync_club_bill') counted.add(String(job.payload.academy_id))
      }
      await admin.from('billing_jobs').update({ done_at: new Date().toISOString(), attempts: job.attempts + 1, last_error: null, result: result ?? {} }).eq('id', job.id)
      done++
    } catch (err) {
      failed++
      await admin.from('billing_jobs').update({ attempts: job.attempts + 1, last_error: String((err as Error).message ?? err).slice(0, 500) }).eq('id', job.id)
    }
  }
  const { count } = await admin.from('billing_jobs').select('id', { count: 'exact', head: true }).is('done_at', null).lt('attempts', 12)
  return { done, failed, left: count ?? 0 }
}

/** Every club's subscription read back from Stripe: the safety net for a webhook that never landed. */
export async function resyncClubBills(stripe: Stripe, admin: Db): Promise<number> {
  const { data } = await admin.from('org_billing').select('stripe_subscription_id').in('status', ['active', 'past_due']).not('stripe_subscription_id', 'is', null).limit(500)
  let n = 0
  for (const row of data ?? []) {
    await syncClubBilling(stripe, admin, row.stripe_subscription_id as string).then(() => n++).catch(() => null)
  }
  return n
}

/**
 * Every team's own Coach Pro subscription read back from Stripe (0608): the
 * safety net for a webhook that never landed, so a failed card is heard —
 * and its seven days start — within a day even then, and a payment that
 * recovered is heard too.
 */
export async function resyncCoachPro(stripe: Stripe, admin: Db): Promise<number> {
  const { data } = await admin.from('team_coach_pro').select('stripe_subscription_id').eq('source', 'stripe').in('status', ['active', 'past_due']).not('stripe_subscription_id', 'is', null).limit(500)
  let n = 0
  for (const row of data ?? []) {
    await syncSubscription(stripe, admin as never, row.stripe_subscription_id as string).then(() => n++).catch(() => null)
  }
  return n
}

const STEP_SUBJECT: Record<string, string> = {
  d1: 'Your Squadroom bill is overdue',
  d7: 'Your Squadroom bill is a week overdue',
  d14: 'Your Squadroom bill is two weeks overdue',
  notice: 'In 7 days your club’s set-up in Squadroom becomes read-only',
  read_only: 'Your club’s set-up in Squadroom is now read-only',
}

/**
 * The email beside each billing reminder the database queued (0520's
 * queue_billing_reminders puts it in the app and on the phone): to the
 * club's owners and Treasurer, at the address each gave. With no mail key
 * nothing is sent and nothing is marked, so it goes the day there is one —
 * unless the reminder is more than three days old by then.
 */
export async function emailBillingReminders(admin: Db): Promise<number> {
  if (!mailConfigured()) return 0
  const since = new Date(Date.now() - 3 * 86400000).toISOString()
  const { data: due } = await admin.from('org_billing_reminders').select('id, academy_id, step').is('emailed_at', null).gt('sent_at', since).limit(100)
  let sent = 0
  for (const r of due ?? []) {
    const { data: club } = await admin.from('academies').select('name').eq('id', r.academy_id).maybeSingle()
    const { data: owners } = await admin.from('academy_members').select('profile_id').eq('academy_id', r.academy_id).eq('status', 'active').contains('roles', ['owner'])
    const { data: treasurers } = await admin.from('club_roles').select('profile_id').eq('academy_id', r.academy_id).eq('role', 'treasurer')
    const ids = [...new Set([...(owners ?? []), ...(treasurers ?? [])].map((p) => p.profile_id as string))]
    const { data: emails } = ids.length ? await admin.from('account_emails').select('email').in('profile_id', ids) : { data: [] }
    const name = (club?.name as string | undefined) ?? 'Your club'
    const subject = STEP_SUBJECT[r.step as string] ?? STEP_SUBJECT.d1
    const text = [
      `${name}'s Squadroom bill is overdue.`,
      r.step === 'notice' ? 'In 7 days, club set-up (teams, programs, settings, features) becomes read-only until it is paid.'
        : r.step === 'read_only' ? 'Club set-up (teams, programs, settings, features) is now read-only until it is paid.' : '',
      'Families are never affected: chat, fixtures, availability, safeguarding reports and payments to your club keep working.',
      `Pay or change how you pay: ${siteUrl()}/more/billing`,
    ].filter(Boolean).join('\n\n')
    const mails: Mail[] = (emails ?? []).map((e) => ({
      from: fromAs('Squadroom'), to: e.email as string, subject, text,
      html: text.split('\n\n').map((p) => `<p>${escapeHtml(p)}</p>`).join(''),
    }))
    const out = await sendEach(mails)
    if (mails.length === 0 || out.some((id) => id !== null)) {
      await admin.from('org_billing_reminders').update({ emailed_at: new Date().toISOString() }).eq('id', r.id)
      sent += out.filter((id) => id !== null).length
    }
  }
  return sent
}
