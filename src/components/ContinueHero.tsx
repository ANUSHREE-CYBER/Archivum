import { useEffect, useRef, useState } from 'react'
import type { EditableEntry } from './EntryEditModal'
import CoverFallback from './CoverFallback'
import { TYPE_LABELS } from '../lib/typeColors'
import { readProgress, progressLabel } from '../lib/progress'
import { sharpPoster } from '../lib/utils'
import { themeSwapping } from '../lib/theme'

// Same timing rules as the desktop stage: 5s autoplay that pauses only while
// a modal or sheet is open, the tab is hidden, or the theme is swapping.
const AUTOPLAY_MS = 5000
const EASE = 'cubic-bezier(.2,.8,.2,1)'
const SWIPE_PX = 40

const REDUCED_MOTION = typeof window !== 'undefined'
  && window.matchMedia('(prefers-reduced-motion: reduce)').matches

const modalOpen = () => !!document.querySelector('[aria-modal="true"]')

// Continue on phones: the front entry's poster fills the top of the vault
// edge to edge, its title and actions over the bottom of it. Replaces the 3D
// fan (ContinueStage), which needs width a phone doesn't have.
//
// Posters crossfade (.6s) with a slow Ken Burns settle (scale 1.06 → 1 over
// the 5s), both CSS transitions keyed off the active class. The hero is
// dark-styled in both themes — light text over a dark gradient — since it's
// a poster, not a page surface. Swipe ≥ 40px or tap a dot to step; either
// resets the clock. No mouse parallax: there's no mouse.
function ContinueHero({ entries, onOpen, onBump }: {
  entries: EditableEntry[]
  onOpen: (entry: EditableEntry) => void
  onBump: (entry: EditableEntry) => void
}) {
  const [index, setIndex] = useState(0)
  const [broken, setBroken] = useState<Set<string>>(() => new Set())
  const n = entries.length
  // wraps if an entry completes and leaves the list (see ContinueStage)
  const ci = n ? index % n : 0
  const front = entries[ci]

  const infoRef = useRef<HTMLDivElement>(null)
  const fillRef = useRef<HTMLSpanElement>(null)
  const elapsedRef = useRef(0)
  const touchRef = useRef<{ x: number; y: number } | null>(null)
  const firstRenderRef = useRef(true)

  function step(delta: number) {
    if (n < 2) return
    elapsedRef.current = 0
    setIndex(i => (((i % n) + delta) % n + n) % n)
  }

  // Autoplay clock + the active dot's fill, one rAF loop
  useEffect(() => {
    let raf = 0
    let last = performance.now()
    function tick(t: number) {
      // capped so a frame after a hidden tab can't skip a card
      const dt = Math.min(t - last, 100)
      last = t
      if (n > 1 && !document.hidden && !modalOpen() && !themeSwapping()) {
        elapsedRef.current += dt
        if (elapsedRef.current >= AUTOPLAY_MS) {
          elapsedRef.current = 0
          setIndex(i => ((i % n) + 1) % n)
        }
      }
      if (fillRef.current) {
        fillRef.current.style.width = `${Math.min(1, elapsedRef.current / AUTOPLAY_MS) * 100}%`
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [n])

  // On a change of front entry: restart the clock and re-enter the text,
  // staggered, exactly as the desktop stage's left column does
  useEffect(() => {
    elapsedRef.current = 0
    if (firstRenderRef.current) {
      firstRenderRef.current = false
      return
    }
    if (REDUCED_MOTION) return
    infoRef.current?.querySelectorAll<HTMLElement>('[data-hero-text]').forEach((el, i) => {
      el.animate(
        [
          { opacity: 0, transform: 'translateY(18px)', filter: 'blur(8px)' },
          { opacity: 1, transform: 'none', filter: 'blur(0)' },
        ],
        { duration: 700, delay: i * 60, easing: EASE, fill: 'backwards' },
      )
    })
  }, [ci, front?.id])

  if (!front) return null

  const progress = readProgress(front)
  const label = progress ? progressLabel(progress) : null
  const meta = [TYPE_LABELS[front.type] ?? front.type, label ?? front.year].filter(Boolean).join(' · ')

  return (
    <section
      className="hero"
      aria-roledescription="carousel"
      aria-label="Continue"
      // Horizontal swipe only: a mostly-vertical gesture is the page
      // scrolling, and must not step the carousel
      onTouchStart={e => {
        touchRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }
      }}
      onTouchEnd={e => {
        const start = touchRef.current
        touchRef.current = null
        if (!start) return
        const dx = e.changedTouches[0].clientX - start.x
        const dy = e.changedTouches[0].clientY - start.y
        if (Math.abs(dx) >= SWIPE_PX && Math.abs(dx) > Math.abs(dy)) step(dx < 0 ? 1 : -1)
      }}
    >
      {entries.map((e, i) => (
        <div key={e.id} aria-hidden="true" className={`hero-poster${i === ci ? ' is-active' : ''}`}>
          {e.poster_url && !broken.has(e.id) ? (
            <img
              src={sharpPoster(e.poster_url)!}
              alt=""
              decoding="async"
              draggable={false}
              onError={() => setBroken(prev => new Set(prev).add(e.id))}
            />
          ) : (
            <CoverFallback type={e.type} title={e.title} year={e.year} size="lg" />
          )}
        </div>
      ))}
      <div className="hero-shade" aria-hidden="true" />

      <div ref={infoRef} className="hero-info" aria-live="polite">
        <span data-hero-text className="hero-eyebrow">
          <span className="hero-eyebrow-dot" />
          Continue · {ci + 1} / {n}
        </span>
        <h2 data-hero-text className="hero-title">{front.title}</h2>
        <span data-hero-text className="hero-meta">{meta}</span>
        {progress?.percent != null && (
          <div data-hero-text className="hero-progress" aria-hidden="true">
            <div style={{ width: `${progress.percent}%` }} />
          </div>
        )}
        <div data-hero-text className="hero-actions">
          {progress && (
            <button type="button" onClick={() => onBump(front)} className="hero-btn is-primary">
              +1 {progress.unit}
            </button>
          )}
          <button type="button" onClick={() => onOpen(front)} className="hero-btn">
            Open
          </button>
        </div>
        {n > 1 && (
          <div className="hero-dots">
            {entries.map((e, i) => (
              <button
                key={e.id}
                type="button"
                onClick={() => {
                  elapsedRef.current = 0
                  setIndex(i)
                }}
                className={`hero-dot${i === ci ? ' is-active' : ''}`}
                aria-label={`Show ${e.title}`}
                aria-current={i === ci}
              >
                <span>{i === ci && <span ref={fillRef} className="hero-dot-fill" />}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  )
}

export default ContinueHero
