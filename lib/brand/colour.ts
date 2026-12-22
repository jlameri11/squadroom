/**
 * Colour arithmetic for anything painted in a colour Squadroom did not pick:
 * a club's colour, mostly.
 *
 * WCAG 2.x relative luminance and contrast ratio, and the one decision built
 * on them: text on a colour is the brand's near-black or white, whichever
 * reads better. A club that picks yellow gets black text on its buttons and
 * a club that picks navy gets white, without either of them being asked.
 */

export const INK_DARK = '#0b0b0c'
export const INK_LIGHT = '#ffffff'

/** "#abc", "#aabbcc" or "#aabbccdd" → [r, g, b] in 0..1, or null. */
export function parseHex(colour: string | null | undefined): [number, number, number] | null {
  if (!colour) return null
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(colour.trim())
  if (!m) return null
  let h = m[1]
  if (h.length === 3) h = h.split('').map((c) => c + c).join('')
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as [number, number, number]
}

/** WCAG relative luminance, 0 (black) to 1 (white). */
export function luminance(colour: string): number {
  const rgb = parseHex(colour)
  if (!rgb) return NaN
  const [r, g, b] = rgb.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** WCAG contrast ratio between two colours, 1 to 21. */
export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}

/**
 * The text colour for a surface painted `bg`: white where white reads
 * (4.5:1), else Squadroom's black, else — for the narrow band of mid-tones
 * where neither quite does (the black's own 0.3% of light costs it 4.44:1
 * at worst) — pure black, which always reaches 4.58:1 there. Something that
 * is not a hex colour (a CSS variable) gets the brand's own ink, which is
 * already right for the brand's own surface.
 */
export function inkOn(bg: string | null | undefined): string {
  if (!parseHex(bg)) return 'var(--brand-ink)'
  const light = contrast(bg as string, INK_LIGHT)
  const dark = contrast(bg as string, INK_DARK)
  if (light >= dark && light >= 4.5) return INK_LIGHT
  return dark >= 4.5 ? INK_DARK : '#000000'
}

// ---------------------------------------------------------------- the club

export type Mode = 'light' | 'dark'

/** The grounds a club's colour has to show up on — globals.css's paper and
 *  surface in each theme. */
export const GROUNDS: Record<Mode, { paper: string; surface: string }> = {
  light: { paper: '#FAFAF8', surface: '#FFFFFF' },
  dark: { paper: '#000000', surface: '#0E0E10' },
}

const toHex = (rgb: number[]) => '#' + rgb.map((c) => Math.round(Math.max(0, Math.min(1, c)) * 255).toString(16).padStart(2, '0')).join('')

/** `colour` moved `t` of the way (0..1) toward `toward`, in sRGB. */
export function mix(colour: string, toward: string, t: number): string {
  const a = parseHex(colour)
  const b = parseHex(toward)
  if (!a || !b) return colour
  return toHex(a.map((c, i) => c + (b[i] - c) * t))
}

/**
 * The nearest shade of `colour` that reaches `min`:1 against every ground —
 * deeper on a light page, lighter on a dark one. `adjusted` says whether it
 * had to move at all.
 */
export function reach(colour: string, grounds: string[], min: number, mode: Mode): { colour: string; adjusted: boolean } {
  const toward = mode === 'light' ? '#000000' : '#ffffff'
  for (let step = 0; step <= 50; step++) {
    const c = step === 0 ? colour.toLowerCase() : mix(colour, toward, step / 50)
    if (grounds.every((g) => contrast(c, g) >= min)) return { colour: c, adjusted: step > 0 }
  }
  return { colour: toward, adjusted: true }
}

/** "#abc" → "#aabbcc", lower case; anything else → null. */
export function normaliseHex(colour: string | null | undefined): string | null {
  const rgb = parseHex(colour)
  return rgb ? toHex(rgb) : null
}

/**
 * A panel drawn ON a club colour (a day tile on the matchday band, a chip on
 * a tile): the colour moved `t` of the way toward its own ink where the
 * words still read on it (4.5:1), and AWAY from the ink where they would not
 * — which only ever adds contrast. So a tile is always visible on the band
 * and its words always read, whatever the club picked.
 */
export function shadeOn(bg: string, t: number): string {
  const ink = inkOn(bg)
  const toward = mix(bg, ink, t)
  if (contrast(ink, toward) >= 4.5) return toward
  return mix(bg, ink === INK_LIGHT ? '#000000' : '#ffffff', t * 1.8)
}

/** Squadroom's own primary action in each theme (globals.css `--brand`): a club's colour never repaints it. */
const OWN: Record<Mode, { brand: string; ink: string }> = {
  light: { brand: INK_DARK, ink: INK_LIGHT },
  dark: { brand: INK_LIGHT, ink: INK_DARK },
}

/**
 * The CSS variables that put a club's colours on the app, for one theme.
 *
 * The look (Joey, 22 Dec 2026): Squadroom has no colour of its own, and the
 * club's colour is the ONLY accent. How a club colour is made readable:
 *
 *   --bar         the app bar and the matchday band: the club's colour
 *                 EXACTLY as it chose it, with black or white text, whichever
 *                 reads (always ≥ 4.5:1 — no colour is below that against
 *                 both). It gets a hairline edge only when it is nearly the
 *                 page's own colour (a white club in light, a black one in
 *                 true-black dark);
 *   --bar-tile    a day tile on the band and --bar-chip a chip on a tile:
 *                 the colour nudged toward its ink, or away from it where the
 *                 words would stop reading (`shadeOn`);
 *   --club        the colour as a FILL on the page (the match chip, a crest
 *                 tile, a ring): deepened toward black in light or lightened
 *                 toward white in dark, in 2% steps, only as far as it takes
 *                 to reach 3:1 against the paper AND the card; --club-ink is
 *                 its black or white text;
 *   --club-text   the colour as WORDS (a match time, a link-like label): the
 *                 same walk to 4.5:1. `--brand-text` is the same value, the
 *                 name the screens already use;
 *   --highlight   the second colour (else the first) for the active tab, the
 *                 bar on the current menu item and the 4px rule on a key
 *                 panel, held to 3:1 like any edge.
 *
 * `--brand` (the solid button) is NOT the club's: it stays black on a light
 * page and white on a dark one. Orange, green and red are not here and never
 * are: needs-you, going and out mean the same thing in every club.
 */
export function clubTheme(primary: string | null | undefined, secondary: string | null | undefined, mode: Mode): Record<string, string> | null {
  const p = normaliseHex(primary)
  if (!p) return null
  const s = normaliseHex(secondary) ?? p
  const g = GROUNDS[mode]
  const grounds = [g.paper, g.surface]
  const club = reach(p, grounds, 3, mode).colour
  const text = reach(p, grounds, 4.5, mode).colour
  const highlight = reach(s, grounds, 3, mode).colour
  // The header needs an edge only when it is nearly the page's own colour
  // (a white club in light mode, a black or navy one on true black).
  const barLine = contrast(p, g.paper) < 1.3 ? (mode === 'light' ? '#0b0b0c1f' : '#ffffff24') : 'transparent'
  return {
    '--bar': p,
    '--bar-ink': inkOn(p),
    '--bar-line': barLine,
    '--bar-tile': shadeOn(p, 0.1),
    '--bar-chip': shadeOn(p, 0.2),
    '--brand': OWN[mode].brand,
    '--brand-ink': OWN[mode].ink,
    '--club': club,
    '--club-ink': inkOn(club),
    '--club-text': text,
    '--brand-text': text,
    '--brand-soft': `${club}1a`,
    '--brand-faint': `${club}0d`,
    '--highlight': highlight,
    '--highlight-ink': inkOn(highlight),
  }
}

/**
 * The club's colours as one stylesheet: light, dark by the phone, and dark by
 * choice — the same three states as globals.css. `selector` is
 * `:root[data-club]` for the app (the attribute is set only on the app's own
 * screens) or `[data-club-scope]` for a club's public page.
 */
export function clubThemeCss(primary: string | null | undefined, secondary: string | null | undefined, selector = ':root[data-club]'): string {
  const light = clubTheme(primary, secondary, 'light')
  const dark = clubTheme(primary, secondary, 'dark')
  if (!light || !dark) return ''
  const decl = (v: Record<string, string>) => Object.entries(v).map(([k, x]) => `${k}:${x}`).join(';')
  const onRoot = selector.startsWith(':root')
  const darkByPhone = onRoot ? `${selector}:not([data-theme="light"])` : `:root:not([data-theme="light"]) ${selector}`
  const darkByChoice = onRoot ? `:root[data-theme="dark"]${selector.slice(':root'.length)}` : `:root[data-theme="dark"] ${selector}`
  return `${selector}{${decl(light)}}@media (prefers-color-scheme: dark){${darkByPhone}{${decl(dark)}}}${darkByChoice}{${decl(dark)}}`
}

/**
 * What the owner is told when a colour had to be adjusted to be readable —
 * in words, with the shade that is used instead. Empty when nothing moved.
 */
export function clubThemeNotes(primary: string | null | undefined, secondary: string | null | undefined): string[] {
  const p = normaliseHex(primary)
  if (!p) return []
  const notes: string[] = []
  for (const mode of ['light', 'dark'] as const) {
    const g = GROUNDS[mode]
    const grounds = [g.paper, g.surface]
    const brand = reach(p, grounds, 3, mode)
    const text = reach(p, grounds, 4.5, mode)
    if (brand.adjusted || text.adjusted) {
      notes.push(
        mode === 'light'
          ? `${p} is too pale to read on a white screen, so its accents and links use a deeper ${text.adjusted ? text.colour : brand.colour} in light mode. Your header stays ${p}.`
          : `${p} is too dark to read in dark mode, so its accents and links use a lighter ${text.adjusted ? text.colour : brand.colour} there. Your header stays ${p}.`
      )
    }
    const s = normaliseHex(secondary)
    if (s) {
      const hl = reach(s, grounds, 3, mode)
      if (hl.adjusted) notes.push(`Your second colour, ${s}, shows as ${hl.colour} for highlights in ${mode} mode so it can be seen.`)
    }
  }
  return notes
}
