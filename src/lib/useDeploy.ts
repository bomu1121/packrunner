import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import * as client from './client'
import type { ConfirmRequest } from '../components/ConfirmDialog'
import {
  asDeployProjectId,
  copiedTargetName,
  defaultTargetForPreset,
  defaultRemoteRootForProject,
  deployProjectLabel,
  targetMatchesProject,
  targetMismatchText,
} from '../components/deploy-project'
import { deployStageLabel, formatBytes, formatClock } from '../components/deploy-format'
import { EMPTY_FORM, formFromTarget, targetInput, type DeployForm } from '../components/deploy-form'
import type {
  DeployHistory,
  DeployProgress,
  DeployResult,
  DeployState,
  DeployTarget,
  PackProject,
} from '../types'

export interface PreflightItem {
  label: string
  detail: string
  ok: boolean
}

export type PendingConfirm = ConfirmRequest & { run: () => Promise<void> }

export interface DeployTask {
  project: PackProject
  target: DeployTarget
}

export interface DeployedItem extends DeployTask {
  result: DeployResult
}

export interface DeployFailure extends DeployTask {
  message: string
  cancelled: boolean
}

export interface DeployBatchOutcome {
  completed: DeployedItem[]
  failed: DeployFailure | null
}

export interface DeployBatchState {
  total: number
  index: number
  currentProjectId: string
  currentTargetId: string
  currentLabel: string
  completedTargetIds: string[]
}

const ALL_TARGETS = () => true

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
    case 'not-required':
    case 'not-applicable':
      return '当前预设不需要 SDK 包'
    default:
      return 'SDK 状态未知'
  }
}

export function useDeploy(
  project: PackProject | undefined,
  presetId: string | undefined,
  disabled: boolean,
  targetFilter: (target: DeployTarget) => boolean = ALL_TARGETS,
) {
  const [state, setState] = useState<DeployState>({ targets: [], history: [] })
  const [targetId, setTargetId] = useState('')
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState<DeployForm>({ ...EMPTY_FORM })
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [probing, setProbing] = useState(false)
  const [running, setRunning] = useState(false)
  const [progress, setProgress] = useState<DeployProgress>({ stage: '', percent: 0, message: '' })
  const [logs, setLogs] = useState<string[]>([])
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [resultInfo, setResultInfo] = useState<DeployResult | null>(null)
  const [batch, setBatch] = useState<DeployBatchState | null>(null)
  const [confirmRequest, setConfirmRequest] = useState<PendingConfirm | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const runningRef = useRef(false)
  const firstFieldRef = useRef<HTMLInputElement | null>(null)
  const lastProjectIdRef = useRef<string | undefined>(project?.id)
  const lastPresetIdRef = useRef<string | undefined>(presetId)

  const targets = useMemo(
    () => state.targets.filter((item) => targetFilter(item)),
    [state.targets, targetFilter],
  )

  const target = useMemo(() => {
    const selected = targets.find((item) => item.id === targetId)
    if (selected) return selected
    return defaultTargetForPreset(project?.id, presetId, targets) || targets[0]
  }, [presetId, project?.id, targets, targetId])

  const projectDeployHistory = useMemo(
    () => state.history.filter((item) => item.projectId === project?.id),
    [state.history, project?.id],
  )
  const latestDeploy: DeployHistory | undefined = projectDeployHistory[0]
  const busy = running || saving || probing
  const percent = Math.max(0, Math.min(100, progress.percent || 0))
  const sdkRequired = Boolean(project?.sdkRequired)
  const sdkReady = project?.sdkState === 'ready'
  const targetCompatible = targetMatchesProject(project?.id, target)

  const preflight: PreflightItem[] = [
    {
      label: '项目与主包已就绪',
      detail: !project?.exists
        ? '项目目录不存在，请先检查固定路径'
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
          ok: sdkReady && Boolean(project?.sdkZip),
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

  useEffect(() => {
    void refresh()
  }, [])

  useEffect(() => {
    const projectChanged = lastProjectIdRef.current !== project?.id
    const presetChanged = lastPresetIdRef.current !== presetId
    lastProjectIdRef.current = project?.id
    lastPresetIdRef.current = presetId
    if (!targets.length) {
      if (targetId) setTargetId('')
      return
    }
    const selected = targets.find((item) => item.id === targetId)
    if (selected && (!project?.id || targetMatchesProject(project.id, selected))) return
    if (selected && !projectChanged && !presetChanged) return
    const compatible = defaultTargetForPreset(project?.id, presetId, targets)
    const nextId = compatible?.id || selected?.id || targets[0]?.id || ''
    if (nextId !== targetId) setTargetId(nextId)
  }, [presetId, project?.id, targets, targetId])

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

  function flashNotice(text: string, ms = 2200): void {
    setNotice(text)
    window.setTimeout(() => setNotice((current) => (current === text ? '' : current)), ms)
  }

  async function refresh(): Promise<void> {
    setLoading(true)
    setError('')
    try {
      const next = await client.readDeployState()
      setState(next)
      const visible = next.targets.filter((item) => targetFilter(item))
      setTargetId((current) => {
        const selected = visible.find((item) => item.id === current)
        if (selected && (!project?.id || targetMatchesProject(project.id, selected))) return current
        if (selected && !project?.id) return current
        const compatible = defaultTargetForPreset(project?.id, presetId, visible)
        return compatible?.id || selected?.id || visible[0]?.id || ''
      })
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setLoading(false)
    }
  }

  function openNew(): void {
    const defaultProjectId: DeployForm['projectId'] = asDeployProjectId(project?.id) ?? ''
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
      flashNotice('路径已复制', 1500)
    } catch {
      flashNotice(path, 1800)
    }
  }

  async function probe(): Promise<void> {
    setProbing(true)
    setError('')
    try {
      const next = await client.probeDeployHost(targetInput(form))
      if (!next.hostKeyFingerprint) throw new Error('服务器没有返回主机指纹')
      update('hostKeyFingerprint', next.hostKeyFingerprint)
      flashNotice(`已读取主机指纹 · ${next.hostKeyAlgorithm || 'SSH'}`, 2600)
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
      if (targetFilter(saved)) setTargetId(saved.id)
      await refresh()
      flashNotice(`已保存 ${saved.name}`)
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
        zipPrefix: duplicateProjectId === 'computing' || duplicateProjectId === 'portal' ? null : target.zipPrefix,
      })
      await refresh()
      setTargetId(copy.id)
      openEdit(copy)
      flashNotice('已复制目标，请核对所属项目和远端目录后保存', 2600)
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setSaving(false)
    }
  }

  async function duplicateForCurrentProject(): Promise<void> {
    if (!project || !target || busy) return
    const targetProjectId = asDeployProjectId(project.id)
    if (!targetProjectId) {
      setError(`当前项目不支持绑定部署目标：${project.id}`)
      return
    }
    setSaving(true)
    setError('')
    try {
      const copy = await client.duplicateDeployTarget({
        sourceId: target.id,
        name: copiedTargetName(target.name, project.id),
        projectId: targetProjectId,
        remoteRoot: targetMatchesProject(project.id, target)
          ? target.remoteRoot
          : defaultRemoteRootForProject(project.id),
        zipPrefix: project.id === 'computing' || project.id === 'portal' ? null : target.zipPrefix,
      })
      await refresh()
      setTargetId(copy.id)
      openEdit(copy)
      flashNotice(`已创建${deployProjectLabel(project.id)}目标，确认远端目录后保存`, 2600)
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
          flashNotice('部署目标已删除')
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

  function appendLog(line: string): void {
    setLogs((current) => {
      const rows = [...current, line]
      return rows.length > 1200 ? rows.slice(-1200) : rows
    })
  }

  async function runDeployQueue(tasks: DeployTask[], batchMode: boolean): Promise<DeployBatchOutcome> {
    const completed: DeployedItem[] = []
    let failed: DeployFailure | null = null
    if (!tasks.length) return { completed, failed }
    if (runningRef.current || saving || probing || disabled) return { completed, failed }

    const controller = new AbortController()
    abortRef.current = controller
    runningRef.current = true
    setRunning(true)
    setError('')
    setResultInfo(null)
    setBatch(null)
    setLogs([])
    setProgress({
      stage: 'prepare',
      percent: 0,
      message: batchMode ? `准备串行发布 ${tasks.length} 个项目` : '准备部署',
    })
    try {
      for (let index = 0; index < tasks.length; index += 1) {
        const task = tasks[index]
        const label = `${task.project.name} → ${task.target.name}`
        if (batchMode) {
          setBatch({
            total: tasks.length,
            index: index + 1,
            currentProjectId: task.project.id,
            currentTargetId: task.target.id,
            currentLabel: label,
            completedTargetIds: completed.map((item) => item.target.id),
          })
          appendLog(`\n=== [${index + 1}/${tasks.length}] ${label} ===`)
        }
        setProgress({
          stage: 'prepare',
          percent: 0,
          message: batchMode ? `(${index + 1}/${tasks.length}) ${label}` : '准备部署',
        })
        try {
          const next = await client.runDeploy(
            { projectId: task.project.id, targetId: task.target.id },
            onProgress,
            controller.signal,
          )
          setResultInfo(next)
          completed.push({ ...task, result: next })
          if (!batchMode && next.log?.length) setLogs(next.log)
          if (batchMode) appendLog(`[完成] ${label}`)
        } catch (cause) {
          const message = errorText(cause)
          const cancelled = message.includes('已取消') || controller.signal.aborted
          failed = { ...task, message, cancelled }
          if (cancelled) {
            setProgress({ stage: 'cancelled', percent: 0, message: '已取消' })
          } else {
            appendLog(`[失败] ${label} · ${message}`)
          }
          break
        }
      }

      if (failed) {
        if (!failed.cancelled) {
          setError(
            batchMode
              ? `批量发布在 ${completed.length + 1}/${tasks.length} 项停止：${failed.project.name} → ${failed.target.name} · ${failed.message}`
              : failed.message,
          )
        }
      } else if (batchMode) {
        flashNotice(`已串行发布 ${completed.length} 个项目`, 2800)
      } else if (completed[0]) {
        flashNotice(`已发布到 ${completed[0].target.name}`, 2600)
      }
      await refresh().catch(() => undefined)
      return { completed, failed }
    } finally {
      runningRef.current = false
      abortRef.current = null
      setRunning(false)
      setBatch(null)
    }
  }

  async function deployTo(projectArg?: PackProject, targetArg?: DeployTarget): Promise<boolean> {
    if (!projectArg || !targetArg) {
      if (!targetArg) setError('还没有可用的部署目标')
      return false
    }
    const outcome = await runDeployQueue([{ project: projectArg, target: targetArg }], false)
    return outcome.completed.length === 1 && !outcome.failed
  }

  async function deploy(): Promise<boolean> {
    if (!project || !target) {
      if (!target) setError('还没有可用的部署目标')
      return false
    }
    return deployTo(project, target)
  }

  async function deployMany(tasks: DeployTask[]): Promise<DeployBatchOutcome> {
    if (tasks.length === 0) return { completed: [], failed: null }
    return runDeployQueue(tasks, true)
  }

  function cancel(): void {
    abortRef.current?.abort()
    setProgress((current) => ({ ...current, stage: 'cleanup', message: '正在取消…' }))
  }

  function runConfirm(): void {
    const current = confirmRequest
    if (!current) return
    setConfirmRequest(null)
    void current.run()
  }

  function clearLogs(): void {
    if (!running) setLogs([])
  }

  return {
    state,
    targets,
    projectDeployHistory,
    latestDeploy,
    target,
    targetId,
    setTargetId,
    targetCompatible,
    preflight,
    preflightOk,
    sdkRequired,
    sdkReady,
    sdkStateLabel,
    loading,
    saving,
    probing,
    editing,
    setEditing,
    form,
    update,
    firstFieldRef,
    confirmRequest,
    setConfirmRequest,
    runConfirm,
    running,
    busy,
    progress,
    percent,
    logs,
    error,
    setError,
    notice,
    setNotice,
    resultInfo,
    batch,
    refresh,
    openNew,
    openEdit,
    closeEditor,
    copyPath,
    probe,
    saveTarget,
    duplicateTarget,
    duplicateForCurrentProject,
    deleteTarget,
    deploy,
    deployTo,
    deployMany,
    cancel,
    clearLogs,
  }
}

export type DeployController = ReturnType<typeof useDeploy>
