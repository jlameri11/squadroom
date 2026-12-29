import type { Metadata } from 'next'
import Link from 'next/link'
import { LegalLinks } from '@/components/legal/legal-footer'

export const metadata: Metadata = {
  title: 'How Squadroom looks after your info',
  description: 'A privacy notice written for the children who open a Squadroom page, and the grown-ups who look after them.',
  robots: { index: true, follow: false },
}

/**
 * S-05 / W-04: the privacy notice, written for a child first.
 *
 * Every sentence here is checked against the code: no cookies on the public
 * pages (app/c), no accounts for children (0078), names on public pages
 * only by the club's rule and never over a family's opt-out (0093), the
 * photo in a private bucket (0146), the card's audience (0159), export and
 * erase (0127). If the code changes, this page changes with it.
 */
export default function PrivacyPage() {
  return (
    <main className="mx-auto w-full max-w-lg px-5 pb-16 pt-8" style={{ background: 'var(--paper)' }}>
      <p className="eyebrow">Squadroom</p>
      <h1 className="display mt-1 text-[1.875rem] leading-tight">How we look after your info</h1>
      <p className="mt-2 text-sm text-ink-2">Written for the kids who open a Squadroom page. The grown-up version is underneath.</p>

      <section className="card mt-6 p-4 text-[0.9375rem] leading-relaxed">
        <h2 className="font-semibold">If you&apos;re a player</h2>
        <ul className="mt-2 list-disc space-y-2 pl-5">
          <li><b>You don&apos;t need an account.</b> You open the page your coach or parent sent you, and you can see the draw, the scores and the ladder. That&apos;s it.</li>
          <li><b>We don&apos;t watch you.</b> The page has no ads and no trackers. We don&apos;t know who opened it.</li>
          <li><b>Your name on the page is your club&apos;s choice, and your family&apos;s.</b> Some clubs show full names, some show just &ldquo;Leo W.&rdquo;, some show no names. Your parent can switch your name off whenever they like, and that always wins.</li>
          <li><b>Your photo is never on the internet.</b> If your club keeps one, it&apos;s only on your player card, which only your family, your coaches and the referee on match day can open.</li>
          <li><b>Your messages are with your team.</b> A coach can&apos;t message you on your own — a parent is always in the chat too.</li>
          <li><b>If something feels wrong, tell a grown-up.</b> Your parent can report it from the app, and only the club&apos;s safeguarding people see it.</li>
        </ul>
      </section>

      <section className="card mt-4 p-4 text-sm leading-relaxed text-ink-2">
        <h2 className="font-semibold text-ink">For parents and carers</h2>
        <dl className="mt-2 space-y-3">
          <div>
            <dt className="font-medium text-ink">What we hold about a child</dt>
            <dd>Name, date of birth, squad and shirt number; the kit sizes, medical notes and emergency contacts you give the club; the agreements you sign; a photo if you add one. Nothing is collected from the child directly — children have no accounts.</dd>
          </div>
          <div>
            <dt className="font-medium text-ink">Who can see it</dt>
            <dd>The club&apos;s owners, admins and coaches. Medical notes: club staff only — never another club, never a league. The player card (photo, squad, number, date of birth): the family, the club&apos;s coaches, a league&apos;s officials while the child is on a season squad, and the opposing manager on match day only. Public competition pages show clubs and scores; names only by the club&apos;s rule, and never if you have switched them off.</dd>
          </div>
          <div>
            <dt className="font-medium text-ink">What we never do</dt>
            <dd>No advertising, no analytics on public pages, no sale or sharing of data, no address-book uploads, no fees charged to families by Squadroom for anything their club uses it for (the one optional extra a parent may choose to buy is described below). Children are never alone with an adult in a private chat.</dd>
          </div>
          <div>
            <dt className="font-medium text-ink">Your controls</dt>
            <dd>Settings → My family: each child&apos;s details, medical notes, agreements (agree or withdraw, versioned), kit sizes, the public-name switch, and who can see what. Settings → Sign-in → Your data: download everything we hold, or erase your account — the function tells you what is kept and why (safeguarding reports, the club&apos;s payment records, WWCC records, and the child&apos;s roster row, which belongs to the club).</dd>
          </div>
          <div>
            <dt className="font-medium text-ink">Where it lives</dt>
            <dd>In Sydney, Australia, permanently. Every club&apos;s data is separated from every other club&apos;s at the database level.</dd>
          </div>
          <div>
            <dt className="font-medium text-ink">Questions</dt>
            <dd>About your child&apos;s record, ask your club first — they are the organisation that holds it. About Squadroom itself, or to use any of the controls above when you cannot sign in, write to us from the <Link href="/support" className="underline underline-offset-4">support page</Link>. This notice is written with the Children&apos;s Online Privacy Code in mind.</dd>
          </div>
        </dl>
      </section>

      <section className="card mt-4 p-4 text-sm leading-relaxed text-ink-2" data-privacy-adults>
        <h2 className="font-semibold text-ink">For everyone with an account</h2>
        <dl className="mt-2 space-y-3">
          <div>
            <dt className="font-medium text-ink">Who has an account</dt>
            <dd>Adults: parents and carers, coaches, referees and the people who run a club or league. From 13 a teenager may have their own login with a parent&apos;s approval. Younger children never do.</dd>
          </div>
          <div>
            <dt className="font-medium text-ink">What we hold about you</dt>
            <dd>Your name, email address and mobile number; your password, stored only as a scrambled hash; your role in each club; the messages, photos, voice messages, answers and forms you send; what you owe and have paid your club; a working with children check number if you are staff and your club records it; and, if you turn notifications on, a token that lets us reach this phone or browser.</dd>
          </div>
          <div>
            <dt className="font-medium text-ink">What we do with it</dt>
            <dd>Run the app for you and your club: show you your teams, tell you when a game moves, let your club reach you. Nothing else. No advertising, no tracking across other apps or sites, nothing sold.</dd>
          </div>
          <div>
            <dt className="font-medium text-ink">Your phone</dt>
            <dd>The camera and microphone are used only when you take a photo or record a voice message. When a coach picks a contact to invite, the app is handed that one person; your address book is never read in bulk and never uploaded. The app does not collect your location.</dd>
          </div>
          <div>
            <dt className="font-medium text-ink">Payments</dt>
            <dd>Card payments to a club are taken by Stripe on Stripe&apos;s own page. Your card number never reaches Squadroom; we keep what was paid, to whom and when.</dd>
          </div>
          <div>
            <dt className="font-medium text-ink">How you sign in</dt>
            <dd>With a password; with a six-digit code we email you; with a passkey, where your device checks your face, fingerprint or PIN and proves it to us with a key (we keep the public half of that key; your face or fingerprint never leaves your device and never reaches us); or, where offered, with Apple or Google, which tell us your name and an email address they have verified and nothing else. Apple may hide your real address behind a forwarding one.</dd>
          </div>
          <div>
            <dt className="font-medium text-ink">Who handles data for us</dt>
            <dd>Companies that provide the service underneath: Supabase (the database and files, in Sydney), Netlify (the website), Stripe (card payments), Resend (email), Twilio (sign-in codes by text), and Apple and Google (delivering notifications to your phone, signing you in if you choose them, and taking payment for a purchase made in their app stores). Each receives only what its job needs. Some of them operate outside Australia.</dd>
          </div>
          <div>
            <dt className="font-medium text-ink">How long</dt>
            <dd>While your account is open. When you erase it, your details and messages go; the screen tells you first what is kept and why (safeguarding reports, the club&apos;s payment records, working with children check records, and a child&apos;s place on a club&apos;s roster, which is the club&apos;s record).</dd>
          </div>
          <div>
            <dt className="font-medium text-ink">Messages you send us</dt>
            <dd>A message from the support page is kept with the name and email address you give, so a person can reply.</dd>
          </div>
          <div>
            <dt className="font-medium text-ink">Changes</dt>
            <dd>If this notice changes in a way that matters, we say so in the app before it takes effect. Last updated 22 December 2026.</dd>
          </div>
        </dl>
      </section>

      {/* Paying Squadroom (22 Dec 2026; 0520, 0523). FOR LAWYER REVIEW: billing is not switched on and Analysis Pro
          is not on sale; every sentence describes what the build does when they are. */}
      <section className="card mt-4 p-4 text-sm leading-relaxed text-ink-2" data-privacy-billing data-for-lawyer-review>
        <h2 className="font-semibold text-ink">Paying Squadroom: clubs, and a parent&apos;s own purchase</h2>
        <p className="mt-1 text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--accent)' }}>Draft: for lawyer review</p>
        <dl className="mt-2 space-y-3">
          <div>
            <dt className="font-medium text-ink">When a club pays Squadroom</dt>
            <dd>We keep the club&apos;s plan and how many teams it is billed for, its invoices, the name, ABN and email it wants on them, and who set it up. The card or bank account is held by Stripe; we keep only its kind and last digits (&ldquo;Visa ending 4242&rdquo;). The club&apos;s owner and Treasurer can see this; families and coaches cannot, and a family is never told that their club owes us anything.</dd>
          </div>
          <div>
            <dt className="font-medium text-ink">When a parent buys Analysis Pro for a child</dt>
            <dd>We keep which child it is for, who bought it, where (the website, Apple or Google), the plan, when it renews or ended, and any refund. On the website the payment is taken by Stripe, which is not told the child&apos;s name. In the iPhone or Android app it is taken by Apple or Google under your account with them; they tell us that a subscription is active and until when, signed by them, and not your card or your Apple or Google account details. We keep a fingerprint of Google&apos;s purchase token, not the token.</dd>
          </div>
          <div>
            <dt className="font-medium text-ink">Your own game log</dt>
            <dd>Games you log for your child with Analysis Pro (the opponent, the day, minutes, goals, assists, your notes, and what you tapped on the sideline) and any child you add whose club is not on Squadroom (a first name, and a team name if you give one) are visible to your account only. No club, coach or league can read them. They go when you remove them or erase your account.</dd>
          </div>
          <div>
            <dt className="font-medium text-ink">What a child&apos;s Analysis Pro shows, and to whom</dt>
            <dd>The child&apos;s own minutes, goals, assists and cards from games their club recorded, and each game&apos;s timeline with that child&apos;s moments marked. Only that child&apos;s parent or guardian can open it, and no other child is named in it.</dd>
          </div>
          <div>
            <dt className="font-medium text-ink">How long</dt>
            <dd>Invoices and records of payments and refunds are kept for as long as tax law requires, including after an account or a club is erased.</dd>
          </div>
        </dl>
      </section>

      {/* Agent 5 (the master brief, 22 Dec 2026; 0570–0580): its own section at the END of the page, so it merges
          cleanly beside Agent 3's section on subscriptions. A DRAFT: not read by a lawyer. */}
      <section className="card mt-4 p-4 text-sm leading-relaxed text-ink-2" data-privacy-teens>
        <h2 className="font-semibold text-ink">Players aged 13 to 17, and video of players</h2>
        <p className="mt-1 rounded-lg px-3 py-2 text-xs font-semibold" style={{ background: 'var(--surface-2)', color: 'var(--ink)' }} data-lawyer-review>
          DRAFT — FOR LAWYER REVIEW. This section has not been read by a lawyer. It says what the app does today; the legal wording, and whether the under-16 social media rules apply, are still to be settled.
        </p>
        <dl className="mt-3 space-y-3">
          <div>
            <dt className="font-medium text-ink">A teenager&apos;s own login</dt>
            <dd>Only where the club has turned player accounts on, only for a player who is 13 or over by the date of birth the club holds, and only once a parent or guardian has approved it. Under 13s never have an account. The parent starts it, and approves the account the teenager makes before it opens anything.</dd>
          </div>
          <div>
            <dt className="font-medium text-ink">Consent, and taking it back</dt>
            <dd>The parent&apos;s approval is the consent. The parent can end the login at any time from their child&apos;s card, and so can the club. It stops at once on every phone. The teenager can ask their parent to end it. From their 18th birthday the account is their own, as any adult&apos;s is, and keeps its history.</dd>
          </div>
          <div>
            <dt className="font-medium text-ink">What a teenager&apos;s account holds</dt>
            <dd>Their name, the email address and mobile number they signed up with, their answers to games and training (Going or Out, with a reason), their messages in their team&apos;s chat, an effort number after training if they give one, their vote for Player of the Match, and any highlights they make. It is linked to the player record their club already holds.</dd>
          </div>
          <div>
            <dt className="font-medium text-ink">What a teenager cannot see or do</dt>
            <dd>They cannot see medical notes, anybody&apos;s phone number or email address, or the club&apos;s administration. They cannot pay, register or change their details. They cannot be in a private chat with anyone, adult or teenager: their conversations are the team&apos;s, where their parents are too. These limits are enforced by the database, not only by the screens.</dd>
          </div>
          <div>
            <dt className="font-medium text-ink">What the parent sees</dt>
            <dd>Everything the teenager sees and answers: every Going or Out (and who gave it), the effort they log, every highlight, and every word of a coach&apos;s feedback. A coach&apos;s feedback is never sent to a child alone.</dd>
          </div>
          <div>
            <dt className="font-medium text-ink">No advertising, no tracking</dt>
            <dd>None, for anybody, and none for a teenager. No advertising identifier is read, no profile is built, nothing about a child is sold or shared for marketing.</dd>
          </div>
          <div>
            <dt className="font-medium text-ink">Highlights: video a player or parent makes</dt>
            <dd>A highlight is a clip of up to 60 seconds: a parent makes it for a child of any age, and a player of 13 or over with their own login can make their own. It is either a start and end time over the video a coach added to a game, or a clip uploaded from the phone. Uploading it is the consent to store it and show it to the people below. Before sending, the app reads the clip&apos;s length on the phone and may make it smaller there; a clip made smaller has no sound.</dd>
          </div>
          <div>
            <dt className="font-medium text-ink">Who sees a highlight</dt>
            <dd>The player, their parents and their team&apos;s coaches and club staff. Nobody else, unless a coach chooses to share it with the team, in which case that team&apos;s families see it too. It is never public and has no public address. If it is reported, the club&apos;s Welfare officer can watch it. Other children may appear in a clip of a game: think before uploading, and report a clip that should not be there.</dd>
          </div>
          <div>
            <dt className="font-medium text-ink">Where video is kept, and for how long</dt>
            <dd>In Sydney, in private storage, reached only through links that last an hour and are given only to the people above. A family can remove their own highlight at any time, which deletes the file. A coach can hide or remove any highlight. A highlight that has been reported is kept until the club has dealt with the report. When a player&apos;s record is erased, their highlights go with it. [FOR LAWYER REVIEW: a fixed retention period for highlights of players who have left the club has not been set.]</dd>
          </div>
          <div>
            <dt className="font-medium text-ink">Nothing looks at the video</dt>
            <dd>No person at Squadroom and no automated system views, analyses or recognises anyone in a highlight. The coach who reviews it is a person at your club.</dd>
          </div>
        </dl>
      </section>

      <LegalLinks current="/privacy" className="mt-6 text-ink-3" />
    </main>
  )
}
