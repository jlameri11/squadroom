import { Suspense } from 'react'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { AppShellPage } from '@/components/shell-page'
import { ProfileForm } from '../profile-form'
import { YourEmail } from '../your-email'
import { ChatLanguage } from '../chat-language'
import { AppearanceSettings } from '../appearance'

/** Settings → Me: name, mobile, email, the language messages are read in, how the app looks. */
export default async function MePage() {
  const supabase = await createClient()
  const { data: claims } = await supabase.auth.getClaims()
  const userId = claims?.claims?.sub
  if (!userId) redirect('/signin?next=/settings/me')
  const email = (claims?.claims?.email as string | undefined) ?? null

  // Your own number is only readable through this function: 0012 revoked the
  // column from the table grant so nobody can read anyone else's. The name's
  // parts (0272) come the same way.
  const { data } = await supabase.rpc('my_profile')
  const me = data?.[0]
  const { data: accountRaw } = await supabase.rpc('my_account')
  const account = accountRaw as unknown as { first_name?: string; middle_name?: string | null; last_name?: string; name_check_needed?: boolean } | null
  // W-08: the language this person reads messages in (null = as written).
  const { data: langRow } = await supabase.from('profiles').select('chat_language').eq('id', userId).maybeSingle()

  return (
    <AppShellPage title="Me" meta="Only you see these" back="/settings">
      <div className="p-4">
        <p className="mt-1 text-sm text-ink-2">Your name is what people see on your messages.</p>
        <ProfileForm
          initial={{
            first: account?.first_name ?? me?.full_name ?? '',
            middle: account?.middle_name ?? '',
            last: account?.last_name ?? '',
            phone: me?.phone ?? '',
            checkNeeded: Boolean(account?.name_check_needed),
          }}
          email={email}
        />
        {/* 0214: every account has an email. */}
        <Suspense fallback={null}>
          <YourEmail />
        </Suspense>
        <ChatLanguage initial={langRow?.chat_language ?? null} />
        <AppearanceSettings />
      </div>
    </AppShellPage>
  )
}
