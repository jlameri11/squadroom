'use client'

import Link from 'next/link'
import { useScreen } from '@/lib/hooks/use-screen'
import { FAMILIES_LINE } from '@/lib/billing/rules'

/**
 * One line for the people who run a club whose Squadroom bill is overdue
 * (0520). Rendered only where the screen already knows the club is billed
 * (the `billing` marker in the features every screen reads), so a club that
 * is not billed — every club, while billing is not live — asks nothing.
 * `billing_notice` answers staff and committee only: a parent or a coach is
 * never told about the club's bill, and never sees this.
 */
type Notice = { phase: string; why?: string; days?: number; read_only: boolean; read_only_from?: string | null; may_pay: boolean; sentence?: string | null }

const day = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString('en-AU', { day: 'numeric', month: 'long', timeZone: 'Australia/Sydney' }) : ''

export function BillingBanner({ orgId }: { orgId: string }) {
  const { data } = useScreen<Notice>('billing_notice', { p_academy: orgId })
  if (!data || !['unpaid', 'notice', 'read_only'].includes(data.phase)) return null
  const line = data.read_only
    ? 'Club set-up is read-only until the Squadroom bill is paid.'
    : data.phase === 'notice'
      ? `Club set-up becomes read-only on ${day(data.read_only_from)} unless the Squadroom bill is paid.`
      : data.why === 'free_start_ended' ? 'Your free start has ended. Choose how to pay Squadroom.' : 'Your Squadroom bill is overdue.'
  const body = (
    <>
      <span className="block font-semibold" data-billing-banner-line>{line}</span>
      <span className="mt-1 block text-ink-2">{data.may_pay ? '' : 'Your club’s owner or Treasurer can pay it. '}{FAMILIES_LINE}</span>
    </>
  )
  return data.may_pay ? (
    <Link href="/more/billing" className="card mb-5 block px-3.5 py-3 text-sm" style={{ borderColor: 'var(--accent)' }} data-billing-banner data-phase={data.phase}>{body}</Link>
  ) : (
    <div className="card mb-5 px-3.5 py-3 text-sm" style={{ borderColor: 'var(--accent)' }} data-billing-banner data-phase={data.phase}>{body}</div>
  )
}
