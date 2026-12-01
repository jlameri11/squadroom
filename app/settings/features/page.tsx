import { redirect } from 'next/navigation'

/**
 * Settings → Features was the list of switches (0242). Since 1 Dec 2026 a
 * feature is added, not switched off: the one list is More → Add features.
 */
export default function FeaturesPage() {
  redirect('/more/features')
}
