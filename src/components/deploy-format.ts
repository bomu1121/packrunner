export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${bytes} B`
}

export function formatClock(ms: number): string {
  if (!ms) return '—'
  const date = new Date(ms)
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

export function formatDuration(ms: number): string {
  if (ms < 1000) return `${Math.max(0, Math.round(ms))} ms`
  const seconds = Math.round(ms / 1000)
  if (seconds < 60) return `${seconds}s`
  return `${Math.floor(seconds / 60)}m ${seconds % 60}s`
}

export function statusLabel(status: string): string {
  switch (status) {
    case 'success':
      return '成功'
    case 'failed':
      return '失败'
    case 'cancelled':
      return '已取消'
    case 'rollback':
      return '已回滚'
    case 'rollbackFailed':
      return '回滚失败'
    default:
      return status || '未知'
  }
}

export function deployStageLabel(stage: string): string {
  switch (stage) {
    case 'prepare':
      return '检查包'
    case 'preflight':
      return '远端预检'
    case 'connect':
      return '连接 SSH'
    case 'auth':
      return '认证'
    case 'upload':
      return '上传'
    case 'verify':
      return '校验'
    case 'extract':
      return '解压'
    case 'backup':
      return '备份'
    case 'switch':
      return '切换'
    case 'script':
      return '脚本'
    case 'cleanup':
      return '收尾'
    case 'done':
      return '完成'
    case 'error':
      return '失败'
    default:
      return stage || '发布'
  }
}
