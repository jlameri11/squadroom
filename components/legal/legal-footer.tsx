import Link from 'next/link'

const PAGES = [
  { href: '/support', label: 'Support' },
  { href: '/privacy', label: 'Privacy' },
  { href: '/terms', label: 'Terms' },
] as const

/**
 * Support · Privacy · Terms: the three public pages, wherever a person
 * would look for them (under sign-in, on Help, and at the foot of each
 * other). The App Store listing points at the same three addresses.
 */
export function LegalLinks({ current, className = '' }: { current?: string; className?: string }) {
  return (
    <nav aria-label="Support, privacy and terms" className={`flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs ${className}`} data-legal-links>
      {PAGES.filter((p) => p.href !== current).map((p) => (
        <Link key={p.href} href={p.href} className="underline underline-offset-4">{p.label}</Link>
      ))}
    </nav>
  )
}
