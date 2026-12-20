'use client'

import { useEffect } from 'react'

/**
 * `?do=<name>` on a screen's address opens the thing it names — the new team
 * form, the training form, the who-owes list — the way `?do=invite` and
 * `?do=players` already open a team's sheets. It is how the Club desk's "Do
 * anything" bar and its + New menu land on an existing screen with the right
 * part of it open. Without the parameter nothing happens: a screen opened
 * the ordinary way is exactly as it was.
 *
 * Read from the address after mounting (never during render, so the server's
 * frame and the browser's agree), once `ready` is true.
 */
export function useDo(name: string, run: () => void, ready = true) {
  useEffect(() => {
    if (!ready) return
    if (new URLSearchParams(window.location.search).get('do') === name) queueMicrotask(run)
    // `run` is the caller's setter; the address is read once the screen is ready.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name, ready])
}

/** The `?q=` a screen with a search box starts with (the desk's "find …"). */
export function useStartingQuery(set: (q: string) => void) {
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get('q')
    if (q) queueMicrotask(() => set(q))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
}
