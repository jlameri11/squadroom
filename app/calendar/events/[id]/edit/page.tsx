import { EventForm } from '../../event-form'

/** Change a hosted event: the same one screen, filled in. params is a Promise in Next 16. */
export const metadata = { title: 'Change the event' }

export default async function EditEventPage(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params
  return <EventForm eventId={id} />
}
