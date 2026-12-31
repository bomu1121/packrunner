import { useEffect } from 'preact/hooks'
import type { DeployHistory, HistoryItem } from '../types'
import { formatBytes, formatClock, formatDuration, statusLabel } from './deploy-format'
import { IconCheck, IconClose, IconCopy, IconPackage, IconUpload } from './icons'

interface Props {
  open: boolean
  projectName: string
  buildHistory: HistoryItem[]
  deployHistory: DeployHistory[]
  loading: boolean
  onClose: () => void
  onCopy: (path: string) => void
}

export function RecordsDrawer({
  open,
  projectName,
  buildHistory,
  deployHistory,
  loading,
  onClose,
  onCopy,
}: Props) {
  useEffect(() => {
    if (!open) return
    function onKeydown(event: KeyboardEvent): void {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeydown)
    return () => window.removeEventListener('keydown', onKeydown)
  }, [open, onClose])

  if (!open) return null
  return (
    <div
      class="pr-overlay-layer"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <aside class="pr-side-sheet" role="dialog" aria-modal="true" aria-label="运行记录">
        <header class="pr-sheet-head">
          <div>
            <b>运行记录</b>
            <span>{projectName || '当前项目'} · 打包 {buildHistory.length} 次 · 部署 {deployHistory.length} 次</span>
          </div>
          <button class="wf-icon-btn pr-icon-btn" type="button" aria-label="关闭记录" title="关闭记录" onClick={onClose}>
            <IconClose />
          </button>
        </header>
        <div class="pr-sheet-body">
          <section class="pr-record-section">
            <header>
              <span class="pr-record-section-title"><IconPackage />打包记录</span>
              <span class="pr-count">{buildHistory.length}</span>
            </header>
            {buildHistory.length === 0 ? (
              <p class="pr-insp-note">还没有当前项目的打包记录。</p>
            ) : (
              <div class="pr-record-list">
                {buildHistory.map((item) => (
                  <article class="pr-record-row" key={item.id}>
                    <span class="pr-record-mark" aria-hidden="true"><IconCheck /></span>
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
                      class="wf-icon-btn pr-icon-btn"
                      type="button"
                      aria-label="复制 ZIP 路径"
                      title="复制 ZIP 路径"
                      onClick={() => onCopy(item.zipPath)}
                    >
                      <IconCopy />
                    </button>
                  </article>
                ))}
              </div>
            )}
          </section>

          <section class="pr-record-section">
            <header>
              <span class="pr-record-section-title"><IconUpload />部署记录</span>
              <span class="pr-count">{deployHistory.length}</span>
            </header>
            {loading && deployHistory.length === 0 && <p class="pr-insp-note">读取部署记录…</p>}
            {!loading && deployHistory.length === 0 && (
              <p class="pr-insp-note">还没有当前项目的部署记录。</p>
            )}
            {deployHistory.length > 0 && (
              <div class="pr-record-list">
                {deployHistory.map((item) => (
                  <article class="pr-record-row is-deploy" key={item.id}>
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
      </aside>
    </div>
  )
}
