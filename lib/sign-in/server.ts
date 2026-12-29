import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/database.types'
import { oauthLanding, type Landing } from '@/lib/sign-in/rules'

type Admin = SupabaseClient<Database>
// 0530's tables are not in the generated types until the lead regenerates them.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const loose = (admin: Admin) => admin as unknown as SupabaseClient<any, any, any>

export type Facts = {
  userId: string; email: string | null; provider: string | null; emailConfirmed: boolean; createdAt: string
  memberships: number; children: number; hasPassword: boolean; hasPhone: boolean
  other: { profile_id: string; placeholder: boolean; verified: boolean; user_email: string | null } | null
}

/** Everything the landing decision needs about the account a provider's sign-in produced. Server only (the service role). */
export async function landingFacts(admin: Admin, userId: string): Promise<Facts | null> {
  const { data: u } = await admin.auth.admin.getUserById(userId)
  const user = u?.user
  if (!user) return null
  const email = user.email?.toLowerCase() ?? null
  const [{ count: memberships }, { count: children }, { data: settings }, { data: profile }, { data: found }] = await Promise.all([
    admin.from('academy_members').select('academy_id', { count: 'exact', head: true }).eq('profile_id', userId),
    admin.from('player_guardians').select('player_id', { count: 'exact', head: true }).eq('profile_id', userId),
    admin.from('user_settings').select('password_set_at').eq('profile_id', userId).maybeSingle(),
    admin.from('profiles').select('phone').eq('id', userId).maybeSingle(),
    email ? admin.rpc('account_lookup', { p_email: email, p_phone: '' }) : Promise.resolve({ data: null }),
  ])
  const by = (found as { by_account_email?: { profile_id: string; user_email: string | null; placeholder: boolean } | null } | null)?.by_account_email ?? null
  let other: Facts['other'] = null
  if (by && by.profile_id !== userId) {
    const { data: ae } = await admin.from('account_emails').select('verified_at').eq('profile_id', by.profile_id).maybeSingle()
    other = { profile_id: by.profile_id, placeholder: by.placeholder, verified: Boolean(ae?.verified_at), user_email: by.user_email }
  }
  return {
    userId, email,
    // Set by Supabase Auth when it makes an account; a person cannot write their own app_metadata.
    provider: (user.app_metadata?.provider as string | undefined) ?? null,
    emailConfirmed: Boolean(user.email_confirmed_at),
    createdAt: user.created_at,
    memberships: memberships ?? 0, children: children ?? 0,
    hasPassword: Boolean(settings?.password_set_at), hasPhone: Boolean(profile?.phone),
    other,
  }
}

export function decide(f: Facts): Landing {
  return oauthLanding({
    userId: f.userId, provider: f.provider, emailConfirmed: f.emailConfirmed, email: f.email, createdAt: f.createdAt,
    memberships: f.memberships, children: f.children, hasPassword: f.hasPassword, hasPhone: f.hasPhone, other: f.other,
  })
}
