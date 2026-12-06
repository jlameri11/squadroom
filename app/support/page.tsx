import type { Metadata } from 'next'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { LegalLinks } from '@/components/legal/legal-footer'
import { ContactForm } from './contact-form'

export const metadata: Metadata = {
  title: 'Squadroom support',
  description: 'Get help with Squadroom: the quick answers, and a form that reaches a person.',
  robots: { index: true, follow: false },
}

/**
 * /support: the address the App Store listing gives (docs/APP_STORE.md).
 * Open to anyone: the person who cannot sign in is who needs it most. A
 * signed-in person is pointed at Settings → Help, which is a conversation
 * with replies; the form here (0336) works for both.
 */
export default async function SupportPage() {
  const supabase = await createClient()
  const { data: auth } = await supabase.auth.getUser().catch(() => ({ data: { user: null } }))
  const user = auth?.user ?? null
  let name = ''
  if (user) {
    const { data } = await supabase.from('profiles').select('full_name').eq('id', user.id).maybeSingle()
    name = data?.full_name ?? ''
  }
  const email = user?.email && !/\.invalid$/.test(user.email) ? user.email : ''

  return (
    <main className="mx-auto w-full max-w-lg px-5 pb-16 pt-8" style={{ background: 'var(--paper)' }} data-support>
      <p className="eyebrow">Squadroom</p>
      <h1 className="display mt-1 text-[1.875rem] leading-tight">Support</h1>
      <p className="mt-2 text-sm text-ink-2">The quick answers first. If none fits, the form underneath reaches a person.</p>

      <section className="card mt-6 p-4 text-sm leading-relaxed text-ink-2">
        <h2 className="eyebrow pb-1.5">Quick answers</h2>
        <dl className="space-y-3">
          <div>
            <dt className="font-medium text-ink">I can&apos;t sign in</dt>
            <dd>On the <Link href="/signin" className="underline underline-offset-4">sign-in screen</Link>, choose the code by email, or reset your password. Use the email address you joined with.</dd>
          </div>
          <div>
            <dt className="font-medium text-ink">I can&apos;t see my child&apos;s team</dt>
            <dd>Your club&apos;s coach or admin approves each family. Until they do, the team does not appear. Ask them; they see your request on their Home screen.</dd>
          </div>
          <div>
            <dt className="font-medium text-ink">A fee, a refund, a squad or a game time</dt>
            <dd>Those are your club&apos;s decisions. Message your coach or the club in the app; Squadroom cannot change them for you.</dd>
          </div>
          <div>
            <dt className="font-medium text-ink">I&apos;m not getting notifications on my iPhone</dt>
            <dd>In the iPhone app, allow notifications when asked (or in the phone&apos;s Settings → Notifications → Squadroom). On the website in Safari, tap Share → Add to Home Screen first, then open it from there and say yes.</dd>
          </div>
          <div>
            <dt className="font-medium text-ink">Delete my account or get my data</dt>
            <dd>Signed in: Settings → Sign-in → Your data. You can download what we hold or erase your account there. If you cannot sign in, use the form below from the email address on the account.</dd>
          </div>
          <div>
            <dt className="font-medium text-ink">Something about a person&apos;s behaviour</dt>
            <dd>In a chat, tap Report under the message. For an adult&apos;s conduct around children: Settings → Help → Report a concern, which goes only to your club&apos;s welfare people. If a child is in danger now, call 000.</dd>
          </div>
          <div>
            <dt className="font-medium text-ink">Is it down for everyone?</dt>
            <dd>The <Link href="/status" className="underline underline-offset-4">status page</Link> says if anything is known to be wrong.</dd>
          </div>
        </dl>
      </section>

      <section className="card mt-4 p-4">
        <h2 className="eyebrow pb-1.5">Write to us</h2>
        {user && (
          <p className="mb-3 text-sm text-ink-2" data-support-signed-in>
            You&apos;re signed in, so <Link href="/settings/help" className="underline underline-offset-4">Settings → Help</Link> is quicker: the reply comes back to you in the app.
          </p>
        )}
        <ContactForm name={name} email={email} />
      </section>

      <LegalLinks current="/support" className="mt-6 text-ink-3" />
    </main>
  )
}
