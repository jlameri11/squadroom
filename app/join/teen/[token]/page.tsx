import { TeenInvite } from './teen-invite'

/**
 * /join/teen/<secret> — the link a parent sends their 13–17 child (0570).
 * A shell: the secret is read by the browser and handed to the database,
 * which is the only thing that knows whether it is good. params is a
 * Promise in Next 16.
 */
export const metadata = { title: 'Your Squadroom login', robots: { index: false } }

export default async function TeenInvitePage(props: { params: Promise<{ token: string }> }) {
  const { token } = await props.params
  return <TeenInvite token={token} />
}
