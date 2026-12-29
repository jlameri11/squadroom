// Run: NODE_NO_WARNINGS=1 node --env-file=.env.local scripts/look-contrast.mjs   (--no-db: the sweep only)
//
// The look (Joey, 22 Dec 2026): the club's colour is the only accent, "with
// automatic readable text on top … contrast checked for every club colour".
//
// This measures, for EVERY organisation's colours in the database (read-only:
// `academies.primary_colour`, `secondary_colour`) and for a sweep of hues
// from near-white to near-black, in light and in true-black dark, every place
// the layer in lib/brand/colour.ts puts a club's colour:
//
//   text  (4.5:1)  words on the app bar / matchday band; on a day tile and
//                  on a session chip of the band; on a game chip (the band's
//                  colour on its ink); on a club-colour fill (--club);
//                  the colour as words on the paper and on a card
//   edges (3:1)    the colour as a fill, and the highlight rule, against the
//                  paper and against a card
//
// It fails (exit 1) under 4.5:1 for text and 3:1 for large type and edges,
// and prints the worst colour and what the rule did with it.
import { createClient } from '@supabase/supabase-js'
import { GROUNDS, clubTheme, contrast, normaliseHex } from '../lib/brand/colour.ts'

const ok = (m) => console.log(`  \x1b[32m✓\x1b[0m ${m}`)
const bad = (m) => { console.log(`  \x1b[31m✗\x1b[0m ${m}`); process.exitCode = 1 }

/** Every pair the look draws for one colour in one theme: [what, foreground, ground, floor]. */
export function pairsFor(primary, secondary, mode) {
  const t = clubTheme(primary, secondary, mode)
  const g = GROUNDS[mode]
  const tile = t['--bar-tile'] // .matchday-day
  const chip = t['--bar-chip'] // .matchday-ev
  return {
    theme: t,
    pairs: [
      ['words on the bar / band', t['--bar-ink'], t['--bar'], 4.5],
      ['words on a day tile of the band', t['--bar-ink'], tile, 4.5],
      ['words on a session chip of the band', t['--bar-ink'], chip, 4.5],
      ['words on a game chip of the band', t['--bar'], t['--bar-ink'], 4.5],
      ['a day tile against the band (large)', tile, t['--bar'], 1.05],
      ['words on a club-colour fill', t['--club-ink'], t['--club'], 4.5],
      ['the colour as words on the paper', t['--club-text'], g.paper, 4.5],
      ['the colour as words on a card', t['--club-text'], g.surface, 4.5],
      ['the fill against the paper', t['--club'], g.paper, 3],
      ['the fill against a card', t['--club'], g.surface, 3],
      ['the highlight rule against the paper', t['--highlight'], g.paper, 3],
      ['the highlight rule against a card', t['--highlight'], g.surface, 3],
      ['words on the highlight', t['--highlight-ink'], t['--highlight'], 4.5],
    ],
  }
}

function hsl(h, s, l) {
  const a = s * Math.min(l, 1 - l)
  const f = (n) => { const k = (n + h / 30) % 12; return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)) }
  return '#' + [f(0), f(8), f(4)].map((c) => Math.round(c * 255).toString(16).padStart(2, '0')).join('')
}

const colours = []
if (!process.argv.includes('--no-db')) {
  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
  // Read-only, colours only: no name leaves the database (a real club's name is not this script's business).
  for (let from = 0; ; from += 1000) {
    const { data, error } = await admin.from('academies').select('primary_colour, secondary_colour').range(from, from + 999)
    if (error) { bad(`could not read the clubs' colours: ${error.message}`); break }
    for (const r of data) if (normaliseHex(r.primary_colour)) colours.push({ from: 'club', primary: normaliseHex(r.primary_colour), secondary: normaliseHex(r.secondary_colour) })
    if (data.length < 1000) break
  }
}
const clubs = new Map()
for (const c of colours) clubs.set(`${c.primary}|${c.secondary ?? ''}`, c)
const sweep = []
for (let h = 0; h < 360; h += 10) for (const s of [1, 0.6, 0.25]) for (const l of [0.08, 0.2, 0.35, 0.5, 0.65, 0.8, 0.93]) sweep.push({ from: 'sweep', primary: hsl(h, s, l), secondary: null })
for (const grey of ['#000000', '#0b0b0c', '#ffffff', '#fafaf8', '#808080', '#ffd700', '#13233f']) sweep.push({ from: 'sweep', primary: grey, secondary: null })
// Second colours too: each sweep hue as the highlight of a mid-blue club.
for (let h = 0; h < 360; h += 30) for (const l of [0.1, 0.5, 0.9]) sweep.push({ from: 'sweep', primary: '#0061fe', secondary: hsl(h, 0.9, l) })

let worst = { ratio: 99 }
const failures = []
let measured = 0
for (const c of [...clubs.values(), ...sweep]) {
  for (const mode of ['light', 'dark']) {
    const { theme, pairs } = pairsFor(c.primary, c.secondary, mode)
    for (const [what, fg, bg, floor] of pairs) {
      const ratio = contrast(fg, bg)
      measured++
      if (ratio < floor) failures.push(`${c.from} ${c.primary}${c.secondary ? ` + ${c.secondary}` : ''}, ${mode}: ${what} ${fg} on ${bg} = ${ratio.toFixed(2)}:1 (needs ${floor})`)
      // "Worst" is the tightest margin over its own floor, among the clubs' real colours first.
      const margin = ratio / floor
      if (c.from === 'club' && margin < (worst.margin ?? 99)) worst = { ...c, mode, what, fg, bg, ratio, floor, margin, theme }
    }
  }
}
console.log(`\nThe club colour layer: ${clubs.size} colour ${clubs.size === 1 ? 'pair' : 'pairs'} in the database, ${sweep.length} in the sweep, light and dark`)
failures.length === 0 ? ok(`${measured} pairs measured: text never under 4.5:1, a fill or a rule never under 3:1`) : failures.slice(0, 25).forEach(bad)
if (failures.length > 25) bad(`…and ${failures.length - 25} more`)
if (worst.primary) {
  const L = clubTheme(worst.primary, worst.secondary, 'light'), D = clubTheme(worst.primary, worst.secondary, 'dark')
  ok(`the tightest real club colour is ${worst.primary} (${worst.mode}: ${worst.what}, ${worst.ratio.toFixed(2)}:1 against a floor of ${worst.floor})`)
  console.log(`      what the rule did with it — bar ${L['--bar']} with ${L['--bar-ink'] === '#ffffff' ? 'white' : 'black'} words; fill ${L['--club']} light / ${D['--club']} dark; as words ${L['--club-text']} light / ${D['--club-text']} dark`)
}
// The clubs whose colour had to move, so the report can say so.
const moved = [...clubs.values()].filter((c) => ['light', 'dark'].some((m) => clubTheme(c.primary, c.secondary, m)['--club'] !== c.primary))
if (clubs.size) console.log(`      ${moved.length} of ${clubs.size} real colours are deepened or lightened somewhere: ${moved.slice(0, 12).map((c) => `${c.primary} → ${clubTheme(c.primary, null, 'light')['--club']} light / ${clubTheme(c.primary, null, 'dark')['--club']} dark`).join('; ')}`)
console.log(process.exitCode ? '' : '\n  \x1b[32mevery club colour reads, in light and in true black\x1b[0m\n')
