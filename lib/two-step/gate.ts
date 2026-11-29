import { NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/database.types'

/**
 * A staff route that answers "may this person?" by reading their membership
 * row has not asked whether they passed two-step: that row is readable to any
 * member, with or without a pass (the database's own staff helpers do ask).
 * Security pass, A-5 — call this after the role check and return what it
 * returns, if anything.
 */
export async function twoStepWall(supabase: SupabaseClient<Database>): Promise<NextResponse | null> {
  const { data: needed } = await supabase.rpc('two_step_needed')
  if (needed === true) {
    return NextResponse.json({ error: 'Confirm it’s you first: open Squadroom and enter your two-step code.', twoStep: true }, { status: 403 })
  }
  return null
}
