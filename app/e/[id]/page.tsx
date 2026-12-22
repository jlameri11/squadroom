import { PublicEvent } from './public-event'

/**
 * /e/<id> — a hosted event's shared link (0563). A public event is read
 * here with no account; anything else asks the reader to sign in and then
 * shows it only if it is for them. Nothing is fetched on the server: the
 * page is a shell, and the browser asks the one public function.
 */
export const metadata = { title: 'You’re invited' }

export default async function PublicEventPage(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params
  return <PublicEvent eventId={id} />
}
