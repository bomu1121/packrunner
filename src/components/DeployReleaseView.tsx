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

  return (
    <div class="pr-release-layout">
      <div class="pr-stage-main">
        <section class="pr-handoff" aria-label="产物与目标的交接">
          <div class="pr-handoff-card">
            <span>当前产物</span>
            <b>{project?.name || '未选择项目'} · dist.zip</b>
            <small>
              {project?.zip
                ? `${formatBytes(project.zip.bytes)} · ${formatClock(project.zip.modifiedMs)}${builtFiles == null ? '' : ` · ${builtFiles} 个文件`}`
                : '还没有可用 dist.zip'}
              {project?.id === 'computing' && (
                <>
                  <br />
                  {project.sdkState === 'ready' && project.sdkZip
                    ? `SDK ${formatBytes(project.sdkZip.bytes)} · 同步发布`
                    : 'SDK 未就绪，部署会被宿主拦截'}
                </>
              )}
            </small>
          </div>
          <span class="pr-handoff-arrow" aria-hidden="true">→</span>
          <div class="pr-handoff-card is-target">
            <span>部署目标</span>
            <b>{target?.name || '未配置目标'}</b>
            <small>
              {target
                ? `${target.username}@${target.host}:${target.port}${targetCompatible ? '' : ' · 项目不匹配'}`
                : '先新增一个 SSH 目标'}
            </small>
          </div>
        </section>

        <section class="pr-card pr-target-card">
          <header class="pr-card-head">
            <div>
              <span class="pr-kicker">Target</span>
              <h2>发布目标</h2>
            </div>
            <span class="pr-count">{targets.length} 个</span>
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
                <div>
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
                <div>
                  <span>ZIP 内目录</span>
                  <b>{project?.id === 'computing' ? '自动识别（算力端忽略此字段）' : target.zipPrefix || '自动识别'}</b>
                </div>
                {project?.id === 'computing' && (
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
              <span class="pr-kicker">Release</span>
              <b>{running ? progress.message || '正在发布…' : `把 ${project?.name || '当前包'} 发布到 ${target?.name || 'SSH 目标'}`}</b>
              <small>
                {project?.id === 'computing'
                  ? '宿主同步上传主包与 SDK 包，分别校验 SHA256、备份并原子切换；任一步失败会一起恢复。'
                  : '宿主执行 SFTP 上传、SHA256 校验、远端备份与切换；面板不接触私钥和已保存密码。'}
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
              <span class="pr-kicker">Host runbook</span>
              <h2>宿主执行顺序</h2>
            </div>
            <span class="pr-card-note">点击部署后按序执行</span>
          </header>
          <ol class="pr-runbook">
            <li><span>1</span><b>{project?.id === 'computing' ? '上传主包 + SDK 包' : '上传 dist.zip'}</b><small>SFTP</small></li>
            <li><span>2</span><b>{project?.id === 'computing' ? '两份 SHA256 校验' : 'SHA256 校验'}</b><small>完整性</small></li>
            <li><span>3</span><b>{project?.id === 'computing' ? '备份主站与 SDK' : '备份当前版本'}</b><small>可回滚</small></li>
            <li><span>4</span><b>{project?.id === 'computing' ? '同步原子切换' : '原子切换'}</b><small>替换目录</small></li>
            <li><span>5</span><b>{project?.id === 'computing' ? '检查 index.html / SDK 文件' : '检查 index.html'}</b><small>发布验收</small></li>
          </ol>
        </section>
      </div>

      <aside class="pr-stage-side">
        <section class="pr-card pr-check-card">
          <header class="pr-card-head">
            <div>
              <span class="pr-kicker">Preflight</span>
              <h2>发布前检查</h2>
            </div>
            <span class={`pr-check-score ${preflightOk === preflight.length ? 'is-ok' : ''}`}>{preflightOk}/{preflight.length}</span>
          </header>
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
              <span class="pr-kicker">Last release</span>
              <h2>最近一次发布</h2>
            </div>
            {latestDeploy && <span class={`pr-status is-${latestDeploy.status}`}>{statusLabel(latestDeploy.status)}</span>}
          </header>
          {loading && !latestDeploy && <QuietLoad label="读取部署记录…" compact />}
          {!loading && !latestDeploy && (
            <div class="pr-empty is-compact">
              <span>成功发布后会在这里留下一条可回滚的记录。</span>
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
