import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/database.types'
import { generateSecret, hashSecret } from '@/lib/join'
import { fromAs, mailConfigured, sendEach, type Mail } from '@/lib/mail/resend'
import { siteUrl } from '@/lib/stripe/client'
import { money } from '@/lib/money'
import { renderClubEmail, type ClubEmailFields, type ClubEmailKind, type ClubEmailTemplate } from '@/lib/mail/club-templates'

type Admin = SupabaseClient<Database>

/** The club as an email shows it, and the wording it has made its own (0361). Server only. */
export async function clubMailContext(admin: Admin, academyId: string) {
  const [{ data: club }, { data: rows }] = await Promise.all([
    admin.from('academies').select('name, logo_url, primary_colour').eq('id', academyId).maybeSingle(),
    admin.from('club_email_templates' as never).select('kind, subject, body').eq('academy_id', academyId),
  ])
  const templates: Partial<Record<ClubEmailKind, ClubEmailTemplate>> = {}
  for (const r of (rows ?? []) as unknown as { kind: ClubEmailKind; subject: string; body: string }[]) templates[r.kind] = { subject: r.subject, body: r.body }
  return { club: { name: club?.name ?? 'Your club', logo_url: club?.logo_url ?? null, primary_colour: club?.primary_colour ?? null }, templates }
}

/**
 * The link an offer's email carries (0361): a random secret for ONE offer
 * and ONE account, kept only as its hash, good until the offer's date. It
 * opens nothing on its own — the page needs that account signed in, and the
 * database checks the link was made for it.
 */
export async function mintOfferLink(admin: Admin, p: { academyId: string; offerId: string; profileId: string; expiresAt: string }): Promise<string> {
  const secret = generateSecret()
  // One live link per offer per account: a re-sent offer retires the old one.
  await admin.from('offer_links' as never).delete().eq('offer_id', p.offerId).eq('profile_id', p.profileId).is('used_at', null)
  await admin.from('offer_links' as never).insert({ academy_id: p.academyId, offer_id: p.offerId, profile_id: p.profileId, token_hash: hashSecret(secret), expires_at: p.expiresAt } as never)
  return `${siteUrl()}/offer/${p.offerId}?k=${secret}`
}

/** "The fee is $300.00: a deposit of $100.00 now, and the rest of $200.00 by 1 March." One total, its split. */
export function feeLine(fee: { amount_cents: number | null; deposit_cents?: number | null; due_on?: string | null } | null): string {
  if (!fee?.amount_cents) return ''
  if (!fee.deposit_cents) return `The fee is ${money(fee.amount_cents)}.`
  const by = fee.due_on ? ` by ${new Date(fee.due_on + 'T12:00:00').toLocaleDateString('en-AU', { day: 'numeric', month: 'long' })}` : ''
  return `The fee is ${money(fee.amount_cents)}: a deposit of ${money(fee.deposit_cents)} now, and the rest of ${money(fee.amount_cents - fee.deposit_cents)}${by}.`
}

export type ClubMailJob = { profileId: string; kind: ClubEmailKind; fields: ClubEmailFields; link?: string | null }

/**
 * Send each parent the club's email. WITHOUT A MAIL KEY NOTHING IS SENT and
 * the answer says so ('not_set_up'), so the screen can say it plainly; the
 * message in the app has already gone either way. Addresses are read here,
 * on the server, and never handed to the browser that asked.
 */
export async function sendClubEmails(admin: Admin, academyId: string, jobs: ClubMailJob[]): Promise<{ email: 'sent' | 'not_set_up' | 'none'; emailed: number; rendered: number }> {
  if (jobs.length === 0) return { email: 'none', emailed: 0, rendered: 0 }
  const { club, templates } = await clubMailContext(admin, academyId)
  const ids = [...new Set(jobs.map((j) => j.profileId))]
  const [{ data: emails }, { data: people }] = await Promise.all([
    admin.from('account_emails').select('profile_id, email').in('profile_id', ids),
    admin.from('profiles').select('id, full_name').in('id', ids),
  ])
  const mails: Mail[] = []
  for (const j of jobs) {
    const to = (emails ?? []).find((e) => e.profile_id === j.profileId)?.email
    // A placeholder address made from a phone number receives nothing.
    if (!to || /@squadroom\.invalid$/i.test(to)) continue
    const first = ((people ?? []).find((p) => p.id === j.profileId)?.full_name ?? '').trim().split(/\s+/)[0] || 'there'
    const out = renderClubEmail({ kind: j.kind, template: templates[j.kind] ?? null, club, fields: { parent_first_name: first, ...j.fields }, link: j.link ?? null, site: siteUrl() })
    mails.push({ from: fromAs(`${club.name} via Squadroom`), to, subject: out.subject, text: out.text, html: out.html })
  }
  if (!mailConfigured()) return { email: 'not_set_up', emailed: 0, rendered: mails.length }
  const sent = await sendEach(mails)
  return { email: 'sent', emailed: sent.filter(Boolean).length, rendered: mails.length }
}
