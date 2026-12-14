import type { BuildResult, PackPreset, PackProject } from '../types'
import { formatBytes, formatClock, formatDuration } from './deploy-format'

interface Props {
  project?: PackProject
  preset?: PackPreset
  result: BuildResult | null
  running: boolean
  booted: boolean
  locked: boolean
  progressPercent: number
  stageText: string
  progressMessage: string
  preclean: boolean
  renameTo: string
  onBuild: () => void
  onCancel: () => void
  onReveal: () => void
  onCopy: (path: string) => void
  onNext: () => void
}

function CopyIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <rect x="5" y="5" width="8" height="8" rx="1.5" />
      <path d="M3 10.5V4.5A1.5 1.5 0 0 1 4.5 3h6" />
    </svg>
  )
}

function FolderIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d="M2 4.5A1.5 1.5 0 0 1 3.5 3h3l1.5 2h4.5A1.5 1.5 0 0 1 14 6.5v4A1.5 1.5 0 0 1 12.5 12h-9A1.5 1.5 0 0 1 2 10.5z" />
    </svg>
  )
}

function PlayIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d="M5.5 3.2v9.6L12.3 8z" />
    </svg>
  )
}

function StopIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <rect x="4.5" y="4.5" width="7" height="7" rx="1" />
    </svg>
  )
}

function sdkStateMessage(state?: string): string {
  switch (state) {
    case 'ready':
      return 'SDK 与主包来自同一次构建，可以一起发布'
    case 'stale':
      return 'SDK 包与当前主包不匹配，请重新运行 193 预设'
    case 'missing':
      return '没有生成 SDK 目录，请检查 portal-auth-sdk 构建'
    case 'none':
      return '还没有 SDK 包，请用 193 预设重新打包'
    default:
      return '当前项目不需要 SDK 包'
  }
}

export function BuildStage({
  project,
  preset,
  result,
  running,
  booted,
  locked,
  progressPercent,
  stageText,
  progressMessage,
  preclean,
  renameTo,
  onBuild,
  onCancel,
  onReveal,
  onCopy,
  onNext,
}: Props) {
  const command = preset
    ? preclean && preset.cleanScript
      ? `npm run ${preset.cleanScript} && npm run ${preset.script}`
      : `npm run ${preset.script}`
    : '等待选择预设'
  const existingArtifact = project?.zip ? {
    path: project.zip.path,
    bytes: project.zip.bytes,
    at: project.zip.modifiedMs,
  } : null
  const existingSdkArtifact = project?.sdkZip || null
  const sdkRequired = project?.id === 'computing'
  const mainReady = Boolean(result || project?.zip)
  const sdkReady = result ? Boolean(result.sdk) : project?.sdkState === 'ready'
  const checkTotal = sdkRequired ? 2 : 1
  const checkPassed = (mainReady ? 1 : 0) + (sdkRequired && sdkReady ? 1 : 0)
  const sdkDetail = result
    ? result.sdk
      ? `${formatBytes(result.sdk.bytes)} · ${result.sdk.entries} 项 · ${result.sdk.path}`
      : '本次预设没有生成 dist-portal-auth-sdk.zip'
    : project?.sdkZip
      ? `${formatBytes(project.sdkZip.bytes)} · ${formatClock(project.sdkZip.modifiedMs)}`
      : sdkStateMessage(project?.sdkState)

  return (
    <div class="pr-stage-grid">
      <div class="pr-stage-main">
        <section class={`pr-card pr-command-card ${running ? 'is-running' : ''}`}>
          <header class="pr-card-head">
            <div>
              <span class="pr-kicker">Build command</span>
              <h2>本次打包</h2>
            </div>
            <span class={`pr-status ${running ? 'is-running' : result ? 'is-success' : 'is-idle'}`}>
              {running ? '进行中' : result ? '已完成' : '待开始'}
            </span>
          </header>
          <div class="pr-command-strip">
            <code>{command}</code>
            <span>{preset?.note || '脚本来自项目固定预设'}</span>
          </div>
          <div class="pr-command-row">
            <div class="pr-command-copy">
              <b>{running ? '正在执行构建脚本' : locked ? '发布进行中，暂不能打包' : result ? '构建已完成，可以发布' : '确认参数后开始打包'}</b>
              <small>
                {running
                  ? progressMessage || '等待构建输出'
                  : locked
                    ? '等待当前发布结束，避免同时操作宿主。'
                  : result
                    ? '产物已生成，可以进入发布站；也可以重新打包。'
                    : 'Ctrl+Enter 也可以开始；日志会进入底部运行日志。'}
              </small>
            </div>
            <div class="pr-command-actions">
              {running ? (
                <button class="pr-btn pr-btn-danger" type="button" onClick={onCancel}>
                  <StopIcon />
                  取消
                </button>
              ) : (
                <button
                  class="pr-btn pr-btn-primary"
                  type="button"
                  onClick={onBuild}
                  disabled={!booted || !project?.exists || !preset || locked}
                >
                  <PlayIcon />
                  开始打包
                </button>
              )}
              <button class="pr-btn pr-btn-ghost" type="button" onClick={onReveal} disabled={!project?.zip}>
                <FolderIcon />
                打开 dist.zip
              </button>
            </div>
          </div>
          {(running || stageText !== '待开始') && (
            <div class="pr-build-progress">
              <div class="pr-progress">
                <span
                  style={`width:${progressPercent}%`}
                  data-tone={stageText === '完成' ? 'ok' : stageText === '已取消' ? 'warn' : undefined}
                />
              </div>
              <div class="pr-progress-meta">
                <span>{stageText}</span>
                <span>{progressPercent}%</span>
              </div>
            </div>
          )}
        </section>

        {result ? (
          <section class="pr-card pr-result-card">
            <header class="pr-card-head">
              <div>
                <span class="pr-kicker">Artifact</span>
                <h2>打包完成</h2>
              </div>
              <span class="pr-result-badge">{formatBytes(result.zipBytes)}</span>
            </header>
            <div class="pr-artifact-hero">
              <span class="pr-artifact-icon">ZIP</span>
              <div>
                <b>{project?.name || result.projectId} · dist.zip</b>
                <small title={result.zipPath}>{result.zipPath}</small>
              </div>
              <button class="pr-icon-btn" type="button" aria-label="复制 ZIP 路径" onClick={() => onCopy(result.zipPath)}>
                <CopyIcon />
              </button>
            </div>
            {result.sdk && (
              <div class="pr-artifact-hero">
                <span class="pr-artifact-icon">SDK</span>
                <div>
                  <b>{project?.name || result.projectId} · dist-portal-auth-sdk.zip</b>
                  <small title={result.sdk.path}>{result.sdk.path}</small>
                </div>
                <button class="pr-icon-btn" type="button" aria-label="复制 SDK ZIP 路径" onClick={() => onCopy(result.sdk!.path)}>
                  <CopyIcon />
                </button>
              </div>
            )}
            <div class="pr-facts">
              <div><span>产物目录</span><b title={result.distDir}>{result.distDir}</b></div>
              <div><span>分支 / 提交</span><b>{result.branch || '—'} · {result.commit || '—'}</b></div>
              <div><span>Node</span><b>{result.nodeVersion}</b></div>
              <div><span>耗时 / 条目</span><b>{formatDuration(result.durationMs)} · {result.zipEntries} 项</b></div>
            </div>
            {result.renamedFrom && result.renamedTo && (
              <p class="pr-result-line">目录改名：{result.renamedFrom} → {result.renamedTo}</p>
            )}
            {result.removed.length > 0 && <p class="pr-result-line">已清理：{result.removed.join('、')}</p>}
            {result.precleaned.length > 0 && <p class="pr-result-line">构建前清理：{result.precleaned.join('、')}</p>}
            {result.warnings.map((warning) => <p class="pr-result-line is-warn" key={warning}>{warning}</p>)}
            <div class="pr-result-actions">
              <button class="pr-btn pr-btn-primary" type="button" onClick={onNext}>下一步：发布</button>
              <button class="pr-btn pr-btn-ghost" type="button" onClick={onReveal}>
                <FolderIcon />
                打开所在文件夹
              </button>
              {result.logPath && <span title={result.logPath}>日志：{result.logPath}</span>}
            </div>
          </section>
        ) : existingArtifact ? (
          <section class="pr-card pr-result-card">
            <header class="pr-card-head">
              <div>
                <span class="pr-kicker">Existing artifact</span>
                <h2>已有一份可用产物</h2>
              </div>
              <span class="pr-result-badge">{formatBytes(existingArtifact.bytes)}</span>
            </header>
            <div class="pr-artifact-hero">
              <span class="pr-artifact-icon">ZIP</span>
              <div>
                <b>{project?.name || '当前项目'} · dist.zip</b>
                <small title={existingArtifact.path}>{existingArtifact.path}</small>
              </div>
              <button class="pr-icon-btn" type="button" aria-label="复制 ZIP 路径" onClick={() => onCopy(existingArtifact.path)}>
                <CopyIcon />
              </button>
            </div>
            {existingSdkArtifact && (
              <div class="pr-artifact-hero">
                <span class="pr-artifact-icon">SDK</span>
                <div>
                  <b>{project?.name || '当前项目'} · dist-portal-auth-sdk.zip</b>
                  <small title={existingSdkArtifact.path}>{existingSdkArtifact.path}</small>
                </div>
                <button class="pr-icon-btn" type="button" aria-label="复制 SDK ZIP 路径" onClick={() => onCopy(existingSdkArtifact.path)}>
                  <CopyIcon />
                </button>
              </div>
            )}
            <p class="pr-result-line">这份产物生成于 {formatClock(existingArtifact.at)}。可以直接发布，也可以重新打包。</p>
            {sdkRequired && project?.sdkState !== 'ready' && (
              <p class="pr-result-line is-warn">{sdkStateMessage(project?.sdkState)}</p>
            )}
            <div class="pr-result-actions">
              <button class="pr-btn pr-btn-primary" type="button" onClick={onNext}>下一步：发布</button>
              <button class="pr-btn pr-btn-ghost" type="button" onClick={onReveal}>
                <FolderIcon />
                打开所在文件夹
              </button>
            </div>
          </section>
        ) : (
          <section class="pr-card pr-empty-card">
            <div class="pr-empty">
              <b>还没有 dist.zip</b>
              <span>按上面的参数运行一次构建；完成后这里会显示产物、分支、提交和警告。</span>
              <button class="pr-btn pr-btn-primary" type="button" onClick={onBuild} disabled={!booted || !project?.exists || !preset || locked}>
                <PlayIcon />
                开始打包
              </button>
            </div>
          </section>
        )}
      </div>

      <aside class="pr-stage-side">
        <section class="pr-card pr-facts-card">
          <header class="pr-card-head">
            <div>
              <span class="pr-kicker">Run facts</span>
              <h2>本次运行</h2>
            </div>
          </header>
          <div class="pr-fact-list">
            <div><span>预设</span><b>{preset?.label || '—'}</b></div>
            <div><span>输出目录</span><b>dist/{renameTo || preset?.zipEnv || '—'}</b></div>
            <div><span>构建前清理</span><b>{preclean ? '是' : '否'}</b></div>
            <div><span>分支</span><b>{project?.branch || '—'}</b></div>
            <div><span>提交</span><b>{project?.commit || '—'}</b></div>
            <div><span>ZIP</span><b>{result ? formatBytes(result.zipBytes) : project?.zip ? formatBytes(project.zip.bytes) : '未生成'}</b></div>
            {sdkRequired && (
              <div><span>SDK ZIP</span><b>{result ? result.sdk ? formatBytes(result.sdk.bytes) : '未生成' : project?.sdkZip ? formatBytes(project.sdkZip.bytes) : '未生成'}</b></div>
            )}
          </div>
        </section>

        <section class="pr-card pr-check-card">
          <header class="pr-card-head">
            <div>
              <span class="pr-kicker">Output</span>
              <h2>产物检查</h2>
            </div>
            <span class={`pr-check-score ${checkPassed === checkTotal ? 'is-ok' : ''}`}>{checkPassed}/{checkTotal}</span>
          </header>
          <div class="pr-check-list">
            <div class={`pr-check-item ${mainReady ? 'is-ok' : 'is-warn'}`}>
              <span aria-hidden="true">{mainReady ? '✓' : '!'}</span>
              <div>
                <b>dist.zip 可发布</b>
                <small>{mainReady ? 'ZIP 已存在，可以进入发布站' : '完成一次打包后再进入发布站'}</small>
              </div>
            </div>
            {sdkRequired && (
              <div class={`pr-check-item ${sdkReady ? 'is-ok' : 'is-warn'}`}>
                <span aria-hidden="true">{sdkReady ? '✓' : '!'}</span>
                <div>
                  <b>SDK 包可同步发布</b>
                  <small>{sdkDetail}</small>
                </div>
              </div>
            )}
            <div class="pr-check-item is-neutral">
              <span aria-hidden="true">i</span>
              <div>
                <b>日志位置</b>
                <small>构建输出在底部运行日志中，发布日志在发布站切换查看。</small>
              </div>
            </div>
          </div>
        </section>
      </aside>
    </div>
  )
}
