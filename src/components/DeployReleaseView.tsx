import type { DeployHistory, DeployProgress, DeployTarget, PackProject } from '../types'
import { deployProjectLabel, targetMatchesProject, targetMismatchText } from './deploy-project'
import { deployStageLabel, formatBytes, formatClock, formatDuration, statusLabel } from './deploy-format'
import { QuietLoad } from '../lib/quiet-load'
import { SelectMenu } from './SelectMenu'

interface Check {
  label: string
  detail: string
  ok: boolean
}

function PackageIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d="M2.6 5.2 8 2.4l5.4 2.8v5.6L8 13.6l-5.4-2.8z" />
      <path d="M2.6 5.2 8 8l5.4-2.8M8 8v5.6M5.3 3.9l5.4 2.8" />
    </svg>
  )
}

function ServerIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <rect x="2.2" y="2.8" width="11.6" height="4.1" rx="1.2" />
      <rect x="2.2" y="9.1" width="11.6" height="4.1" rx="1.2" />
      <path d="M4.6 4.85h.1M4.6 11.15h.1M7 4.85h4.2M7 11.15h4.2" />
    </svg>
  )
}

function ArrowIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d="M2.6 8h10.2M9.4 4.6 12.8 8l-3.4 3.4" />
    </svg>
  )
}

function TargetIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <circle cx="8" cy="8" r="5.5" />
      <circle cx="8" cy="8" r="2" />
      <path d="M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2" />
    </svg>
  )
}

function ShieldIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d="M8 2.2 13 4v3.7c0 2.8-1.8 4.8-5 6.1-3.2-1.3-5-3.3-5-6.1V4z" />
      <path d="m5.8 8 1.5 1.5 2.9-3" />
    </svg>
  )
}

function RunbookIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d="M3 4h10M3 8h10M3 12h10" />
      <circle cx="5" cy="4" r="1.1" />
      <circle cx="9" cy="8" r="1.1" />
      <circle cx="7" cy="12" r="1.1" />
    </svg>
  )
}

function HistoryIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d="M3.2 8a4.8 4.8 0 1 0 1.4-3.4L3 6.2" />
      <path d="M3 3.2v3h3M8 5.3V8l1.9 1.2" />
    </svg>
  )
}

function sdkSiblingRoot(remoteRoot?: string): string {
  if (!remoteRoot) return ''
  const index = remoteRoot.lastIndexOf('/')
  if (index <= 0) return `${remoteRoot.replace(/\/$/, '')}/portal-auth-sdk`
  return `${remoteRoot.slice(0, index)}/portal-auth-sdk`
}

interface Props {
  project?: PackProject
  target?: DeployTarget
  targets: DeployTarget[]
  busy: boolean
  running: boolean
  percent: number
  progress: DeployProgress
  builtFiles: number | null
  latestDeploy?: DeployHistory
  loading: boolean
  canDeploy: boolean
  preflight: Check[]
  preflightOk: number
  onTargetChange: (id: string) => void
  onNew: () => void
  onDuplicate: () => void
  onCreateProjectTarget: () => void
  onEdit: () => void
  onRefresh: () => void
  onDeploy: () => void
  onCancel: () => void
  onOpenRecords: () => void
}

export function DeployReleaseView({
  project,
  target,
  targets,
  busy,
  running,
  percent,
  progress,
  builtFiles,
  latestDeploy,
  loading,
  canDeploy,
  preflight,
  preflightOk,
  onTargetChange,
  onNew,
  onDuplicate,
  onCreateProjectTarget,
  onEdit,
  onRefresh,
  onDeploy,
  onCancel,
  onOpenRecords,
}: Props) {
  const targetCompatible = targetMatchesProject(project?.id, target)
  const preflightPercent = preflight.length ? Math.round((preflightOk / preflight.length) * 100) : 0

  return (
    <div class="pr-release-layout">
      <div class="pr-stage-main">
        <section class="pr-handoff" aria-label="产物与目标的交接">
          <div class="pr-handoff-card">
            <span class="pr-handoff-icon"><PackageIcon /></span>
            <div class="pr-handoff-copy">
              <span>当前产物</span>
              <b>{project?.name || '未选择项目'} · dist.zip</b>
              <small>
                {project?.zip
                  ? `${formatBytes(project.zip.bytes)} · ${formatClock(project.zip.modifiedMs)}${builtFiles == null ? '' : ` · ${builtFiles} 个文件`}`
                  : '还没有可用 dist.zip'}
                {project?.id === 'computing' && project.sdkRequired && (
                  <>
                    <br />
                    {project.sdkState === 'ready' && project.sdkZip
                      ? `SDK ${formatBytes(project.sdkZip.bytes)} · 同步发布`
                      : 'SDK 未就绪，部署会被宿主拦截'}
                  </>
                )}
              </small>
            </div>
          </div>
          <span class="pr-handoff-arrow" aria-hidden="true"><ArrowIcon /></span>
          <div class="pr-handoff-card is-target">
            <span class="pr-handoff-icon"><ServerIcon /></span>
            <div class="pr-handoff-copy">
              <span>部署目标</span>
              <b>{target?.name || '未配置目标'}</b>
              <small>
                {target
                  ? `${target.username}@${target.host}:${target.port}${targetCompatible ? '' : ' · 项目不匹配'}`
                  : '先新增一个 SSH 目标'}
              </small>
            </div>
          </div>
        </section>

        <section class="pr-card pr-target-card">
          <header class="pr-card-head">
            <div>
              <span class="pr-kicker">SSH 目标</span>
              <h2>发布目标</h2>
            </div>
            <div class="pr-card-tools">
              <span class="pr-card-icon"><TargetIcon /></span>
              <span class="pr-count">{targets.length} 个</span>
            </div>
          </header>

          <div class="pr-target-toolbar">
            <div class="pr-field pr-target-select">
              <span>已保存目标</span>
              <SelectMenu
                ariaLabel="已保存目标"
                value={target?.id || ''}
                options={targets.map((item) => ({
                  value: item.id,
                  label: `${item.name} · ${item.username}@${item.host} · ${deployProjectLabel(item.projectId)}${project?.id && !targetMatchesProject(project.id, item) ? '（不匹配）' : ''}`,
                }))}
                placeholder="还没有目标"
                disabled={busy}
                onChange={onTargetChange}
              />
            </div>
            <div class="pr-target-tools">
              <button class="pr-btn" type="button" onClick={onNew} disabled={busy}>新增</button>
              <button class="pr-btn" type="button" onClick={onDuplicate} disabled={busy || !target}>复制</button>
              <button class="pr-btn" type="button" onClick={onEdit} disabled={busy || !target}>编辑</button>
              <button class="pr-btn pr-btn-ghost" type="button" onClick={onRefresh} disabled={busy}>刷新</button>
            </div>
          </div>

          {target ? (
            <>
              <div class="pr-facts">
                <div class="is-wide">
                  <span>服务器</span>
                  <b>{target.username}@{target.host}:{target.port}</b>
                </div>
                <div class="is-wide">
                  <span>远端目录</span>
                  <b title={target.remoteRoot}>{target.remoteRoot}</b>
                </div>
                <div>
                  <span>所属项目</span>
                  <b>{target.projectId ? deployProjectLabel(target.projectId) : '未绑定（仅管理端兼容）'}</b>
                </div>
                <div>
                  <span>认证</span>
                  <b>{target.auth === 'password' ? '密码（DPAPI）' : '私钥'}</b>
                </div>
                <div class={project?.id === 'computing' || project?.id === 'portal' ? undefined : 'is-wide'}>
                  <span>ZIP 内目录</span>
                  <b>
                    {project?.id === 'computing'
                      ? '自动识别（算力端忽略此字段）'
                      : project?.id === 'portal'
                        ? '自动识别（门户端忽略此字段）'
                        : target.zipPrefix || '自动识别'}
                  </b>
                </div>
                {project?.id === 'computing' && project.sdkRequired && (
                  <div>
                    <span>SDK 远端目录</span>
                    <b title={sdkSiblingRoot(target.remoteRoot)}>{sdkSiblingRoot(target.remoteRoot)}</b>
                  </div>
                )}
                <div class="is-wide">
                  <span>主机指纹</span>
                  <b title={target.hostKeyFingerprint}>{target.hostKeyFingerprint || '未确认'}</b>
                </div>
                {target.postDeployScript && (
                  <div class="is-wide">
                    <span>发布后脚本</span>
                    <b>{target.postDeployScript}</b>
                  </div>
                )}
              </div>
              {!targetCompatible && (
                <div class="pr-target-warning">
                  <p class="pr-hint is-warn">{targetMismatchText(project?.id, target)}</p>
                  <div class="pr-target-warning-actions">
                    <button
                      class="pr-btn pr-btn-primary pr-btn-sm"
                      type="button"
                      onClick={onCreateProjectTarget}
                      disabled={busy}
                    >
                      复制为{deployProjectLabel(project?.id)}目标
                    </button>
                  </div>
                </div>
              )}
            </>
          ) : (
            <div class="pr-empty is-compact">
              <b>还没有部署目标</b>
              <span>新增目标后，需要先读取并确认主机指纹。</span>
              <button class="pr-btn" type="button" onClick={onNew} disabled={busy}>新增目标</button>
            </div>
          )}
        </section>

        <section class={`pr-card pr-release-action ${running ? 'is-running' : ''}`}>
          <div class="pr-release-action-main">
            <div>
              <span class="pr-kicker">确认执行</span>
              <b>{running ? progress.message || '正在发布…' : `把 ${project?.name || '当前包'} 发布到 ${target?.name || 'SSH 目标'}`}</b>
              <small>
                {project?.id === 'computing' && project.sdkRequired
                  ? '宿主同步上传主包与 SDK 包，逐文件回读校验 SHA256 后直接覆盖目标目录；不创建服务器备份或临时目录。'
                  : '宿主执行 SFTP 上传与逐文件 SHA256 校验后直接覆盖目标目录；不创建服务器备份或临时目录。'}
              </small>
            </div>
            <div class="pr-release-buttons">
              {running ? (
                <button class="pr-btn pr-btn-danger" type="button" onClick={onCancel}>取消部署</button>
              ) : (
                <button class="pr-btn pr-btn-primary" type="button" onClick={onDeploy} disabled={!canDeploy}>部署当前包</button>
              )}
            </div>
          </div>
          {(running || progress.stage) && (
            <div class="pr-release-progress">
              <div class="pr-progress">
                <span
                  style={`width:${percent}%`}
                  data-tone={progress.stage === 'done' ? 'ok' : progress.stage === 'error' ? 'warn' : undefined}
                />
              </div>
              <div class="pr-progress-meta">
                <span>{progress.stage ? deployStageLabel(progress.stage) : '待开始'}</span>
                <span>{percent}%</span>
              </div>
            </div>
          )}
        </section>

        <section class="pr-card pr-runbook-card">
          <header class="pr-card-head">
            <div>
              <span class="pr-kicker">五步执行</span>
              <h2>宿主执行顺序</h2>
            </div>
            <div class="pr-card-tools">
              <span class="pr-card-note">点击部署后按序执行</span>
              <span class="pr-card-icon"><RunbookIcon /></span>
            </div>
          </header>
          <ol class="pr-runbook">
            <li><span>1</span><b>{project?.id === 'computing' && project.sdkRequired ? '上传主站与 SDK 文件' : '上传 dist.zip 内容'}</b><small>SFTP</small></li>
            <li><span>2</span><b>逐文件回读校验</b><small>SHA256</small></li>
            <li><span>3</span><b>{project?.id === 'computing' && project.sdkRequired ? '先写静态资源与 SDK' : '先写静态资源'}</b><small>资源就绪</small></li>
            <li><span>4</span><b>{project?.id === 'computing' && project.sdkRequired ? '最后覆盖 index / version.json' : '最后覆盖 index.html'}</b><small>直接替换</small></li>
            <li><span>5</span><b>可选发布后脚本</b><small>不创建备份目录</small></li>
          </ol>
        </section>
      </div>

      <aside class="pr-stage-side">
        <section class="pr-card pr-check-card">
          <header class="pr-card-head">
            <div>
              <span class="pr-kicker">自动核验</span>
              <h2>发布前检查</h2>
            </div>
            <div class="pr-card-tools">
              <span class="pr-card-icon"><ShieldIcon /></span>
              <span class={`pr-check-score ${preflightOk === preflight.length ? 'is-ok' : ''}`}>{preflightOk}/{preflight.length}</span>
            </div>
          </header>
          <div class={`pr-score-track ${preflightOk === preflight.length ? 'is-ok' : ''}`} aria-hidden="true">
            <span style={`width:${preflightPercent}%`} />
          </div>
          <div class="pr-check-list">
            {preflight.map((item) => (
              <div class={`pr-check-item ${item.ok ? 'is-ok' : 'is-warn'}`} key={item.label}>
                <span aria-hidden="true">{item.ok ? '✓' : '!'}</span>
                <div><b>{item.label}</b><small>{item.detail}</small></div>
              </div>
            ))}
          </div>
        </section>

        <section class="pr-card pr-latest-card">
          <header class="pr-card-head">
            <div>
              <span class="pr-kicker">历史回看</span>
              <h2>最近一次发布</h2>
            </div>
            <div class="pr-card-tools">
              {latestDeploy && <span class={`pr-status is-${latestDeploy.status}`}>{statusLabel(latestDeploy.status)}</span>}
              <span class="pr-card-icon"><HistoryIcon /></span>
            </div>
          </header>
          {loading && !latestDeploy && <QuietLoad label="读取部署记录…" compact />}
          {!loading && !latestDeploy && (
            <div class="pr-empty is-compact">
              <span>成功发布后会在这里留下一条部署记录。</span>
            </div>
          )}
          {latestDeploy && (
            <div class="pr-latest-deploy">
              <b>{latestDeploy.targetName}</b>
              <small>{formatClock(latestDeploy.at)} · {formatDuration(latestDeploy.durationMs)}</small>
              <code title={latestDeploy.remoteRoot}>{latestDeploy.remoteRoot}</code>
            </div>
          )}
          <button class="pr-link-button" type="button" onClick={onOpenRecords}>查看全部记录 →</button>
        </section>
      </aside>
    </div>
  )
}
