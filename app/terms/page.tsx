import type { Metadata } from 'next'
import Link from 'next/link'
import { LegalLinks } from '@/components/legal/legal-footer'

export const metadata: Metadata = {
  title: 'Squadroom terms',
  description: 'The terms of using Squadroom, in plain words.',
  robots: { index: true, follow: false },
}

/**
 * /terms, in plain words (first written 12 Nov 2026 as a placeholder;
 * filled out 7 Dec 2026 when the App Store listing began pointing here).
 * Linked under every Create account button with the privacy notice.
 * Every sentence describes what the app does today. NOT YET READ BY A
 * LAWYER: it names no legal entity and no governing law, on purpose, until
 * one has (docs/APP_STORE.md).
 */
export default function TermsPage() {
  const b = 'text-ink'
  return (
    <main className="mx-auto w-full max-w-lg px-5 pb-16 pt-8" style={{ background: 'var(--paper)' }} data-terms>
      <p className="eyebrow">Squadroom</p>
      <h1 className="display mt-1 text-[1.875rem] leading-tight">Terms of use</h1>
      <p className="mt-2 text-sm text-ink-2">
        In plain words. By creating an account or using Squadroom you agree to these.
      </p>

      <section className="card mt-6 p-4 text-sm leading-relaxed text-ink-2">
        <h2 className="eyebrow pb-1.5">You and your account</h2>
        <ul className="list-disc space-y-2 pl-5">
          <li><b className={b}>Your account is yours.</b> One person, one account, your own name. You keep your password to yourself, and tell us if someone else has got in.</li>
          <li><b className={b}>Accounts are for adults.</b> Children don&apos;t have accounts. A parent or carer joins and registers on their behalf. From 13 a teenager may have their own login with a parent&apos;s approval.</li>
          <li><b className={b}>What you tell a club is true.</b> Your name, your children, and the medical and contact details a coach may rely on.</li>
        </ul>
      </section>

      <section className="card mt-4 p-4 text-sm leading-relaxed text-ink-2">
        <h2 className="eyebrow pb-1.5">How people behave here</h2>
        <ul className="list-disc space-y-2 pl-5">
          <li><b className={b}>Be decent.</b> Squadroom is a place for teams and families. No abuse, threats, harassment, sexual content, hate, spam, or anything unlawful. There is no tolerance for it.</li>
          <li><b className={b}>Children come first.</b> Don&apos;t try to contact a child privately. The app is built so an adult is never alone with a child in a private chat, and trying to get around that ends your account.</li>
          <li><b className={b}>Photos of children</b> are posted only where the club&apos;s and the family&apos;s consent allows.</li>
          <li><b className={b}>Report and block.</b> Anyone can report a message from the message itself, and block a person so their messages are hidden. A club&apos;s staff see reports and may remove a message or a person from its rooms. A ban is theirs to give and to lift.</li>
          <li><b className={b}>We may step in.</b> Squadroom may remove content or close an account that breaks these terms or puts a child at risk.</li>
        </ul>
      </section>

      <section className="card mt-4 p-4 text-sm leading-relaxed text-ink-2">
        <h2 className="eyebrow pb-1.5">Your club, and money</h2>
        <ul className="list-disc space-y-2 pl-5">
          <li><b className={b}>Your club runs your club.</b> Fees, programs, squads, consents, fixtures and decisions are the club&apos;s or the league&apos;s. Squadroom is the tool they use.</li>
          <li><b className={b}>Fees are paid to your club.</b> Card payments are taken by Stripe. Squadroom does not take a cut of what a family pays, and is free for families. A refund or a dispute about a fee is between you and your club.</li>
          <li><b className={b}>Squadroom is not official registration.</b> Registering with a governing body is done wherever that body says, not here.</li>
        </ul>
      </section>

      <section className="card mt-4 p-4 text-sm leading-relaxed text-ink-2">
        <h2 className="eyebrow pb-1.5">The service</h2>
        <ul className="list-disc space-y-2 pl-5">
          <li><b className={b}>What you post stays yours.</b> You let Squadroom store it and show it to the people in your team, club or competition, which is the point of posting it.</li>
          <li><b className={b}>Your information.</b> How it is looked after is in the <Link href="/privacy" className="underline underline-offset-4">privacy notice</Link>, which is part of these terms.</li>
          <li><b className={b}>We do our best to keep it running</b> and say on the <Link href="/status" className="underline underline-offset-4">status page</Link> when something is wrong. A notification can be late or missed, so for anything that matters on the day, check the app. Squadroom is not an emergency service: if a child is in danger, call 000.</li>
          <li><b className={b}>Leaving.</b> You can take your data with you and erase your account from Settings at any time.</li>
          <li><b className={b}>Changes.</b> If these terms change in a way that matters, we say so in the app before it takes effect. Nothing here takes away rights you have under Australian consumer law.</li>
        </ul>
      </section>

      {/* Agent 5 (the master brief, 22 Dec 2026; 0570–0580): its own section at the END, to merge beside Agent 3's
          on subscriptions. A DRAFT: not read by a lawyer. */}
      <section className="card mt-4 p-4 text-sm leading-relaxed text-ink-2" data-terms-teens>
        <h2 className="eyebrow pb-1.5">Players aged 13 to 17, and highlights</h2>
        <p className="mb-2 rounded-lg px-3 py-2 text-xs font-semibold" style={{ background: 'var(--surface-2)', color: 'var(--ink)' }} data-lawyer-review>
          DRAFT — FOR LAWYER REVIEW. Not yet read by a lawyer.
        </p>
        <ul className="list-disc space-y-2 pl-5">
          <li><b className={b}>A teenager&apos;s login is their parent&apos;s decision.</b> A player of 13 to 17 may have their own login only where their club has turned player accounts on and a parent or guardian has approved it. By approving it, the parent agrees to these terms on the teenager&apos;s behalf and stays responsible for how the account is used.</li>
          <li><b className={b}>The parent or the club can end it at any time,</b> without giving a reason. Under 13s never have an account, and nobody may make one for them.</li>
          <li><b className={b}>A teenager&apos;s account is limited on purpose.</b> No payments, no registering, no changing details, no private chats, no contact details of others. Do not try to get around these limits, and do not sign in as a child or let a child sign in as you.</li>
          <li><b className={b}>At 18 the account is the player&apos;s own,</b> and these terms apply to them directly.</li>
          <li><b className={b}>Highlights.</b> Upload only video you made or are allowed to share, of games and training your club takes part in. Up to 60 seconds a clip. Do not upload a clip to embarrass, single out or identify another child, and do not copy a highlight out of Squadroom to post it publicly without the say of the families in it.</li>
          <li><b className={b}>Who sees a highlight is fixed by the app:</b> the player, their parents and the team&apos;s coaches and staff, unless a coach shares it with the team. A coach may hide or remove any highlight, and anyone who can see one may report it to the club&apos;s Welfare officer.</li>
          <li><b className={b}>A coach&apos;s feedback is for the family.</b> Coaches agree that feedback on a highlight is written for the player and their parents together, and that Squadroom gives them no private line to a child.</li>
          <li><b className={b}>The full reel</b> of a player&apos;s highlights is part of Analysis Pro. Making and watching highlights one at a time is free wherever the club has Match video.</li>
        </ul>
      </section>

      <p className="mt-6 text-xs text-ink-3">
        Questions: the <Link href="/support" className="underline underline-offset-4">support page</Link> reaches a person. Last updated 7 December 2026.
      </p>
      <LegalLinks current="/terms" className="mt-4 text-ink-3" />
    </main>
  )
}
