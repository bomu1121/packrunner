import type { ComponentChildren } from 'preact'
import { useEffect, useId, useRef, useState } from 'preact/hooks'

export interface SelectOption {
  value: string
  label: string
}

interface SelectMenuProps {
  value: string
  options: SelectOption[]
  onChange: (value: string) => void
  placeholder?: string
  disabled?: boolean
  ariaLabel?: string
  className?: string
  leading?: ComponentChildren
}

interface MenuPosition {
  left: number
  width: number
  top: number | null
  bottom: number | null
  maxHeight: number
}

const MENU_GAP = 6
const VIEWPORT_MARGIN = 8
const MENU_MAX_HEIGHT = 280
const MENU_MIN_SPACE = 128

function measureMenu(trigger: HTMLElement): MenuPosition {
  const rect = trigger.getBoundingClientRect()
  const viewportWidth = window.innerWidth
  const viewportHeight = window.innerHeight
  const width = Math.min(rect.width, viewportWidth - VIEWPORT_MARGIN * 2)
  const left = Math.max(
    VIEWPORT_MARGIN,
    Math.min(rect.left, viewportWidth - VIEWPORT_MARGIN - width),
  )
  const spaceBelow = viewportHeight - rect.bottom - MENU_GAP - VIEWPORT_MARGIN
  const spaceAbove = rect.top - MENU_GAP - VIEWPORT_MARGIN
  const openUp = spaceBelow < MENU_MIN_SPACE && spaceAbove > spaceBelow
  const maxHeight = Math.max(64, Math.min(MENU_MAX_HEIGHT, openUp ? spaceAbove : spaceBelow))
  return {
    left,
    width,
    top: openUp ? null : rect.bottom + MENU_GAP,
    bottom: openUp ? viewportHeight - rect.top + MENU_GAP : null,
    maxHeight,
  }
}

function CaretIcon() {
  return (
    <svg class="pr-select-caret" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M4 6.2 8 10.2l4-4" />
    </svg>
  )
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d="m3.5 8.4 2.9 2.9 6.1-6.4" />
    </svg>
  )
}

export function SelectMenu({
  value,
  options,
  onChange,
  placeholder = '请选择',
  disabled = false,
  ariaLabel,
  className = '',
  leading,
}: SelectMenuProps) {
  const menuId = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)
  const [position, setPosition] = useState<MenuPosition | null>(null)

  const selectedIndex = options.findIndex((option) => option.value === value)
  const selected = selectedIndex >= 0 ? options[selectedIndex] : undefined
  const interactive = !disabled && options.length > 0

  function openMenu(): void {
    const trigger = triggerRef.current
    if (!trigger || !interactive) return
    setActiveIndex(selectedIndex >= 0 ? selectedIndex : 0)
    setPosition(measureMenu(trigger))
    setOpen(true)
  }

  function closeMenu(restoreFocus = false): void {
    setOpen(false)
    if (restoreFocus) triggerRef.current?.focus({ preventScroll: true })
  }

  function choose(index: number): void {
    const option = options[index]
    if (!option) return
    if (option.value !== value) onChange(option.value)
    closeMenu(true)
  }

  function handleKeyDown(event: KeyboardEvent): void {
    if (disabled) return
    if (!open) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Enter' || event.key === ' ') {
        if (!interactive) return
        event.preventDefault()
        openMenu()
      }
      return
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      if (options.length === 0) return
      const step = event.key === 'ArrowDown' ? 1 : -1
      setActiveIndex((current) => {
        if (current < 0) return selectedIndex >= 0 ? selectedIndex : 0
        return (current + step + options.length) % options.length
      })
      return
    }
    if (event.key === 'Home') {
      event.preventDefault()
      setActiveIndex(0)
      return
    }
    if (event.key === 'End') {
      event.preventDefault()
      setActiveIndex(options.length - 1)
      return
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      choose(activeIndex)
      return
    }
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      closeMenu(true)
      return
    }
    if (event.key === 'Tab') closeMenu(false)
  }

  useEffect(() => {
    if (!open) return
    function onPointerDown(event: PointerEvent): void {
      if (!rootRef.current?.contains(event.target as Node)) closeMenu(false)
    }
    function onFocusIn(event: FocusEvent): void {
      if (!rootRef.current?.contains(event.target as Node)) closeMenu(false)
    }
    function onWindowBlur(): void {
      closeMenu(false)
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('focusin', onFocusIn)
    window.addEventListener('blur', onWindowBlur)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('focusin', onFocusIn)
      window.removeEventListener('blur', onWindowBlur)
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    function reposition(): void {
      const trigger = triggerRef.current
      if (trigger) setPosition(measureMenu(trigger))
    }
    window.addEventListener('resize', reposition)
    window.addEventListener('scroll', reposition, true)
    return () => {
      window.removeEventListener('resize', reposition)
      window.removeEventListener('scroll', reposition, true)
    }
  }, [open])

  useEffect(() => {
    if (open && !interactive) closeMenu(false)
  }, [open, interactive])

  useEffect(() => {
    if (!open || activeIndex < 0) return
    const option = menuRef.current?.querySelector<HTMLElement>(`[data-index="${activeIndex}"]`)
    option?.scrollIntoView({ block: 'nearest' })
  }, [open, activeIndex])

  return (
    <div ref={rootRef} class={`pr-select ${open ? 'is-open' : ''} ${className}`.trim()} onKeyDown={handleKeyDown}>
      <button
        ref={triggerRef}
        type="button"
        class="wf-select pr-select-trigger"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-activedescendant={open && activeIndex >= 0 ? `${menuId}-option-${activeIndex}` : undefined}
        aria-label={ariaLabel}
        title={selected?.label || placeholder}
        onClick={() => {
          if (open) closeMenu(false)
          else openMenu()
        }}
      >
        {leading}
        <span class="pr-select-value">{selected?.label || placeholder}</span>
        <CaretIcon />
      </button>
      {open && position && (
        <div
          ref={menuRef}
          id={menuId}
          class="wf-menu pr-select-menu"
          role="listbox"
          aria-label={ariaLabel}
          style={{
            left: `${position.left}px`,
            width: `${position.width}px`,
            top: position.top == null ? undefined : `${position.top}px`,
            bottom: position.bottom == null ? undefined : `${position.bottom}px`,
            maxHeight: `${position.maxHeight}px`,
          }}
        >
          {options.map((option, index) => {
            const isSelected = option.value === value
            return (
              <button
                key={option.value || `empty-${index}`}
                id={`${menuId}-option-${index}`}
                type="button"
                role="option"
                aria-selected={isSelected}
                tabIndex={-1}
                data-index={index}
                class={`pr-select-option ${isSelected ? 'is-selected' : ''} ${index === activeIndex ? 'is-active' : ''}`}
                onMouseEnter={() => setActiveIndex(index)}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(index)}
              >
                <span class="pr-select-option-label">{option.label}</span>
                {isSelected && <CheckIcon />}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
