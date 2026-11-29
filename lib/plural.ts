/**
 * A count with its noun: "1 sheet", "3 sheets" — never "1 sheets"
 * (Joey's usability pass, 29 Nov 2026).
 *
 * `count(1, 'game')` → "1 game"; `count(4, 'game')` → "4 games";
 * `count(1, 'person', 'people')` → "1 person". Use it wherever a number
 * that can be one is printed beside a word.
 */
export function count(n: number, one: string, many?: string): string {
  return `${n} ${noun(n, one, many)}`
}

/** Just the noun, for where the number is drawn apart from it. */
export function noun(n: number, one: string, many?: string): string {
  return n === 1 ? one : (many ?? `${one}s`)
}
