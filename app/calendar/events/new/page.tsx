import { EventForm } from '../event-form'

/** Host an event: one screen (0561). A thin shell; the form asks the browser who is looking. */
export const metadata = { title: 'Host an event' }

export default function NewEventPage() {
  return <EventForm eventId={null} />
}
