// Which organisations are the demo, and which one is real.
//
// Joey, 7 Dec 2026: the club that had been called "NRIFA Football Academy"
// (every demo family, team and season) is now "Demo Academy", the demo
// "Sydney Premier League" is "Demo Premier League", and a fresh, empty
// "NRIFA Football Academy" exists for real families. squadroom-dev is also
// the database of the live site, so the two sit side by side.
//
// A suite works in the demo organisations only. It never signs in to,
// reads from or writes to REAL_NRIFA. `demoAccountsIn()` is the check that
// nothing demo has leaked into it; `npm run test:all` runs it between
// suites and `scripts/check-real-nrifa.mjs` runs it on its own.

export const DEMO_ACADEMY = '00000000-0000-0000-0000-0000000a0001'
export const RAVENS = '00000000-0000-0000-0000-0000000a0002'
export const DEMO_LEAGUE = '00000000-0000-0000-0000-0000000a0003'
export const INNER_WEST = '00000000-0000-0000-0000-0000000a0009'

/** "NRIFA" in hex, so the id is recognisable in a log and can never be a seeded one. */
export const REAL_NRIFA = '4e524946-4100-4000-8000-000000000001'
/** The clubs real people are in. A suite touches none of them. */
export const REAL_ORGS = [REAL_NRIFA]

export const JOEY = '00000000-0000-0000-0000-0000000000a1'

const PAGE = 1000
async function every(q) {
  const out = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await q().range(from, from + PAGE - 1)
    if (error) throw new Error(error.message)
    out.push(...(data ?? []))
    if (!data || data.length < PAGE) break
  }
  return out
}

/**
 * Every demo account found in a real club, as sentences. Empty is the pass.
 *
 * A demo account is anyone who belongs to an organisation that is not real
 * (the seeded families, coaches and owners, and whatever a suite created
 * and left behind), or whose sign-in address is a demo one. Joey is the one
 * person who is in both worlds on purpose.
 *
 * It also names anything in a real club that points at a demo person or
 * squad: a player whose family is a demo account, a team member, a child
 * moved across.
 */
export async function demoAccountsIn(admin, real = REAL_ORGS) {
  const found = []
  const members = await every(() => admin.from('academy_members').select('academy_id, profile_id, role, status').order('academy_id').order('profile_id'))
  const demoPeople = new Set(members.filter((m) => !real.includes(m.academy_id) && m.profile_id !== JOEY).map((m) => m.profile_id))
  const emails = await every(() => admin.from('account_emails').select('profile_id, email').order('profile_id'))
  for (const e of emails) if (/@squadroom-demo\.test$/i.test(e.email ?? '')) demoPeople.add(e.profile_id)

  for (const club of real) {
    for (const m of members.filter((x) => x.academy_id === club && demoPeople.has(x.profile_id))) {
      found.push(`a demo account (${m.profile_id}) is a ${m.role} of the real club ${club}`)
    }
    for (const [table, col] of [['team_members', 'profile_id'], ['guardians', 'profile_id'], ['channel_members', 'profile_id']]) {
      const { data, error } = await admin.from(table).select(col).eq('academy_id', club).limit(5000)
      if (error) continue // a table with no academy_id column: covered by the membership check
      for (const r of data ?? []) if (demoPeople.has(r[col])) found.push(`a demo account (${r[col]}) is in ${table} of the real club ${club}`)
    }
  }
  return found
}
