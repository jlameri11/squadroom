import { redirect } from 'next/navigation'
import { getUserId } from '@/lib/supabase/server'
import { TaxInvoicePage } from './tax-invoice'

/** One tax invoice from Squadroom to a club, to read or print. Thin: the gate. */
export default async function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const userId = await getUserId()
  if (!userId) redirect('/signin')
  const { id } = await params
  return <TaxInvoicePage id={id} />
}
