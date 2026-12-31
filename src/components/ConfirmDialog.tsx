import { useEffect, useRef } from 'preact/hooks'

export interface ConfirmRequest {
  title: string
  detail?: string
  confirmLabel?: string
  cancelLabel?: string
  tone?: 'default' | 'danger'
}

interface Props {
  request: ConfirmRequest | null
  busy?: boolean
  onCancel: () => void
  onConfirm: () => void
}

function focusables(root: HTMLElement): HTMLElement[] {
  return [
    ...root.querySelectorAll<HTMLElement>(
      'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
    ),
  ].filter((element) => element.getClientRects().length > 0)
}

export function ConfirmDialog({ request, busy, onCancel, onConfirm }: Props) {
  const dialogRef = useRef<HTMLDivElement | null>(null)
  const cancelRef = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    if (!request) return
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const timer = window.setTimeout(() => cancelRef.current?.focus(), 0)
    return () => {
      window.clearTimeout(timer)
      if (previous?.isConnected) previous.focus()
    }
  }, [request])

  if (!request) return null

  function onKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      if (busy) return
      event.preventDefault()
      event.stopPropagation()
      onCancel()
      return
    }
    if (event.key !== 'Tab' || !dialogRef.current) return
    const items = focusables(dialogRef.current)
    const first = items[0]
    const last = items[items.length - 1]
    if (!first || !last) return
    if (event.shiftKey && (document.activeElement === first || document.activeElement === dialogRef.current)) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && (document.activeElement === last || document.activeElement === dialogRef.current)) {
      event.preventDefault()
      first.focus()
    }
  }

  return (
    <div
      class="pr-confirm-layer"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onCancel()
      }}
    >
      <div
        ref={dialogRef}
        class="pr-confirm"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="pr-confirm-title"
        aria-describedby={request.detail ? 'pr-confirm-detail' : undefined}
        tabIndex={-1}
        onKeyDown={onKeyDown}
      >
        <span class={`pr-confirm-icon${request.tone === 'danger' ? ' is-danger' : ''}`} aria-hidden="true">
          <svg viewBox="0 0 20 20">
            <path d="M10 3.6 17.2 16H2.8z" />
            <path d="M10 8.2v3.9M10 14.6v.1" />
          </svg>
        </span>
        <h3 id="pr-confirm-title">{request.title}</h3>
        {request.detail && <p id="pr-confirm-detail">{request.detail}</p>}
        <footer>
          <button ref={cancelRef} type="button" class="wf-btn pr-btn" onClick={onCancel} disabled={busy}>
            {request.cancelLabel ?? '取消'}
          </button>
          <button
            type="button"
            class={`wf-btn pr-btn ${request.tone === 'danger' ? 'wf-btn-danger pr-btn-danger' : 'wf-btn-primary pr-btn-primary'}`}
            onClick={onConfirm}
            disabled={busy}
          >
            {request.confirmLabel ?? '确认'}
          </button>
        </footer>
      </div>
    </div>
  )
}
