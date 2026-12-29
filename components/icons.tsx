/**
 * The one icon set (the look, Joey 22 Dec 2026; docs/DESIGN.md).
 *
 * Thin strokes on a 24px grid, drawn in the colour of the text beside them,
 * sized by that text (`.icon` in globals.css: 1.15em) unless a class says
 * otherwise. No emoji anywhere in the interface: an emoji is drawn by the
 * phone, in the phone's colours, and looks different on every one.
 *
 * `<Icon name="trophy" />` is decoration (aria-hidden); give it `label` when
 * the icon is the only thing saying something. The three cards of the game
 * are `<CardIcon colour="yellow" />`: a card is a card-shaped mark in its own
 * colour — the one place a yellow is a yellow, because that is what it is.
 *
 * No imports and no hooks: usable from a server page, a client screen and a
 * next/og share card alike (`IconSvg` takes explicit sizes for Satori).
 */

const P = {
  // --- navigation ---
  home: <path d="M3 11l9-7 9 7v9H3z" />,
  week: (
    <>
      <rect x="3" y="4.5" width="18" height="16" rx="1" />
      <path d="M3 9.5h18" />
    </>
  ),
  chat: <path d="M21 12a8 8 0 0 1-11.6 7.1L4 21l1.9-5.4A8 8 0 1 1 21 12z" />,
  people: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5M16 4.5a3.5 3.5 0 0 1 0 7" />
    </>
  ),
  family: (
    <>
      <circle cx="8" cy="8" r="3" />
      <circle cx="16" cy="10" r="2.5" />
      <path d="M3 20c.6-3 2.6-5 5-5s4.4 2 5 5M13 20c.4-2.2 1.6-3.6 3-3.6s2.6 1.4 3 3.6" />
    </>
  ),
  person: (
    <>
      <circle cx="12" cy="8" r="3.5" />
      <path d="M5 20c.9-3.6 3.6-5.5 7-5.5s6.1 1.9 7 5.5" />
    </>
  ),
  fixtures: <path d="M4 6h16M4 12h16M4 18h10" />,
  forms: (
    <>
      <path d="M5 3h10l4 4v14H5z" />
      <path d="M9 12h6M9 16h6" />
    </>
  ),
  money: (
    <>
      <rect x="2.5" y="6" width="19" height="13" rx="1" />
      <path d="M2.5 10.5h19" />
    </>
  ),
  trophy: <path d="M8 4h8v5a4 4 0 0 1-8 0zM8 5H4.5v1.5A3 3 0 0 0 8 9.4M16 5h3.5v1.5A3 3 0 0 1 16 9.4M12 13v4M8 21h8M9.5 17h5" />,
  plus: <path d="M12 5v14M5 12h14" />,
  board: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="1" />
      <path d="M12 4v16M3 12h4M17 12h4" />
    </>
  ),
  settings: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M18.7 5.3l-2.1 2.1M7.4 16.6l-2.1 2.1" />
    </>
  ),
  whistle: (
    <>
      <circle cx="9" cy="14" r="5" />
      <path d="M13 11l8-3v4l-7 2M9 9V6" />
    </>
  ),
  score: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="1" />
      <path d="M12 5v14M7 10v4M16.5 10h1.5v4h-1.5z" />
    </>
  ),
  stats: <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />,
  play: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="1" />
      <path d="M10 9l5 3-5 3z" />
    </>
  ),
  growth: <path d="M4 19l5-6 4 3 7-9" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 8v4l3 2" />
    </>
  ),
  more: <path d="M5 12h.01M12 12h.01M19 12h.01" />,
  tick: <path d="M4 12l5 5L20 6" />,
  pin2: (
    <>
      <path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z" />
      <circle cx="12" cy="10" r="2.5" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="M20 20l-3.5-3.5" />
    </>
  ),
  // --- things said on a screen ---
  ball: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7.5l4 2.9-1.5 4.7h-5L8 10.4zM12 3v4.5M20.5 9.5L16 10.4M17.5 19l-3-3.9M6.5 19l3-3.9M3.5 9.5L8 10.4" />
    </>
  ),
  assist: <path d="M4 17c5 0 8-2 10-7M10.5 9.5L14 10l.5 3.5M18 6.5h.01M20 17H9" />,
  kickoff: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M10 8.5l5.5 3.5-5.5 3.5z" />
    </>
  ),
  pause: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M10 9v6M14 9v6" />
    </>
  ),
  flag: <path d="M5 21V4M5 4h13l-2.5 4.5L18 13H5" />,
  megaphone: <path d="M4 10v4h3l8 4V6l-8 4zM18.5 9.5a4 4 0 0 1 0 5M7.5 14l1 5h2.5l-1-4" />,
  video: (
    <>
      <rect x="3" y="6" width="13" height="12" rx="1" />
      <path d="M16 10.5l5-3v9l-5-3z" />
    </>
  ),
  camera: (
    <>
      <path d="M3.5 8h4l1.5-2.5h6L16.5 8h4v11h-17z" />
      <circle cx="12" cy="13.2" r="3.2" />
    </>
  ),
  image: (
    <>
      <rect x="3.5" y="4.5" width="17" height="15" rx="1" />
      <path d="M3.5 16l5-5 4 4 2.5-2.5 5.5 5.5M15 9h.01" />
    </>
  ),
  mic: (
    <>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3M9 21h6" />
    </>
  ),
  file: (
    <>
      <path d="M6 3h8l4 4v14H6z" />
      <path d="M14 3v4h4" />
    </>
  ),
  phone: <path d="M6 3.5h3.5l1.5 4-2 1.5a11 11 0 0 0 6 6l1.5-2 4 1.5V18a2.5 2.5 0 0 1-2.7 2.5C10.500 19.800 4.200 13.500 3.500 6.200A2.5 2.5 0 0 1 6 3.500z" />,
  pin: <path d="M9 3.5h6l-1 6 3.5 3.5h-11L10 9.500zM12 13v7.500" />,
  poll: <path d="M5 20V11M12 20V4M19 20v-6M3 20h18" />,
  calendar: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="1" />
      <path d="M8 3v4M16 3v4M3 10h18" />
    </>
  ),
  ground: (
    <>
      <rect x="3" y="5.5" width="18" height="13" rx="1" />
      <path d="M12 5.500v13M3 9.500h3v5H3M21 9.500h-3v5h3" />
      <circle cx="12" cy="12" r="2" />
    </>
  ),
  committee: <path d="M3.5 9.500L12 4l8.500 5.500zM5.500 9.500V18M10 9.500V18M14 9.500V18M18.500 9.500V18M3.500 20.500h17" />,
  clipboard: (
    <>
      <rect x="5" y="4.5" width="14" height="16.5" rx="1" />
      <path d="M9 3h6v3.500H9zM9 11h6M9 15h4" />
    </>
  ),
  warn: <path d="M12 4l9.500 16h-19zM12 10v4.500M12 17.500h.01" />,
  star: <path d="M12 3.500l2.600 5.400 5.900.800-4.300 4.100 1 5.800-5.200-2.800-5.200 2.800 1-5.800-4.300-4.100 5.900-.800z" />,
  edit: <path d="M4 20l1-4.500L16.500 4l3.500 3.500L8.500 19zM14 6.500l3.500 3.500" />,
  // --- how did it go: three faces, drawn the same way ---
  'face-good': (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M8 14c1 1.800 2.400 2.700 4 2.700s3-.900 4-2.700M9 9.500h.01M15 9.500h.01" />
    </>
  ),
  'face-ok': (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M8.500 15h7M9 9.500h.01M15 9.500h.01" />
    </>
  ),
  'face-bad': (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M8 16.200c1-1.800 2.400-2.700 4-2.700s3 .900 4 2.700M9 9.500h.01M15 9.500h.01" />
    </>
  ),
} as const

export type IconName = keyof typeof P

export function Icon({ name, label, className, style }: { name: IconName; label?: string; className?: string; style?: React.CSSProperties }) {
  return (
    <svg viewBox="0 0 24 24" className={className ? `icon ${className}` : 'icon'} style={style} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true} data-icon={name}>
      {P[name]}
    </svg>
  )
}

/** The same drawing with everything written out, for next/og (Satori reads no stylesheet). */
export function IconSvg({ name, size, colour }: { name: IconName; size: number; colour: string }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke={colour} strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round">
      {P[name]}
    </svg>
  )
}

const CARD = { yellow: 'var(--card-yellow)', red: 'var(--card-red)', blue: 'var(--card-blue)' } as const
export type CardColour = keyof typeof CARD

/** A yellow, red or blue card: a small upright card in its own colour, with a hairline so it shows on any ground. */
export function CardIcon({ colour, label, className }: { colour: CardColour; label?: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className ? `icon icon-card ${className}` : 'icon icon-card'} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true} data-icon={`card-${colour}`}>
      <rect x="6.5" y="3" width="11" height="18" rx="1.5" fill={CARD[colour]} stroke="var(--edge)" strokeWidth="1" />
    </svg>
  )
}

/**
 * A line the APP wrote into a chat (the sideline ticker, a fixture or poll
 * preview) starts with a mark the database still stores as an emoji — the
 * text is also a push notification, which has no icons. On a screen the mark
 * is drawn from this set instead. Only these exact openings are touched: a
 * person's own message, emoji and all, is theirs and is left alone.
 */
const APP_LINES: [RegExp, IconName | CardColour][] = [
  [/^🟢 (?=Kick-off)/u, 'kickoff'],
  [/^⚽ (?=GOAL!|.* score\b)/u, 'ball'],
  [/^⏸ (?=Half time)/u, 'pause'],
  [/^🏁 (?=Full time)/u, 'flag'],
  [/^🟨 (?=Yellow card)/u, 'yellow'],
  [/^🟥 (?=Red card)/u, 'red'],
  [/^🟦 (?=Blue card)/u, 'blue'],
  [/^📣 /u, 'megaphone'],
  [/^📅 /u, 'calendar'],
  [/^📊 /u, 'poll'],
]

export function appLine(body: string): { mark: IconName | CardColour | null; text: string } {
  for (const [re, mark] of APP_LINES) if (re.test(body)) return { mark, text: body.replace(re, '') }
  return { mark: null, text: body }
}

/** The mark of an app-written line, as an icon. */
export function AppMark({ mark }: { mark: IconName | CardColour }) {
  return mark === 'yellow' || mark === 'red' || mark === 'blue' ? <CardIcon colour={mark} className="mr-1" /> : <Icon name={mark} className="mr-1" />
}
