'use client'

import { useEffect } from 'react'
import { isNative } from '@/lib/adapters/native'

/**
 * In the iPhone app, a tapped notification opens the page it is about.
 *
 * The web's service worker does this for a browser (public/sw.js). In the
 * native shell there is no service worker: iOS opens the app and hands the
 * tap to @capacitor/push-notifications, and somebody has to be listening.
 * The sender (lib/push/apns.ts) puts the page's path in `url`. Only a path
 * on this site is followed — a push is not a way to send the app elsewhere.
 *
 * The plugin is imported only inside the shell, so it never enters the web
 * bundle. Renders nothing.
 */
export function NativePushTaps() {
  useEffect(() => {
    if (!isNative()) return
    let remove: (() => void) | null = null
    let gone = false
    ;(async () => {
      const { PushNotifications } = await import('@capacitor/push-notifications')
      const handle = await PushNotifications.addListener('pushNotificationActionPerformed', (tap) => {
        const url = (tap.notification?.data as { url?: unknown } | undefined)?.url
        if (typeof url !== 'string' || !url.startsWith('/') || url.startsWith('//')) return
        window.location.assign(url)
      })
      if (gone) void handle.remove()
      else remove = () => void handle.remove()
    })().catch(() => null)
    return () => {
      gone = true
      remove?.()
    }
  }, [])
  return null
}
