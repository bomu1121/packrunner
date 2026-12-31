import { useLayoutEffect, useRef } from 'preact/hooks'
import type { JSX } from 'preact'
import type {
  BranchList,
  BreakpointId,
  BuildResult,
  DeployTarget,
  FlowPrefs,
  ModuleId,
  PackPreset,
  PackProject,
} from '../types'
import type { DeployController } from '../lib/useDeploy'
import { deployProjectLabel, targetMismatchText } from './deploy-project'
import { formatBytes, formatClock, formatDuration, statusLabel } from './deploy-format'
import type { CanvasArtifact } from './FlowCanvas'
import {
  IconAlert,
  IconBranch,
  IconCheck,
  IconClose,
  IconCopy,
  IconEdit,
  IconFolder,
  IconPackage,
  IconPlay,
  IconPlus,
  IconRefresh,
  IconServer,
  IconShield,
  IconSliders,
  IconStop,
  IconTerminal,
  IconUpload,
} from './icons'
import { SelectMenu } from './SelectMenu'

const TITLES: Record<ModuleId, string> = {
  workspace: '工作区',
  config: '构建配置',
  build: '打包执行',
  artifact: '产物校验',
  target: '发布目标',
  release: '发布执行',
}

const ICONS: Record<ModuleId, () => JSX.Element> = {
  workspace: IconBranch,
  config: IconSliders,
  build: IconPackage,
  artifact: IconShield,
  target: IconServer,
  release: IconUpload,
}

interface Props {
  project?: PackProject
  preset?: PackPreset
  module: ModuleId
  prefs: FlowPrefs
  onToggleBreakpoint: (id: BreakpointId) => void
  onClose: () => void
  branches: BranchList | null
  branchChoice: string
  branchBusy: boolean
  branchError: string
  dirtyCount: number
  branchLocked: boolean
  onBranchChoice: (value: string) => void
  onSwitchBranch: () => void
  presets: PackPreset[]
  renameTo: string
  renameOptions: string[]
  preclean: boolean
  prune: boolean
  openWhenDone: boolean
  locked: boolean
  onSelectPreset: (id: string) => void
  onChangePreclean: (value: boolean) => void
  onChangePrune: (value: boolean) => void
  onChangeRename: (value: string) => void
  onChangeOpenWhenDone: (value: boolean) => void
  command: string
  buildRunning: boolean
  buildResult: BuildResult | null
  buildPercent: number
  buildStageText: string
  buildMessage: string
  onBuild: () => void
  onCancelBuild: () => void
  onReveal: () => void
  onCopy: (path: string) => void
  artifact: CanvasArtifact
  deploy: DeployController
  targetOptions?: DeployTarget[]
  modules?: ModuleId[]
  onSelectModule?: (id: ModuleId) => void
  onSelectTarget?: (id: string) => void
  chainRunning: boolean
  pausedAt: BreakpointId | null
  onDeploy: () => void
  onOpenTargetDrawer: () => void
}

function SwitchLine({
  checked,
  disabled,
  label,
  onChange,
}: {
  checked: boolean
  disabled?: boolean
  label: string
  onChange: (value: boolean) => void
}) {
  return (
    <label class={`pr-switch${disabled ? ' is-disabled' : ''}`}>
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange((event.currentTarget as HTMLInputElement).checked)}
      />
      <span class="pr-switch-track" aria-hidden="true"><i /></span>
      <span>{label}</span>
    </label>
  )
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

function sdkSiblingRoot(remoteRoot?: string): string {
  if (!remoteRoot) return ''
  const index = remoteRoot.lastIndexOf('/')
  if (index <= 0) return `${remoteRoot.replace(/\/$/, '')}/portal-auth-sdk`
  return `${remoteRoot.slice(0, index)}/portal-auth-sdk`
}

export function Inspector({
  project,
  preset,
  module,
  prefs,
  onToggleBreakpoint,
  onClose,
  branches,
  branchChoice,
  branchBusy,
  branchError,
  dirtyCount,
  branchLocked,
  onBranchChoice,
  onSwitchBranch,
  presets,
  renameTo,
  renameOptions,
  preclean,
  prune,
  openWhenDone,
  locked,
  onSelectPreset,
  onChangePreclean,
  onChangePrune,
  onChangeRename,
  onChangeOpenWhenDone,
  command,
  buildRunning,
  buildResult,
  buildPercent,
  buildStageText,
  buildMessage,
  onBuild,
  onCancelBuild,
  onReveal,
  onCopy,
  artifact,
  deploy,
  targetOptions,
  modules,
  onSelectModule,
  onSelectTarget,
  chainRunning,
  pausedAt,
  onDeploy,
  onOpenTargetDrawer,
}: Props) {
  const bodyRef = useRef<HTMLDivElement | null>(null)
  useLayoutEffect(() => {
    if (bodyRef.current) bodyRef.current.scrollTop = 0
  }, [module])

  const Icon = ICONS[module]
  const latestDeploy = deploy.latestDeploy
  const target = deploy.target
  const targetCompatible = deploy.targetCompatible
  const sdkRequired = Boolean(project?.sdkRequired)
  const existingZip = project?.zip
  const buildInteractive = !chainRunning && !pausedAt && !deploy.running
  const deployInteractive = !chainRunning && !pausedAt && !buildRunning && !deploy.busy

  const statusText = (() => {
    switch (module) {
      case 'workspace':
        return dirtyCount > 0 ? `${dirtyCount} 个改动` : '工作区干净'
      case 'config':
        return preset?.label || '未选择预设'
      case 'build':
        if (buildRunning) return buildStageText
        if (buildResult) return '已完成'
        return existingZip ? '已有产物' : '待开始'
      case 'artifact':
        return artifact.mainOk && (!artifact.sdkRequired || artifact.sdkOk) ? '可发布' : '需检查'
      case 'target':
        return target ? (targetCompatible ? '目标匹配' : '项目不匹配') : '未选择'
      case 'release':
        if (deploy.running) return '发布中'
        if (latestDeploy?.status === 'success') return '已发布'
        return '待发布'
    }
  })()

  function renderWorkspace(): JSX.Element {
    return (
      <>
        <section class="pr-insp-section">
          <h3>当前分支</h3>
          <div class="pr-insp-branch">
            <code title={project?.branch}>{project?.branch || '—'}</code>
            <span class={`pr-tag${dirtyCount > 0 ? ' is-warn' : ''}`}>{dirtyCount > 0 ? `${dirtyCount} 个改动` : '干净'}</span>
          </div>
          <dl class="pr-kv">
            <div><dt>提交</dt><dd><code>{project?.commit || '—'}</code></dd></div>
            <div><dt>固定路径</dt><dd class="is-mono" title={project?.path}>{project?.path || '—'}</dd></div>
          </dl>
        </section>
        <section class="pr-insp-section">
          <h3>切换到本机分支</h3>
          <div class="pr-insp-field">
            <SelectMenu
              ariaLabel="切换到本机分支"
              value={branchChoice}
              options={(branches?.branches || []).map((item) => ({
                value: item.name,
                label: `${item.name}${item.current ? '（当前）' : ''}`,
              }))}
              placeholder={branches ? '没有本机分支' : '读取分支…'}
              disabled={branchLocked || !branches || branches.branches.length === 0}
              onChange={onBranchChoice}
            />
            <button
              class="wf-btn pr-btn"
              type="button"
              onClick={onSwitchBranch}
              disabled={branchLocked || !branchChoice || branchChoice === project?.branch}
            >
              {branchBusy ? '处理中…' : '切换'}
            </button>
          </div>
          {dirtyCount > 0 && (
            <p class="pr-insp-note is-warn">
              工作区有 {dirtyCount} 个未提交改动，宿主会拒绝切换分支。
            </p>
          )}
          {branchError && <p class="pr-insp-note is-error">{branchError}</p>}
          {!branchError && dirtyCount === 0 && (
            <p class="pr-insp-note">只列出本机分支，不会自动 stash。</p>
          )}
        </section>
      </>
    )
  }

  function renderConfig(): JSX.Element {
    const effectiveScript = preset ? (preclean && preset.cleanScript ? `npm run ${preset.cleanScript}` : `npm run ${preset.script}`) : '—'
    return (
      <>
        <section class="pr-insp-section">
          <h3>打包预设</h3>
          <div class="pr-preset-list">
            {presets.map((item) => (
              <button
                key={item.id}
                type="button"
                class={`pr-preset-row${item.id === preset?.id ? ' is-active' : ''}`}
                disabled={locked || chainRunning}
                onClick={() => onSelectPreset(item.id)}
              >
                <span>
                  <b>{item.label}</b>
                  <code>{item.script}</code>
                </span>
                {item.id === preset?.id && <IconCheck />}
              </button>
            ))}
          </div>
        </section>
        <section class="pr-insp-section">
          <h3>构建选项</h3>
          <div class="pr-switch-list">
            <SwitchLine
              checked={preclean}
              disabled={locked}
              label="构建前清理上次产物"
              onChange={onChangePreclean}
            />
            <SwitchLine
              checked={prune}
              disabled={locked || project?.layout !== 'env-folders'}
              label="构建后只保留本次环境"
              onChange={onChangePrune}
            />
            <SwitchLine
              checked={openWhenDone}
              disabled={locked}
              label="完成后打开文件夹"
              onChange={onChangeOpenWhenDone}
            />
          </div>
          {project?.layout === 'env-folders' ? (
            <div class="pr-insp-field is-block">
              <span class="pr-field-label">产物目录名</span>
              <SelectMenu
                ariaLabel="产物目录名"
                value={renameTo}
                options={renameOptions.map((name) => ({ value: name, label: name }))}
                placeholder="无可选目录"
                disabled={locked || renameOptions.length === 0}
                onChange={onChangeRename}
              />
            </div>
          ) : (
            <p class="pr-insp-note">扁平 dist：直接压缩 dist/，不改名。</p>
          )}
        </section>
        <section class="pr-insp-section">
          <h3>本次命令</h3>
          <div class="pr-code-strip">
            <IconTerminal />
            <code title={command}>{command}</code>
          </div>
          {preclean && preset?.cleanScript && (
            <p class="pr-insp-note">
              先运行 {effectiveScript}，再运行 npm run {preset.script}。
            </p>
          )}
          <p class="pr-insp-note">
            输出：{project?.layout === 'flat' ? 'dist/' : `dist/${renameTo || preset?.zipEnv || 'production'}`}
          </p>
        </section>
      </>
    )
  }

  function renderBuild(): JSX.Element {
    return (
      <>
        <section class="pr-insp-section">
          <div class="pr-insp-action-row">
            <div>
              <h3>执行打包</h3>
              <p class="pr-insp-note">{preset?.note || '使用项目固定预设脚本。'}</p>
            </div>
            {buildRunning ? (
              <button class="wf-btn wf-btn-danger pr-btn pr-btn-danger" type="button" onClick={onCancelBuild}>
                <IconStop />
                取消
              </button>
            ) : (
              <button
                class="wf-btn wf-btn-primary pr-btn pr-btn-primary"
                type="button"
                disabled={!project?.exists || !preset || deploy.running || !buildInteractive}
                onClick={onBuild}
              >
                <IconPlay />
                开始打包
              </button>
            )}
          </div>
          <div class="pr-code-strip" title={command}>
            <IconTerminal />
            <code>{command}</code>
          </div>
          {(buildRunning || buildStageText !== '待开始') && (
            <div class="pr-progress-block">
              <div class="pr-progress" aria-hidden="true">
                <span
                  style={`width:${Math.max(0, Math.min(100, buildPercent))}%`}
                  data-tone={buildStageText === '完成' ? 'ok' : buildStageText === '已取消' ? 'warn' : undefined}
                />
              </div>
              <div class="pr-progress-meta">
                <span>{buildStageText}{buildMessage ? ` · ${buildMessage}` : ''}</span>
                <span>{Math.round(buildPercent)}%</span>
              </div>
            </div>
          )}
        </section>

        <section class="pr-insp-section">
          <h3>断点</h3>
          <button
            type="button"
            class={`pr-breakpoint-row${prefs.beforeBuild ? ' is-on' : ''}`}
            aria-pressed={prefs.beforeBuild}
            onClick={() => onToggleBreakpoint('beforeBuild')}
          >
            <span class="pr-breakpoint-dot" aria-hidden="true" />
            <span>
              <b>打包前断点</b>
              <small>{prefs.beforeBuild ? '全链路运行到此暂停，确认后继续' : '已关闭，全链路会直接开始打包'}</small>
            </span>
          </button>
        </section>

        {buildResult ? (
          <section class="pr-insp-section">
            <h3>本次产物</h3>
            <div class="pr-artifact-line">
              <IconPackage />
              <div>
                <b>{project?.name || buildResult.projectId} · dist.zip</b>
                <small title={buildResult.zipPath}>{buildResult.zipPath}</small>
              </div>
              <button class="wf-icon-btn pr-icon-btn" type="button" aria-label="复制 ZIP 路径" title="复制 ZIP 路径" onClick={() => onCopy(buildResult.zipPath)}>
                <IconCopy />
              </button>
            </div>
            {buildResult.sdk && (
              <div class="pr-artifact-line">
                <IconPackage />
                <div>
                  <b>{project?.name || buildResult.projectId} · dist-portal-auth-sdk.zip</b>
                  <small title={buildResult.sdk.path}>{buildResult.sdk.path}</small>
                </div>
                <button class="wf-icon-btn pr-icon-btn" type="button" aria-label="复制 SDK ZIP 路径" title="复制 SDK ZIP 路径" onClick={() => onCopy(buildResult.sdk!.path)}>
                  <IconCopy />
                </button>
              </div>
            )}
            <dl class="pr-kv">
              <div><dt>大小 / 耗时</dt><dd>{formatBytes(buildResult.zipBytes)} · {formatDuration(buildResult.durationMs)}</dd></div>
              <div><dt>分支 / 提交</dt><dd class="is-mono">{buildResult.branch || '—'} · {buildResult.commit || '—'}</dd></div>
              <div><dt>条目</dt><dd>{buildResult.zipEntries} 项</dd></div>
              {buildResult.renamedFrom && buildResult.renamedTo && (
                <div><dt>目录改名</dt><dd>{buildResult.renamedFrom} → {buildResult.renamedTo}</dd></div>
              )}
              {buildResult.removed.length > 0 && (
                <div><dt>已清理</dt><dd>{buildResult.removed.join('、')}</dd></div>
              )}
              {buildResult.precleaned.length > 0 && (
                <div><dt>构建前清理</dt><dd>{buildResult.precleaned.join('、')}</dd></div>
              )}
            </dl>
            {buildResult.warnings.map((warning) => (
              <p class="pr-insp-note is-warn" key={warning}>{warning}</p>
            ))}
            <div class="pr-insp-actions">
              <button class="wf-btn pr-btn" type="button" onClick={onReveal}>
                <IconFolder />
                打开所在文件夹
              </button>
            </div>
          </section>
        ) : existingZip ? (
          <section class="pr-insp-section">
            <h3>已有产物</h3>
            <div class="pr-artifact-line">
              <IconPackage />
              <div>
                <b>{project?.name || '当前项目'} · dist.zip</b>
                <small title={existingZip.path}>{existingZip.path}</small>
              </div>
              <button class="wf-icon-btn pr-icon-btn" type="button" aria-label="复制 ZIP 路径" title="复制 ZIP 路径" onClick={() => onCopy(existingZip.path)}>
                <IconCopy />
              </button>
            </div>
            <dl class="pr-kv">
              <div><dt>大小</dt><dd>{formatBytes(existingZip.bytes)}</dd></div>
              <div><dt>生成时间</dt><dd>{formatClock(existingZip.modifiedMs)}</dd></div>
            </dl>
            <div class="pr-insp-actions">
              <button class="wf-btn pr-btn" type="button" onClick={onReveal}>
                <IconFolder />
                打开所在文件夹
              </button>
            </div>
          </section>
        ) : null}
      </>
    )
  }

  function renderArtifact(): JSX.Element {
    const mainDetail = project?.exists
      ? project.zip
        ? `${formatBytes(project.zip.bytes)} · ${formatClock(project.zip.modifiedMs)}`
        : '没有找到 dist.zip，请先运行打包'
      : '项目目录不存在'
    let sdkDetail = '当前预设不需要 SDK 包'
    if (sdkRequired) {
      if (project?.sdkZip) sdkDetail = `${formatBytes(project.sdkZip.bytes)} · ${formatClock(project.sdkZip.modifiedMs)}`
      else sdkDetail = deploy.sdkStateLabel(project?.sdkState)
    }
    return (
      <>
        <section class="pr-insp-section">
          <h3>产物检查</h3>
          <div class="pr-check-list">
            <CheckRow ok={artifact.mainOk} label="主包 dist.zip" detail={mainDetail} />
            {sdkRequired ? (
              <CheckRow ok={artifact.sdkOk} label="SDK 包 dist-portal-auth-sdk.zip" detail={sdkDetail} />
            ) : (
              <CheckRow ok label="SDK 包" detail={sdkDetail} />
            )}
            <CheckRow
              ok={Boolean(target) && targetCompatible}
              label="部署目标"
              detail={target ? `${target.name} · ${targetCompatible ? '匹配' : targetMismatchText(project?.id, target)}` : '还没有选择目标'}
            />
          </div>
          {artifact.warning && <p class="pr-insp-note is-warn">{artifact.warning}</p>}
        </section>
        <section class="pr-insp-section">
          <h3>说明</h3>
          <p class="pr-insp-note">
            这些检查会作为发布前断点的提示；关闭断点后直接交给宿主校验并执行。
          </p>
        </section>
      </>
    )
  }

  function renderTarget(): JSX.Element {
    const options = targetOptions || deploy.state.targets
    return (
      <>
        <section class="pr-insp-section">
          <h3>选择部署目标</h3>
          <div class="pr-insp-field">
            <SelectMenu
              ariaLabel="已保存目标"
              value={target?.id || ''}
              options={options.map((item) => ({
                value: item.id,
                label: `${item.name} · ${item.username}@${item.host} · ${deployProjectLabel(item.projectId)}${project?.id && !targetCompatible && item.id === target?.id ? '（不匹配）' : ''}`,
              }))}
              placeholder={deploy.loading ? '读取目标…' : '还没有目标'}
              disabled={deploy.busy}
              onChange={onSelectTarget || deploy.setTargetId}
            />
          </div>
          <div class="pr-insp-actions">
            <button class="wf-btn pr-btn" type="button" onClick={deploy.openNew} disabled={deploy.busy}>
              <IconPlus />
              新增
            </button>
            <button class="wf-btn pr-btn" type="button" onClick={() => void deploy.duplicateTarget()} disabled={deploy.busy || !target}>
              复制
            </button>
            <button class="wf-btn pr-btn" type="button" onClick={() => target && deploy.openEdit(target)} disabled={deploy.busy || !target}>
              <IconEdit />
              编辑
            </button>
            <button class="wf-btn wf-btn-ghost pr-btn pr-btn-ghost" type="button" onClick={() => void deploy.refresh()} disabled={deploy.busy}>
              <IconRefresh />
            </button>
          </div>
        </section>
        {target ? (
          <>
            <section class="pr-insp-section">
              <h3>连接与路径</h3>
              <dl class="pr-kv">
                <div><dt>服务器</dt><dd class="is-mono">{target.username}@{target.host}:{target.port}</dd></div>
                <div><dt>远端目录</dt><dd class="is-mono" title={target.remoteRoot}>{target.remoteRoot}</dd></div>
                <div><dt>所属项目</dt><dd>{target.projectId ? deployProjectLabel(target.projectId) : '未绑定（仅管理端兼容）'}</dd></div>
                <div><dt>认证</dt><dd>{target.auth === 'password' ? '密码（DPAPI）' : '私钥'}</dd></div>
                <div>
                  <dt>ZIP 内目录</dt>
                  <dd>
                    {project?.id === 'computing'
                      ? '自动识别'
                      : project?.id === 'portal'
                        ? '自动识别'
                        : target.zipPrefix || '自动识别'}
                  </dd>
                </div>
                {project?.id === 'computing' && sdkRequired && (
                  <div><dt>SDK 远端目录</dt><dd class="is-mono" title={sdkSiblingRoot(target.remoteRoot)}>{sdkSiblingRoot(target.remoteRoot)}</dd></div>
                )}
                <div><dt>主机指纹</dt><dd class="is-mono" title={target.hostKeyFingerprint}>{target.hostKeyFingerprint || '未确认'}</dd></div>
                {target.postDeployScript && <div><dt>发布后脚本</dt><dd class="is-mono">{target.postDeployScript}</dd></div>}
              </dl>
            </section>
            {!targetCompatible && (
              <section class="pr-insp-section">
                <p class="pr-insp-note is-warn">{targetMismatchText(project?.id, target)}</p>
                <div class="pr-insp-actions">
                  <button class="wf-btn wf-btn-sm pr-btn pr-btn-sm" type="button" onClick={() => void deploy.duplicateForCurrentProject()} disabled={deploy.busy}>
                    复制为{deployProjectLabel(project?.id)}目标
                  </button>
                </div>
              </section>
            )}
          </>
        ) : (
          <section class="pr-insp-section">
            <p class="pr-insp-note">还没有部署目标。新增后先读取并确认主机指纹，再保存。</p>
            <div class="pr-insp-actions">
              <button class="wf-btn wf-btn-primary pr-btn pr-btn-primary" type="button" onClick={deploy.openNew}>
                <IconPlus />
                新增目标
              </button>
            </div>
          </section>
        )}
      </>
    )
  }

  function renderRelease(): JSX.Element {
    return (
      <>
        <section class="pr-insp-section">
          <div class="pr-insp-action-row">
            <div>
              <h3>发布当前包</h3>
              <p class="pr-insp-note">
                {target
                  ? `${project?.name || '当前包'} → ${target.name}`
                  : '先在画布上选择或新增部署目标'}
              </p>
            </div>
            {deploy.running ? (
              <button class="wf-btn wf-btn-danger pr-btn pr-btn-danger" type="button" onClick={deploy.cancel}>
                <IconStop />
                取消
              </button>
            ) : (
              <button
                class="wf-btn wf-btn-primary pr-btn pr-btn-primary"
                type="button"
                disabled={!target || !deployInteractive}
                onClick={onDeploy}
              >
                <IconPlay />
                部署当前包
              </button>
            )}
          </div>
          {(deploy.running || deploy.progress.stage) && (
            <div class="pr-progress-block">
              <div class="pr-progress" aria-hidden="true">
                <span
                  style={`width:${Math.max(0, Math.min(100, deploy.percent))}%`}
                  data-tone={deploy.progress.stage === 'done' ? 'ok' : deploy.progress.stage === 'error' ? 'warn' : undefined}
                />
              </div>
              <div class="pr-progress-meta">
                <span>{deploy.running ? (deploy.progress.message || '正在发布…') : '已结束'}</span>
                <span>{Math.round(deploy.percent)}%</span>
              </div>
            </div>
          )}
          {target && (
            <div class="pr-insp-actions">
              <button class="wf-btn wf-btn-ghost wf-btn-sm pr-btn pr-btn-ghost pr-btn-sm" type="button" onClick={onOpenTargetDrawer}>
                <IconEdit />
                编辑目标
              </button>
            </div>
          )}
        </section>

        <section class="pr-insp-section">
          <h3>断点</h3>
          <button
            type="button"
            class={`pr-breakpoint-row${prefs.beforeDeploy ? ' is-on' : ''}`}
            aria-pressed={prefs.beforeDeploy}
            onClick={() => onToggleBreakpoint('beforeDeploy')}
          >
            <span class="pr-breakpoint-dot" aria-hidden="true" />
            <span>
              <b>发布前断点</b>
              <small>{prefs.beforeDeploy ? '构建完成后暂停，确认全部检查后继续' : '已关闭，构建完成后直接发布'}</small>
            </span>
          </button>
        </section>

        <section class="pr-insp-section">
          <h3>发布前检查</h3>
          <div class="pr-check-list">
            {deploy.preflight.map((item, index) => (
              <CheckRow
                key={`${item.label}-${index}`}
                ok={item.ok}
                label={item.label}
                detail={item.detail}
              />
            ))}
          </div>
        </section>

        <section class="pr-insp-section">
          <details class="pr-details">
            <summary>宿主执行顺序</summary>
            <ol class="pr-runbook">
              <li><span>1</span><b>{project?.id === 'computing' && sdkRequired ? '上传主站与 SDK 文件' : '上传 dist.zip 内容'}</b></li>
              <li><span>2</span><b>逐文件回读校验 SHA256</b></li>
              <li><span>3</span><b>{project?.id === 'computing' && sdkRequired ? '先写静态资源与 SDK' : '先写静态资源'}</b></li>
              <li><span>4</span><b>{project?.id === 'computing' && sdkRequired ? '最后覆盖 index / version.json' : '最后覆盖 index.html'}</b></li>
              <li><span>5</span><b>可选发布后脚本</b></li>
            </ol>
          </details>
        </section>

        <section class="pr-insp-section">
          <h3>最近一次发布</h3>
          {latestDeploy ? (
            <div class="pr-latest-deploy">
              <div class="pr-latest-head">
                <b>{latestDeploy.targetName}</b>
                <span class={`pr-status is-${latestDeploy.status}`}>{statusLabel(latestDeploy.status)}</span>
              </div>
              <dl class="pr-kv">
                <div><dt>时间</dt><dd>{formatClock(latestDeploy.at)} · {formatDuration(latestDeploy.durationMs)}</dd></div>
                <div><dt>远端目录</dt><dd class="is-mono" title={latestDeploy.remoteRoot}>{latestDeploy.remoteRoot}</dd></div>
                <div><dt>大小</dt><dd>{formatBytes(latestDeploy.zipBytes)}</dd></div>
                {latestDeploy.sdkRemoteRoot && (
                  <div><dt>SDK</dt><dd class="is-mono" title={latestDeploy.sdkRemoteRoot}>{latestDeploy.sdkRemoteRoot}</dd></div>
                )}
              </dl>
              {latestDeploy.error && <p class="pr-insp-note is-error">{latestDeploy.error}</p>}
            </div>
          ) : (
            <p class="pr-insp-note">还没有部署记录。</p>
          )}
        </section>
      </>
    )
  }

  function renderBody(): JSX.Element {
    switch (module) {
      case 'workspace':
        return renderWorkspace()
      case 'config':
        return renderConfig()
      case 'build':
        return renderBuild()
      case 'artifact':
        return renderArtifact()
      case 'target':
        return renderTarget()
      case 'release':
        return renderRelease()
    }
  }

  return (
    <aside class="wf-inspector pr-inspector" aria-label={`${TITLES[module]}检查器`}>
      <header class="pr-insp-head">
        <span class="pr-insp-icon"><Icon /></span>
        <div class="pr-insp-title">
          <b>{TITLES[module]}</b>
          <span>{statusText}</span>
        </div>
        <button class="wf-icon-btn pr-icon-btn" type="button" aria-label="关闭检查器" title="关闭检查器" onClick={onClose}>
          <IconClose />
        </button>
      </header>
      {modules && modules.length > 0 && onSelectModule && (
        <nav class="pr-insp-nav" aria-label="检查器模块">
          {modules.map((id) => {
            const NavIcon = ICONS[id]
            return (
              <button
                key={id}
                type="button"
                class={`pr-insp-nav-item${id === module ? ' is-active' : ''}`}
                aria-current={id === module ? 'page' : undefined}
                title={TITLES[id]}
                onClick={() => onSelectModule(id)}
              >
                <NavIcon />
                <span>{TITLES[id]}</span>
              </button>
            )
          })}
        </nav>
      )}
      <div class="pr-insp-body" ref={bodyRef}>{renderBody()}</div>
    </aside>
  )
}
