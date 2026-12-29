# Kit ordering (hiro item 10)

Switch: `kit_orders` (More → Add features → "Kit ordering"), off by default.
Migrations 0367–0368. Suite: `scripts/test-hiro-10-kit-orders.mjs`.

## What a club does

1. **More → Kit orders → Items.** Add each item: a name, what it is (shirt,
   shorts, socks, something else), the sizes offered, a price in dollars or
   nothing if it comes with the fee, whether every player needs one, whether
   a name or a number is printed on it, and a picture (an https link) if
   wanted.
2. **Items → Who orders kit.** Tick the programs whose families order kit.
   A program with no fee offers only the included items: kit is paid with a
   fee, never by itself.
3. Families choose sizes where they register: the public form, a program
   joined in the app, and an offer after a trial. A required item must have
   a size before the registration (or the yes to an offer) is taken — the
   database refuses it otherwise.
4. **Orders.** What is new since the last order was sent, by item and size
   and by team, with who has paid. "Download for Libero Apparel" is the
   supplier's file; "Mark as sent" gives the order a number (KIT-2026-001),
   keeps its file under Orders sent, and empties the new list. Three taps
   from More.

## The money

Kit is never a second fee. A priced item is added to the ONE total of the
program's own fee for that child (`quote_payment`): the same checkout, the
same deposit and instalments, the same receipt. The sibling discount is the
fee's and never the kit's; a voucher comes off the total. Once any part of
that fee is paid (or a bank payment is clearing) the kit on it cannot
change, and neither can kit that has gone to the supplier: the family is
told to ask the club.

## The supplier's file

A CSV (opens in Excel, Numbers, Google Sheets). One row for each item a
player ordered, in this column order (`SUPPLIER_COLUMNS` in `lib/kit.ts` is
the one definition; the export and the screen both read it):

| # | Column | What is in it |
|---|---|---|
| 1 | Club | The club's name, on every row |
| 2 | Order reference | The order's number (KIT-2026-001), or NOT SENT for a file downloaded before the order is marked as sent |
| 3 | Team | The team the garment is for (the program's team, else the player's) |
| 4 | Player name | Who it is for |
| 5 | Item | The item as the club named it |
| 6 | Size | The size the family chose |
| 7 | Quantity | How many of that item in that size for that player |
| 8 | Print name | Only for items the club prints a name on: the family's wording, else the surname in capitals |
| 9 | Print number | Only for items the club prints a number on: the family's choice, else the player's squad number |

The file is for the club's own supplier and is downloaded only by the people
who run the club's kit (owners, admins, the Registrar). It names players
because a supplier packs by name; it carries no date of birth, contact or
medical detail.

## NEEDS JOEY

- **Libero Apparel's column layout.** No file specification was available,
  so the layout above is a plain one a teamwear supplier can read. If Libero
  wants different columns, names or order (a SKU, a colourway, one row per
  garment instead of a quantity), change `SUPPLIER_COLUMNS` in `lib/kit.ts`
  and, for a new field, `kit_supplier_rows` (0368).
- **Kit after the fee is paid.** A family cannot add kit to a fee that is
  already part-paid. If clubs want late orders, the simplest answer is a
  separate program ("Kit top-up") with its own small fee and the same items.

## Not built

- Stock and deliveries (what has arrived, what was handed out).
- Quantities above one from the family's screen (the database takes 1–5; the
  picker offers one of each).
- A picture upload: an item's picture is a link the club already has.
