import { HighlightScreen } from './highlight-screen'

/** One highlight: watch it, the coach's feedback, and — for the coach — review it (0580). */
export const metadata = { title: 'Highlight' }

export default async function HighlightPage(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params
  return <HighlightScreen highlightId={id} />
}
