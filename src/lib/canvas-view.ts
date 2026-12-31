export const MIN_CANVAS_ZOOM = 0.42
export const MAX_CANVAS_ZOOM = 1.6

export interface CanvasSize {
  w: number
  h: number
}

export interface CanvasView {
  zoom: number
  x: number
  y: number
  auto: boolean
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

export function normalizeWheelDelta(delta: number, deltaMode: number, pageSize: number): number {
  if (!Number.isFinite(delta)) return 0
  const unit = deltaMode === 1 ? 16 : deltaMode === 2 ? Math.max(pageSize, 1) : 1
  return delta * unit
}

// One mouse notch (deltaY ~= 100) zooms about 10%; trackpad pinch sends many
// small deltas and now scales smoothly instead of stepping 1.1 / 0.9 each time.
export function zoomFactorForWheel(deltaY: number): number {
  if (!Number.isFinite(deltaY) || deltaY === 0) return 1
  return Math.exp(-clamp(deltaY, -240, 240) * 0.001)
}

export function fitCanvasView(
  size: CanvasSize,
  worldW: number,
  worldH: number,
  contentInset = 0,
): CanvasView {
  // The world includes padding for ports and shadows. Fit the real content
  // bounds so a viewport that only clips that outer padding stays at 100% and
  // keeps text on the native pixel grid.
  const contentW = Math.max(1, worldW - contentInset * 2)
  const contentH = Math.max(1, worldH - contentInset * 2)
  const zoom = clamp(
    Math.min(1, (size.w - 16) / contentW, (size.h - 16) / contentH),
    MIN_CANVAS_ZOOM,
    MAX_CANVAS_ZOOM,
  )
  return {
    zoom,
    x: (size.w - worldW * zoom) / 2,
    y: (size.h - worldH * zoom) / 2,
    auto: true,
  }
}

// Keep a slice of the diagram inside the viewport so a pan cannot lose it.
export function clampCanvasView(
  view: CanvasView,
  size: CanvasSize,
  worldW: number,
  worldH: number,
): CanvasView {
  if (!size.w || !size.h) return view
  const contentW = worldW * view.zoom
  const contentH = worldH * view.zoom
  const keepX = Math.min(96, contentW, size.w)
  const keepY = Math.min(96, contentH, size.h)
  const minX = keepX - contentW
  const maxX = size.w - keepX
  const minY = keepY - contentH
  const maxY = size.h - keepY
  return {
    ...view,
    x: minX <= maxX ? clamp(view.x, minX, maxX) : (size.w - contentW) / 2,
    y: minY <= maxY ? clamp(view.y, minY, maxY) : (size.h - contentH) / 2,
  }
}

export function zoomCanvasAt(
  view: CanvasView,
  factor: number,
  cx: number,
  cy: number,
  size: CanvasSize,
  worldW: number,
  worldH: number,
): CanvasView {
  const zoom = clamp(view.zoom * factor, MIN_CANVAS_ZOOM, MAX_CANVAS_ZOOM)
  if (Math.abs(zoom - view.zoom) < 1e-4) return view
  const ratio = zoom / view.zoom
  return clampCanvasView(
    {
      zoom,
      x: cx - (cx - view.x) * ratio,
      y: cy - (cy - view.y) * ratio,
      auto: false,
    },
    size,
    worldW,
    worldH,
  )
}

export function zoomCanvasByCenter(
  view: CanvasView,
  factor: number,
  size: CanvasSize,
  worldW: number,
  worldH: number,
): CanvasView {
  return zoomCanvasAt(view, factor, size.w / 2, size.h / 2, size, worldW, worldH)
}

export function panCanvasTo(
  view: CanvasView,
  x: number,
  y: number,
  size: CanvasSize,
  worldW: number,
  worldH: number,
): CanvasView {
  return clampCanvasView({ ...view, x, y, auto: false }, size, worldW, worldH)
}

export function panCanvasByWheel(
  view: CanvasView,
  dx: number,
  dy: number,
  size: CanvasSize,
  worldW: number,
  worldH: number,
  contentInset = 0,
): CanvasView {
  if ((!dx && !dy) || !size.w || !size.h) return view
  // Auto-fit already frames the whole diagram; ignore incidental wheel motion
  // there so a stray scroll does not break the fitted view.
  const contentW = Math.max(1, worldW - contentInset * 2)
  const contentH = Math.max(1, worldH - contentInset * 2)
  const fits = contentW * view.zoom <= size.w + 0.5 && contentH * view.zoom <= size.h + 0.5
  if (view.auto && fits) return view
  return clampCanvasView(
    { ...view, x: view.x - dx, y: view.y - dy, auto: false },
    size,
    worldW,
    worldH,
  )
}
