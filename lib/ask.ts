import { createClient } from '@/lib/supabase/client'

/**
 * Call a database function that is newer than lib/database.types.ts (the
 * types are generated from the shared database, after a migration is applied
 * there). `error` is the database's own sentence, tidied to read as one.
 */
export async function ask<T>(fn: string, args: Record<string, unknown>): Promise<{ data: T | null; error: string | null }> {
  const { data, error } = await createClient().rpc(fn as never, args as never)
  return { data: error ? null : ((data as unknown as T) ?? null), error: error ? sentence(error.message) : null }
}

/** "only the squad's coach sets its kits" → "Only the squad's coach sets its kits." Anything that is not ours becomes a plain line. */
export function sentence(message: string): string {
  if (/violates|permission denied for|function |schema cache|JWT|fetch/i.test(message)) return 'That didn’t save. Try again.'
  const s = message.trim()
  const out = s.charAt(0).toUpperCase() + s.slice(1)
  return /[.!?]$/.test(out) ? out : `${out}.`
}

/** 75 500 ms → "1:15" */
export function clockOf(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** "1:15" or "75" → 75 000 ms; null when it is not a time. */
export function msOf(text: string): number | null {
  const m = text.trim().match(/^(?:(\d{1,3}):)?(\d{1,2})$/)
  return m ? (Number(m[1] ?? 0) * 60 + Number(m[2])) * 1000 : null
}
