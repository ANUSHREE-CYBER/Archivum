import { flushSync } from 'react-dom'
import { SWAP_ATTR } from '../lib/theme'
import type { Theme } from '../lib/theme'

const REVEAL_MS = 750
const EASE = 'cubic-bezier(.2,.8,.2,1)'

// Sun/moon button in the app header. The switch itself is a circle that grows
// out of the button: the View Transitions API snapshots the page in the old
// theme, React re-renders in the new one, and we animate a clip-path on the
// *new* snapshot from a 0px circle at the button to one that covers the
// farthest corner. The browser does the compositing, so it's one GPU layer
// clipped per frame — not two copies of the page in the DOM, which is what
// made the prototype's demo lag.
//
// No View Transitions support (older Firefox/Safari) or reduced motion: the
// theme just swaps instantly.
function ThemeToggle({ theme, onChange }: {
  theme: Theme
  onChange: (next: Theme) => void
}) {
  const isLight = theme === 'light'

  function toggle(e: React.MouseEvent<HTMLButtonElement>) {
    const next: Theme = isLight ? 'dark' : 'light'
    const root = document.documentElement
    // flushSync so React commits the new theme (and App's layout effect sets
    // the class) inside the callback, before the browser takes the "new"
    // snapshot. The class is also set directly so this doesn't depend on
    // when App's effect runs.
    const apply = () => {
      flushSync(() => onChange(next))
      root.classList.toggle('light', next === 'light')
    }

    root.setAttribute(SWAP_ATTR, '')
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (!('startViewTransition' in document) || reduce) {
      apply()
      // two frames: one to paint the new colours with transitions off, one
      // more before hover transitions are allowed back
      requestAnimationFrame(() => requestAnimationFrame(() => root.removeAttribute(SWAP_ATTR)))
      return
    }

    const r = e.currentTarget.getBoundingClientRect()
    const x = r.left + r.width / 2
    const y = r.top + r.height / 2
    const end = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y))
    const vt = document.startViewTransition(apply)
    vt.ready.then(() => {
      root.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${end}px at ${x}px ${y}px)`] },
        { duration: REVEAL_MS, easing: EASE, pseudoElement: '::view-transition-new(root)' },
      )
    }).catch(() => {})
    vt.finished.finally(() => root.removeAttribute(SWAP_ATTR))
  }

  return (
    <button
      type="button"
      onClick={toggle}
      className="theme-toggle cursor-pointer"
      aria-label={isLight ? 'Switch to dark mode' : 'Switch to light mode'}
    >
      {/* Both icons are always mounted and stacked; the theme decides which
          one is turned and shrunk away */}
      <svg
        className={`theme-toggle-icon${isLight ? ' is-away-cw' : ''}`}
        width="16" height="16" viewBox="0 0 24 24" fill="none"
        stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"
      >
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8" />
      </svg>
      <svg
        className={`theme-toggle-icon${isLight ? '' : ' is-away-ccw'}`}
        width="16" height="16" viewBox="0 0 24 24" fill="none"
        stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
      >
        <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />
      </svg>
    </button>
  )
}

export default ThemeToggle
