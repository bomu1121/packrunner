import type { DeployHistory, HistoryItem } from '../types'
import { formatBytes, formatClock, formatDuration, statusLabel } from './deploy-format'
import { QuietLoad } from '../lib/quiet-load'

interface Props {
  buildHistory: HistoryItem[]
  deployHistory: DeployHistory[]
  loading: boolean
  onCopy: (path: string) => void
  onOpenRelease: () => void
}

function BuildIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d="M8 2.2 13 4v3.7c0 2.8-1.8 4.8-5 6.1-3.2-1.3-5-3.3-5-6.1V4z" />
      <path d="M6.2 4.8h3.6M6.2 7.1h3.6M6.2 9.4h2.1" />
    </svg>
  )
}

function ReleaseIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d="M3 13c.4-2.2 1.4-3.9 3.1-5.2" />
      <path d="M8.1 9.4 6.6 7.9c.9-2.8 3-4.4 6.1-4.6.2 3.1-.8 5.7-3.9 7.5z" />
      <path d="m6.9 10.7-1.8 1.9M9.4 10.1l1.8.2M7.1 7.6l.1-1.8" />
    </svg>
  )
}

function CopyIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <rect x="5" y="5" width="8" height="8" rx="1.5" />
      <path d="M3 10.5V4.5A1.5 1.5 0 0 1 4.5 3h6" />
    </svg>
  )
}

function EmptyRecordsIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 4.5h14A1.5 1.5 0 0 1 20.5 6v10a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 16V6A1.5 1.5 0 0 1 5 4.5z" />
      <path d="M3.5 9h17M8 13h3M14.5 13h1.5" />
    </svg>
  )
}

export function DeployRecordsView({
  buildHistory,
  deployHistory,
  loading,
  onCopy,
  onOpenRelease,
}: Props) {
  return (
    <div class="pr-records-layout">
      <section class="pr-records-overview" aria-label="记录概览">
        <div class="pr-overview-item">
          <span class="pr-overview-icon"><BuildIcon /></span>
          <div>
            <small>打包记录</small>
            <b>{buildHistory.length}<em> 次</em></b>
            <span>{buildHistory[0] ? `最近 ${formatClock(buildHistory[0].at)}` : '还没有打包记录'}</span>
          </div>
        </div>
        <div class="pr-overview-item">
          <span class="pr-overview-icon"><ReleaseIcon /></span>
          <div>
            <small>部署记录</small>
            <b>{deployHistory.length}<em> 次</em></b>
            <span>{deployHistory[0] ? `最近 ${formatClock(deployHistory[0].at)}` : '还没有部署记录'}</span>
          </div>
        </div>
      </section>

      <div class="pr-records-grid">
        <section class="pr-card pr-records-card">
          <header class="pr-card-head">
            <div>
              <span class="pr-kicker">构建历史</span>
              <h2>打包记录</h2>
            </div>
            <div class="pr-card-tools">
              <span class="pr-card-icon"><BuildIcon /></span>
              <span class="pr-count">{buildHistory.length}</span>
            </div>
          </header>
          {buildHistory.length === 0 ? (
            <div class="pr-empty">
              <span class="pr-empty-icon"><EmptyRecordsIcon /></span>
              <b>还没有当前项目的打包记录</b>
              <span>完成一次打包后，这里会显示产物、分支、提交和耗时。</span>
              <button class="pr-btn" type="button" onClick={onOpenRelease}>去发布站</button>
            </div>
          ) : (
            <div class="pr-record-list">
              {buildHistory.map((item) => (
                <article class="pr-record-row" key={item.id}>
                  <span class="pr-record-mark is-ok" aria-hidden="true">✓</span>
                  <div class="pr-record-main">
                    <b>{item.presetLabel}</b>
                    <small title={item.branch}>
                      {item.branch || '无分支'} · {item.commit || '无提交'} · {formatDuration(item.durationMs)} · {item.zipEntries} 项
                      {item.sdkBytes ? ` · SDK ${formatBytes(item.sdkBytes)}` : ''}
                    </small>
                  </div>
                  <div class="pr-record-side">
                    <b>{formatBytes(item.zipBytes)}</b>
                    <small>{formatClock(item.at)}</small>
                  </div>
                  <button
                    class="pr-icon-btn pr-record-action"
                    type="button"
                    aria-label="复制 ZIP 路径"
                    title="复制 ZIP 路径"
                    onClick={() => onCopy(item.zipPath)}
                  >
                    <CopyIcon />
                  </button>
                </article>
              ))}
            </div>
          )}
        </section>

        <section class="pr-card pr-records-card">
          <header class="pr-card-head">
            <div>
              <span class="pr-kicker">发布历史</span>
              <h2>部署记录</h2>
            </div>
            <div class="pr-card-tools">
              <span class="pr-card-icon"><ReleaseIcon /></span>
              <span class="pr-count">{deployHistory.length}</span>
            </div>
          </header>
          {loading && !deployHistory.length && <QuietLoad label="读取部署记录…" compact />}
          {!loading && deployHistory.length === 0 && (
            <div class="pr-empty">
              <span class="pr-empty-icon"><EmptyRecordsIcon /></span>
              <b>还没有当前项目的部署记录</b>
            <span>发布成功或失败后，这里会保留状态、耗时和结果。</span>
              <button class="pr-btn" type="button" onClick={onOpenRelease}>去发布站</button>
            </div>
          )}
          {deployHistory.length > 0 && (
            <div class="pr-record-list">
              {deployHistory.map((item) => (
                <article class="pr-record-row" key={item.id}>
                  <span class={`pr-status is-${item.status}`}>{statusLabel(item.status)}</span>
                  <div class="pr-record-main">
                    <b>{item.targetName}</b>
                    <small>{formatClock(item.at)} · {formatDuration(item.durationMs)} · {item.remoteRoot}</small>
                    {item.sdkRemoteRoot && (
                      <small>SDK · {item.sdkRemoteRoot}{item.sdkZipBytes ? ` · ${formatBytes(item.sdkZipBytes)}` : ''}</small>
                    )}
                    {item.error && <em title={item.error}>{item.error}</em>}
                  </div>
                  <div class="pr-record-side">
                    <b>{formatBytes(item.zipBytes)}</b>
                    <small>{item.sha256 ? `SHA ${item.sha256.slice(0, 8)}` : '—'}</small>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
