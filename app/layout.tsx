import type { Metadata, Viewport } from 'next'
import localFont from 'next/font/local'
import './globals.css'
import { HashSession } from '@/components/hash-session'
import { NativePushTaps } from '@/components/native-push-taps'
import { TabBar } from '@/components/app-shell'
import { OfflineBanner } from '@/components/offline-banner'
import { EmailGate } from '@/components/email-gate'
import { PasswordGate } from '@/components/password-gate'
import { TwoStepGate } from '@/components/two-step-gate'
import { TwoStepWall } from '@/components/two-step-wall'
import { TEXT_SIZE_SCRIPT } from '@/lib/text-size'
import { THEME_SCRIPT } from '@/lib/brand/theme-script'
import { ThemeController } from '@/components/theme-controller'
import { SimpleSwitch } from '@/components/simple-switch'
import { DeskMount } from '@/components/desk/desk-mount'

// The look (22 Dec 2026): Inter for everything read as prose, Barlow Condensed
// 700 in capitals for headings, scores, times and big numbers (a condensed
// face holds "U8s NRIFA SPL Team" in a phone-width column without shrinking).
// Both are FILES IN THE REPOSITORY (app/fonts), served by next/font/local: no
// request to Google from a phone, none from a build either (a build that
// could not reach Google silently shipped Arial), and a fallback sized to
// match so nothing shifts when they arrive.
const inter = localFont({
  src: './fonts/Inter-100-900-latin.woff2',
  variable: '--font-inter',
  weight: '100 900',
  display: 'swap',
  adjustFontFallback: 'Arial',
})

const barlow = localFont({
  src: [
    { path: './fonts/BarlowCondensed-600-latin.woff2', weight: '600', style: 'normal' },
    { path: './fonts/BarlowCondensed-700-latin.woff2', weight: '700', style: 'normal' },
  ],
  variable: '--font-barlow',
  display: 'swap',
  adjustFontFallback: 'Arial',
})

export const metadata: Metadata = {
  // This said "Create Next App" until now — which is what iOS wrote under the
  // icon when a parent added it to their home screen.
  title: 'Squadroom',
  description: 'Fixtures, chat and RSVPs for junior football clubs.',
  applicationName: 'Squadroom',
  appleWebApp: { capable: true, title: 'Squadroom', statusBarStyle: 'default' },
  formatDetection: { telephone: false },
  // Chrome on Android (146+): the root font size follows the phone's text
  // size setting, and every size here is in rem (X-10; lib/text-size.ts
  // does the same job on an iPhone). Ignored where it is not supported.
  other: { 'text-scale': 'scale' },
}

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#0B0B0C' },
    { media: '(prefers-color-scheme: dark)', color: '#0B0B0C' },
  ],
  // The app is a phone app. Letting it be pinch-zoomed is fine; letting iOS
  // zoom it on every input focus is not, and that is handled by the 16px
  // rule in globals.css rather than by locking scale.
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
}

export default function RootLayout({ children }: LayoutProps<'/'>) {
  // suppressHydrationWarning: the scripts in <head> set data-theme,
  // data-design and data-club (the person's appearance and their club's
  // colours) and, on an iPhone set to larger text, the root font size before
  // React hydrates, so the attributes differ from the server's on purpose. It covers this one
  // element only, not its children.
  return (
    <html lang="en-AU" className={`${inter.variable} ${barlow.variable} h-full`} suppressHydrationWarning>
      {/*
        Applied before the first paint. Reading the choice in an effect would
        show a light screen for a frame and then swap, which on a phone at
        6am is worse than either theme.
      */}
      <head>
        {/* Light or dark from the person's Appearance, and their club's
            colours on the app's own screens (lib/brand/theme-script.ts). */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        {/* The iPhone's text size (Dynamic Type), before the first paint for
            the same reason. Does nothing anywhere else. */}
        <script dangerouslySetInnerHTML={{ __html: TEXT_SIZE_SCRIPT }} />
        {/* The database is where every screen's data comes from: the TLS
            handshake to it starts with the page, not with the first query
            (the "Feels instant" pass; one round trip fewer on a cold open). */}
        {process.env.NEXT_PUBLIC_SUPABASE_URL && (
          <link rel="preconnect" href={process.env.NEXT_PUBLIC_SUPABASE_URL} crossOrigin="anonymous" />
        )}
      </head>
      <body className="min-h-full flex flex-col bg-paper text-ink">
        <HashSession />
        {/* The iPhone app only: a tapped notification opens its page. Renders nothing. */}
        <NativePushTaps />
        <ThemeController />
        {/* The lean app's switch, per phone (the simplicity rebuild, 30 Nov 2026). */}
        <SimpleSwitch />
        {/* Above every page: somebody with two-step sign-in on sees nothing
            until the second step is done (S-07). Renders nothing otherwise. */}
        <TwoStepGate />
        {/* 0231: an owner, admin or league staff member at an organisation that requires two-step, not yet enrolled, sees nothing else until they are. */}
        <TwoStepWall />
        {/* Every account has an email: one screen, once, for an account
            without one (Joey, 5 Nov 2026; 0214). Renders nothing otherwise. */}
        <EmailGate />
        {/* An account with a real sign-in address and no password sets one on
            its next sign-in; "Not now" once (the sign-up brief, 12 Nov 2026). */}
        <PasswordGate />
        {/*
          Rendered once, above every page, so it survives navigation.
          It used to be rendered BY each screen, which meant it unmounted and
          rebuilt on every tap — and refetched its counts each time. A bar
          that flickers on every tap is most of what "slow between pages"
          feels like, whatever the actual numbers say.
        */}
        <div className="flex min-h-dvh flex-col" data-desk-root>
          {/* The Club desk's rail and top bar (20 Dec 2026): on a screen 1024px and wider, for the
              people who run a club or a league. Renders nothing for anyone else and on every phone. */}
          <DeskMount />
          <div className="flex-1" data-desk-main>{children}</div>
          {/* Above the tab bar and stuck to the bottom with it, so it is in
              view however far down a long screen somebody is — the match
              sheet is where it matters most, and in the flow it was only
              seen by scrolling to the very end (5 Nov 2026). Renders
              nothing unless there is something waiting. */}
          <div className="sticky bottom-0 z-20">
            <OfflineBanner />
            <TabBar />
          </div>
        </div>
      </body>
    </html>
  )
}
