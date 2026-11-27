import { useEffect, useRef } from 'react'
import type { RefObject } from 'react'
import { IS_TOUCH } from './touch'

// Touch devices, while no finger is down: the spotlight drifts on its own in
// a slow figure-eight (one loop per 8s) so the hero still reads as a lit room
// being explored, instead of a dark screen waiting for a touch.
const DRIFT_PERIOD_MS = 8000

// Overlay alpha when fully dark. The landing hero starts here and fades
// toward 0 as the visitor scrolls in ("the lights come up").
export const SPOTLIGHT_MAX_ALPHA = 0.85

interface SpotlightConfig {
  // Live overlay alpha, read every frame (0 = no overlay, nothing drawn).
  // A ref rather than a value so the caller can drive it from its own rAF
  // loop without re-rendering. Omitted = a constant SPOTLIGHT_MAX_ALPHA.
  alphaRef?: RefObject<number>
  spotlightSize?: number
  spotlightIntensity?: number
  glowIntensity?: number
  fadeSpeed?: number
  glowColor?: string
  pulseSpeed?: number
}

interface Position {
  x: number
  y: number
}

function useSpotlightEffect(config: SpotlightConfig = {}): RefObject<HTMLCanvasElement | null> {
  const {
    alphaRef,
    // The hole punched in the dark overlay. `spotlightIntensity` is an alpha
    // fed to a destination-out fill, so 1 = the overlay is fully erased at the
    // centre and the poster underneath reads at its true brightness.
    spotlightSize = 260,
    spotlightIntensity = 1,
    // Alpha of the separate rose-gold wash painted on top of the hole — this
    // is the only pass where `glowColor` actually shows, since destination-out
    // uses a fill's alpha and throws its RGB away.
    glowIntensity = 0.28,
    fadeSpeed = 0.1,
    glowColor = '183, 110, 121',
    pulseSpeed = 2000,
  } = config

  const canvasRef = useRef<HTMLCanvasElement>(null)
  const spotlightPos = useRef<Position>({ x: 0, y: 0 })
  const targetPos = useRef<Position>({ x: 0, y: 0 })
  const animationFrame = useRef<number | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return

    const resizeCanvas = () => {
      canvas.width = canvas.clientWidth
      canvas.height = canvas.clientHeight
    }

    const lerp = (start: number, end: number, factor: number) => {
      return start + (end - start) * factor
    }

    const handleMouseMove = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect()
      targetPos.current = { x: e.clientX - rect.left, y: e.clientY - rect.top }
    }

    // Touch: the spotlight follows the finger while it's down. (Mobile
    // browsers also fire a mousemove after a tap; with this in charge on
    // touch devices that one is simply ignored.)
    let touching = false
    const handleTouch = (e: TouchEvent) => {
      const t = e.touches[0]
      if (!t) return
      touching = true
      const rect = canvas.getBoundingClientRect()
      targetPos.current = { x: t.clientX - rect.left, y: t.clientY - rect.top }
    }
    const handleTouchEnd = (e: TouchEvent) => {
      if (e.touches.length === 0) touching = false
    }

    // Whether the last frame drew anything. Once the overlay has faded out
    // and the canvas is clear, there's no need to keep clearing a
    // full-screen canvas every frame.
    let drewLast = true

    const render = () => {
      // Figure-eight (a 1:2 Lissajous curve) around the middle of the hero
      if (IS_TOUCH && !touching) {
        const a = (performance.now() / DRIFT_PERIOD_MS) * Math.PI * 2
        targetPos.current = {
          x: canvas.width / 2 + Math.sin(a) * canvas.width * 0.28,
          y: canvas.height / 2 + Math.sin(a * 2) * canvas.height * 0.14,
        }
      }
      spotlightPos.current.x = lerp(spotlightPos.current.x, targetPos.current.x, fadeSpeed)
      spotlightPos.current.y = lerp(spotlightPos.current.y, targetPos.current.y, fadeSpeed)

      const alpha = alphaRef ? alphaRef.current : SPOTLIGHT_MAX_ALPHA
      // Fully faded out: nothing to draw, but keep the loop alive so the
      // overlay can come back if the visitor scrolls up again
      if (alpha < 0.005) {
        if (drewLast) ctx.clearRect(0, 0, canvas.width, canvas.height)
        drewLast = false
        animationFrame.current = requestAnimationFrame(render)
        return
      }
      drewLast = true
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      // 1 at full dark → 0 at no overlay
      const lit = alpha / SPOTLIGHT_MAX_ALPHA

      // Create dark overlay
      ctx.fillStyle = `rgba(0, 0, 0, ${alpha})`
      ctx.fillRect(0, 0, canvas.width, canvas.height)

      // Calculate pulse effect. As the overlay fades, the hole also widens
      // (up to 2.5x), so the room reads as lights coming up rather than the
      // spotlight simply going dim.
      const pulseScale = 1 + 0.1 * Math.sin((Date.now() / pulseSpeed) * Math.PI * 2)
      const currentSpotlightSize = spotlightSize * pulseScale * (1 + (1 - lit) * 1.5)

      // Create spotlight gradient
      const gradient = ctx.createRadialGradient(
        spotlightPos.current.x,
        spotlightPos.current.y,
        0,
        spotlightPos.current.x,
        spotlightPos.current.y,
        currentSpotlightSize
      )

      // Four stops rather than two: the extra pair holds the core near full
      // strength out to ~a third of the radius (so a poster under the cursor is
      // fully lit, not just its centre pixel) and then eases the tail out. A
      // straight 1 → 0 ramp over this bigger radius reads as a hard-edged disc.
      gradient.addColorStop(0, `rgba(${glowColor}, ${spotlightIntensity})`)
      gradient.addColorStop(0.35, `rgba(${glowColor}, ${spotlightIntensity * 0.92})`)
      gradient.addColorStop(0.65, `rgba(${glowColor}, ${spotlightIntensity * 0.55})`)
      gradient.addColorStop(0.85, `rgba(${glowColor}, ${spotlightIntensity * 0.22})`)
      gradient.addColorStop(1, 'rgba(0, 0, 0, 0)')

      // Apply spotlight effect
      ctx.globalCompositeOperation = 'destination-out'
      ctx.fillStyle = gradient
      ctx.beginPath()
      ctx.arc(spotlightPos.current.x, spotlightPos.current.y, currentSpotlightSize, 0, Math.PI * 2)
      ctx.fill()

      // Add glow effect
      ctx.globalCompositeOperation = 'source-over'
      const glowGradient = ctx.createRadialGradient(
        spotlightPos.current.x,
        spotlightPos.current.y,
        0,
        spotlightPos.current.x,
        spotlightPos.current.y,
        currentSpotlightSize * 1.35
      )
      glowGradient.addColorStop(0, `rgba(${glowColor}, ${glowIntensity * lit})`)
      glowGradient.addColorStop(0.45, `rgba(${glowColor}, ${glowIntensity * lit * 0.55})`)
      glowGradient.addColorStop(1, 'rgba(0, 0, 0, 0)')
      ctx.fillStyle = glowGradient
      ctx.beginPath()
      ctx.arc(spotlightPos.current.x, spotlightPos.current.y, currentSpotlightSize * 1.35, 0, Math.PI * 2)
      ctx.fill()

      animationFrame.current = requestAnimationFrame(render)
    }

    resizeCanvas()
    window.addEventListener('resize', resizeCanvas)
    if (IS_TOUCH) {
      document.addEventListener('touchstart', handleTouch, { passive: true })
      document.addEventListener('touchmove', handleTouch, { passive: true })
      document.addEventListener('touchend', handleTouchEnd, { passive: true })
      document.addEventListener('touchcancel', handleTouchEnd, { passive: true })
      // start where the drift starts rather than easing in from the corner
      spotlightPos.current = { x: canvas.width / 2, y: canvas.height / 2 }
    } else {
      document.addEventListener('mousemove', handleMouseMove, { passive: true })
    }
    render()

    return () => {
      window.removeEventListener('resize', resizeCanvas)
      document.removeEventListener('mousemove', handleMouseMove)
      document.removeEventListener('touchstart', handleTouch)
      document.removeEventListener('touchmove', handleTouch)
      document.removeEventListener('touchend', handleTouchEnd)
      document.removeEventListener('touchcancel', handleTouchEnd)
      if (animationFrame.current !== null) {
        cancelAnimationFrame(animationFrame.current)
      }
    }
  }, [alphaRef, spotlightSize, spotlightIntensity, glowIntensity, fadeSpeed, glowColor, pulseSpeed])

  return canvasRef
}

export default useSpotlightEffect
