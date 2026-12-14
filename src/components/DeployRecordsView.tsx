import type { DeployHistory, HistoryItem } from '../types'
import { formatBytes, formatClock, formatDuration, statusLabel } from './deploy-format'
import { QuietLoad } from '../lib/quiet-load'

interface Props {
  buildHistory: HistoryItem[]
  deployHistory: DeployHistory[]
  loading: boolean
  busy: boolean
  rollingBack: string
  onCopy: (path: string) => void
  onRollback: (item: DeployHistory) => void
  onOpenRelease: () => void
}

export function DeployRecordsView({
  buildHistory,
  deployHistory,
  loading,
  busy,
  rollingBack,
  onCopy,
  onRollback,
  onOpenRelease,
}: Props) {
  return (
    <div class="pr-records-layout">
      <section class="pr-card pr-records-card">
        <header class="pr-card-head">
          <div>
            <span class="pr-kicker">Builds</span>
            <h2>打包记录</h2>
          </div>
          <span class="pr-count">{buildHistory.length}</span>
        </header>
        {buildHistory.length === 0 ? (
          <div class="pr-empty">
            <b>还没有当前项目的打包记录</b>
            <span>完成一次打包后，这里会显示产物、分支、提交和耗时。</span>
            <button class="pr-btn" type="button" onClick={onOpenRelease}>去发布站</button>
          </div>
        ) : (
          <div class="pr-record-list">
            {buildHistory.map((item) => (
              <div class="pr-record-row" key={item.id}>
                <span class="pr-record-mark is-ok" aria-hidden="true">✓</span>
                <div class="pr-record-main">
                  <b>{item.presetLabel}</b>
                  <small>
                    {item.branch || '无分支'} · {item.commit || '无提交'} · {formatDuration(item.durationMs)} · {item.zipEntries} 项
                    {item.sdkBytes ? ` · SDK ${formatBytes(item.sdkBytes)}` : ''}
                  </small>
                </div>
                <span class="pr-record-size">{formatBytes(item.zipBytes)}</span>
                <span class="pr-record-time">{formatClock(item.at)}</span>
                <button class="pr-btn pr-btn-ghost pr-btn-sm" type="button" onClick={() => onCopy(item.zipPath)}>复制路径</button>
              </div>
            ))}
          </div>
        )}
      </section>

      <section class="pr-card pr-records-card">
        <header class="pr-card-head">
          <div>
            <span class="pr-kicker">Releases</span>
            <h2>部署记录</h2>
          </div>
          <span class="pr-count">{deployHistory.length}</span>
        </header>
        {loading && !deployHistory.length && <QuietLoad label="读取部署记录…" compact />}
        {!loading && deployHistory.length === 0 && (
          <div class="pr-empty">
            <b>还没有当前项目的部署记录</b>
            <span>发布成功或失败后，这里会保留状态、耗时和回滚入口。</span>
            <button class="pr-btn" type="button" onClick={onOpenRelease}>去发布站</button>
          </div>
        )}
        {deployHistory.length > 0 && (
          <div class="pr-record-list">
            {deployHistory.map((item) => (
              <div class="pr-record-row" key={item.id}>
                <span class={`pr-status is-${item.status}`}>{statusLabel(item.status)}</span>
                <div class="pr-record-main">
                  <b>{item.targetName}</b>
                  <small>{formatClock(item.at)} · {formatDuration(item.durationMs)} · {item.remoteRoot}</small>
                  {item.sdkRemoteRoot && (
                    <small>SDK · {item.sdkRemoteRoot}{item.sdkZipBytes ? ` · ${formatBytes(item.sdkZipBytes)}` : ''}</small>
                  )}
                  {item.error && <em title={item.error}>{item.error}</em>}
                </div>
                <span class="pr-record-size">{formatBytes(item.zipBytes)}</span>
                <span class="pr-record-time">{item.sha256 ? `SHA ${item.sha256.slice(0, 8)}` : '—'}</span>
                <button
                  class="pr-btn pr-btn-ghost pr-btn-sm"
                  type="button"
                  onClick={() => onRollback(item)}
                  disabled={busy || !item.backupPath || !['success', 'rollback'].includes(item.status)}
                >
                  {rollingBack === item.id ? '回滚中…' : '回滚'}
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
