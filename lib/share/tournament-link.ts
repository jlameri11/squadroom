/**
 * A tournament's shared link and the text that goes with it (the simplicity
 * rebuild, Part 2, step 3; Joey, 30 Nov 2026).
 *
 * One address per division — the public match centre opened on that
 * division — and, when the text is about one team, that team named in it so
 * the page can offer "Follow <team>" and "This is my team" straight away.
 * The page reads `division` and `team`; nothing else is in the address, and
 * nothing in it is a secret: claiming a team still needs an account and the
 * organiser's say (CLAUDE.md, "One account for everyone").
 */
export function divisionLink(origin: string, slug: string, division: string, entryId?: string | null): string {
  const q = new URLSearchParams({ division })
  if (entryId) q.set('team', entryId)
  return `${origin.replace(/\/$/, '')}/c/${slug}?${q.toString()}`
}

/** "U10" → "the U10s"; "Girls" and "Open" stay as they are said. */
export function divisionWords(division: string): string {
  const d = division.trim()
  if (/^u\d{1,2}$/i.test(d)) return `the ${d.toUpperCase()}s`
  if (/^u\d{1,2}s$/i.test(d)) return `the ${d.slice(0, -1).toUpperCase()}s`
  return d
}

/**
 * The ready-to-send text, exactly as Joey wrote it:
 * "[Team] is in the U10s, Group A at [Tournament], [date]. Tap to see your
 * games and add your team: [link]". Without a team it speaks for the division.
 */
export function shareText(x: { team?: string | null; division: string; group?: string | null; tournament: string; date: string; link: string }): string {
  const where = `${divisionWords(x.division)}${x.group ? `, ${/^group /i.test(x.group) ? x.group : `Group ${x.group}`}` : ''}`
  return x.team
    ? `${x.team} is in ${where} at ${x.tournament}, ${x.date}. Tap to see your games and add your team: ${x.link}`
    : `${x.tournament}, ${x.date} — ${where}. Tap to see your games and add your team: ${x.link}`
}
