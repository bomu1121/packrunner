import type { ComponentChildren } from 'preact'

function Svg({ children, size = 16 }: { children: ComponentChildren; size?: number }) {
  return (
    <svg
      class="pr-icon"
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      stroke-width="1.45"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  )
}

export function IconBranch() {
  return (
    <Svg>
      <circle cx="4.5" cy="3.8" r="1.6" />
      <circle cx="11.5" cy="3.8" r="1.6" />
      <circle cx="4.5" cy="12.2" r="1.6" />
      <path d="M4.5 5.4v5.2M6.1 3.8h2.6a2.8 2.8 0 0 1 2.8 2.8v1.1M11.5 5.4c0 2.5-7 2.2-7 5.2" />
    </Svg>
  )
}

export function IconSliders() {
  return (
    <Svg>
      <path d="M2.5 4.5h3M8.5 4.5h5M2.5 8h6.5M12.5 8h1M2.5 11.5h2.5M8 11.5h5.5" />
      <circle cx="7" cy="4.5" r="1.5" />
      <circle cx="10.8" cy="8" r="1.4" />
      <circle cx="6.7" cy="11.5" r="1.4" />
    </Svg>
  )
}

export function IconPackage() {
  return (
    <Svg>
      <path d="M2.4 5 8 2.2 13.6 5v6L8 13.8 2.4 11z" />
      <path d="M2.4 5 8 7.8 13.6 5M8 7.8v6M5.2 3.6l5.6 2.8" />
    </Svg>
  )
}

export function IconShield() {
  return (
    <Svg>
      <path d="M8 2.1 13 4v3.8c0 2.8-1.8 4.8-5 6.1-3.2-1.3-5-3.3-5-6.1V4z" />
      <path d="m5.7 7.9 1.5 1.5 3-3.1" />
    </Svg>
  )
}

export function IconServer() {
  return (
    <Svg>
      <rect x="2.2" y="2.7" width="11.6" height="4.2" rx="1.2" />
      <rect x="2.2" y="9.1" width="11.6" height="4.2" rx="1.2" />
      <path d="M4.6 4.8h.1M4.6 11.2h.1M7 4.8h4.2M7 11.2h4.2" />
    </Svg>
  )
}

export function IconUpload() {
  return (
    <Svg>
      <path d="M8 10.6V2.8M5.2 5.5 8 2.7l2.8 2.8" />
      <path d="M2.8 10.8v1.5a1.4 1.4 0 0 0 1.4 1.4h7.6a1.4 1.4 0 0 0 1.4-1.4v-1.5" />
    </Svg>
  )
}

export function IconPlay() {
  return (
    <Svg>
      <path d="M5.3 3.4v9.2L12.4 8z" fill="currentColor" stroke="none" />
    </Svg>
  )
}

export function IconStop() {
  return (
    <Svg>
      <rect x="4.4" y="4.4" width="7.2" height="7.2" rx="1.2" fill="currentColor" stroke="none" />
    </Svg>
  )
}

export function IconRefresh() {
  return (
    <Svg>
      <path d="M13 5.6A5.4 5.4 0 1 0 13.2 10" />
      <path d="M13 2.6v3.2H9.8" />
    </Svg>
  )
}

export function IconHistory() {
  return (
    <Svg>
      <path d="M3.2 8a4.8 4.8 0 1 0 1.4-3.4L3 6.2" />
      <path d="M3 3.2v3h3M8 5.3V8l1.9 1.2" />
    </Svg>
  )
}

export function IconFlag() {
  return (
    <Svg>
      <path d="M4.2 14V2.6M4.2 3h7.4l-1.5 2.6 1.5 2.6H4.2" />
    </Svg>
  )
}

export function IconBlocks() {
  return (
    <Svg>
      <rect x="2.2" y="2.2" width="4.8" height="4.8" rx="1.1" />
      <rect x="9" y="2.2" width="4.8" height="4.8" rx="1.1" />
      <rect x="2.2" y="9" width="4.8" height="4.8" rx="1.1" />
      <path d="M11.4 9v4.8M9 11.4h4.8" />
    </Svg>
  )
}

export function IconCheck() {
  return (
    <Svg>
      <path d="m3.4 8.4 2.9 2.9 6.3-6.6" />
    </Svg>
  )
}

export function IconAlert() {
  return (
    <Svg>
      <path d="M8 2.4 14 13H2z" />
      <path d="M8 6.4v3.1M8 11.4v.1" />
    </Svg>
  )
}

export function IconCopy() {
  return (
    <Svg>
      <rect x="5.4" y="5.4" width="7.6" height="7.6" rx="1.4" />
      <path d="M3.2 10.6V4.4a1.4 1.4 0 0 1 1.4-1.4h6.2" />
    </Svg>
  )
}

export function IconFolder() {
  return (
    <Svg>
      <path d="M2 4.6A1.5 1.5 0 0 1 3.5 3.1h2.9L8 5.1h4.5A1.5 1.5 0 0 1 14 6.6v4.8A1.5 1.5 0 0 1 12.5 12.9h-9A1.5 1.5 0 0 1 2 11.4z" />
    </Svg>
  )
}

export function IconX() {
  return (
    <Svg>
      <path d="M4 4l8 8M12 4l-8 8" />
    </Svg>
  )
}

export function IconChevronDown() {
  return (
    <Svg>
      <path d="m4 6.2 4 4 4-4" />
    </Svg>
  )
}

export function IconChevronRight() {
  return (
    <Svg>
      <path d="m6.2 4 4 4-4 4" />
    </Svg>
  )
}

export function IconPlus() {
  return (
    <Svg>
      <path d="M8 3v10M3 8h10" />
    </Svg>
  )
}

export function IconMinus() {
  return (
    <Svg>
      <path d="M3 8h10" />
    </Svg>
  )
}

export function IconFit() {
  return (
    <Svg>
      <path d="M2.5 6V3.2A.7.7 0 0 1 3.2 2.5H6M10 2.5h2.8a.7.7 0 0 1 .7.7V6M13.5 10v2.8a.7.7 0 0 1-.7.7H10M6 13.5H3.2a.7.7 0 0 1-.7-.7V10" />
    </Svg>
  )
}

export function IconReset() {
  return (
    <Svg>
      <path d="M3 3.2v3.3h3.3" />
      <path d="M3.6 6.4A5.1 5.1 0 1 1 2.9 9" />
    </Svg>
  )
}

export function IconTerminal() {
  return (
    <Svg>
      <rect x="2" y="3" width="12" height="10" rx="1.7" />
      <path d="m4.7 6.3 1.9 1.7-1.9 1.7M8.2 9.7h3" />
    </Svg>
  )
}

export function IconEdit() {
  return (
    <Svg>
      <path d="m10.6 2.8 2.6 2.6-7.7 7.7-3.1.5.5-3.1z" />
      <path d="m9.3 4.2 2.5 2.5" />
    </Svg>
  )
}

export function IconClose() {
  return <IconX />
}

export function IconLock() {
  return (
    <Svg>
      <rect x="3.4" y="7" width="9.2" height="6.4" rx="1.5" />
      <path d="M5.5 7V5.3a2.5 2.5 0 0 1 5 0V7" />
      <path d="M8 9.6v1.3" />
    </Svg>
  )
}

export function IconUnlock() {
  return (
    <Svg>
      <rect x="3.4" y="7" width="9.2" height="6.4" rx="1.5" />
      <path d="M5.5 7V5.3a2.5 2.5 0 0 1 4.8-1" />
      <path d="M8 9.6v1.3" />
    </Svg>
  )
}

export function IconArrowRight() {
  return (
    <Svg>
      <path d="M2.6 8h10.2M9.6 4.8 12.8 8l-3.2 3.2" />
    </Svg>
  )
}
