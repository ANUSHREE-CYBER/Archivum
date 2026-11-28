import { useLayoutEffect, useRef } from 'react'
import type { RefObject } from 'react'

// How long the collapse transitions run (index.css: .vault-header and its
// children, 250ms), plus a margin. Until then a height change is the
// animation, not a new expanded size.
const SETTLE_MS = 350

// Keeps an element's footprint in the page fixed while it collapses: when it
// is collapsed (or animating either way) its margin-bottom makes up exactly
// the height it has lost, so nothing after it moves.
//
// Built for the sticky vault header. It collapses when <main> scrolls past a
// threshold, and on phones collapsing removes ~150px — more than the 96/40
// hysteresis band. Without this the content jumped up by that much, scrollTop
// dropped back under the expand threshold, the header re-expanded, and
// scrolling slowly across the point made it shake.
//
// A ResizeObserver tracks every frame of the transition. Its callbacks run
// after layout and before paint, so the margin is corrected in the same frame
// the height changed and the content never visibly moves.
export function useReservedHeight(ref: RefObject<HTMLElement | null>, collapsed: boolean) {
  const expandedHeight = useRef(0)
  const collapsedRef = useRef(collapsed)
  const settling = useRef(false)
  const syncRef = useRef<(() => void) | null>(null)

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    function sync() {
      if (!el) return
      const h = el.offsetHeight
      if (!collapsedRef.current && !settling.current) {
        // at rest and expanded: this is the height to reserve
        expandedHeight.current = h
        el.style.marginBottom = ''
      } else {
        el.style.marginBottom = `${Math.max(0, expandedHeight.current - h)}px`
      }
    }
    sync()
    const ro = new ResizeObserver(sync)
    ro.observe(el, { box: 'border-box' })
    syncRef.current = sync
    return () => {
      ro.disconnect()
      syncRef.current = null
    }
  }, [ref])

  useLayoutEffect(() => {
    if (collapsedRef.current === collapsed) return
    collapsedRef.current = collapsed
    settling.current = true
    syncRef.current?.()
    const t = window.setTimeout(() => {
      settling.current = false
      syncRef.current?.()
    }, SETTLE_MS)
    return () => window.clearTimeout(t)
  }, [collapsed])
}
