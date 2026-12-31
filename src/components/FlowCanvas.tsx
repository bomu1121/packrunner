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
import type {
  BreakpointId,
  BuildResult,
  DeployHistory,
  DeployTarget,
  FlowPrefs,
  ModuleId,
  PackPreset,
  PackProject,
} from '../types'
import { formatBytes, formatClock, formatDuration } from './deploy-format'
import {
  IconBlocks,
  IconBranch,
  IconCheck,
  IconFit,
  IconMinus,
  IconPackage,
  IconPlay,
  IconPlus,
  IconReset,
  IconServer,
  IconShield,
  IconSliders,
  IconStop,
  IconUpload,
} from './icons'

const NODE_W = 176
const NODE_H = 236
const GAP = 26
const PAD = 20

type Tone = 'muted' | 'ok' | 'active' | 'warn' | 'danger' | 'paused'

const NODE_TITLES: Record<ModuleId, string> = {
  workspace: '工作区',
  config: '构建配置',
  build: '打包执行',
  artifact: '产物校验',
  target: '发布目标',
  release: '发布执行',
}

const NODE_ICONS: Record<ModuleId, () => JSX.Element> = {
  workspace: IconBranch,
  config: IconSliders,
  build: IconPackage,
  artifact: IconShield,
  target: IconServer,
  release: IconUpload,
}

export interface CanvasBranch {
  current: string
  commit: string
  dirtyCount: number
  loading: boolean
}

export interface CanvasBuild {
  running: boolean
  result: BuildResult | null
  percent: number
  stageText: string
  message: string
}

export interface CanvasArtifact {
  mainOk: boolean
  mainLabel: string
  sdkRequired: boolean
  sdkOk: boolean
  sdkLabel: string
  warning: string | null
}

export interface CanvasDeploy {
  running: boolean
  percent: number
  stageText: string
  message: string
  latest?: DeployHistory
}

interface Props {
  project?: PackProject
  preset?: PackPreset
  modules: ModuleId[]
  prefs: FlowPrefs
  selected: ModuleId | null
  onSelect: (id: ModuleId) => void
  onToggleBreakpoint: (id: BreakpointId) => void
  branch: CanvasBranch
  command: string
  optionTags: string[]
  build: CanvasBuild
  artifact: CanvasArtifact
  target?: DeployTarget
  targetCompatible: boolean
  deploy: CanvasDeploy
  pausedAt: BreakpointId | null
  chainRunning: boolean
  canBuild: boolean
  canDeploy: boolean
  onStartBuild: () => void
  onCancelBuild: () => void
  onDeploy: () => void
  onCancelDeploy: () => void
  onResume: () => void
  onStopPaused: () => void
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function clampPercent(value: number): number {
  return clamp(Number.isFinite(value) ? value : 0, 0, 100)
}

export function FlowCanvas({
  project,
  preset,
  modules,
  prefs,
  selected,
  onSelect,
  onToggleBreakpoint,
  branch,
  command,
  optionTags,
  build,
  artifact,
  target,
  targetCompatible,
  deploy,
  pausedAt,
  chainRunning,
  canBuild,
  canDeploy,
  onStartBuild,
  onCancelBuild,
  onDeploy,
  onCancelDeploy,
  onResume,
  onStopPaused,
}: Props) {
  const moduleKey = modules.join(',')
  const viewportRef = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [view, setView] = useState<CanvasView>({ zoom: 1, x: 0, y: 0, auto: true })
  const [offsets, setOffsets] = useState<Record<string, { x: number; y: number }>>({})
  const [dragging, setDragging] = useState<ModuleId | null>(null)
  const panRef = useRef<{ pointerId: number; sx: number; sy: number; vx: number; vy: number } | null>(null)
  const dragRef = useRef<{ id: ModuleId; pointerId: number; sx: number; sy: number; ox: number; oy: number } | null>(null)

  const worldW = PAD * 2 + modules.length * NODE_W + Math.max(0, modules.length - 1) * GAP
  const worldH = PAD * 2 + NODE_H

  const baseX = useMemo(() => {
    const map: Record<string, number> = {}
    modules.forEach((id, index) => {
      map[id] = PAD + index * (NODE_W + GAP)
    })
    return map
  }, [moduleKey])

  const nodes = modules.map((id) => {
    const offset = offsets[id] || { x: 0, y: 0 }
    return {
      id,
      x: (baseX[id] ?? PAD) + offset.x,
      y: PAD + offset.y,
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
    if (targetElement.closest('.pr-node, .pr-canvas-controls, .pr-paused-bar, button, input, a')) return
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

  function onNodePointerDown(id: ModuleId, event: PointerEvent): void {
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

  function statusOf(id: ModuleId): { tone: Tone; label: string } {
    if (pausedAt === 'beforeBuild' && id === 'build') return { tone: 'paused', label: '断点暂停' }
    if (pausedAt === 'beforeDeploy' && id === 'release') return { tone: 'paused', label: '断点暂停' }
    switch (id) {
      case 'workspace':
        return branch.dirtyCount > 0
          ? { tone: 'warn', label: `${branch.dirtyCount} 个改动` }
          : { tone: 'ok', label: branch.loading ? '读取中' : '工作区干净' }
      case 'config':
        return preset ? { tone: 'ok', label: '已配置' } : { tone: 'warn', label: '待配置' }
      case 'build':
        if (build.running) return { tone: 'active', label: '构建中' }
        if (build.result) return { tone: 'ok', label: '已完成' }
        return project?.zip ? { tone: 'ok', label: '已有产物' } : { tone: 'muted', label: '待开始' }
      case 'artifact':
        return artifact.mainOk && (!artifact.sdkRequired || artifact.sdkOk)
          ? { tone: 'ok', label: '可发布' }
          : { tone: 'warn', label: '需检查' }
      case 'target':
        if (!target) return { tone: 'warn', label: '未选择' }
        return targetCompatible ? { tone: 'ok', label: '目标匹配' } : { tone: 'danger', label: '项目不匹配' }
      case 'release':
        if (deploy.running) return { tone: 'active', label: '发布中' }
        if (deploy.latest?.status === 'success') return { tone: 'ok', label: '已发布' }
        if (deploy.latest?.status === 'failed') return { tone: 'danger', label: '上次失败' }
        return { tone: 'muted', label: '待发布' }
    }
  }

  const tones = new Map<ModuleId, Tone>()
  modules.forEach((id) => tones.set(id, statusOf(id).tone))

  const edges = nodes.slice(0, -1).map((node, index) => {
    const next = nodes[index + 1]
    const x1 = node.x + NODE_W
    const y1 = node.y + NODE_H / 2
    const x2 = next.x
    const y2 = next.y + NODE_H / 2
    const bend = Math.max(18, (x2 - x1) * 0.55)
    const active = tones.get(node.id) === 'ok'
    return {
      key: `${node.id}-${next.id}`,
      d: `M ${x1} ${y1} C ${x1 + bend} ${y1}, ${x2 - bend} ${y2}, ${x2} ${y2}`,
      active,
    }
  })

  function renderNodeBody(id: ModuleId): JSX.Element {
    switch (id) {
      case 'workspace':
        return (
          <>
            <div class="pr-node-primary" title={branch.current}>{branch.current || '—'}</div>
            <div class="pr-node-tags">
              <code>{branch.commit || '—'}</code>
              <span class={`pr-tag${branch.dirtyCount > 0 ? ' is-warn' : ''}`}>
                {branch.dirtyCount > 0 ? `${branch.dirtyCount} 个改动` : '干净'}
              </span>
            </div>
            <div class="pr-node-note">
              {branch.loading ? '读取本机分支…' : branch.dirtyCount > 0 ? '切分支已锁定' : '可切换本机分支'}
            </div>
          </>
        )
      case 'config':
        return (
          <>
            <div class="pr-node-primary" title={preset?.label}>{preset?.label || '未选择预设'}</div>
            <code class="pr-node-code" title={command}>{command}</code>
            <div class="pr-node-tags">
              {optionTags.slice(0, 3).map((tag) => (
                <span class="pr-tag" key={tag}>{tag}</span>
              ))}
            </div>
          </>
        )
      case 'build':
        return (
          <>
            <div class="pr-node-primary">{build.running ? build.stageText : build.result ? '已完成' : project?.zip ? '已有产物' : '待开始'}</div>
            <div class="pr-progress" aria-hidden="true">
              <span
                style={`width:${clampPercent(build.running ? build.percent : build.result ? 100 : 0)}%`}
                data-tone={build.result ? 'ok' : undefined}
              />
            </div>
            <div class="pr-node-note" title={build.running ? build.message : undefined}>
              {build.running
                ? build.message || '等待构建输出'
                : build.result
                  ? `${formatBytes(build.result.zipBytes)} · ${formatDuration(build.result.durationMs)}`
                  : project?.zip
                    ? `${formatBytes(project.zip.bytes)} · ${formatClock(project.zip.modifiedMs)}`
                    : '还没有 dist.zip'}
            </div>
          </>
        )
      case 'artifact':
        return (
          <>
            <div class="pr-node-checks">
              <div class={`pr-node-check${artifact.mainOk ? ' is-ok' : ' is-warn'}`}>
                <span class="pr-node-check-mark">{artifact.mainOk ? <IconCheck /> : '!'}</span>
                <span>dist.zip</span>
                <b>{artifact.mainLabel}</b>
              </div>
              <div class={`pr-node-check${!artifact.sdkRequired || artifact.sdkOk ? ' is-ok' : ' is-warn'}`}>
                <span class="pr-node-check-mark">{!artifact.sdkRequired || artifact.sdkOk ? <IconCheck /> : '!'}</span>
                <span>SDK 包</span>
                <b>{artifact.sdkLabel}</b>
              </div>
            </div>
            <div class="pr-node-note">{artifact.warning || '产物可供本次发布使用'}</div>
          </>
        )
      case 'target':
        return (
          <>
            <div class="pr-node-primary" title={target?.name}>{target?.name || '还没有目标'}</div>
            <div class="pr-node-note" title={target ? `${target.username}@${target.host}:${target.port}` : undefined}>
              {target ? `${target.username}@${target.host}` : '在检查器里选择 SSH 目标'}
            </div>
            <code class="pr-node-code" title={target?.remoteRoot}>{target?.remoteRoot || '—'}</code>
          </>
        )
      case 'release':
        return (
          <>
            <div class="pr-node-primary">
              {deploy.running ? deploy.stageText : deploy.latest?.status === 'success' ? '已发布' : '待发布'}
            </div>
            <div class="pr-progress" aria-hidden="true">
              <span
                style={`width:${clampPercent(deploy.running ? deploy.percent : deploy.latest?.status === 'success' ? 100 : 0)}%`}
                data-tone={deploy.latest?.status === 'success' ? 'ok' : undefined}
              />
            </div>
            <div class="pr-node-note" title={deploy.running ? deploy.message : target?.remoteRoot}>
              {deploy.running
                ? deploy.message || '等待发布输出'
                : target
                  ? `→ ${target.remoteRoot}`
                  : '需要先选择发布目标'}
            </div>
          </>
        )
    }
  }

  function renderBreakpoint(id: ModuleId): JSX.Element | null {
    if (id !== 'build' && id !== 'release') return null
    const bp: BreakpointId = id === 'build' ? 'beforeBuild' : 'beforeDeploy'
    const on = prefs[bp]
    const label = id === 'build' ? '打包前断点' : '发布前断点'
    return (
      <button
        type="button"
        class={`pr-breakpoint${on ? ' is-on' : ''}`}
        aria-pressed={on}
        aria-label={`${label}：${on ? '已开启' : '已关闭'}`}
        title={`${label} · ${on ? '已开启，运行到此暂停' : '已关闭，直接继续'}`}
        onClick={(event) => {
          event.stopPropagation()
          onToggleBreakpoint(bp)
        }}
        onPointerDown={(event) => event.stopPropagation()}
      >
        <span class="pr-breakpoint-dot" aria-hidden="true" />
      </button>
    )
  }

  function renderFooterAction(id: ModuleId): JSX.Element | null {
    if (id === 'build') {
      if (build.running) {
        return (
          <button
            type="button"
            class="pr-node-action is-stop"
            aria-label="取消打包"
            title="取消打包"
            onClick={(event) => {
              event.stopPropagation()
              onCancelBuild()
            }}
            onPointerDown={(event) => event.stopPropagation()}
          >
            <IconStop />
          </button>
        )
      }
      return (
        <button
          type="button"
          class="pr-node-action"
          aria-label="开始打包"
          title="开始打包"
          disabled={!canBuild}
          onClick={(event) => {
            event.stopPropagation()
            onStartBuild()
          }}
          onPointerDown={(event) => event.stopPropagation()}
        >
          <IconPlay />
        </button>
      )
    }
    if (id === 'release') {
      if (deploy.running) {
        return (
          <button
            type="button"
            class="pr-node-action is-stop"
            aria-label="取消部署"
            title="取消部署"
            onClick={(event) => {
              event.stopPropagation()
              onCancelDeploy()
            }}
            onPointerDown={(event) => event.stopPropagation()}
          >
            <IconStop />
          </button>
        )
      }
      return (
        <button
          type="button"
          class="pr-node-action"
          aria-label="部署当前包"
          title="部署当前包"
          disabled={!canDeploy}
          onClick={(event) => {
            event.stopPropagation()
            onDeploy()
          }}
          onPointerDown={(event) => event.stopPropagation()}
        >
          <IconPlay />
        </button>
      )
    }
    return null
  }

  const offsetX = Math.round(view.x)
  const offsetY = Math.round(view.y)
  const isActualSize = Math.abs(view.zoom - 1) < 0.001

  return (
    <div
      ref={viewportRef}
      class={`pr-canvas${panRef.current ? ' is-panning' : ''}${dragging ? ' is-dragging' : ''}`}
      aria-label="画布工作流"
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
              {chainRunning && !pausedAt && <path class="pr-edge is-flowing" d={edge.d} />}
            </g>
          ))}
        </svg>

        {nodes.map((node) => {
          const id = node.id
          const status = statusOf(id)
          const Icon = NODE_ICONS[id]
          const isSelected = selected === id
          const isPausedNode =
            (pausedAt === 'beforeBuild' && id === 'build') || (pausedAt === 'beforeDeploy' && id === 'release')
          const className = [
            'pr-node',
            `is-${status.tone}`,
            isSelected ? 'is-selected' : '',
            isPausedNode ? 'is-paused' : '',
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
              aria-label={`${NODE_TITLES[id]}：${status.label}`}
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
                {renderBreakpoint(id)}
              </header>
              <div class="pr-node-body">{renderNodeBody(id)}</div>
              <footer class="pr-node-foot">
                <span class={`pr-node-status is-${status.tone}`}>
                  <i aria-hidden="true" />
                  {status.label}
                </span>
                {renderFooterAction(id) || <span class="pr-node-open" aria-hidden="true">›</span>}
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

      {pausedAt && (
        <div class="pr-paused-bar" role="status">
          <span class="pr-breakpoint-dot is-on" aria-hidden="true" />
          <div class="pr-paused-copy">
            <b>断点暂停</b>
            <span>{pausedAt === 'beforeBuild' ? '打包执行前' : '发布执行前'}，确认后继续执行</span>
          </div>
          <button class="wf-btn wf-btn-primary wf-btn-sm pr-btn pr-btn-primary pr-btn-sm" type="button" onClick={onResume}>
            继续执行
          </button>
          <button class="wf-btn wf-btn-sm pr-btn pr-btn-sm" type="button" onClick={onStopPaused}>
            停止
          </button>
        </div>
      )}

      {!project?.exists && (
        <div class="pr-canvas-empty">
          <IconBlocks />
          <b>等待项目状态</b>
          <span>{project?.error || '宿主没有返回固定项目路径'}</span>
        </div>
      )}
    </div>
  )
}
