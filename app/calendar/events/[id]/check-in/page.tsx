import { CheckIn } from './check-in'

/** The door: names or a QR, kept when there is no signal (0562). */
export const metadata = { title: 'Check-in' }

export default async function CheckInPage(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params
  return <CheckIn eventId={id} />
}
