import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useModalFocus } from '../lib/useModalFocus'

const EASE = 'cubic-bezier(.2,.8,.2,1)'
const OPEN_MS = 450
const CLOSE_MS = 300
// Release past this distance, or faster than this, and the sheet closes
const CLOSE_DISTANCE = 120
const CLOSE_VELOCITY = 0.5 // px/ms
// Dragging up past the top only moves the sheet by this fraction of the finger
const RUBBER_BAND = 0.3

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

// The phone's modal surface: a panel that rises from the bottom edge, used
// on phones in place of the centred modals and the Add drawer (desktop keeps
// those). It's a modal in every way that matters: role="dialog" +
// aria-modal (which is also what pauses the Quiet wall and the Continue
// autoplay), useModalFocus's trap, Esc to close, and <main> — the vault's
// scroll container — locked behind it.
//
// Open/close are WAAPI animations on the panel and the scrim. The parent
// owns `open`; the sheet stays mounted after it turns false just long enough
// to animate out, so the parent can unmount its content without the sheet
// vanishing mid-slide.
//
// Drag to close: from the handle strip at any time, or from the content
// when it's scrolled to the top and the finger moves down. The panel follows
// the finger 1:1 (rubber-banded going up), written straight to its style —
// no React state per frame. These are native touch listeners, registered
// non-passive: React's own touch listeners are passive, and a passive
// listener can't stop the browser from scrolling the page instead.
function BottomSheet({ open, onClose, onExited, label, labelledBy, className = '', children }: {
  open: boolean
  onClose: () => void
  // after the slide-out has finished and the sheet has unmounted
  onExited?: () => void
  label?: string
  labelledBy?: string
  className?: string
  children: ReactNode
}) {
  const [present, setPresent] = useState(open)
  // Adjusting state during render (not in an effect) when `open` turns on:
  // React re-renders immediately, so the sheet mounts in the same commit
  if (open && !present) setPresent(true)

  return present
    ? createPortal(
        <SheetPanel
          open={open}
          onClose={onClose}
          onExited={() => {
            setPresent(false)
            onExited?.()
          }}
          label={label}
          labelledBy={labelledBy}
          className={className}
        >
          {children}
        </SheetPanel>,
        document.body,
      )
    : null
}

function SheetPanel({ open, onClose, onExited, label, labelledBy, className, children }: {
  open: boolean
  onClose: () => void
  onExited: () => void
  label?: string
  labelledBy?: string
  className: string
  children: ReactNode
}) {
  const scrimRef = useRef<HTMLDivElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  // latest callbacks, so the long-lived listeners below never go stale
  const onCloseRef = useRef(onClose)
  const onExitedRef = useRef(onExited)
  useLayoutEffect(() => {
    onCloseRef.current = onClose
    onExitedRef.current = onExited
  })

  useModalFocus(panelRef)

  // Enter, once, before the first paint
  useLayoutEffect(() => {
    if (reducedMotion()) return
    panelRef.current?.animate(
      [{ transform: 'translateY(100%)' }, { transform: 'translateY(0)' }],
      { duration: OPEN_MS, easing: EASE },
    )
    scrimRef.current?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: OPEN_MS, easing: 'ease' })
  }, [])

  // Exit when the parent closes it. Starts from wherever the panel is (a
  // drag may have left it part-way down), then unmounts.
  useEffect(() => {
    if (open) return
    const panel = panelRef.current
    const scrim = scrimRef.current
    if (!panel || !scrim || reducedMotion()) {
      onExitedRef.current()
      return
    }
    const from = panel.style.transform || 'translateY(0)'
    const a = panel.animate(
      [{ transform: from }, { transform: 'translateY(100%)' }],
      { duration: CLOSE_MS, easing: 'cubic-bezier(.4,0,1,1)', fill: 'forwards' },
    )
    const s = scrim.animate([{ opacity: 1 }, { opacity: 0 }], { duration: CLOSE_MS, fill: 'forwards' })
    a.onfinish = () => onExitedRef.current()
    // Reopened before the slide finished: cancel it and settle back open
    return () => {
      a.onfinish = null
      a.cancel()
      s.cancel()
      panel.style.transform = ''
    }
  }, [open])

  // Esc, and the scroll lock on <main>. Sheets can stack (Add manually
  // opens over the Add sheet), so Esc only closes the one on top.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== 'Escape') return
      const modals = document.querySelectorAll('[aria-modal="true"]')
      if (modals[modals.length - 1] === panelRef.current) onCloseRef.current()
    }
    document.addEventListener('keydown', onKey)
    const main = document.querySelector('main')
    const prev = main?.style.overflow ?? ''
    if (main) main.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      if (main) main.style.overflow = prev
    }
  }, [])

  // On-screen keyboard: grow to full height and sit on top of it. iOS
  // doesn't shrink the layout viewport for the keyboard, so a bottom:0 panel
  // would stay behind it; the visual viewport says how much is covered.
  useEffect(() => {
    const vv = window.visualViewport
    const panel = panelRef.current
    if (!vv || !panel) return
    const pn: HTMLDivElement = panel
    const viewport: VisualViewport = vv
    function update() {
      const covered = window.innerHeight - viewport.height - viewport.offsetTop
      if (covered > 120) {
        pn.style.bottom = `${covered}px`
        pn.style.height = `${viewport.height - 12}px`
        pn.style.maxHeight = 'none'
      } else {
        pn.style.bottom = ''
        pn.style.height = ''
        pn.style.maxHeight = ''
      }
    }
    viewport.addEventListener('resize', update)
    viewport.addEventListener('scroll', update)
    return () => {
      viewport.removeEventListener('resize', update)
      viewport.removeEventListener('scroll', update)
    }
  }, [])

  // Drag to close
  useEffect(() => {
    const panel = panelRef.current
    const body = bodyRef.current
    const scrim = scrimRef.current
    if (!panel || !body || !scrim) return
    // narrowed copies for the closures below
    const p: HTMLDivElement = panel
    const b: HTMLDivElement = body

    let startY = 0
    let fromHandle = false
    let dragging = false
    let offset = 0
    let lastY = 0
    let lastT = 0
    let velocity = 0

    function onStart(e: TouchEvent) {
      if (e.touches.length !== 1) return
      startY = lastY = e.touches[0].clientY
      lastT = e.timeStamp
      velocity = 0
      dragging = false
      fromHandle = !!(e.target as HTMLElement).closest('[data-sheet-handle]')
    }

    function onMove(e: TouchEvent) {
      if (e.touches.length !== 1) return
      const y = e.touches[0].clientY
      const dy = y - startY
      if (!dragging) {
        // From the content, only a downward pull with the content already at
        // its top becomes a drag; anything else is the content scrolling
        if (fromHandle ? Math.abs(dy) < 4 : !(b.scrollTop <= 0 && dy > 6)) return
        dragging = true
        startY = y
        p.style.transition = 'none'
      }
      e.preventDefault()
      const d = y - startY
      offset = d > 0 ? d : d * RUBBER_BAND
      p.style.transform = `translateY(${offset}px)`
      const dt = e.timeStamp - lastT
      if (dt > 0) velocity = (y - lastY) / dt
      lastY = y
      lastT = e.timeStamp
    }

    function onEnd() {
      if (!dragging) return
      dragging = false
      if (offset > CLOSE_DISTANCE || velocity > CLOSE_VELOCITY) {
        onCloseRef.current()
        return
      }
      // spring back
      p.style.transition = `transform 0.35s ${EASE}`
      p.style.transform = ''
      offset = 0
    }

    // The scrim never scrolls the page behind it
    function blockScroll(e: TouchEvent) {
      e.preventDefault()
    }

    p.addEventListener('touchstart', onStart, { passive: true })
    p.addEventListener('touchmove', onMove, { passive: false })
    p.addEventListener('touchend', onEnd)
    p.addEventListener('touchcancel', onEnd)
    scrim.addEventListener('touchmove', blockScroll, { passive: false })
    return () => {
      p.removeEventListener('touchstart', onStart)
      p.removeEventListener('touchmove', onMove)
      p.removeEventListener('touchend', onEnd)
      p.removeEventListener('touchcancel', onEnd)
      scrim.removeEventListener('touchmove', blockScroll)
    }
  }, [])

  return (
    <>
      {/* Plain tint, no backdrop-filter — same rule as the modal scrims */}
      <div ref={scrimRef} className="sheet-scrim" onClick={() => onCloseRef.current()} aria-hidden="true" />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        aria-labelledby={labelledBy}
        className={`sheet ${className}`}
      >
        <div className="sheet-handle-zone" data-sheet-handle aria-hidden="true">
          <span className="sheet-handle" />
        </div>
        <div ref={bodyRef} className="sheet-body">
          {children}
        </div>
      </div>
    </>
  )
}

export default BottomSheet
