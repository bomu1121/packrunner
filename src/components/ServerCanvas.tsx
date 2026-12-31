import { useEffect, useMemo, useState } from 'preact/hooks'
import type { BreakpointId, DeployHistory, PackPreset, PackProject } from '../types'
import type { ServerGroup, ServerRow } from '../lib/servers'
import { formatBytes, formatClock, statusLabel } from './deploy-format'
import {
  IconCheck,
  IconEdit,
  IconPackage,
  IconPlay,
  IconStop,
  IconUpload,
  IconX,
} from './icons'

export type BuildableServerRow = ServerRow & { project: PackProject; preset: PackPreset }
export type DeployableServerRow = ServerRow & { project: PackProject }

export interface OperationBatchView {
  total: number
  index: number
  currentKey: string
  currentLabel: string
  completedKeys: string[]
  failedKey?: string
}

interface Props {
  server: ServerGroup
  history: DeployHistory[]
  activeProjectId?: string
  activeTargetId?: string
  buildRunning: boolean
  deployRunning: boolean
  locked: boolean
  buildBatch: OperationBatchView | null
  deployBatch: OperationBatchView | null
  chainRunning: boolean
  pausedAt: BreakpointId | null
  onSelectRow: (row: ServerRow) => void
  onBuildRow: (row: BuildableServerRow) => void
  onDeployRow: (row: DeployableServerRow) => void
  onEditTarget: (row: ServerRow) => void
  onBatchBuild: (rows: BuildableServerRow[]) => void
  onBatchDeploy: (rows: DeployableServerRow[]) => void
  onCancelBuild: () => void
  onCancelDeploy: () => void
  onRunFlow: () => void
  onStopFlow: () => void
  onResume: () => void
  onStopPaused: () => void
}

type RowTone = 'idle' | 'running' | 'done' | 'failed' | 'warn'

function isBuildable(row: ServerRow): row is BuildableServerRow {
  return Boolean(row.project && row.preset)
}

function isDeployable(row: ServerRow): row is DeployableServerRow {
  return Boolean(row.project && row.compatible)
}

function projectTone(project: PackProject): RowTone {
  if (!project.exists) return 'failed'
  if (project.dirty) return 'warn'
  return 'done'
}

function sdkTone(project: PackProject): RowTone {
  if (!project.sdkRequired) return 'idle'
  if (project.sdkState === 'ready') return 'done'
  if (project.sdkState === 'none' || project.sdkState === 'missing' || project.sdkState === 'stale') return 'warn'
  return 'idle'
}

function sdkLabel(project: PackProject): string {
  if (!project.sdkRequired) return 'SDK 无需'
  if (project.sdkState === 'ready') return 'SDK 就绪'
  if (project.sdkState === 'stale') return 'SDK 过期'
  if (project.sdkState === 'missing') return 'SDK 目录缺失'
  if (project.sdkState === 'none') return 'SDK 未生成'
  return 'SDK 未知'
}

export function ServerCanvas({
  server,
  history,
  activeProjectId,
  activeTargetId,
  buildRunning,
  deployRunning,
  locked,
  buildBatch,
  deployBatch,
  chainRunning,
  pausedAt,
  onSelectRow,
  onBuildRow,
  onDeployRow,
  onEditTarget,
  onBatchBuild,
  onBatchDeploy,
  onCancelBuild,
  onCancelDeploy,
  onRunFlow,
  onStopFlow,
  onResume,
  onStopPaused,
}: Props) {
  const selectableIds = useMemo(
    () => server.rows.filter(isDeployable).map((row) => row.target.id),
    [server.rows],
  )
  const selectableIdsKey = selectableIds.join('|')
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set(selectableIds))

  useEffect(() => {
    setSelectedIds(new Set(selectableIds))
  }, [server.id, selectableIdsKey])

  const buildableRows = useMemo(
    () => server.rows.filter(isBuildable).filter((row) => selectedIds.has(row.target.id)),
    [selectedIds, server.rows],
  )
  const deployableRows = useMemo(
    () => server.rows.filter(isDeployable).filter((row) => selectedIds.has(row.target.id)),
    [selectedIds, server.rows],
  )
  const selectedCount = selectableIds.filter((id) => selectedIds.has(id)).length
  const allSelected = selectableIds.length > 0 && selectedCount === selectableIds.length
  const partiallySelected = selectedCount > 0 && !allSelected
  const activeRow = server.rows.find((row) => row.target.id === activeTargetId)
    || server.rows.find((row) => row.project?.id === activeProjectId)
  const activeRunnable = activeRow ? isBuildable(activeRow) && isDeployable(activeRow) : false
  const activeBuild = buildBatch ? null : buildRunning ? 'running' : null
  const activeDeploy = deployBatch ? null : deployRunning ? 'running' : null

  function toggleRow(id: string): void {
    if (locked) return
    setSelectedIds((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function toggleAll(): void {
    if (locked) return
    setSelectedIds(allSelected ? new Set() : new Set(selectableIds))
  }

  function rowBuildState(row: ServerRow): RowTone | null {
    if (!row.project) return null
    if (buildBatch) {
      if (buildBatch.failedKey === row.project.id) return 'failed'
      if (buildBatch.completedKeys.includes(row.project.id)) return 'done'
      if (buildBatch.currentKey === row.project.id) return 'running'
      return null
    }
    if (activeBuild && activeProjectId === row.project.id) return 'running'
    return null
  }

  function rowDeployState(row: ServerRow): RowTone | null {
    if (deployBatch) {
      if (deployBatch.failedKey === row.target.id) return 'failed'
      if (deployBatch.completedKeys.includes(row.target.id)) return 'done'
      if (deployBatch.currentKey === row.target.id) return 'running'
      return null
    }
    if (activeDeploy && activeTargetId === row.target.id) return 'running'
    return null
  }

  const batchRunningLabel = buildBatch
    ? `正在串行打包 ${buildBatch.index}/${buildBatch.total} · ${buildBatch.currentLabel}`
    : deployBatch
      ? `正在串行发布 ${deployBatch.index}/${deployBatch.total} · ${deployBatch.currentLabel}`
      : buildRunning
        ? '正在打包当前项目'
        : deployRunning
          ? '正在发布当前项目'
          : ''

  return (
    <div class="pr-server-board">
      <div class="pr-server-toolbar">
        <div class="pr-server-identity">
          <b>{server.name || server.address}</b>
          <code title={server.address}>{server.address}</code>
        </div>
        <div class="pr-server-tools">
          <label class="pr-server-check-all">
            <input
              type="checkbox"
              checked={allSelected}
              ref={(element) => {
                if (element) element.indeterminate = partiallySelected
              }}
              disabled={locked || selectableIds.length === 0}
              onChange={toggleAll}
            />
            <span>全选 {selectedCount}/{selectableIds.length}</span>
          </label>
          {buildRunning || deployRunning ? (
            <button
              class="wf-btn wf-btn-danger pr-btn pr-btn-danger pr-server-cancel"
              type="button"
              onClick={buildRunning ? onCancelBuild : onCancelDeploy}
            >
              <IconStop />
              <span>取消{buildRunning ? '打包' : '发布'}</span>
            </button>
          ) : chainRunning ? (
            <button class="wf-btn wf-btn-danger pr-btn pr-btn-danger" type="button" onClick={onStopFlow}>
              <IconStop />
              <span>停止流程</span>
            </button>
          ) : (
            <>
              <button
                class="wf-btn wf-btn-ghost pr-btn pr-btn-ghost"
                type="button"
                title="按当前选中的行执行打包并发布流程"
                disabled={!activeRunnable || locked}
                onClick={onRunFlow}
              >
                <IconPlay />
                <span>当前流程</span>
              </button>
              <button
                class="wf-btn pr-btn"
                type="button"
                title="按列表顺序逐项串行打包；同一项目只打包一次"
                disabled={locked || buildableRows.length === 0}
                onClick={() => onBatchBuild(buildableRows)}
              >
                <IconPackage />
                <span>批量打包</span>
              </button>
              <button
                class="wf-btn wf-btn-primary pr-btn pr-btn-primary"
                type="button"
                title="按列表顺序逐项串行发布；任一项失败后立即停止"
                disabled={locked || deployableRows.length === 0}
                onClick={() => onBatchDeploy(deployableRows)}
              >
                <IconUpload />
                <span>批量发布 {deployableRows.length || ''}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {batchRunningLabel && (
        <div class="pr-server-batch" role="status">
          <span class="pr-server-spinner" aria-hidden="true" />
          <span>{batchRunningLabel}</span>
        </div>
      )}
      {pausedAt && (
        <div class="pr-server-paused" role="status">
          <span>
            <b>{pausedAt === 'beforeBuild' ? '流程停在打包前' : '流程停在发布前'}</b>
            <small>检查当前行后继续，或停止整条流程。</small>
          </span>
          <div>
            <button class="wf-btn pr-btn" type="button" onClick={onResume}>继续</button>
            <button class="wf-btn wf-btn-danger pr-btn pr-btn-danger" type="button" onClick={onStopPaused}>停止</button>
          </div>
        </div>
      )}

      <div class="pr-server-scroll">
        {server.rows.length === 0 ? (
          <div class="pr-server-empty">
            <IconX />
            <b>这台服务器还没有支持发布的项目目标</b>
            <span>可在检查器中新增或编辑部署目标，不会修改服务器配置。</span>
          </div>
        ) : (
          <div class="pr-server-rows">
            {server.rows.map((row) => {
              const { target, project, preset } = row
              const buildable = isBuildable(row)
              const deployable = isDeployable(row)
              const active = target.id === activeTargetId
                || (!activeTargetId && Boolean(project && project.id === activeProjectId))
              const checked = selectedIds.has(target.id)
              const buildState = rowBuildState(row)
              const deployState = rowDeployState(row)
              const latest = project
                ? history.find((item) => item.targetId === target.id && item.projectId === project.id)
                : undefined
              const zipPrefix = project?.id === 'computing' || project?.id === 'portal'
                ? '自动识别'
                : target.zipPrefix || '自动识别'
              return (
                <article
                  key={target.id}
                  class={`pr-server-row${active ? ' is-active' : ''}${buildState === 'running' || deployState === 'running' ? ' is-running' : ''}${buildState === 'failed' || deployState === 'failed' ? ' is-failed' : ''}`}
                  tabIndex={0}
                  onClick={() => {
                    if (!locked) onSelectRow(row)
                  }}
                  onKeyDown={(event) => {
                    if (event.target !== event.currentTarget) return
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault()
                      if (!locked) onSelectRow(row)
                    }
                  }}
                >
                  <label class="pr-server-row-check" onClick={(event) => event.stopPropagation()}>
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={locked || !deployable}
                      aria-label={`选择 ${project?.name || target.name}`}
                      onChange={() => toggleRow(target.id)}
                    />
                  </label>

                  <div class="pr-server-project">
                    <div class="pr-server-project-head">
                      <span class={`pr-srv-dot is-${project ? projectTone(project) : 'failed'}`} aria-hidden="true" />
                      <b>{project?.name || '未绑定项目'}</b>
                      {project && (
                        <span class={`pr-srv-badge is-${projectTone(project)}`}>
                          {!project.exists ? '目录缺失' : project.dirty ? `${project.dirtyFiles || 1} 个改动` : '干净'}
                        </span>
                      )}
                    </div>
                    <small title={project?.subtitle}>{project?.subtitle || '目标未匹配到固定项目'}</small>
                    {project && (
                      <div class="pr-server-tags">
                        <code title={project.commit}>{project.branch || '无分支'} · {project.commit || '无提交'}</code>
                      </div>
                    )}
                  </div>

                  <div class="pr-server-artifact">
                    <span class="pr-srv-label">产物</span>
                    <div class="pr-server-value-row">
                      <b>{project?.zip ? formatBytes(project.zip.bytes) : '未打包'}</b>
                      {project?.zip && <small>{formatClock(project.zip.modifiedMs)}</small>}
                    </div>
                    {project && (
                      <div class="pr-server-tags">
                        <span class={`pr-srv-badge is-${sdkTone(project)}`}>{sdkLabel(project)}</span>
                        {latest && (
                          <span class={`pr-status is-${latest.status}`}>{statusLabel(latest.status)}</span>
                        )}
                      </div>
                    )}
                  </div>

                  <div class="pr-server-target">
                    <span class="pr-srv-label">发布目标</span>
                    <b title={target.name}>{target.name}</b>
                    <code title={target.remoteRoot}>{target.remoteRoot}</code>
                    <small>ZIP 内目录：{zipPrefix}</small>
                  </div>

                  <div class="pr-server-preset">
                    <span class="pr-srv-label">本次预设</span>
                    <b title={preset?.label}>{preset?.label || '未配置可用预设'}</b>
                    <code title={preset?.note}>{preset ? `npm run ${preset.script}` : '—'}</code>
                    {(buildState || deployState) && (
                      <span class={`pr-srv-operation is-${deployState || buildState}`}>
                        {deployState === 'running' || buildState === 'running'
                          ? '串行执行中'
                          : deployState === 'done' || buildState === 'done'
                            ? '已完成'
                            : '执行失败'}
                      </span>
                    )}
                  </div>

                  <div class="pr-server-actions" onClick={(event) => event.stopPropagation()}>
                    <button
                      class="wf-icon-btn pr-icon-btn"
                      type="button"
                      aria-label="编辑发布目标"
                      title="编辑发布目标"
                      disabled={locked}
                      onClick={() => onEditTarget(row)}
                    >
                      <IconEdit />
                    </button>
                    <button
                      class="wf-btn pr-btn pr-btn-sm pr-server-action"
                      type="button"
                      disabled={locked || !buildable || !project?.exists}
                      title={buildable && project?.exists ? `打包 ${project.name} · ${preset?.label}` : '当前行不能打包'}
                      onClick={() => {
                        if (buildable) onBuildRow(row)
                      }}
                    >
                      <IconPackage />
                      <span>打包</span>
                    </button>
                    <button
                      class="wf-btn wf-btn-primary pr-btn pr-btn-primary pr-btn-sm pr-server-action"
                      type="button"
                      disabled={locked || !deployable}
                      title={deployable ? `发布 ${project?.name} → ${target.name}` : '当前行不能发布'}
                      onClick={() => {
                        if (deployable) onDeployRow(row)
                      }}
                    >
                      <IconUpload />
                      <span>发布</span>
                    </button>
                  </div>

                  {(buildState === 'done' || deployState === 'done') && (
                    <span class="pr-server-row-mark" aria-hidden="true"><IconCheck /></span>
                  )}
                </article>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
