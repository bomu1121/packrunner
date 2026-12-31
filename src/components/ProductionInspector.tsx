import { useLayoutEffect, useRef } from 'preact/hooks'
import type { JSX } from 'preact'
import type {
  BuildProgress,
  DeployProgress,
  DeployTarget,
  PackProject,
  ProductionGateFields,
  ProductionProjectId,
  ProductionReleaseState,
} from '../types'
import { formatBytes, formatClock, formatDuration } from './deploy-format'
import { QuietLoad } from '../lib/quiet-load'
import {
  PRODUCTION_GATE_DIR,
  PRODUCTION_GATE_FIELD_DEFS,
  PRODUCTION_HOST,
  PRODUCTION_PORTS,
  PRODUCTION_PROJECTS,
  PRODUCTION_REMOTE_ROOTS,
  productionArtifactValidation,
  productionBuildValidation,
  productionPhaseLabel,
  productionProjectLabel,
  productionReadyToConfirm,
  productionStepFor,
  productionStepLabel,
  shortSha,
  type ProductionStageId,
  type ProductionTargetCheck,
} from '../lib/production'
import {
  IconAlert,
  IconBranch,
  IconCheck,
  IconClose,
  IconCopy,
  IconEdit,
  IconLock,
  IconPackage,
  IconPlay,
  IconPlus,
  IconServer,
  IconShield,
  IconStop,
  IconUnlock,
  IconUpload,
} from './icons'

const STAGE_TITLES: Record<ProductionStageId, string> = {
  gate: '门禁信息',
  build: '正式打包',
  artifact: '产物校验',
  target: '部署目标',
  release: '串行发布',
  confirm: '解除门禁',
}

const STAGE_ICONS: Record<ProductionStageId, () => JSX.Element> = {
  gate: IconLock,
  build: IconPackage,
  artifact: IconCheck,
  target: IconServer,
  release: IconUpload,
  confirm: IconUnlock,
}

interface Props {
  stage: ProductionStageId
  subtitle: string
  onClose: () => void
  release: ProductionReleaseState
  gateFields: ProductionGateFields
  gateDirty: boolean
  gateCount: number
  gateComplete: boolean
  gateEditable: boolean
  gateInputsLocked: boolean
  gateAction: string
  canPrepareGate: boolean
  canSaveGate: boolean
  canOpenGate: boolean
  canRestoreGate: boolean
  openGateIssueText: string
  onUpdateGateField: (field: keyof ProductionGateFields, value: string) => void
  onPrepareGate: () => void
  onSaveGate: () => void
  onOpenGate: () => void
  onRestoreGate: () => void
  onCopyText: (value: string, label: string) => void
  projects: PackProject[]
  selected: ProductionProjectId[]
  locked: boolean
  buildingId: ProductionProjectId | ''
  buildProgress: BuildProgress
  buildPercent: number
  onToggleProject: (projectId: ProductionProjectId) => void
  onBuildProject: (projectId: ProductionProjectId) => void
  onCancelBuild: () => void
  targets: DeployTarget[]
  targetsLoading: boolean
  targetChecks: ProductionTargetCheck[]
  onEditTarget: (projectId: ProductionProjectId, port: number) => void
  running: boolean
  cancelling: boolean
  runProgress: DeployProgress
  runPercent: number
  resendMode: boolean
  attemptedFailed: ProductionProjectId[]
  canRunProduction: boolean
  runIssueText: string
  stepPhaseNote: string
  onStartProduction: () => void
  onCancelProduction: () => void
  canFinalConfirm: boolean
  finalIssueText: string
  onAskFinalConfirm: () => void
}

function buildStageLabel(stage: string): string {
  switch (stage) {
    case 'prepare':
      return '准备打包'
    case 'clean':
      return '清理中'
    case 'build':
      return '构建中'
    case 'verify':
      return '检查产物'
    case 'finalize':
      return '整理 dist'
    case 'zip':
      return '生成 ZIP'
    case 'done':
      return '完成'
    case 'cancelled':
      return '已取消'
    default:
      return stage || '待开始'
  }
}

function shortTime(ms: number): string {
  if (!ms) return '—'
  const date = new Date(ms)
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function stepToneClass(status: string): string {
  switch (status) {
    case 'success':
      return ' is-success'
    case 'running':
      return ' is-running'
    case 'failed':
      return ' is-failed'
    case 'cancelled':
      return ' is-cancelled'
    default:
      return ''
  }
}

function statusPillClass(status: string): string {
  if (status === 'success') return ' is-success'
  if (status === 'failed') return ' is-failed'
  if (status === 'cancelled') return ' is-cancelled'
  return ''
}

function CheckRow({ ok, label, detail }: { ok: boolean; label: string; detail: string }) {
  return (
    <div class={`pr-check-row${ok ? ' is-ok' : ' is-warn'}`}>
      <span class="pr-check-mark" aria-hidden="true">{ok ? <IconCheck /> : <IconAlert />}</span>
      <div>
        <b>{label}</b>
        <small>{detail}</small>
      </div>
    </div>
  )
}

export function ProductionInspector({
  stage,
  subtitle,
  onClose,
  release,
  gateFields,
  gateDirty,
  gateCount,
  gateComplete,
  gateEditable,
  gateInputsLocked,
  gateAction,
  canPrepareGate,
  canSaveGate,
  canOpenGate,
  canRestoreGate,
  openGateIssueText,
  onUpdateGateField,
  onPrepareGate,
  onSaveGate,
  onOpenGate,
  onRestoreGate,
  onCopyText,
  projects,
  selected,
  locked,
  buildingId,
  buildProgress,
  buildPercent,
  onToggleProject,
  onBuildProject,
  onCancelBuild,
  targets,
  targetsLoading,
  targetChecks,
  onEditTarget,
  running,
  cancelling,
  runProgress,
  runPercent,
  resendMode,
  attemptedFailed,
  canRunProduction,
  runIssueText,
  stepPhaseNote,
  onStartProduction,
  onCancelProduction,
  canFinalConfirm,
  finalIssueText,
  onAskFinalConfirm,
}: Props) {
  const bodyRef = useRef<HTMLDivElement | null>(null)
  useLayoutEffect(() => {
    if (bodyRef.current) bodyRef.current.scrollTop = 0
  }, [stage])

  const Icon = STAGE_ICONS[stage]

  function targetFor(projectId: ProductionProjectId, port: number): DeployTarget | undefined {
    return targets.find(
      (item) => item.host === PRODUCTION_HOST && item.port === port && item.projectId === projectId,
    )
  }

  function gateHint(): string {
    if (!release.gatePrepared) return '请先准备门禁：宿主会读取两端门禁 JSON、保存备份并关闭门禁。'
    if (gateEditable && gateDirty) return '门禁信息有未保存修改，保存后才会重新校验并允许开启门禁。'
    if (gateEditable && !gateComplete) {
      return `还有 ${PRODUCTION_GATE_FIELD_DEFS.length - gateCount} 个必填字段未填写。`
    }
    if (gateEditable && release.gateSaved && release.gateValid) return '必填字段完整且已保存，可以开启门禁。'
    if (release.gateOpen) return '门禁已开启；完成本轮部署并最终确认后解除。'
    if (release.phase === 'completed') return '本轮已完成，两端门禁已解除。'
    if (release.phase === 'restored') return '已恢复为准备前的原始门禁备份。'
    return ''
  }

  function renderGate() {
    const hint = gateHint()
    return (
      <>
        <section class="pr-insp-section">
          <div class="pr-insp-action-row">
            <div>
              <h3>两端门禁</h3>
              <p class="pr-insp-note">准备前会先备份两端原始 JSON 与 enabled 状态，再关闭门禁。</p>
            </div>
          </div>
          <dl class="pr-kv">
            <div><dt>当前阶段</dt><dd>{productionPhaseLabel(release.phase)}</dd></div>
            <div><dt>本轮会话</dt><dd class="is-mono">{release.sessionId || '—'}</dd></div>
            <div><dt>门禁目录</dt><dd class="is-mono">{PRODUCTION_GATE_DIR}</dd></div>
            <div>
              <dt>备份目录</dt>
              <dd>
                <span class="pr-prod-inline-copy">
                  <code title={release.gateBackupDir}>{release.gateBackupDir || '—'}</code>
                  <button
                    class="wf-icon-btn pr-icon-btn"
                    type="button"
                    aria-label="复制门禁备份目录"
                    title="复制门禁备份目录"
                    disabled={!release.gateBackupDir}
                    onClick={() => onCopyText(release.gateBackupDir, '备份目录')}
                  >
                    <IconCopy />
                  </button>
                </span>
              </dd>
            </div>
          </dl>
          <div class="pr-insp-actions">
            <button
              class="wf-btn wf-btn-primary wf-btn-sm pr-btn pr-btn-primary pr-btn-sm"
              type="button"
              onClick={onPrepareGate}
              disabled={!canPrepareGate}
              title={canPrepareGate ? '备份并关闭两端门禁' : '当前阶段不能准备门禁'}
            >
              <IconShield />
              <span>{gateAction === 'prepare' ? '准备中…' : '准备并关闭门禁'}</span>
            </button>
            <button
              class="wf-btn wf-btn-danger wf-btn-sm pr-btn pr-btn-danger pr-btn-sm"
              type="button"
              onClick={onRestoreGate}
              disabled={!canRestoreGate}
              title={canRestoreGate ? '恢复两端原始门禁 JSON 与 enabled 状态' : '当前没有可恢复的门禁备份'}
            >
              <IconShield />
              <span>{gateAction === 'restore' ? '恢复中…' : '恢复原始门禁'}</span>
            </button>
          </div>
        </section>

        <section class="pr-insp-section">
          <h3>门禁信息 · {gateCount} / {PRODUCTION_GATE_FIELD_DEFS.length}</h3>
          <div class="pr-prod-gate-fields">
            {PRODUCTION_GATE_FIELD_DEFS.map((field) => {
              const value = gateFields[field.key]
              const filled = Boolean(value.trim())
              return (
                <label class={`wf-field pr-prod-gate-field${filled ? '' : ' is-empty'}`} key={field.key}>
                  <span class="pr-prod-gate-label">
                    <span>{field.label}<em class="pr-prod-req">必填</em></span>
                    <code>{field.code}</code>
                  </span>
                  {field.multiline ? (
                    <textarea
                      class="wf-textarea"
                      value={value}
                      rows={3}
                      disabled={gateInputsLocked}
                      placeholder={field.placeholder}
                      onInput={(event) => onUpdateGateField(field.key, (event.currentTarget as HTMLTextAreaElement).value)}
                    />
                  ) : (
                    <input
                      class="wf-input"
                      value={value}
                      disabled={gateInputsLocked}
                      placeholder={field.placeholder}
                      onInput={(event) => onUpdateGateField(field.key, (event.currentTarget as HTMLInputElement).value)}
                    />
                  )}
                </label>
              )
            })}
          </div>
          {hint && <p class="pr-insp-note">{hint}</p>}
          {!release.gateOpen && release.gatePrepared && openGateIssueText && (
            <p class="pr-insp-note is-warn">{openGateIssueText}</p>
          )}
          <div class="pr-insp-actions">
            <button
              class="wf-btn wf-btn-sm pr-btn pr-btn-sm"
              type="button"
              onClick={onSaveGate}
              disabled={!canSaveGate}
              title={canSaveGate ? '把 6 个字段保存到两端门禁 JSON' : '当前不能保存门禁信息'}
            >
              <span>{gateAction === 'save' ? '保存中…' : '保存门禁信息'}</span>
            </button>
            <button
              class="wf-btn wf-btn-primary wf-btn-sm pr-btn pr-btn-primary pr-btn-sm"
              type="button"
              onClick={onOpenGate}
              disabled={!canOpenGate}
              title={openGateIssueText || '在两端开启门禁'}
            >
              <IconPlay />
              <span>{gateAction === 'open' ? '开启中…' : '开启门禁'}</span>
            </button>
          </div>
        </section>
      </>
    )
  }

  function renderBuild() {
    return (
      <section class="pr-insp-section">
        <div class="pr-insp-action-row">
          <div>
            <h3>正式打包</h3>
            <p class="pr-insp-note">仅 develop 分支 · prod-193 预设，参数固定。</p>
          </div>
          <span class="pr-tag is-ok">已选 {selected.length} / {PRODUCTION_PROJECTS.length}</span>
        </div>
        <div class="pr-prod-projects">
          {PRODUCTION_PROJECTS.map((projectId) => {
            const project = projects.find((item) => item.id === projectId)
            const buildIssue = productionBuildValidation(project)
            const artifactIssue = productionArtifactValidation(project)
            const checked = selected.includes(projectId)
            const building = buildingId === projectId
            const branchOk = project?.branch === 'develop'
            const zipOk = Boolean(project?.zip)
            const sdkOk = !project?.sdkRequired || (project.sdkState === 'ready' && Boolean(project.sdkZip))
            return (
              <div
                class={`pr-prod-project-card${checked ? ' is-selected' : ''}${project ? '' : ' is-missing'}`}
                key={projectId}
              >
                <div class="pr-prod-project-top">
                  <label class="wf-check pr-prod-check" title={project?.path || '项目目录不存在'}>
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={locked}
                      onChange={() => onToggleProject(projectId)}
                    />
                    <span class="pr-prod-project-name">
                      <b>{productionProjectLabel(projectId)}</b>
                      <code>{projectId}</code>
                    </span>
                  </label>
                  {building ? (
                    <button class="wf-btn wf-btn-danger wf-btn-sm pr-btn pr-btn-danger pr-btn-sm" type="button" onClick={onCancelBuild}>
                      <IconStop />
                      <span>取消</span>
                    </button>
                  ) : (
                    <button
                      class="wf-btn wf-btn-sm pr-btn pr-btn-sm"
                      type="button"
                      onClick={() => onBuildProject(projectId)}
                      disabled={locked || Boolean(buildIssue) || !project}
                      title={buildIssue || '按 prod-193 预设执行正式打包'}
                    >
                      <IconPackage />
                      <span>正式打包</span>
                    </button>
                  )}
                </div>
                <div class="pr-prod-project-meta">
                  <span class={`pr-tag${branchOk ? '' : ' is-warn'}`}>
                    <IconBranch />
                    <code>{project?.branch || '—'}</code>
                  </span>
                  <span class="pr-tag"><code>{shortSha(project?.commit || '', 8) || '—'}</code></span>
                  {project?.dirty && (
                    <span class="pr-tag is-warn" title="工作区存在未提交改动，宿主不会因此阻止正式打包">
                      {project.dirtyFiles} 个改动
                    </span>
                  )}
                  <span class={`pr-tag${zipOk ? '' : ' is-warn'}`}>
                    ZIP {project?.zip ? formatBytes(project.zip.bytes) : '缺失'}
                  </span>
                  {project?.sdkRequired && (
                    <span class={`pr-tag${sdkOk ? '' : ' is-warn'}`}>
                      SDK {project.sdkZip && project.sdkState === 'ready' ? formatBytes(project.sdkZip.bytes) : (project.sdkState || '未就绪')}
                    </span>
                  )}
                </div>
                {building && (
                  <div class="pr-progress-block">
                    <div class="pr-progress" aria-hidden="true">
                      <span
                        style={`width:${Math.max(0, Math.min(100, buildPercent))}%`}
                        data-tone={buildProgress.stage === 'done' ? 'ok' : buildProgress.stage === 'cancelled' ? 'warn' : undefined}
                      />
                    </div>
                    <div class="pr-progress-meta">
                      <span>{buildStageLabel(buildProgress.stage)}{buildProgress.message ? ` · ${buildProgress.message}` : ''}</span>
                      <span>{Math.round(buildPercent)}%</span>
                    </div>
                  </div>
                )}
                {!building && buildIssue && (
                  <p class="pr-insp-note is-error">无法正式打包：{buildIssue}</p>
                )}
                {!building && !buildIssue && artifactIssue && (
                  <p class="pr-insp-note is-warn">产物未就绪：{artifactIssue}</p>
                )}
              </div>
            )
          })}
        </div>
        <p class="pr-insp-note">勾选的项目会按固定顺序参与本轮正式发布；未勾选的项目不会部署。</p>
      </section>
    )
  }

  function renderArtifact() {
    return (
      <section class="pr-insp-section">
        <div class="pr-insp-action-row">
          <div>
            <h3>产物检查</h3>
            <p class="pr-insp-note">只读取固定项目根目录的正式产物；宿主发布前会再次复核清单。</p>
          </div>
        </div>
        <div class="pr-check-list pr-prod-check-list">
          {PRODUCTION_PROJECTS.map((projectId) => {
            const project = projects.find((item) => item.id === projectId)
            const issue = productionArtifactValidation(project)
            const zip = project?.zip
            const sdkReady = Boolean(project?.sdkRequired && project.sdkZip && project.sdkState === 'ready')
            let detail = issue
            if (!issue) {
              const parts = [zip ? formatBytes(zip.bytes) : 'dist.zip']
              if (project?.sdkRequired) {
                parts.push(`SDK ${sdkReady && project.sdkZip ? formatBytes(project.sdkZip.bytes) : '未就绪'}`)
              }
              if (zip) parts.push(formatClock(zip.modifiedMs))
              detail = parts.join(' · ')
            }
            const selectedNow = selected.includes(projectId)
            return (
              <CheckRow
                key={projectId}
                ok={!issue}
                label={`${productionProjectLabel(projectId)} · ${selectedNow ? '本次发布' : '本次未选'}`}
                detail={detail}
              />
            )
          })}
        </div>
        <p class="pr-insp-note">
          需要 develop 分支上的 prod-193 产物；算力端必须同时具备同一次构建的主包与 SDK 包，管理端 ZIP 内目录为 dist/production。
        </p>
      </section>
    )
  }

  function renderTarget() {
    const passed = targetChecks.filter((item) => item.ok).length
    return (
      <section class="pr-insp-section">
        <div class="pr-insp-action-row">
          <div>
            <h3>部署目标</h3>
            <p class="pr-insp-note">固定发布到 {PRODUCTION_HOST} 的 20122 / 20222，每个项目两端各一个目标。</p>
          </div>
          <span class={`pr-tag${passed === targetChecks.length ? ' is-ok' : ' is-warn'}`}>
            通过 {passed} / {targetChecks.length}
          </span>
        </div>
        {targetsLoading ? (
          <QuietLoad label="读取部署目标…" compact />
        ) : (
          <div class="pr-prod-target-list">
            {targetChecks.map((check) => {
              const existing = targetFor(check.projectId, check.port)
              return (
                <div class={`pr-prod-target-card${check.ok ? '' : ' is-bad'}`} key={`${check.projectId}-${check.port}`}>
                  <div class="pr-prod-target-top">
                    <span class="pr-prod-target-name">
                      <b>{productionProjectLabel(check.projectId)}</b>
                      <code>{check.port}</code>
                    </span>
                    <button
                      class="wf-btn wf-btn-sm pr-btn pr-btn-sm"
                      type="button"
                      onClick={() => onEditTarget(check.projectId, check.port)}
                      disabled={locked}
                    >
                      {existing ? <IconEdit /> : <IconPlus />}
                      <span>{existing ? '编辑' : '新增'}</span>
                    </button>
                  </div>
                  <p class={`pr-prod-target-detail${check.ok ? ' is-ok' : ' is-bad'}`}>
                    {check.ok ? <IconCheck /> : <IconAlert />}
                    <span>{check.detail}</span>
                  </p>
                  <code class="pr-prod-target-root" title={PRODUCTION_REMOTE_ROOTS[check.projectId]}>
                    {PRODUCTION_REMOTE_ROOTS[check.projectId]}
                  </code>
                </div>
              )
            })}
          </div>
        )}
        <p class="pr-insp-note">
          SSH 密码只在“编辑目标”表单里录入并交给宿主用当前 Windows 用户的 DPAPI 加密保存；首次连接需先读取并核对主机指纹。
        </p>
      </section>
    )
  }

  function renderRelease() {
    return (
      <>
        <section class="pr-insp-section">
          <div class="pr-insp-action-row">
            <div>
              <h3>{resendMode ? '局部重发' : '串行发布'}</h3>
              <p class="pr-insp-note">{stepPhaseNote}</p>
            </div>
          </div>
          <div class="pr-insp-actions">
            {running ? (
              <button
                class="wf-btn wf-btn-danger wf-btn-sm pr-btn pr-btn-danger pr-btn-sm"
                type="button"
                onClick={onCancelProduction}
                disabled={cancelling}
              >
                <IconStop />
                <span>{cancelling ? '正在取消…' : '停止发布'}</span>
              </button>
            ) : (
              <button
                class="wf-btn wf-btn-primary wf-btn-sm pr-btn pr-btn-primary pr-btn-sm"
                type="button"
                onClick={onStartProduction}
                disabled={!canRunProduction}
                title={canRunProduction ? (resendMode ? '局部重发所选项目' : '开始正式发布') : runIssueText}
              >
                <IconPlay />
                <span>{resendMode ? '局部重发所选项目' : '开始正式发布'}</span>
              </button>
            )}
          </div>
          {(running || runProgress.stage) && (
            <div class="pr-progress-block">
              <div class="pr-progress" aria-hidden="true">
                <span
                  style={`width:${Math.max(0, Math.min(100, runPercent))}%`}
                  data-tone={runProgress.stage === 'done' ? 'ok' : undefined}
                />
              </div>
              <div class="pr-progress-meta">
                <span>{running ? (runProgress.message || '正式发布进行中…') : '发布已结束'}</span>
                <span>{Math.round(runPercent)}%</span>
              </div>
            </div>
          )}
          {attemptedFailed.length > 0 && (
            <p class="pr-insp-note is-warn">
              尚未全部成功：{attemptedFailed.map((item) => productionProjectLabel(item)).join('、')}。
              保持门禁开启，勾选失败项目后局部重发。
            </p>
          )}
        </section>

        <section class="pr-insp-section">
          <h3>发布顺序</h3>
          <p class="pr-insp-note">管理端 → 算力端 → 门户端；同项目先 20122 后 20222。</p>
          <div class="pr-prod-step-groups">
            {PRODUCTION_PROJECTS.map((projectId) => {
              const attempted = release.attemptedProjects.includes(projectId)
              const isSelectedNow = selected.includes(projectId)
              return (
                <div
                  class={`pr-prod-step-group${attempted ? ' is-attempted' : ''}${isSelectedNow ? ' is-picked' : ''}`}
                  key={projectId}
                >
                  <div class="pr-prod-step-group-head">
                    <b>{productionProjectLabel(projectId)}</b>
                    <span>
                      {attempted ? '本轮已尝试' : '本轮未尝试'}
                      {isSelectedNow ? ' · 本次已选' : ''}
                    </span>
                  </div>
                  <div class="pr-prod-step-cards">
                    {PRODUCTION_PORTS.map((port) => {
                      const step = productionStepFor(release, projectId, port)
                      const status = step?.status || 'pending'
                      const statusText = status === 'pending'
                        ? (attempted ? '待执行' : '未尝试')
                        : productionStepLabel(status)
                      const duration = step?.startedMs && step.finishedMs
                        ? formatDuration(Math.max(0, step.finishedMs - step.startedMs))
                        : ''
                      const timeTitle = step?.startedMs
                        ? `${formatClock(step.startedMs)}${step.finishedMs ? ` → ${formatClock(step.finishedMs)}` : ''}`
                        : ''
                      return (
                        <div
                          class={`pr-prod-step-card${stepToneClass(status)}`}
                          key={port}
                          title={timeTitle || undefined}
                        >
                          <div class="pr-prod-step-top">
                            <code class="pr-prod-step-port">{port}</code>
                            <span class={`pr-status${statusPillClass(status)}`}>{statusText}</span>
                          </div>
                          <code class="pr-prod-step-sha" title={step?.sha256 || ''}>
                            {step?.sha256 ? shortSha(step.sha256, 16) : '—'}
                          </code>
                          {projectId === 'computing' && (
                            <div class="pr-prod-step-sdk">
                              <span>SDK</span>
                              <code title={step?.sdkSha256 || ''}>
                                {step?.sdkSha256 ? shortSha(step.sdkSha256, 14) : '—'}
                              </code>
                            </div>
                          )}
                          {step?.error && <p class="pr-prod-step-error">{step.error}</p>}
                          <div class="pr-prod-step-times">
                            <span>{step?.startedMs ? shortTime(step.startedMs) : '—'}</span>
                            <span>{duration || (step?.finishedMs ? shortTime(step.finishedMs) : '')}</span>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )
            })}
          </div>
        </section>
      </>
    )
  }

  function renderConfirm() {
    const attempted = release.attemptedProjects
    const attemptedSuccess = productionReadyToConfirm(release)
    const completed = release.phase === 'completed'
    return (
      <>
        <section class="pr-insp-section">
          <div class="pr-insp-action-row">
            <div>
              <h3>最终确认</h3>
              <p class="pr-insp-note">
                {completed
                  ? '本轮正式环境部署已结束，两端门禁已关闭。'
                  : canFinalConfirm
                    ? '已尝试项目全部成功。确认后将关闭两端门禁并结束本轮。'
                    : '已尝试项目全部成功后，才能解除门禁结束本轮。'}
              </p>
            </div>
          </div>
          <dl class="pr-kv">
            <div><dt>当前阶段</dt><dd>{productionPhaseLabel(release.phase)}</dd></div>
            <div>
              <dt>已尝试项目</dt>
              <dd>{attempted.length ? attempted.map((item) => productionProjectLabel(item)).join('、') : '无'}</dd>
            </div>
            <div>
              <dt>本次已选</dt>
              <dd>{selected.length ? selected.map((item) => productionProjectLabel(item)).join('、') : '未选择'}</dd>
            </div>
            {release.completedAtMs && (
              <div><dt>完成时间</dt><dd>{formatClock(release.completedAtMs)}</dd></div>
            )}
          </dl>
          {!completed && (
            <div class="pr-insp-actions">
              <button
                class="wf-btn wf-btn-primary wf-btn-sm pr-btn pr-btn-primary pr-btn-sm"
                type="button"
                onClick={onAskFinalConfirm}
                disabled={!canFinalConfirm}
                title={canFinalConfirm ? '确认解除门禁并结束本轮正式部署' : finalIssueText}
              >
                <IconUnlock />
                <span>确认解除门禁</span>
              </button>
            </div>
          )}
          {!canFinalConfirm && !completed && <p class="pr-insp-note is-warn">{finalIssueText}</p>}
        </section>

        <section class="pr-insp-section">
          <h3>解除条件</h3>
          <div class="pr-check-list">
            <CheckRow
              ok={release.gateOpen || completed}
              label="门禁处于开启状态"
              detail={completed
                ? '本轮结束，门禁已关闭'
                : release.gateOpen
                  ? '两端门禁已开启，可继续发布与确认'
                  : release.gatePrepared
                    ? '门禁已关闭，尚未开启'
                    : '尚未准备门禁'}
            />
            <CheckRow
              ok={release.gateSaved && release.gateValid}
              label="门禁信息有效"
              detail={release.gateSaved && release.gateValid ? '6 个必填字段已保存并通过校验' : '尚未保存完整有效的门禁信息'}
            />
            <CheckRow
              ok={attemptedSuccess || completed}
              label="已尝试项目全部成功"
              detail={attempted.length
                ? `${attempted.length} 个项目已尝试，${attemptedSuccess || completed ? '两端均已成功' : '仍有步骤未成功'}`
                : '尚未开始正式发布'}
            />
          </div>
        </section>
      </>
    )
  }

  function renderBody() {
    switch (stage) {
      case 'gate':
        return renderGate()
      case 'build':
        return renderBuild()
      case 'artifact':
        return renderArtifact()
      case 'target':
        return renderTarget()
      case 'release':
        return renderRelease()
      case 'confirm':
        return renderConfirm()
    }
  }

  return (
    <aside class="wf-inspector pr-inspector" aria-label={`${STAGE_TITLES[stage]}检查器`}>
      <header class="pr-insp-head">
        <span class="pr-insp-icon"><Icon /></span>
        <div class="pr-insp-title">
          <b>{STAGE_TITLES[stage]}</b>
          <span>{subtitle}</span>
        </div>
        <button class="wf-icon-btn pr-icon-btn" type="button" aria-label="关闭检查器" title="关闭检查器" onClick={onClose}>
          <IconClose />
        </button>
      </header>
      <div class="pr-insp-body" ref={bodyRef}>{renderBody()}</div>
    </aside>
  )
}
