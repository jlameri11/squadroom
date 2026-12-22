/**
 * The Treasurer's Xero files (hiro item 11; 0370; switch `xero_export`).
 *
 * The database hands over the money of a date range as plain rows
 * (`xero_rows`) and the club's mapping (`xero_mapping`); this file shapes
 * them into Xero's three CSV import templates. The screen's preview and the
 * download route both call `xeroFiles`, so what a Treasurer checks is what
 * the file holds. No imports: a suite uses it directly.
 *
 * The column layouts are Xero's templates as known when this was written —
 * nobody may browse to confirm them from here (NEEDS JOEY: confirm against
 * the templates Xero offers today under each Import screen). The screen
 * says which template each file is for and to try a small import first.
 */
export type XeroTax = 'GST on Income' | 'GST Free Income' | 'GST on Expenses' | 'GST Free Expenses' | 'BAS Excluded'
export type KindMap = { account?: string; tax?: XeroTax | ''; tracking?: 'none' | 'team' | 'program' | 'fixed'; tracking_option?: string }
export type XeroMapping = { tracking_name?: string; kinds?: Record<string, KindMap> }

export type FeeRow = { kind: string; date: string; due: string; number: string; contact: string; description: string; amount_cents: number; kit_cents: number; team: string | null; program: string | null }
export type BankRow = { kind: string; refund?: boolean; date: string; amount_cents: number; payee: string; description: string; reference: string; team: string | null; program: string | null }
export type BillRow = { kind: string; date: string; due: string; number: string; contact: string; description: string; quantity: number; unit_cents: number; amount_cents: number; team: string | null; program: string | null }
export type XeroRows = { from: string; to: string; club: string; fees: FeeRow[]; bank: BankRow[]; bills: BillRow[] }

type Side = 'income' | 'expense'
const KNOWN: { key: string; label: string; side: Side }[] = [
  { key: 'program:squad', label: 'Squad season fees', side: 'income' },
  { key: 'program:development', label: 'Development program fees', side: 'income' },
  { key: 'program:trial', label: 'Trial fees', side: 'income' },
  { key: 'program:camp', label: 'Holiday camp fees', side: 'income' },
  { key: 'program:term_class', label: 'Term class fees', side: 'income' },
  { key: 'program:tournament', label: 'Tournament and gala day fees', side: 'income' },
  { key: 'team_fee', label: 'Team levies', side: 'income' },
  { key: 'club_fee', label: 'Whole-club fees', side: 'income' },
  { key: 'kit', label: 'Kit', side: 'income' },
  { key: 'card_fee', label: 'Card fees passed on to families', side: 'income' },
  { key: 'entry_fee', label: 'Competition entry fees received', side: 'income' },
  { key: 'referee_pay', label: 'Referee pay', side: 'expense' },
  { key: 'staff_pay', label: 'Casual-staff pay', side: 'expense' },
]

export function kindLabel(key: string): string {
  const known = KNOWN.find((k) => k.key === key)
  if (known) return known.label
  const tail = key.replace(/^program:/, '').replace(/_/g, ' ')
  return `${tail.charAt(0).toUpperCase()}${tail.slice(1)} fees`
}
export function kindSide(key: string): Side {
  return KNOWN.find((k) => k.key === key)?.side ?? 'income'
}
/** The tax types Xero's Australian organisations use, for a kind of money. */
export function taxChoices(key: string): XeroTax[] {
  return kindSide(key) === 'income' ? ['GST on Income', 'GST Free Income', 'BAS Excluded'] : ['GST on Expenses', 'GST Free Expenses', 'BAS Excluded']
}

/** Every kind of money in the rows, in the registry's order, the unknown ones after. */
export function kindsIn(rows: XeroRows): string[] {
  const seen = new Set<string>()
  for (const f of rows.fees) {
    if (f.amount_cents > 0) seen.add(f.kind)
    if (f.kit_cents > 0) seen.add('kit')
  }
  for (const b of rows.bank) seen.add(b.kind)
  for (const b of rows.bills) seen.add(b.kind)
  const order = KNOWN.map((k) => k.key)
  return [...seen].sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99) || a.localeCompare(b))
}
/** The kinds the mapping screen always offers, plus whatever the range holds. */
export function kindsToMap(rows: XeroRows | null, league: boolean): string[] {
  const base = league ? ['entry_fee', 'referee_pay', 'staff_pay'] : ['program:squad', 'team_fee', 'club_fee', 'staff_pay']
  const all = new Set([...base, ...(rows ? kindsIn(rows) : [])])
  const order = KNOWN.map((k) => k.key)
  return [...all].sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99) || a.localeCompare(b))
}

/** Xero reads a date as the organisation's region does: day first, for Australia. */
export function xeroDate(ymd: string): string {
  const [y, m, d] = ymd.slice(0, 10).split('-')
  return `${d}/${m}/${y}`
}
const dollars = (cents: number) => (cents / 100).toFixed(2)

export const INVOICE_COLUMNS = [
  '*ContactName', 'EmailAddress', 'POAddressLine1', 'POAddressLine2', 'POAddressLine3', 'POAddressLine4', 'POCity', 'PORegion', 'POPostalCode', 'POCountry',
  '*InvoiceNumber', 'Reference', '*InvoiceDate', '*DueDate', 'Total', 'InventoryItemCode', '*Description', '*Quantity', '*UnitAmount', 'Discount',
  '*AccountCode', '*TaxType', 'TaxAmount', 'TrackingName1', 'TrackingOption1', 'TrackingName2', 'TrackingOption2', 'Currency', 'BrandingTheme',
]
export const BILL_COLUMNS = [
  '*ContactName', 'EmailAddress', 'POAddressLine1', 'POAddressLine2', 'POAddressLine3', 'POAddressLine4', 'POCity', 'PORegion', 'POPostalCode', 'POCountry',
  '*InvoiceNumber', '*InvoiceDate', '*DueDate', 'Total', 'InventoryItemCode', 'Description', '*Quantity', '*UnitAmount',
  '*AccountCode', '*TaxType', 'TaxAmount', 'TrackingName1', 'TrackingOption1', 'TrackingName2', 'TrackingOption2', 'Currency',
]
export const BANK_COLUMNS = ['*Date', '*Amount', 'Payee', 'Description', 'Reference', 'Cheque Number', 'Account Code', 'Tax Type']

/** Which Xero screen each file is imported on, in Xero's own words, and what to choose there. */
export const XERO_FILES: { key: 'invoices' | 'bank' | 'bills'; name: string; holds: string; template: string; where: string; note: string }[] = [
  {
    key: 'invoices',
    name: 'Fees',
    holds: 'What was asked of each family: one invoice per child per fee raised in the range, with kit as its own line.',
    template: 'Xero’s sales invoices import template (SalesInvoiceTemplate.csv)',
    where: 'Xero → Business → Invoices → Import',
    note: 'On Xero’s import screen choose “Tax inclusive”: the amounts are what the family pays. Invoices arrive as drafts.',
  },
  {
    key: 'bank',
    name: 'Payments and refunds',
    holds: 'Money in and out by the day it happened: each payment, each card fee passed on, each refund (a minus), a league’s entry fees received.',
    template: 'Xero’s bank statement import (a pre-coded CSV statement)',
    where: 'Xero → Accounting → Bank accounts → the account that stands for your Stripe balance → Manage account → Import a statement',
    note: 'Import it into a clearing account for Stripe, not your everyday bank account — Stripe pays the bank in lump sums. Map the columns once when Xero asks; payments recorded by hand say so in Reference.',
  },
  {
    key: 'bills',
    name: 'Referee and casual-staff pay',
    holds: 'What you paid people: a referee’s share of each run marked paid, and each casual-staff record in the range.',
    template: 'Xero’s bills import template (BillTemplate.csv)',
    where: 'Xero → Business → Bills to pay → Import',
    note: 'Bills arrive as drafts. Squadroom pays nobody: these are your records of what you paid by bank transfer or cash.',
  },
]

export type XeroFiles = {
  invoices: (string | number | null)[][]
  bank: (string | number | null)[][]
  bills: (string | number | null)[][]
  /** Kinds in the range with no account code or tax type yet: the files wait for them. */
  missing: string[]
  counts: { invoices: number; bank: number; bills: number }
  totals: { invoiced_cents: number; received_cents: number; refunded_cents: number; paid_out_cents: number }
}

export function xeroFiles(rows: XeroRows, mapping: XeroMapping): XeroFiles {
  const kinds = mapping.kinds ?? {}
  const of = (kind: string): KindMap => kinds[kind] ?? {}
  const tracking = (kind: string, row: { team: string | null; program: string | null }): [string, string] => {
    const m = of(kind)
    const name = (mapping.tracking_name ?? '').trim()
    if (!name) return ['', '']
    const option = m.tracking === 'team' ? row.team : m.tracking === 'program' ? row.program : m.tracking === 'fixed' ? m.tracking_option : null
    return option && option.trim() ? [name, option.trim()] : ['', '']
  }
  const missing = kindsIn(rows).filter((k) => !of(k).account?.trim() || !of(k).tax)

  const invoices: XeroFiles['invoices'] = [INVOICE_COLUMNS]
  const line = (f: FeeRow, kind: string, description: string, cents: number) => {
    const [tn, to] = tracking(kind, f)
    invoices.push([
      f.contact, '', '', '', '', '', '', '', '', '',
      f.number, '', xeroDate(f.date), xeroDate(f.due), '', '', description, 1, dollars(cents), '',
      of(kind).account ?? '', of(kind).tax ?? '', '', tn, to, '', '', 'AUD', '',
    ])
  }
  for (const f of rows.fees) {
    if (f.amount_cents > 0) line(f, f.kind, f.description, f.amount_cents)
    if (f.kit_cents > 0) line(f, 'kit', `Kit — ${f.description}`, f.kit_cents)
  }

  const bank: XeroFiles['bank'] = [BANK_COLUMNS]
  for (const b of rows.bank) {
    bank.push([xeroDate(b.date), dollars(b.amount_cents), b.payee, b.description, b.reference, '', of(b.kind).account ?? '', of(b.kind).tax ?? ''])
  }

  const bills: XeroFiles['bills'] = [BILL_COLUMNS]
  for (const b of rows.bills) {
    const [tn, to] = tracking(b.kind, b)
    bills.push([
      b.contact, '', '', '', '', '', '', '', '', '',
      b.number, xeroDate(b.date), xeroDate(b.due), '', '', b.description, b.quantity, dollars(b.unit_cents),
      of(b.kind).account ?? '', of(b.kind).tax ?? '', '', tn, to, '', '', 'AUD',
    ])
  }

  return {
    invoices, bank, bills, missing,
    counts: { invoices: new Set(rows.fees.map((f) => f.number)).size, bank: rows.bank.length, bills: rows.bills.length },
    totals: {
      invoiced_cents: rows.fees.reduce((n, f) => n + f.amount_cents + f.kit_cents, 0),
      received_cents: rows.bank.filter((b) => b.amount_cents > 0).reduce((n, b) => n + b.amount_cents, 0),
      refunded_cents: -rows.bank.filter((b) => b.amount_cents < 0).reduce((n, b) => n + b.amount_cents, 0),
      paid_out_cents: rows.bills.reduce((n, b) => n + b.amount_cents, 0),
    },
  }
}
