import { EventScreen } from './event-screen'

/** A hosted event, for the people it is for and the people who run it (0561–0562). */
export const metadata = { title: 'Event' }

export default async function EventPage(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params
  return <EventScreen eventId={id} />
}
