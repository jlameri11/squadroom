/**
 * Buying in the app, behind an adapter (0523): Apple In-App Purchase on the
 * iPhone, Google Play Billing on Android. On the web a parent pays through
 * Stripe Checkout and this file is not involved.
 *
 * A THIN, DOCUMENTED INTERFACE — NOT YET A WORKING BRIDGE. No StoreKit or
 * Play Billing plugin is installed: adding one changes package.json, the
 * Swift package list and (for Android) a project that does not exist yet,
 * and none of it can be compiled or tried until there is an Apple Developer
 * account. So this talks to the plugin by the name and the methods of
 * `@capgo/native-purchases` (MIT, StoreKit 2 and Play Billing 7, maintained)
 * IF it is registered with Capacitor at run time, and says "not available"
 * when it is not — which is every build today. The day the account exists:
 * `npm i @capgo/native-purchases && npx cap sync`, create the products in
 * docs/APP_STORE.md §IAP, and check the three field names marked CHECK
 * below against the plugin's README on a real device. The server side they
 * hand to (app/api/analysis-pro/apple|google) is built and tested.
 *
 * Deliberately does not import the plugin or @capacitor/core: the web bundle
 * must not carry them (lib/adapters/native.ts).
 */
import { nativePlatform } from './native'

export type StoreReceipt =
  | { platform: 'apple'; signedTransaction: string; signedRenewalInfo?: string }
  | { platform: 'google'; purchaseToken: string }

type Plugin = {
  purchaseProduct?: (o: Record<string, unknown>) => Promise<Record<string, unknown>>
  restorePurchases?: () => Promise<unknown>
  getPurchases?: (o?: Record<string, unknown>) => Promise<{ purchases?: Record<string, unknown>[] }>
}

function plugin(): Plugin | null {
  if (typeof window === 'undefined') return null
  const cap = (window as Window & { Capacitor?: { Plugins?: Record<string, unknown>; isPluginAvailable?: (n: string) => boolean } }).Capacitor
  if (!cap?.Plugins || cap.isPluginAvailable?.('NativePurchases') === false) return null
  return (cap.Plugins.NativePurchases as Plugin | undefined) ?? null
}

const str = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 ? v : null)

function receiptOf(platform: 'apple' | 'google', t: Record<string, unknown>): StoreReceipt | null {
  if (platform === 'apple') {
    // CHECK: the StoreKit 2 signed transaction (a JWS). The plugin names it `jwsRepresentation`.
    const jws = str(t.jwsRepresentation) ?? str(t.signedTransaction)
    return jws ? { platform, signedTransaction: jws, ...(str(t.signedRenewalInfo) ? { signedRenewalInfo: str(t.signedRenewalInfo)! } : {}) } : null
  }
  // CHECK: Play Billing's purchase token.
  const token = str(t.purchaseToken)
  return token ? { platform, purchaseToken: token } : null
}

export const purchases = {
  /** Which shop this build sells through: the web pays by card. */
  shop(): 'web' | 'apple' | 'google' {
    const p = nativePlatform()
    return p === 'ios' ? 'apple' : p === 'android' ? 'google' : 'web'
  },
  /** Can this build take a purchase in the app? False on the web, and in a native build without the plugin. */
  available(): boolean {
    return nativePlatform() !== 'web' && typeof plugin()?.purchaseProduct === 'function'
  },
  /**
   * Buy one product. `intent` is the server's purchase intent (the child it
   * is for): it rides as Apple's appAccountToken / Google's obfuscated
   * account id, and comes back inside the shop's signed receipt. Resolves to
   * the receipt to hand the server, or null if the parent backed out.
   */
  async buy(o: { productId: string; basePlanId?: string | null; intent: string }): Promise<StoreReceipt | null> {
    const p = plugin()
    const shop = purchases.shop()
    if (!p?.purchaseProduct || shop === 'web') return null
    try {
      // CHECK: the option names (productIdentifier, planIdentifier, productType, appAccountToken).
      const t = await p.purchaseProduct({
        productIdentifier: o.productId, productType: 'subs', quantity: 1,
        ...(o.basePlanId ? { planIdentifier: o.basePlanId } : {}),
        appAccountToken: o.intent,
      })
      return receiptOf(shop, t ?? {})
    } catch {
      return null
    }
  },
  /** Restore purchases: what this Apple ID or Google account holds, to hand to /api/analysis-pro/restore. */
  async restore(): Promise<{ transactions: { transaction: string; renewal?: string }[]; tokens: string[] }> {
    const p = plugin()
    const shop = purchases.shop()
    const out = { transactions: [] as { transaction: string; renewal?: string }[], tokens: [] as string[] }
    if (!p || shop === 'web') return out
    try {
      await p.restorePurchases?.()
      const held = (await p.getPurchases?.({ productType: 'subs' }))?.purchases ?? []
      for (const t of held) {
        const r = receiptOf(shop, t)
        if (r?.platform === 'apple') out.transactions.push({ transaction: r.signedTransaction, renewal: r.signedRenewalInfo })
        if (r?.platform === 'google') out.tokens.push(r.purchaseToken)
      }
    } catch {
      /* nothing held, or the shop did not answer: the web's own restore still runs */
    }
    return out
  },
}
