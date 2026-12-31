import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import type { JSX } from 'preact'
import {
  fitCanvasView,
  normalizeWheelDelta,
  panCanvasByWheel,
  panCanvasTo,
  zoomCanvasAt,
  zoomCanvasByCenter,
  zoomFactorForWheel,
  type CanvasView,
} from '../lib/canvas-view'
import { PRODUCTION_STAGES, type ProductionStageId } from '../lib/production'
import {
  IconCheck,
  IconFit,
  IconLock,
  IconMinus,
  IconPackage,
  IconPlay,
  IconPlus,
  IconReset,
  IconServer,
  IconStop,
  IconUnlock,
  IconUpload,
} from './icons'

const NODE_W = 162
const NODE_H = 236
const GAP = 16
const PAD = 16

export type CanvasTone = 'muted' | 'ok' | 'active' | 'warn' | 'danger'

export interface ProductionCanvasCheck {
  label: string
  value: string
  ok: boolean
}

export interface ProductionCanvasStage {
  tone: CanvasTone
  statusLabel: string
  primary: string
  note: string
  checks?: ProductionCanvasCheck[]
  progress?: { percent: number; tone?: 'ok' | 'warn' }
  edgeActive?: boolean
  action?: 'run' | 'stop' | 'build-stop' | 'confirm' | null
  actionDisabled?: boolean
  actionTitle?: string
}

const NODE_TITLES: Record<ProductionStageId, string> = {
  gate: '门禁信息',
  build: '正式打包',
  artifact: '产物校验',
  target: '部署目标',
  release: '串行发布',
  confirm: '解除门禁',
}

const NODE_ICONS: Record<ProductionStageId, () => JSX.Element> = {
  gate: IconLock,
  build: IconPackage,
  artifact: IconCheck,
  target: IconServer,
  release: IconUpload,
  confirm: IconUnlock,
}

interface Props {
  selected: ProductionStageId | null
  onSelect: (id: ProductionStageId) => void
  stages: Record<ProductionStageId, ProductionCanvasStage>
  flowing: boolean
  onRun: () => void
  onStop: () => void
  onBuildStop: () => void
  onConfirm: () => void
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function clampPercent(value: number): number {
  return clamp(Number.isFinite(value) ? value : 0, 0, 100)
}

export function ProductionFlowCanvas({
  selected,
  onSelect,
  stages,
  flowing,
  onRun,
  onStop,
  onBuildStop,
  onConfirm,
}: Props) {
  const viewportRef = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [view, setView] = useState<CanvasView>({ zoom: 1, x: 0, y: 0, auto: true })
  const [offsets, setOffsets] = useState<Record<string, { x: number; y: number }>>({})
  const [dragging, setDragging] = useState<ProductionStageId | null>(null)
  const panRef = useRef<{ pointerId: number; sx: number; sy: number; vx: number; vy: number } | null>(null)
  const dragRef = useRef<{ id: ProductionStageId; pointerId: number; sx: number; sy: number; ox: number; oy: number } | null>(null)

  const worldW = PAD * 2 + PRODUCTION_STAGES.length * NODE_W + Math.max(0, PRODUCTION_STAGES.length - 1) * GAP
  const worldH = PAD * 2 + NODE_H

  const baseX = useMemo(() => {
    const map: Record<string, number> = {}
    PRODUCTION_STAGES.forEach((id, index) => {
      map[id] = PAD + index * (NODE_W + GAP)
    })
    return map
  }, [])

  const nodes = PRODUCTION_STAGES.map((id) => {
    const offset = offsets[id] || { x: 0, y: 0 }
    return {
      id,
      x: Math.round((baseX[id] ?? PAD) + offset.x),
      y: Math.round(PAD + offset.y),
    }
  })

  useLayoutEffect(() => {
    const element = viewportRef.current
    if (!element) return
    function measure(): void {
      const rect = element!.getBoundingClientRect()
      setSize({ w: rect.width, h: rect.height })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (!size.w || !size.h) return
    setView((current) => (current.auto ? fitCanvasView(size, worldW, worldH, PAD) : current))
  }, [size.w, size.h, worldW, worldH, view.auto])

  useEffect(() => {
    const element = viewportRef.current
    if (!element) return
    function onWheel(event: WheelEvent): void {
      event.preventDefault()
      const deltaX = normalizeWheelDelta(event.deltaX, event.deltaMode, element!.clientWidth)
      const deltaY = normalizeWheelDelta(event.deltaY, event.deltaMode, element!.clientHeight)
      if (!deltaX && !deltaY) return
      if (event.ctrlKey || event.metaKey) {
        const factor = zoomFactorForWheel(deltaY)
        if (factor === 1) return
        const rect = element!.getBoundingClientRect()
        const cx = event.clientX - rect.left
        const cy = event.clientY - rect.top
        setView((current) => zoomCanvasAt(current, factor, cx, cy, size, worldW, worldH))
        return
      }
      const horizontal = event.shiftKey && !deltaX
      const panX = horizontal ? deltaY : deltaX
      const panY = horizontal ? 0 : deltaY
      setView((current) => panCanvasByWheel(current, panX, panY, size, worldW, worldH, PAD))
    }
    element.addEventListener('wheel', onWheel, { passive: false })
    return () => element.removeEventListener('wheel', onWheel)
  }, [size.w, size.h, worldW, worldH])

  function fitView(): void {
    setOffsets({})
    if (size.w && size.h) setView(fitCanvasView(size, worldW, worldH, PAD))
    else setView((current) => ({ ...current, auto: true }))
  }

  function adjustZoom(factor: number): void {
    setView((current) => zoomCanvasByCenter(current, factor, size, worldW, worldH))
  }

  function onViewportPointerDown(event: PointerEvent): void {
    if (event.button !== 0) return
    const targetElement = event.target as HTMLElement
    if (targetElement.closest('.pr-node, .pr-canvas-controls, button, input, a')) return
    panRef.current = {
      pointerId: event.pointerId,
      sx: event.clientX,
      sy: event.clientY,
      vx: view.x,
      vy: view.y,
    }
    ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
  }

  function onViewportPointerMove(event: PointerEvent): void {
    const pan = panRef.current
    if (!pan || pan.pointerId !== event.pointerId) return
    setView((current) => panCanvasTo(
      current,
      pan.vx + (event.clientX - pan.sx),
      pan.vy + (event.clientY - pan.sy),
      size,
      worldW,
      worldH,
    ))
  }

  function onViewportPointerUp(event: PointerEvent): void {
    const pan = panRef.current
    if (!pan || pan.pointerId !== event.pointerId) return
    panRef.current = null
    try {
      ;(event.currentTarget as HTMLElement).releasePointerCapture(event.pointerId)
    } catch {
      // Capture may already be released when the pointer leaves the window.
    }
  }

  function onNodePointerDown(id: ProductionStageId, event: PointerEvent): void {
    if (event.button !== 0) return
    const targetElement = event.target as HTMLElement
    if (targetElement.closest('button, input, a, select')) return
    event.stopPropagation()
    const current = offsets[id] || { x: 0, y: 0 }
    dragRef.current = {
      id,
      pointerId: event.pointerId,
      sx: event.clientX,
      sy: event.clientY,
      ox: current.x,
      oy: current.y,
    }
    setDragging(id)
    ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
  }

  function onNodePointerMove(event: PointerEvent): void {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    const dx = (event.clientX - drag.sx) / view.zoom
    const dy = (event.clientY - drag.sy) / view.zoom
    setOffsets((current) => ({
      ...current,
      [drag.id]: { x: drag.ox + dx, y: drag.oy + dy },
    }))
  }

  function onNodePointerUp(event: PointerEvent): void {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    dragRef.current = null
    setDragging(null)
    try {
      ;(event.currentTarget as HTMLElement).releasePointerCapture(event.pointerId)
    } catch {
      // Ignore release failures outside the window.
    }
  }

  const edges = nodes.slice(0, -1).map((node, index) => {
    const next = nodes[index + 1]
    const x1 = node.x + NODE_W
    const y1 = node.y + NODE_H / 2
    const x2 = next.x
    const y2 = next.y + NODE_H / 2
    const bend = Math.max(18, (x2 - x1) * 0.55)
    return {
      key: `${node.id}-${next.id}`,
      d: `M ${x1} ${y1} C ${x1 + bend} ${y1}, ${x2 - bend} ${y2}, ${x2} ${y2}`,
      active: Boolean(stages[node.id].edgeActive),
      flowing,
    }
  })
  const offsetX = Math.round(view.x)
  const offsetY = Math.round(view.y)
  const isActualSize = Math.abs(view.zoom - 1) < 0.001

  function renderAction(id: ProductionStageId): JSX.Element | null {
    const stage = stages[id]
    if (!stage.action) return null
    if (stage.action === 'stop' || stage.action === 'build-stop') {
      const handler = stage.action === 'stop' ? onStop : onBuildStop
      return (
        <button
          type="button"
          class="pr-node-action is-stop"
          aria-label={stage.actionTitle || '停止'}
          title={stage.actionTitle || '停止'}
          onClick={(event) => {
            event.stopPropagation()
            handler()
          }}
          onPointerDown={(event) => event.stopPropagation()}
        >
          <IconStop />
        </button>
      )
    }
    const handler = stage.action === 'confirm' ? onConfirm : onRun
    return (
      <button
        type="button"
        class="pr-node-action"
        aria-label={stage.actionTitle || (stage.action === 'confirm' ? '确认解除门禁' : '开始正式发布')}
        title={stage.actionTitle || (stage.action === 'confirm' ? '确认解除门禁' : '开始正式发布')}
        disabled={Boolean(stage.actionDisabled)}
        onClick={(event) => {
          event.stopPropagation()
          handler()
        }}
        onPointerDown={(event) => event.stopPropagation()}
      >
        {stage.action === 'confirm' ? <IconCheck /> : <IconPlay />}
      </button>
    )
  }

  return (
    <div
      ref={viewportRef}
      class={`pr-canvas${panRef.current ? ' is-panning' : ''}${dragging ? ' is-dragging' : ''}`}
      aria-label="正式发布画布工作流"
      onPointerDown={onViewportPointerDown}
      onPointerMove={onViewportPointerMove}
      onPointerUp={onViewportPointerUp}
      onPointerCancel={onViewportPointerUp}
    >
      <div
        class="pr-canvas-world"
        style={{
          left: isActualSize ? `${offsetX}px` : '0px',
          top: isActualSize ? `${offsetY}px` : '0px',
          width: `${worldW}px`,
          height: `${worldH}px`,
          transform: isActualSize ? 'none' : `translate(${offsetX}px, ${offsetY}px) scale(${view.zoom})`,
          visibility: size.w ? 'visible' : 'hidden',
        }}
      >
        <svg class="pr-edges" width={worldW} height={worldH} viewBox={`0 0 ${worldW} ${worldH}`} aria-hidden="true">
          {edges.map((edge) => (
            <g key={edge.key}>
              <path class={`pr-edge${edge.active ? ' is-active' : ''}`} d={edge.d} />
              {edge.flowing && <path class="pr-edge is-flowing" d={edge.d} />}
            </g>
          ))}
        </svg>

        {nodes.map((node) => {
          const id = node.id
          const stage = stages[id]
          const Icon = NODE_ICONS[id]
          const isSelected = selected === id
          const className = [
            'pr-node',
            `is-${stage.tone}`,
            isSelected ? 'is-selected' : '',
            dragging === id ? 'is-dragging' : '',
          ].filter(Boolean).join(' ')
          return (
            <article
              key={id}
              class={className}
              style={`left:${node.x}px;top:${node.y}px;width:${NODE_W}px;height:${NODE_H}px`}
              data-node={id}
              tabIndex={0}
              role="button"
              aria-pressed={isSelected}
              aria-label={`${NODE_TITLES[id]}：${stage.statusLabel}`}
              onClick={() => onSelect(id)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  onSelect(id)
                }
              }}
              onPointerDown={(event) => onNodePointerDown(id, event)}
              onPointerMove={onNodePointerMove}
              onPointerUp={onNodePointerUp}
              onPointerCancel={onNodePointerUp}
            >
              <span class="pr-port is-in" aria-hidden="true" />
              <span class="pr-port is-out" aria-hidden="true" />
              <header class="pr-node-head">
                <span class="pr-node-icon"><Icon /></span>
                <b>{NODE_TITLES[id]}</b>
              </header>
              <div class="pr-node-body">
                {stage.primary && <div class="pr-node-primary">{stage.primary}</div>}
                {stage.progress && (
                  <div class="pr-progress" aria-hidden="true">
                    <span
                      style={`width:${clampPercent(stage.progress.percent)}%`}
                      data-tone={stage.progress.tone}
                    />
                  </div>
                )}
                {stage.checks && stage.checks.length > 0 && (
                  <div class="pr-node-checks">
                    {stage.checks.map((check) => (
                      <div class={`pr-node-check${check.ok ? ' is-ok' : ' is-warn'}`} key={check.label}>
                        <span class="pr-node-check-mark">{check.ok ? <IconCheck /> : '!'}</span>
                        <span>{check.label}</span>
                        <b>{check.value}</b>
                      </div>
                    ))}
                  </div>
                )}
                {stage.note && <div class="pr-node-note">{stage.note}</div>}
              </div>
              <footer class="pr-node-foot">
                <span class={`pr-node-status is-${stage.tone}`}>
                  <i aria-hidden="true" />
                  {stage.statusLabel}
                </span>
                {renderAction(id) || <span class="pr-node-open" aria-hidden="true">›</span>}
              </footer>
            </article>
          )
        })}
      </div>

      <div class="pr-canvas-controls" role="group" aria-label="画布缩放">
        <button type="button" aria-label="缩小画布" title="缩小" onClick={() => adjustZoom(0.9)}>
          <IconMinus />
        </button>
        <span class="pr-zoom-value">{Math.round(view.zoom * 100)}%</span>
        <button type="button" aria-label="放大画布" title="放大" onClick={() => adjustZoom(1.1)}>
          <IconPlus />
        </button>
        <span class="pr-control-sep" aria-hidden="true" />
        <button
          type="button"
          class={view.auto ? 'is-on' : ''}
          aria-label="适应画布"
          title="适应画布"
          onClick={() => fitView()}
        >
          <IconFit />
        </button>
        <button type="button" aria-label="整理布局" title="整理布局" onClick={() => fitView()}>
          <IconReset />
        </button>
      </div>
    </div>
  )
}
