import { useLayoutEffect, useRef } from 'react'
import { useLocation, useNavigationType } from 'react-router'

const storageKey = (key: string) => `scroll:${key}`

// Restores the window scroll position when the user comes back to a page with
// Back/Forward. React Router's <ScrollRestoration> restores before async data
// has rendered, so on our fetch-on-mount pages it lands on a too-short page;
// this waits until `ready` (data rendered) before scrolling.
export const useScrollRestoreOnBack = (ready: boolean) => {
  const location = useLocation()
  const navigationType = useNavigationType()
  const restored = useRef(false)

  // Remember the position for this history entry while the user scrolls.
  // Layout effect so the listener is removed during the commit that leaves the
  // page, before a shorter next page can clamp the scroll and overwrite it.
  useLayoutEffect(() => {
    // Ignore scrolls until the restore ran: while the page still shows its
    // loading skeleton the browser clamps the scroll, and saving that would
    // overwrite the position we are about to restore.
    const save = () => {
      if (restored.current) sessionStorage.setItem(storageKey(location.key), String(window.scrollY))
    }
    window.addEventListener('scroll', save, { passive: true })
    return () => window.removeEventListener('scroll', save)
  }, [location.key])

  useLayoutEffect(() => {
    restored.current = false
  }, [location.key])

  useLayoutEffect(() => {
    if (!ready || restored.current) return
    restored.current = true
    if (navigationType !== 'POP') return
    const saved = Number(sessionStorage.getItem(storageKey(location.key)))
    if (saved > 0) window.scrollTo(0, saved)
  }, [ready, navigationType, location.key])
}
