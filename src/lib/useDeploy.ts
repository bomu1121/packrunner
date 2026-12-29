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
  const [confirmRequest, setConfirmRequest] = useState<PendingConfirm | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const firstFieldRef = useRef<HTMLInputElement | null>(null)
  const lastProjectIdRef = useRef<string | undefined>(project?.id)
  const lastPresetIdRef = useRef<string | undefined>(presetId)

  const target = useMemo(() => {
    const selected = state.targets.find((item) => item.id === targetId)
    if (selected) return selected
    return defaultTargetForPreset(project?.id, presetId, state.targets) || state.targets[0]
  }, [presetId, project?.id, state.targets, targetId])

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
    if (!state.targets.length) {
      if (targetId) setTargetId('')
      return
    }
    const selected = state.targets.find((item) => item.id === targetId)
    if (selected && !projectChanged && !presetChanged) return
    const compatible = defaultTargetForPreset(project?.id, presetId, state.targets)
    const nextId = compatible?.id || selected?.id || state.targets[0]?.id || ''
    if (nextId !== targetId) setTargetId(nextId)
  }, [presetId, project?.id, state.targets, targetId])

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
      setTargetId((current) => {
        if (next.targets.some((item) => item.id === current)) return current
        const compatible = defaultTargetForPreset(project?.id, presetId, next.targets)
        return compatible?.id || next.targets[0]?.id || ''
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
      setTargetId(saved.id)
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

  async function deploy(): Promise<boolean> {
    if (!project || !target) {
      if (!target) setError('还没有可用的部署目标')
      return false
    }
    if (running || saving || probing || disabled) return false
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
      flashNotice(`已发布到 ${target.name}`, 2600)
      return true
    } catch (cause) {
      const message = errorText(cause)
      if (message.includes('已取消') || controller.signal.aborted) {
        setProgress({ stage: 'cancelled', percent: 0, message: '已取消' })
      } else {
        setError(message)
      }
      await refresh().catch(() => undefined)
      return false
    } finally {
      setRunning(false)
      abortRef.current = null
    }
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
    cancel,
    clearLogs,
  }
}

export type DeployController = ReturnType<typeof useDeploy>
