import { useSyncExternalStore } from 'react'

// Phone layout breakpoint. Tablets (641–1024) keep the desktop layout.
// CSS uses the same number: @media (max-width: 640px).
export const PHONE_QUERY = '(max-width: 640px)'

const mq = typeof window !== 'undefined' ? window.matchMedia(PHONE_QUERY) : null

function subscribe(onChange: () => void) {
  mq?.addEventListener('change', onChange)
  return () => mq?.removeEventListener('change', onChange)
}

// useSyncExternalStore rather than useState + an effect: the value is read
// during render, so the very first render already has the right layout (no
// desktop flash on a phone), and every component using it re-renders in the
// same pass when the window crosses 640px.
export function useIsPhone() {
  return useSyncExternalStore(subscribe, () => mq?.matches ?? false, () => false)
}
