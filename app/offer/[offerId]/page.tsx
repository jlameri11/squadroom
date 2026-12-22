import { redirect } from 'next/navigation'
import { getUserId } from '@/lib/supabase/server'
import { AppShellPage } from '@/components/shell-page'
import { OfferScreen } from './offer-screen'

/**
 * An offer of a squad place, after trials. Thin: the screen reads
 * my_offers, which is scoped to the children this person guards, so an
 * offer id that is not theirs simply is not there.
 */
export default async function OfferPage(props: { params: Promise<{ offerId: string }>; searchParams: Promise<{ k?: string }> }) {
  const userId = await getUserId()
  const { offerId } = await props.params
  // hiro item 8 (0361): the email's link carries a secret for one account. It
  // opens nothing by itself — sign in (or create the account) first, and come
  // straight back with it.
  const { k } = await props.searchParams
  const here = `/offer/${offerId}${typeof k === 'string' && /^[A-Za-z0-9_-]{20,80}$/.test(k) ? `?k=${k}` : ''}`
  if (!userId) redirect(`/signin?next=${encodeURIComponent(here)}`)
  return (
    <AppShellPage title="A place in a squad" back="/programs">
      <OfferScreen offerId={offerId} />
    </AppShellPage>
  )
}
