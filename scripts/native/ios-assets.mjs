// Run: node scripts/native/ios-assets.mjs   (npm run ios:assets)
//
// The iPhone app's icon and launch image, drawn from brand/ (Joey, 4 Nov
// 2026: white on near-black #101012 is the primary). Written into the Xcode
// asset catalog; run again whenever the brand files change.
//
//   AppIcon   1024 × 1024, no alpha (App Store Connect refuses an icon with
//             transparency), full bleed — iOS rounds the corners itself.
//   Splash    2732 × 2732, the SR mark centred on #101012, at 1x/2x/3x as
//             Capacitor's launch storyboard expects. The same ground in
//             light and dark, like the app's own top bar.
import sharp from 'sharp'
import { readFileSync, existsSync } from 'node:fs'

const GROUND = '#101012'
const ICON = 'brand/squadroom-app-store-icon-white.svg'
const CATALOG = 'ios/App/App/Assets.xcassets'
if (!existsSync(CATALOG)) {
  console.error('no ios/ project here — run: npx cap add ios --packagemanager SPM')
  process.exit(1)
}
const svg = readFileSync(ICON)

await sharp(svg, { density: 72 * (1024 / 1024) * 4 })
  .resize(1024, 1024)
  .flatten({ background: GROUND })
  .removeAlpha()
  .png()
  .toFile(`${CATALOG}/AppIcon.appiconset/AppIcon-512@2x.png`)

// The mark is 22% of the square: on a phone the launch image is cropped to
// the screen (aspect fill), and that keeps it well inside the narrowest crop.
const MARK = 600
const mark = await sharp(svg, { density: 288 }).resize(MARK, MARK).flatten({ background: GROUND }).png().toBuffer()
const splash = await sharp({ create: { width: 2732, height: 2732, channels: 3, background: GROUND } })
  .composite([{ input: mark, gravity: 'centre' }])
  .png()
  .toBuffer()
for (const name of ['splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png']) {
  await sharp(splash).toFile(`${CATALOG}/Splash.imageset/${name}`)
}

const meta = await sharp(`${CATALOG}/AppIcon.appiconset/AppIcon-512@2x.png`).metadata()
console.log(`  icon ${meta.width}×${meta.height}, alpha ${meta.hasAlpha ? 'YES — fix this' : 'none'}; splash 2732×2732 ×3`)
