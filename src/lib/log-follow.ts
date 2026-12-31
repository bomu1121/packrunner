import { useEffect, useRef } from 'preact/hooks'

// A single log line at 11px / 1.65 is about 18px tall. Keep the pin threshold
// smaller than one line so scrolling up by one line always stops auto-follow.
const PIN_THRESHOLD = 8

export function useLogFollow(viewKey: string, revisions: readonly unknown[]) {
  const ref = useRef<HTMLDivElement | null>(null)
  const stickRef = useRef(true)
  const lastTopRef = useRef(0)
  const lastHeightRef = useRef(0)
  const viewKeyRef = useRef('')

  function reset(): void {
    stickRef.current = true
  }

  useEffect(() => {
    const element = ref.current
    if (!element) return
    if (viewKeyRef.current !== viewKey) {
      viewKeyRef.current = viewKey
      stickRef.current = true
    }
    if (stickRef.current) element.scrollTop = element.scrollHeight
    lastTopRef.current = element.scrollTop
    lastHeightRef.current = element.scrollHeight
  }, [viewKey, ...revisions])

  function onScroll(event: Event): void {
    const element = event.currentTarget as HTMLDivElement
    const height = element.scrollHeight
    const top = element.scrollTop
    const heightShrank = height < lastHeightRef.current - 0.5
    const movedUp = top < lastTopRef.current - 0.5
    lastTopRef.current = top
    lastHeightRef.current = height
    // Clearing logs or shrinking the viewport also lowers scrollTop; that is
    // not the user scrolling up, so fall back to the distance check.
    if (movedUp && !heightShrank) {
      stickRef.current = false
      return
    }
    stickRef.current = height - top - element.clientHeight <= PIN_THRESHOLD
  }

  return { ref, onScroll, reset }
}
