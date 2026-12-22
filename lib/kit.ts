/**
 * Kit ordering (hiro item 10; 0367–0368; switch `kit_orders`): the shapes the
 * database hands over, and the supplier file's columns in one place — the
 * export route writes them and the Kit screen prints them, so the two cannot
 * drift. No imports.
 */
export type KitItem = {
  id: string
  name: string
  garment: 'shirt' | 'shorts' | 'socks' | 'other'
  sizes: string[]
  /** 0 = included in the fee. */
  price_cents: number
  required: boolean
  image_url: string | null
  print_name: boolean
  print_number: boolean
}

/** One item a family chose for one child. */
export type KitChoice = { item_id: string; size: string; quantity?: number; print_name?: string | null; print_number?: number | null }

export type KitFor = {
  program_id: string
  has_fee: boolean
  items: KitItem[]
  lines: (KitChoice & { unit_price_cents: number; sent: boolean })[]
  kit_cents: number
  locked: boolean
  complete: boolean
}

/** What the choice adds to the fee's total, from the club's own prices. */
export function kitCents(items: KitItem[], chosen: KitChoice[]): number {
  return chosen.reduce((n, c) => n + (items.find((i) => i.id === c.item_id)?.price_cents ?? 0) * (c.quantity ?? 1), 0)
}

/** The first required item with no size chosen, or null. */
export function kitMissing(items: KitItem[], chosen: KitChoice[]): KitItem | null {
  return items.find((i) => i.required && !chosen.some((c) => c.item_id === i.id && c.size)) ?? null
}

/**
 * The supplier file: one row per line of an order. Libero Apparel has given
 * no file specification yet (NEEDS JOEY), so this is the plain layout a
 * teamwear supplier can read without a key; the order of the columns here
 * is the order in the file.
 */
export const SUPPLIER_COLUMNS: { key: string; header: string; what: string }[] = [
  { key: 'club', header: 'Club', what: 'Your club’s name, on every row.' },
  { key: 'order_reference', header: 'Order reference', what: 'The order’s number (KIT-2026-001), or NOT SENT for a file downloaded before the order is marked as sent.' },
  { key: 'team', header: 'Team', what: 'The team the garment is for, so the box can be packed by team.' },
  { key: 'player_name', header: 'Player name', what: 'Who it is for.' },
  { key: 'item', header: 'Item', what: 'The item as you named it (Home shirt, Shorts, Socks).' },
  { key: 'size', header: 'Size', what: 'The size the family chose.' },
  { key: 'quantity', header: 'Quantity', what: 'How many of that item in that size for that player.' },
  { key: 'print_name', header: 'Print name', what: 'The name to print — only for items you print a name on. The family’s wording, or the surname in capitals.' },
  { key: 'print_number', header: 'Print number', what: 'The number to print — only for items you print a number on. The family’s choice, or the player’s squad number.' },
]

export type SupplierRow = Record<string, string | number | null>

export function supplierTable(rows: SupplierRow[]): (string | number | null)[][] {
  return [SUPPLIER_COLUMNS.map((c) => c.header), ...rows.map((r) => SUPPLIER_COLUMNS.map((c) => r[c.key] ?? null))]
}
