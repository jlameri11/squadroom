# Xero export (hiro item 11)

Switch: `xero_export` (More → Add features → "Xero export"), off by
default, for clubs and leagues. Migration 0370. Suite:
`scripts/test-hiro-11-xero-export.mjs`. For the money role only: owners,
admins, the President, the Secretary and the Treasurer.

## What the Treasurer does

1. **More → Xero export.** Pick the days (Last month, This month, Last three
   months, or any two dates up to about a year apart).
2. **Where each kind of money goes.** For each kind — squad fees, camp
   fees, team levies, whole-club fees, kit, card fees passed on, entry fees
   received, referee pay, casual-staff pay — type the account code from
   Xero's chart of accounts and choose the tax type. Optionally name a
   tracking category as it is named in Xero ("Team") and say what fills it
   for each kind: the team's name, the program's name, or always the same
   option. Save.
3. **The files.** Each of the three says what it holds, which Xero template
   it follows and where in Xero it is imported, with a preview of its first
   rows. A file with money of a kind that has no account code or tax type
   yet is not produced; the screen says which kind.
4. **Try a small import first.** Download a few days, import, and check a
   handful of lines landed in the right accounts before importing a month.

## The three files

Dates are day first (DD/MM/YYYY). Amounts are dollars with two places.

### 1. Fees — Xero's sales invoices import template

Imported at Xero → Business → Invoices → Import. Choose **Tax inclusive**
on Xero's import screen: the amounts are what the family pays. Invoices
arrive as drafts.

Columns, in order: `*ContactName, EmailAddress, POAddressLine1,
POAddressLine2, POAddressLine3, POAddressLine4, POCity, PORegion,
POPostalCode, POCountry, *InvoiceNumber, Reference, *InvoiceDate, *DueDate,
Total, InventoryItemCode, *Description, *Quantity, *UnitAmount, Discount,
*AccountCode, *TaxType, TaxAmount, TrackingName1, TrackingOption1,
TrackingName2, TrackingOption2, Currency, BrandingTheme`

One invoice per child per fee raised in the range (by the day the fee was
made). Filled: ContactName (the paying adult), InvoiceNumber (`SQ-` and
eight characters, the same every time for the same child and fee, so a
second import does not double it), InvoiceDate, DueDate, Description (the
fee's title and the player), Quantity 1, UnitAmount (what THIS family owes
after the sibling discount and any voucher), AccountCode, TaxType, the
tracking pair, Currency AUD. Kit inside a fee is a second line of the same
invoice, to its own account.

### 2. Payments and refunds — Xero's bank statement import (pre-coded)

Imported at Xero → Accounting → Bank accounts → the account that stands for
your Stripe balance → Manage account → Import a statement. **Use a clearing
account for Stripe, not the everyday bank account**: Stripe pays the bank in
lump sums, so individual payments belong in a clearing account that the
payouts then empty.

Columns, in order: `*Date, *Amount, Payee, Description, Reference, Cheque
Number, Account Code, Tax Type`

One line per payment marked paid in the range (by the day paid), one per
card fee passed on (its own account), one per refund issued (a minus), and,
for a league, one per entry fee received. Reference is Stripe's payment or
refund id, or "Recorded by hand".

### 3. Referee and casual-staff pay — Xero's bills import template

Imported at Xero → Business → Bills to pay → Import. Bills arrive as drafts.

Columns, in order: `*ContactName, EmailAddress, POAddressLine1,
POAddressLine2, POAddressLine3, POAddressLine4, POCity, PORegion,
POPostalCode, POCountry, *InvoiceNumber, *InvoiceDate, *DueDate, Total,
InventoryItemCode, Description, *Quantity, *UnitAmount, *AccountCode,
*TaxType, TaxAmount, TrackingName1, TrackingOption1, TrackingName2,
TrackingOption2, Currency`

A referee's share of each payment run the league marked paid in the range
(one bill per referee per run), and each casual-staff record whose day is in
the range (quantity × rate).

## Casual-staff pay

On the same screen: who, the day, hours or sessions, the rate, what for,
and when it was paid. The amount is worked out by the database. It is a
record for the books — Squadroom pays nobody and keeps no bank details
(as for referee pay).

## Names in the files

What the existing finance export carries, and no more: the paying adult as
the contact or payee, the player's name inside a line's description. No date
of birth, phone number, email or address.

## NEEDS JOEY

- **Confirm against Xero's current templates.** The three column layouts are
  Xero's import templates as known when this was built; nobody could browse
  to check them. Download each template from the Import screen named above,
  compare the header row with the file from Squadroom, and run a small test
  import. If a header differs, the lists are `INVOICE_COLUMNS`,
  `BILL_COLUMNS` and `BANK_COLUMNS` in `lib/xero.ts`. The bank statement's
  account-code and tax columns in particular depend on the column mapping
  Xero asks for on first import.
- **Tax advice.** Whether a club's fees are GST free is the club's
  accountant's call; the screen offers the choices and says to ask.

## Not built

- A live connection to Xero (OAuth, pushing invoices). This is files only.
- A club's own entry fees paid to a league as a bill.
- Payouts: the files describe payments, not Stripe's lump-sum payouts.
