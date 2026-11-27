import { useEffect, useId, useRef, useState } from 'react'
import type { ReactNode } from 'react'

export interface DropdownOption {
  value: string
  label: string
}

interface Props {
  options: DropdownOption[]
  value: string
  onChange: (value: string) => void
  ariaLabel: string
  // Optional glyph rendered before the label. Purely decorative — the trigger
  // is already named by ariaLabel — so callers pass an aria-hidden svg.
  icon?: ReactNode
}

// Custom replacement for native <select> — the OS renders native option lists
// (blue highlight, system styling) with no way to theme them. Focus stays on
// the trigger button the whole time (a "combobox-lite" pattern): the options
// are non-focusable divs, so all keyboard handling lives on the root and the
// menu can't steal focus.
export default function Dropdown({ options, value, onChange, ariaLabel, icon }: Props) {
  const [open, setOpen] = useState(false)
  const [highlighted, setHighlighted] = useState(0)
  const rootRef = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  // Stable ids so aria-activedescendant on the trigger can point at the
  // highlighted option — since focus never leaves the trigger, this is the
  // only way screen readers learn what arrowing through the list lands on.
  const listboxId = useId()
  const optionId = (i: number) => `${listboxId}-opt-${i}`

  const selected = options.find(o => o.value === value)

  useEffect(() => {
    if (!open) return
    function onPointerDown(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    return () => document.removeEventListener('mousedown', onPointerDown)
  }, [open])

  // Keep the highlighted option visible when arrowing through a long menu
  useEffect(() => {
    if (!open) return
    menuRef.current?.children[highlighted]?.scrollIntoView({ block: 'nearest' })
  }, [open, highlighted])

  function openMenu() {
    const idx = options.findIndex(o => o.value === value)
    setHighlighted(idx >= 0 ? idx : 0)
    setOpen(true)
  }

  function choose(next: string) {
    setOpen(false)
    if (next !== value) onChange(next)
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        openMenu()
      }
      return
    }
    if (e.key === 'Escape') {
      setOpen(false)
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      setHighlighted(h => Math.min(h + 1, options.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setHighlighted(h => Math.max(h - 1, 0))
    } else if (e.key === 'Home') {
      e.preventDefault()
      setHighlighted(0)
    } else if (e.key === 'End') {
      e.preventDefault()
      setHighlighted(options.length - 1)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      choose(options[highlighted].value)
    } else if (e.key === 'Tab') {
      setOpen(false)
    }
  }

  return (
    <div
      ref={rootRef}
      className="relative"
      onKeyDown={handleKeyDown}
      onBlur={e => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOpen(false)
      }}
    >
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        aria-controls={open ? listboxId : undefined}
        aria-activedescendant={open ? optionId(highlighted) : undefined}
        onClick={() => (open ? setOpen(false) : openMenu())}
        className={`dropdown-trigger text-xs cursor-pointer ${open ? 'is-open' : ''}`}
      >
        {icon}
        {selected?.label ?? value}
        <svg
          width="10"
          height="10"
          viewBox="0 0 10 10"
          fill="none"
          aria-hidden="true"
          className="dropdown-chevron flex-shrink-0"
          style={{ transform: open ? 'rotate(180deg)' : undefined }}
        >
          <path
            d="M2 3.5 L5 6.5 L8 3.5"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>

      {/* onMouseDown/preventDefault is load-bearing, not a nicety. The options
          are plain divs and nothing inside the menu is focusable, so a real
          mousedown on one runs its default action and moves focus off the
          trigger to <body>. That fires focusout with relatedTarget null, which
          the onBlur above reads as "focus left the dropdown" and closes the
          menu — during mousedown, before mouseup. The option is unmounted by
          then, so the browser never dispatches click to it and onChange never
          runs: the menu just blinks shut and nothing is selected. Suppressing
          the default action keeps focus on the trigger, which is the invariant
          this component is built around anyway (see the note at the top).
          It sits on the container rather than each option so it also covers
          mousedown on the menu's own padding and scrollbar; preventDefault on
          mousedown blocks focus and text selection, not the click event. */}
      {open && (
        <div
          ref={menuRef}
          id={listboxId}
          role="listbox"
          aria-label={ariaLabel}
          className="dropdown-menu absolute left-0 top-full mt-1.5 z-50"
          onMouseDown={e => e.preventDefault()}
        >
          {options.map((opt, i) => {
            const isSelected = opt.value === value
            return (
              <div
                key={opt.value || opt.label}
                id={optionId(i)}
                role="option"
                aria-selected={isSelected}
                className="dropdown-option cursor-pointer"
                style={{
                  background: isSelected
                    ? 'rgba(var(--edge-rgb), 0.1)'
                    : i === highlighted
                      ? 'rgba(var(--edge-rgb), 0.06)'
                      : 'transparent',
                }}
                onMouseEnter={() => setHighlighted(i)}
                onClick={() => choose(opt.value)}
              >
                <span className="truncate">{opt.label}</span>
                {isSelected && <span aria-hidden="true">✓</span>}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
