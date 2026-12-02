// Run: node scripts/native/ios-check.mjs   (the last step of npm run ios:prepare)
//
// What can be checked about the iPhone project without building it: the
// things that cost an afternoon when they are wrong and Xcode says nothing.
import { readFileSync, existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import sharp from 'sharp'

const ok = (m) => console.log(`  \x1b[32m✓\x1b[0m ${m}`)
const bad = (m) => { console.log(`  \x1b[31m✗\x1b[0m ${m}`); process.exitCode = 1 }
const note = (m) => console.log(`  \x1b[2m… ${m}\x1b[0m`)
const check = (c, good, wrong) => (c ? ok(good) : bad(wrong ?? good))
const BUNDLE = 'app.squadroom.mobile'
const APP = 'ios/App/App'

if (!existsSync(APP)) { bad('no ios/ project — run: npx cap add ios --packagemanager SPM'); process.exit(1) }
const plist = (file) => JSON.parse(execFileSync('plutil', ['-convert', 'json', '-o', '-', file], { encoding: 'utf8' }))

const info = plist(`${APP}/Info.plist`)
const ent = plist(`${APP}/App.entitlements`)
const pbx = readFileSync('ios/App/App.xcodeproj/project.pbxproj', 'utf8')
const cfg = JSON.parse(readFileSync(`${APP}/capacitor.config.json`, 'utf8'))
const delegate = readFileSync(`${APP}/AppDelegate.swift`, 'utf8')
const example = readFileSync('.env.local.example', 'utf8')

const ids = [...pbx.matchAll(/PRODUCT_BUNDLE_IDENTIFIER = ([^;]+);/g)].map((m) => m[1])
check(ids.length === 2 && ids.every((i) => i === BUNDLE) && cfg.appId === BUNDLE, `the bundle id is ${BUNDLE} in Xcode and in Capacitor`, `bundle ids: Xcode ${ids.join(', ')}, Capacitor ${cfg.appId}`)
check(new RegExp(`^APNS_BUNDLE_ID=${BUNDLE.replace(/\./g, '\\.')}$`, 'm').test(example), 'and it is the APNS_BUNDLE_ID the server is told to send to (.env.local.example)', 'APNS_BUNDLE_ID in .env.local.example is not the bundle id')
check((pbx.match(/CODE_SIGN_ENTITLEMENTS = App\/App\.entitlements;/g) ?? []).length === 2, 'both builds are signed with App.entitlements')
check(['development', 'production'].includes(ent['aps-environment']), `Push Notifications: aps-environment is "${ent['aps-environment']}"`, 'no aps-environment in App.entitlements — the app would never get a device token')
check(delegate.includes('capacitorDidRegisterForRemoteNotifications') && delegate.includes('capacitorDidFailToRegisterForRemoteNotifications'), 'the app delegate passes the device token (and a failure) to the push plugin')
for (const key of ['NSCameraUsageDescription', 'NSPhotoLibraryUsageDescription', 'NSMicrophoneUsageDescription', 'NSContactsUsageDescription']) {
  check(typeof info[key] === 'string' && info[key].length > 20, `${key} says why`, `${key} is missing — iOS closes the app the moment it asks`)
}
check(/never uploaded|stay on this phone/.test(info.NSContactsUsageDescription ?? ''), 'the contacts sentence says they stay on the phone')
check(info.ITSAppUsesNonExemptEncryption === false, 'export compliance is answered in the build (no encryption beyond https)')
check(/^https:\/\//.test(cfg.server?.url ?? '') && cfg.server.cleartext === false, `the app opens ${cfg.server?.url}, https only`, `server.url: ${cfg.server?.url}`)
if (/netlify\.app/.test(cfg.server?.url ?? '')) note('that is the dev address: build with CAP_SERVER_URL=https://<the real domain> once it is live')
const icon = await sharp(`${APP}/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png`).metadata()
check(icon.width === 1024 && icon.height === 1024 && !icon.hasAlpha, 'the icon is 1024 × 1024 with no transparency', `icon: ${icon.width}×${icon.height}, alpha ${icon.hasAlpha}`)
const splash = await sharp(`${APP}/Assets.xcassets/Splash.imageset/splash-2732x2732.png`).metadata()
check(splash.width === 2732 && splash.height === 2732, 'the launch image is 2732 × 2732')
check(existsSync('ios/App/CapApp-SPM/Package.swift') && readFileSync('ios/App/CapApp-SPM/Package.swift', 'utf8').includes('CapacitorPushNotifications'), 'the plugins are Swift packages (no CocoaPods needed), push among them')

let xcode = ''
try { xcode = execFileSync('xcode-select', ['-p'], { encoding: 'utf8' }).trim() } catch {}
if (/Xcode.*\.app/.test(xcode)) ok(`Xcode is at ${xcode} — next: npm run cap:ios`)
else note('Xcode is not installed yet (only the Command Line Tools) — nothing here was compiled. After installing: sudo xcode-select -s /Applications/Xcode.app, then npm run cap:ios')
console.log(process.exitCode ? '' : '\n  \x1b[32mthe iPhone project is ready for Xcode\x1b[0m\n')
