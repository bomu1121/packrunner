import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import * as client from '../lib/client'
import { ConfirmDialog, type ConfirmRequest } from './ConfirmDialog'
import { DeployRecordsView } from './DeployRecordsView'
import { DeployReleaseView } from './DeployReleaseView'
import { DeployTargetDrawer } from './DeployTargetDrawer'
import {
  asDeployProjectId,
  copiedTargetName,
  defaultRemoteRootForProject,
  deployProjectLabel,
  targetMatchesProject,
  targetMismatchText,
} from './deploy-project'
import { deployStageLabel, formatBytes, formatClock } from './deploy-format'
import { EMPTY_FORM, formFromTarget, targetInput, type DeployForm } from './deploy-form'
import type {
  BuildResult,
  DeployActivity,
  DeployHistory,
  DeployProgress,
  DeployResult,
  DeployState,
  DeployTarget,
  HistoryItem,
  PackProject,
} from '../types'

interface Props {
  project?: PackProject
  result: BuildResult | null
  disabled: boolean
  mode: 'release' | 'records'
  visible: boolean
  buildHistory: HistoryItem[]
  clearLogsSignal: number
  onActivity: (activity: DeployActivity) => void
  onStateChange: (state: DeployState) => void
  onOpenRecords: () => void
  onOpenRelease: () => void
}

function errorText(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause)
}

function sdkStateLabel(state?: string): string {
  switch (state) {
    case 'ready':
      return 'SDK 包已同步，可与主包一起发布'
    case 'stale':
      return 'SDK 包已过期，请重新运行 193 预设'
    case 'missing':
      return 'SDK 目录不存在，请重新运行 193 预设'
    case 'none':
      return '缺少 SDK 包，请用 193 预设打包'
    default:
      return 'SDK 状态未知'
  }
}

type PendingConfirm = ConfirmRequest & { run: () => Promise<void> }

export function DeployPanel({
  project,
  result,
  disabled,
  mode,
  visible,
  buildHistory,
  clearLogsSignal,
  onActivity,
  onStateChange,
  onOpenRecords,
  onOpenRelease,
}: Props) {
  const [state, setState] = useState<DeployState>({ targets: [], history: [] })
  const [targetId, setTargetId] = useState('')
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState<DeployForm>({ ...EMPTY_FORM })
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [probing, setProbing] = useState(false)
  const [running, setRunning] = useState(false)
  const [rollingBack, setRollingBack] = useState('')
  const [progress, setProgress] = useState<DeployProgress>({ stage: '', percent: 0, message: '' })
  const [logs, setLogs] = useState<string[]>([])
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [resultInfo, setResultInfo] = useState<DeployResult | null>(null)
  const [confirmRequest, setConfirmRequest] = useState<PendingConfirm | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const consoleRef = useRef<HTMLDivElement | null>(null)
  const firstFieldRef = useRef<HTMLInputElement | null>(null)
  const clearSignalRef = useRef(clearLogsSignal)
  const lastProjectIdRef = useRef<string | undefined>(project?.id)

  const target = useMemo(
    () => {
      const selected = state.targets.find((item) => item.id === targetId)
      if (selected) return selected
      return state.targets.find((item) => targetMatchesProject(project?.id, item)) || state.targets[0]
    },
    [project?.id, state.targets, targetId],
  )
  const projectDeployHistory = state.history.filter((item) => item.projectId === project?.id)
  const projectBuildHistory = buildHistory.filter((item) => item.projectId === project?.id)
  const latestDeploy = projectDeployHistory[0]
  const busy = running || saving || probing || Boolean(rollingBack)
  const percent = Math.max(0, Math.min(100, progress.percent || 0))
  const sdkRequired = project?.id === 'computing'
  const sdkReady = project?.sdkState === 'ready'
  const targetCompatible = targetMatchesProject(project?.id, target)
  const builtFiles = result && project && result.projectId === project.id ? result.zipEntries : null
  const preflight = [
    {
      label: '项目与主包已就绪',
      detail: !project?.exists
        ? '项目目录不存在，请先在准备站检查固定路径'
        : project.zip
          ? `${formatBytes(project.zip.bytes)} · ${formatClock(project.zip.modifiedMs)}`
          : '需要先生成 dist.zip',
      ok: Boolean(project?.exists && project.zip),
    },
    ...(sdkRequired
      ? [{
          label: 'SDK 包已同步',
          detail: sdkReady && project?.sdkZip
            ? `${formatBytes(project.sdkZip.bytes)} · ${formatClock(project.sdkZip.modifiedMs)}`
            : sdkStateLabel(project?.sdkState),
          ok: sdkReady,
        }]
      : []),
    {
      label: '部署目标已选择',
      detail: target ? `${target.name} · ${target.username}@${target.host}` : '还没有可用的 SSH 目标',
      ok: Boolean(target),
    },
    {
      label: '目标所属项目匹配',
      detail: target
        ? targetCompatible
          ? target.projectId
            ? `${deployProjectLabel(target.projectId)}目标`
            : '旧目标未绑定，按管理端兼容'
          : targetMismatchText(project?.id, target)
        : '选择或新增匹配当前项目的目标',
      ok: Boolean(target) && targetCompatible,
    },
    {
      label: '主机指纹已保存',
      detail: target?.hostKeyFingerprint ? 'SHA256 指纹已绑定' : '点击读取主机指纹后保存',
      ok: Boolean(target?.hostKeyFingerprint),
    },
    {
      label: '远端目录已配置',
      detail: target?.remoteRoot || '需要填写远端发布目录',
      ok: Boolean(target?.remoteRoot),
    },
  ]
  const preflightOk = preflight.filter((item) => item.ok).length
  const canDeploy = Boolean(!busy && !disabled && preflightOk === preflight.length)

  useEffect(() => {
    void refresh()
  }, [])

  useEffect(() => {
    const element = consoleRef.current
    if (element) element.scrollTop = element.scrollHeight
  }, [logs.length])

  useEffect(() => {
    const projectChanged = lastProjectIdRef.current !== project?.id
    lastProjectIdRef.current = project?.id
    if (!state.targets.length) {
      if (targetId) setTargetId('')
      return
    }
    const selected = state.targets.find((item) => item.id === targetId)
    if (selected && !projectChanged) return
    const compatible = state.targets.find((item) => targetMatchesProject(project?.id, item))
    const nextId = compatible?.id || selected?.id || state.targets[0]?.id || ''
    if (nextId !== targetId) setTargetId(nextId)
  }, [project?.id, state.targets, targetId])

  useEffect(() => {
    onStateChange(state)
  }, [state, onStateChange])

  useEffect(() => {
    onActivity({
      running: running || Boolean(rollingBack),
      progress,
      logs,
      result: resultInfo,
    })
  }, [running, rollingBack, progress, logs, resultInfo, onActivity])

  useEffect(() => {
    if (clearLogsSignal === clearSignalRef.current) return
    clearSignalRef.current = clearLogsSignal
    if (!running) setLogs([])
  }, [clearLogsSignal, running])

  useEffect(() => {
    if (!editing) return
    const timer = window.setTimeout(() => firstFieldRef.current?.focus(), 40)
    function onKeydown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !busy) {
        event.preventDefault()
        setEditing(false)
      }
    }
    window.addEventListener('keydown', onKeydown)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('keydown', onKeydown)
    }
  }, [editing, busy])

  async function refresh(): Promise<void> {
    setLoading(true)
    setError('')
    try {
      const next = await client.readDeployState()
      setState(next)
      setTargetId((current) => {
        if (next.targets.some((item) => item.id === current)) return current
        const compatible = next.targets.find((item) => targetMatchesProject(project?.id, item))
        return compatible?.id || next.targets[0]?.id || ''
      })
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setLoading(false)
    }
  }

  function openNew(): void {
    const defaultProjectId: DeployForm['projectId'] =
      project?.id === 'computing' ? 'computing' : project?.id === 'admin' ? 'admin' : ''
    setEditing(true)
    setForm({
      ...EMPTY_FORM,
      projectId: defaultProjectId,
      remoteRoot: defaultRemoteRootForProject(defaultProjectId),
      zipPrefix: defaultProjectId === 'admin' ? 'dist/test' : '',
    })
    setError('')
  }

  function openEdit(item: DeployTarget): void {
    setEditing(true)
    setForm(formFromTarget(item))
    setError('')
  }

  function update<K extends keyof DeployForm>(key: K, value: DeployForm[K]): void {
    setForm((current) => ({ ...current, [key]: value }))
  }

  function closeEditor(): void {
    if (busy) return
    setEditing(false)
    setError('')
  }

  async function copyPath(path: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(path)
      setNotice('路径已复制')
      window.setTimeout(() => setNotice(''), 1500)
    } catch {
      setNotice(path)
    }
  }

  async function probe(): Promise<void> {
    setProbing(true)
    setError('')
    try {
      const next = await client.probeDeployHost(targetInput(form))
      if (!next.hostKeyFingerprint) throw new Error('服务器没有返回主机指纹')
      update('hostKeyFingerprint', next.hostKeyFingerprint)
      setNotice(`已读取主机指纹 · ${next.hostKeyAlgorithm || 'SSH'}`)
      window.setTimeout(() => setNotice(''), 2600)
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setProbing(false)
    }
  }

  async function saveTarget(): Promise<void> {
    setSaving(true)
    setError('')
    try {
      const saved = await client.saveDeployTarget(targetInput(form))
      setEditing(false)
      setTargetId(saved.id)
      await refresh()
      setNotice(`已保存 ${saved.name}`)
      window.setTimeout(() => setNotice(''), 2200)
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setSaving(false)
    }
  }

  async function duplicateTarget(): Promise<void> {
    if (!target || busy) return
    setSaving(true)
    setError('')
    try {
      const duplicateProjectId = asDeployProjectId(target.projectId) ?? asDeployProjectId(project?.id)
      const duplicateName = copiedTargetName(target.name, duplicateProjectId)
      const copy = await client.duplicateDeployTarget({
        sourceId: target.id,
        name: duplicateName,
        projectId: duplicateProjectId,
        remoteRoot: targetMatchesProject(duplicateProjectId ?? undefined, target)
          ? target.remoteRoot
          : defaultRemoteRootForProject(duplicateProjectId),
        zipPrefix: duplicateProjectId === 'computing' ? null : target.zipPrefix,
      })
      await refresh()
      setTargetId(copy.id)
      openEdit(copy)
      setNotice('已复制目标，请核对所属项目和远端目录后保存')
      window.setTimeout(() => setNotice(''), 2600)
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setSaving(false)
    }
  }

  async function duplicateForCurrentProject(): Promise<void> {
    if (!project || !target || busy) return
    setSaving(true)
    setError('')
    try {
      const copy = await client.duplicateDeployTarget({
        sourceId: target.id,
        name: copiedTargetName(target.name, project.id),
        projectId: project.id === 'computing' ? 'computing' : 'admin',
        remoteRoot: targetMatchesProject(project.id, target)
          ? target.remoteRoot
          : defaultRemoteRootForProject(project.id),
        zipPrefix: project.id === 'computing' ? null : target.zipPrefix,
      })
      await refresh()
      setTargetId(copy.id)
      openEdit(copy)
      setNotice(`已创建${deployProjectLabel(project.id)}目标，确认远端目录后保存`)
      window.setTimeout(() => setNotice(''), 2600)
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setSaving(false)
    }
  }

  function deleteTarget(): void {
    if (!form.id) return
    const snapshot = { ...form }
    setConfirmRequest({
      title: `删除部署目标「${form.name || form.host}」？`,
      detail: '凭据也会一起删除；远端目录和部署记录不受影响。',
      confirmLabel: '删除目标',
      tone: 'danger',
      run: async () => {
        setSaving(true)
        setError('')
        try {
          await client.deleteDeployTarget(snapshot.id)
          setEditing(false)
          setForm({ ...EMPTY_FORM })
          await refresh()
          setNotice('部署目标已删除')
          window.setTimeout(() => setNotice(''), 2200)
        } catch (cause) {
          setError(errorText(cause))
        } finally {
          setSaving(false)
        }
      },
    })
  }

  function onProgress(next: DeployProgress): void {
    if (next.stage === 'stdout' || next.stage === 'stderr') {
      setLogs((current) => {
        const rows = [...current, next.message]
        return rows.length > 1200 ? rows.slice(-1200) : rows
      })
      setProgress((current) => ({ ...current, percent: Math.max(current.percent, next.percent) }))
      return
    }
    setProgress(next)
    if (next.message) {
      setLogs((current) => {
        const line = `[${deployStageLabel(next.stage)}] ${next.message}`
        if (current[current.length - 1] === line) return current
        const rows = [...current, line]
        return rows.length > 1200 ? rows.slice(-1200) : rows
      })
    }
  }

  async function deploy(): Promise<void> {
    if (!project || !target || !canDeploy) return
    const controller = new AbortController()
    abortRef.current = controller
    setRunning(true)
    setError('')
    setResultInfo(null)
    setLogs([])
    setProgress({ stage: 'prepare', percent: 0, message: '准备部署' })
    try {
      const next = await client.runDeploy(
        { projectId: project.id, targetId: target.id },
        onProgress,
        controller.signal,
      )
      setResultInfo(next)
      if (next.log?.length) setLogs(next.log)
      await refresh()
      setNotice(`已发布到 ${target.name}`)
      window.setTimeout(() => setNotice(''), 2600)
    } catch (cause) {
      const message = errorText(cause)
      if (message.includes('已取消') || controller.signal.aborted) {
        setProgress({ stage: 'cancelled', percent: 0, message: '已取消' })
      } else {
        setError(message)
      }
      await refresh().catch(() => undefined)
    } finally {
      setRunning(false)
      abortRef.current = null
    }
  }

  function cancel(): void {
    abortRef.current?.abort()
    setProgress((current) => ({ ...current, stage: 'cleanup', message: '正在取消…' }))
  }

  function rollback(item: DeployHistory): void {
    setConfirmRequest({
      title: `回滚到 ${formatClock(item.at)} 的上一版？`,
      detail: item.remoteRoot,
      confirmLabel: '回滚',
      tone: 'danger',
      run: () => performRollback(item),
    })
  }

  async function performRollback(item: DeployHistory): Promise<void> {
    const controller = new AbortController()
    setRollingBack(item.id)
    setError('')
    setLogs([])
    setProgress({ stage: 'connect', percent: 0, message: '准备回滚' })
    try {
      const next = await client.rollbackDeploy(
        { targetId: item.targetId, historyId: item.id },
        onProgress,
        controller.signal,
      )
      setResultInfo(next)
      if (next.log?.length) setLogs(next.log)
      setTargetId(item.targetId)
      await refresh()
      setNotice('回滚完成')
      window.setTimeout(() => setNotice(''), 2400)
    } catch (cause) {
      setError(errorText(cause))
      await refresh().catch(() => undefined)
    } finally {
      setRollingBack('')
    }
  }

  function runConfirm(): void {
    const current = confirmRequest
    if (!current) return
    setConfirmRequest(null)
    void current.run()
  }

  return (
    <section class={`pr-deploy-station is-${mode}`} hidden={!visible}>
      {notice && <div class="pr-deploy-notice">{notice}</div>}
      {error && (
        <div class="pr-alert pr-deploy-error" role="alert">
          <b>部署操作失败</b>
          <span>{error}</span>
          <button type="button" onClick={() => setError('')}>关闭</button>
        </div>
      )}

      {mode === 'release' ? (
        <DeployReleaseView
          project={project}
          target={target}
          targets={state.targets}
          busy={busy}
          running={running}
          percent={percent}
          progress={progress}
          builtFiles={builtFiles}
          latestDeploy={latestDeploy}
          loading={loading}
          canDeploy={canDeploy}
          preflight={preflight}
          preflightOk={preflightOk}
          onTargetChange={setTargetId}
          onNew={openNew}
          onDuplicate={() => void duplicateTarget()}
          onCreateProjectTarget={() => void duplicateForCurrentProject()}
          onEdit={() => target && openEdit(target)}
          onRefresh={() => void refresh()}
          onDeploy={() => void deploy()}
          onCancel={cancel}
          onOpenRecords={onOpenRecords}
        />
      ) : (
        <DeployRecordsView
          buildHistory={projectBuildHistory}
          deployHistory={projectDeployHistory}
          loading={loading}
          busy={busy}
          rollingBack={rollingBack}
          onCopy={(path) => void copyPath(path)}
          onRollback={(item) => void rollback(item)}
          onOpenRelease={onOpenRelease}
        />
      )}

      <DeployTargetDrawer
        open={editing}
        form={form}
        busy={busy}
        probing={probing}
        saving={saving}
        firstFieldRef={firstFieldRef}
        onUpdate={update}
        onClose={closeEditor}
        onProbe={() => void probe()}
        onSave={() => void saveTarget()}
        onDelete={() => void deleteTarget()}
      />

      <ConfirmDialog
        request={confirmRequest}
        onCancel={() => setConfirmRequest(null)}
        onConfirm={runConfirm}
      />
    </section>
  )
}
