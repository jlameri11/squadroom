/**
 * The compliance dashboard's words (hiro item 12; 0373; switch
 * `compliance`): one place for what each state is called, shared by the
 * screen and the association's export. No imports.
 */
export type CheckState = 'current' | 'expiring_30' | 'expiring_60' | 'expired' | 'missing' | 'unverified' | 'barred'

export const STATE_WORDS: Record<CheckState, string> = {
  current: 'Current',
  expiring_30: 'Expires within 30 days',
  expiring_60: 'Expires within 60 days',
  expired: 'Expired',
  missing: 'Missing',
  unverified: 'Not yet verified',
  barred: 'Barred',
}
export const STATE_SHORT: Record<CheckState, string> = {
  current: 'Current',
  expiring_30: '30 days',
  expiring_60: '60 days',
  expired: 'Expired',
  missing: 'Missing',
  unverified: 'Not verified',
  barred: 'Barred',
}
/** Worst first: the order the dashboard lists and counts in. */
export const STATE_ORDER: CheckState[] = ['barred', 'missing', 'expired', 'unverified', 'expiring_30', 'expiring_60', 'current']
export const stateTone = (s: CheckState): 'no' | 'warn' | 'yes' => (s === 'current' ? 'yes' : s === 'expiring_30' || s === 'expiring_60' ? 'warn' : 'no')

export type ExportRow = {
  name: string; roles: string; teams: string
  wwcc_state: CheckState; wwcc_kind: string | null; wwcc_number: string | null; wwcc_expires_on: string | null
  wwcc_verified_on: string | null; wwcc_verified_by: string | null
  is_coach: boolean; licence_state: CheckState; licences: string | null
  reminded_wwcc: string | null; reminded_licence: string | null
}

/** The association's spreadsheet: one row a person. */
export function complianceTable(club: string, rows: ExportRow[], licencesOn: boolean): (string | number | null)[][] {
  const head = ['Club', 'Name', 'Roles', 'Teams', 'Check', 'Number', 'Expires', 'Status', 'Verified on', 'Verified by', 'Last reminded']
  if (licencesOn) head.push('Coaching certificates', 'Certificate status', 'Certificate last reminded')
  return [
    head,
    ...rows.map((r) => {
      const row: (string | number | null)[] = [
        club, r.name, r.roles, r.teams,
        r.wwcc_state === 'missing' ? '' : r.wwcc_kind === 'exemption' ? 'Exemption' : 'Working With Children Check',
        r.wwcc_number, r.wwcc_expires_on, STATE_WORDS[r.wwcc_state], r.wwcc_verified_on, r.wwcc_verified_by, r.reminded_wwcc,
      ]
      if (licencesOn) row.push(r.licences, r.is_coach ? STATE_WORDS[r.licence_state] : 'Not a coach', r.reminded_licence)
      return row
    }),
  ]
}
