import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import * as client from '../lib/client'
import { useDeploy } from '../lib/useDeploy'
import { QuietLoad } from '../lib/quiet-load'
import { DeployTargetDrawer } from './DeployTargetDrawer'
import { ConfirmDialog, type ConfirmRequest } from './ConfirmDialog'
import { formatBytes, formatClock } from './deploy-format'
import {
  IconAlert,
  IconBranch,
  IconCheck,
  IconCopy,
  IconEdit,
  IconPackage,
  IconPlay,
  IconRefresh,
  IconServer,
  IconShield,
  IconStop,
  IconTerminal,
  IconX,
} from './icons'
import {
  EMPTY_GATE_FIELDS,
  PRODUCTION_GATE_DIR,
  PRODUCTION_HOST,
  PRODUCTION_PORTS,
  PRODUCTION_PROJECTS,
  PRODUCTION_REMOTE_ROOTS,
  emptyProductionReleaseState,
  extractGateFields,
  gateFieldCount,
  gateFieldsComplete,
  gateFieldsSignature,
  productionArtifactValidation,
  productionBuildParams,
  productionBuildValidation,
  productionPhaseLabel,
  productionProjectLabel,
  productionProjectOrdered,
  productionReadyToConfirm,
  productionStepFor,
  productionStepLabel,
  productionTargetChecks,
  shortSha,
} from '../lib/production'
import type {
  BuildLogEntry,
  BuildProgress,
  DeployProgress,
  DeployTarget,
  PackProject,
  ProductionGateFields,
  ProductionProjectId,
  ProductionReleaseState,
} from '../types'

interface Props {
  onBusyChange?: (busy: boolean) => void
}

type GateAction = '' | 'prepare' | 'save' | 'open' | 'restore' | 'confirm'

interface PendingPanelConfirm extends ConfirmRequest {
  run: () => Promise<void>
}

interface GateFieldDef {
  key: keyof ProductionGateFields
  label: string
  code: string
  placeholder: string
  multiline?: boolean
}

const GATE_FIELD_DEFS: readonly GateFieldDef[] = [
  { key: 'documentTitle', label: '页面标题', code: 'documentTitle', placeholder: '浏览器标签与页面标题' },
  { key: 'title', label: '主标题', code: 'title', placeholder: '门禁页面主标题' },
  { key: 'greeting', label: '问候语', code: 'greeting', placeholder: '例如：您好' },
  { key: 'startTime', label: '开始时间', code: 'startTime', placeholder: '例如：2026-12-29 22:00' },
  { key: 'endTime', label: '结束时间', code: 'endTime', placeholder: '例如：2026-12-29 23:00' },
  { key: 'noticeText', label: '公告内容', code: 'noticeText', placeholder: '门禁页面公告文案', multiline: true },
]

function errorText(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause)
}

function buildStageLabel(stage: string): string {
  switch (stage) {
    case 'prepare':
      return '准备打包'
    case 'clean':
      return '清理中'
    case 'build':
      return '构建中'
    case 'verify':
      return '检查产物'
    case 'finalize':
      return '整理 dist'
    case 'zip':
      return '生成 ZIP'
    case 'done':
      return '完成'
    case 'cancelled':
      return '已取消'
    default:
      return stage || '待开始'
  }
}

function phaseTone(phase: string): string {
  if (phase === 'completed') return 'is-ok'
  if (phase === 'failed') return 'is-danger'
  if (phase === 'deploying' || phase === 'gate-open' || phase === 'waiting-confirm') return 'is-active'
  if (phase === 'cancelled' || phase === 'restored') return 'is-warn'
  return ''
}

function stepToneClass(status?: string): string {
  switch (status) {
    case 'success':
      return 'is-success'
    case 'running':
      return 'is-running'
    case 'failed':
      return 'is-failed'
    case 'cancelled':
      return 'is-cancelled'
    default:
      return 'is-pending'
  }
}

export function ProductionPanel({ onBusyChange }: Props) {
  const [projects, setProjects] = useState<PackProject[]>([])
  const [release, setRelease] = useState<ProductionReleaseState>(() => emptyProductionReleaseState())
  const [selected, setSelected] = useState<ProductionProjectId[]>([...PRODUCTION_PROJECTS])
  const [gateFields, setGateFieldsState] = useState<ProductionGateFields>({ ...EMPTY_GATE_FIELDS })
  const [savedFields, setSavedFields] = useState<ProductionGateFields>({ ...EMPTY_GATE_FIELDS })
  const [buildingId, setBuildingId] = useState<ProductionProjectId | ''>('')
  const [buildTargetId, setBuildTargetId] = useState<ProductionProjectId | ''>('')
  const [buildProgress, setBuildProgress] = useState<BuildProgress>({ stage: '', percent: 0, message: '' })
  const [buildLogs, setBuildLogs] = useState<BuildLogEntry[]>([])
  const [runProgress, setRunProgress] = useState<DeployProgress>({ stage: '', percent: 0, message: '' })
  const [running, setRunning] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const [gateAction, setGateAction] = useState<GateAction>('')
  const [confirm, setConfirm] = useState<PendingPanelConfirm | null>(null)
  const [logTab, setLogTab] = useState<'release' | 'build'>('release')
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const deploy = useDeploy(undefined, undefined, true)

  const mountedRef = useRef(true)
  const sessionRef = useRef<string | null>(null)
  const gateFieldsRef = useRef(gateFields)
  const savedFieldsRef = useRef(savedFields)
  const buildAbortRef = useRef<AbortController | null>(null)
  const runAbortRef = useRef<AbortController | null>(null)
  const noticeTimerRef = useRef(0)
  const logBoxRef = useRef<HTMLDivElement | null>(null)
  const logStickRef = useRef(true)
  const logViewKeyRef = useRef('')
  const onBusyRef = useRef(onBusyChange)
  onBusyRef.current = onBusyChange
  gateFieldsRef.current = gateFields
  savedFieldsRef.current = savedFields

  const gateDirty = gateFieldsSignature(gateFields) !== gateFieldsSignature(savedFields)
  const gateCount = gateFieldCount(gateFields)
  const gateComplete = gateFieldsComplete(gateFields)
  const gateEditable = release.gatePrepared
    && !release.gateOpen
    && ['editing', 'gate-ready'].includes(release.phase)
  const productionBusy = running
    || Boolean(buildingId)
    || Boolean(gateAction)
    || deploy.busy
    || release.phase === 'deploying'
  const locked = productionBusy
  const targetChecks = useMemo(
    () => productionTargetChecks(deploy.state.targets),
    [deploy.state.targets],
  )
  const orderedSelected = productionProjectOrdered(selected)
  const attemptedFailed = release.attemptedProjects.filter((projectId) =>
    PRODUCTION_PORTS.some((port) => productionStepFor(release, projectId, port)?.status !== 'success'),
  )
  const resendMode = release.attemptedProjects.length > 0
    || ['waiting-confirm', 'failed', 'cancelled'].includes(release.phase)
  const buildPercent = Math.max(0, Math.min(100, buildProgress.percent || 0))
  const runPercent = Math.max(0, Math.min(100, runProgress.percent || 0))

  function syncRelease(next: ProductionReleaseState, options?: { forceGate?: boolean }): void {
    const lastSession = sessionRef.current
    const nextSession = next.sessionId || ''
    const sessionChanged = lastSession !== nextSession
    sessionRef.current = nextSession
    setRelease(next)

    const shouldResetGate = Boolean(options?.forceGate) || sessionChanged || !next.gatePrepared
    if (shouldResetGate) {
      const fields = extractGateFields(next.gateJson)
      gateFieldsRef.current = fields
      savedFieldsRef.current = fields
      setGateFieldsState(fields)
      setSavedFields(fields)
    } else if (next.gateJson && Object.keys(next.gateJson).length > 0) {
      const dirty = gateFieldsSignature(gateFieldsRef.current) !== gateFieldsSignature(savedFieldsRef.current)
      if (!dirty) {
        const serverFields = extractGateFields(next.gateJson)
        if (gateFieldsSignature(serverFields) !== gateFieldsSignature(savedFieldsRef.current)) {
          gateFieldsRef.current = serverFields
          savedFieldsRef.current = serverFields
          setGateFieldsState(serverFields)
          setSavedFields(serverFields)
        }
      }
    }

    if (sessionChanged || !next.gatePrepared) {
      const savedSelection = productionProjectOrdered(next.selectedProjects || [])
      setSelected(savedSelection.length ? savedSelection : [...PRODUCTION_PROJECTS])
    }
  }

  function flashNotice(text: string, ms = 2600): void {
    window.clearTimeout(noticeTimerRef.current)
    setNotice(text)
    noticeTimerRef.current = window.setTimeout(() => {
      if (mountedRef.current) setNotice((current) => (current === text ? '' : current))
    }, ms)
  }

  function handleBuildProgress(next: BuildProgress): void {
    if (next.stage === 'stdout' || next.stage === 'stderr') {
      setBuildLogs((current) => {
        const appended = [...current, { stream: next.stage, line: next.message }]
        return appended.length > 1200 ? appended.slice(-1200) : appended
      })
      setBuildProgress((current) => ({
        ...current,
        stage: current.stage === 'prepare' || !current.stage ? 'build' : current.stage,
        percent: Math.max(current.percent, next.percent || 0),
        message: next.message,
      }))
      return
    }
    setBuildProgress(next)
  }

  function handleRunProgress(next: DeployProgress): void {
    if (next.stage === 'stdout' || next.stage === 'stderr') return
    setRunProgress({
      stage: next.stage || 'production',
      percent: next.percent || 0,
      message: next.message || '',
    })
  }

  async function reloadAll(): Promise<void> {
    if (locked) return
    setRefreshing(true)
    try {
      const [list, state] = await Promise.all([client.readProjects(), client.readProductionState()])
      if (!mountedRef.current) return
      setProjects(list)
      syncRelease(state)
      flashNotice('状态已刷新')
    } catch (cause) {
      if (mountedRef.current) setError(errorText(cause))
    } finally {
      if (mountedRef.current) setRefreshing(false)
    }
  }

  async function refreshReleaseOnly(): Promise<ProductionReleaseState | null> {
    try {
      const latest = await client.readProductionState()
      if (mountedRef.current) syncRelease(latest)
      return latest
    } catch {
      return null
    }
  }

  async function refreshProjectsOnly(): Promise<void> {
    try {
      const list = await client.readProjects()
      if (mountedRef.current) setProjects(list)
    } catch {
      // 项目列表刷新失败不覆盖已有错误提示，下次手动刷新会重试。
    }
  }

  async function copyText(value: string, label: string): Promise<void> {
    if (!value) return
    try {
      await navigator.clipboard.writeText(value)
      flashNotice(`${label}已复制`, 1600)
    } catch {
      flashNotice(value, 2200)
    }
  }

  useEffect(() => {
    mountedRef.current = true
    void (async () => {
      try {
        const [list, state] = await Promise.all([client.readProjects(), client.readProductionState()])
        if (!mountedRef.current) return
        setProjects(list)
        syncRelease(state, { forceGate: true })
      } catch (cause) {
        if (mountedRef.current) setError(errorText(cause))
      } finally {
        if (mountedRef.current) setLoading(false)
      }
    })()
    return () => {
      mountedRef.current = false
      window.clearTimeout(noticeTimerRef.current)
      buildAbortRef.current?.abort()
      runAbortRef.current?.abort()
      onBusyRef.current?.(false)
    }
  }, [])

  useEffect(() => {
    onBusyRef.current?.(productionBusy)
  }, [productionBusy])

  useEffect(() => {
    const element = logBoxRef.current
    if (!element) return
    const viewKey = `${logTab}:${release.sessionId}:${buildTargetId}`
    if (logViewKeyRef.current !== viewKey) {
      logViewKeyRef.current = viewKey
      logStickRef.current = true
    }
    if (logStickRef.current) element.scrollTop = element.scrollHeight
  }, [logTab, release.logs.length, buildLogs.length, release.sessionId, buildTargetId])

  function updateGateField(field: keyof ProductionGateFields, value: string): void {
    setGateFieldsState((current) => {
      const next = { ...current, [field]: value }
      gateFieldsRef.current = next
      return next
    })
  }

  function toggleProject(projectId: ProductionProjectId): void {
    if (locked) return
    setSelected((current) => {
      if (current.includes(projectId)) return current.filter((item) => item !== projectId)
      return productionProjectOrdered([...current, projectId])
    })
  }

  function targetFor(projectId: ProductionProjectId, port: number): DeployTarget | undefined {
    return deploy.state.targets.find(
      (item) => item.host === PRODUCTION_HOST && item.port === port && item.projectId === projectId,
    )
  }

  function editTarget(projectId: ProductionProjectId, port: number): void {
    if (locked) return
    const existing = targetFor(projectId, port)
    if (existing) {
      deploy.openEdit(existing)
      return
    }
    deploy.openNew()
    deploy.update('name', `193 正式（${productionProjectLabel(projectId)} · ${port}）`)
    deploy.update('projectId', projectId)
    deploy.update('host', PRODUCTION_HOST)
    deploy.update('port', String(port))
    deploy.update('username', 'root')
    deploy.update('auth', 'password')
    deploy.update('remoteRoot', PRODUCTION_REMOTE_ROOTS[projectId])
    deploy.update('zipPrefix', projectId === 'admin' ? 'dist/production' : '')
  }

  async function buildProject(projectId: ProductionProjectId): Promise<void> {
    if (locked) return
    const project = projects.find((item) => item.id === projectId)
    const issue = productionBuildValidation(project)
    if (issue) {
      setError(`${productionProjectLabel(projectId)}：${issue}`)
      return
    }
    const controller = new AbortController()
    buildAbortRef.current = controller
    setBuildingId(projectId)
    setBuildTargetId(projectId)
    setLogTab('build')
    setBuildLogs([])
    setError('')
    setNotice('')
    setBuildProgress({ stage: 'prepare', percent: 0, message: '准备正式打包' })
    try {
      const result = await client.runBuild(
        productionBuildParams(projectId),
        handleBuildProgress,
        controller.signal,
      )
      if (!mountedRef.current) return
      if (result.log?.length) setBuildLogs(result.log)
      setBuildProgress({ stage: 'done', percent: 100, message: `${result.label} 打包完成` })
      await refreshProjectsOnly()
      if (mountedRef.current) flashNotice(`${productionProjectLabel(projectId)} 正式打包完成`, 3000)
    } catch (cause) {
      if (!mountedRef.current) return
      const message = errorText(cause)
      if (message.includes('已取消') || controller.signal.aborted) {
        setBuildProgress({ stage: 'cancelled', percent: 0, message: '已取消' })
        flashNotice(`${productionProjectLabel(projectId)} 正式打包已取消`, 2400)
      } else {
        setError(`${productionProjectLabel(projectId)} 打包失败：${message}`)
      }
      await refreshProjectsOnly()
    } finally {
      if (buildAbortRef.current === controller) buildAbortRef.current = null
      if (mountedRef.current) setBuildingId('')
    }
  }

  function cancelBuild(): void {
    if (!buildingId) return
    buildAbortRef.current?.abort()
    setBuildProgress((current) => ({ ...current, stage: 'cancelled', message: '正在取消…' }))
  }

  async function prepareGate(): Promise<void> {
    if (locked) return
    setGateAction('prepare')
    setError('')
    setNotice('')
    try {
      const next = await client.prepareProductionGate()
      if (!mountedRef.current) return
      syncRelease(next, { forceGate: true })
      setLogTab('release')
      flashNotice('已备份两端原始门禁并关闭门禁，请编辑并保存门禁信息。', 3400)
    } catch (cause) {
      const latest = await refreshReleaseOnly()
      if (!mountedRef.current) return
      setError(`准备门禁失败：${latest?.lastError || errorText(cause)}`)
    } finally {
      if (mountedRef.current) setGateAction('')
    }
  }

  async function saveGate(): Promise<void> {
    if (!gateEditable || locked) return
    if (release.gateSaved && !gateDirty) return
    const fields = { ...gateFieldsRef.current }
    setGateAction('save')
    setError('')
    setNotice('')
    try {
      const next = await client.saveProductionGate(fields)
      if (!mountedRef.current) return
      syncRelease(next, { forceGate: true })
      setLogTab('release')
      flashNotice(
        next.gateValid
          ? '门禁信息已保存到两端，必填字段完整，可以开启门禁。'
          : '门禁草稿已保存，但必填字段尚未完整，不能开启门禁。',
        3400,
      )
    } catch (cause) {
      const latest = await refreshReleaseOnly()
      if (!mountedRef.current) return
      setError(`保存门禁失败：${latest?.lastError || errorText(cause)}`)
    } finally {
      if (mountedRef.current) setGateAction('')
    }
  }

  async function openGate(): Promise<void> {
    if (!canOpenGate) return
    setGateAction('open')
    setError('')
    setNotice('')
    try {
      const next = await client.openProductionGate()
      if (!mountedRef.current) return
      syncRelease(next)
      setLogTab('release')
      flashNotice('两端门禁已开启，可以开始正式发布。', 3400)
    } catch (cause) {
      const latest = await refreshReleaseOnly()
      if (!mountedRef.current) return
      setError(`开启门禁失败：${latest?.lastError || errorText(cause)}`)
    } finally {
      if (mountedRef.current) setGateAction('')
    }
  }

  function askRestoreGate(): void {
    if (!canRestoreGate) return
    setConfirm({
      title: '恢复原始门禁备份？',
      detail: `将把 ${PRODUCTION_HOST}:20122 / 20222 两端的门禁 JSON 与 enabled 状态恢复为准备前的备份，并清空本轮已选项目与发布步骤。恢复后需重新准备门禁才能再次发布。`,
      confirmLabel: '恢复原始门禁',
      tone: 'danger',
      run: async () => {
        setGateAction('restore')
        setError('')
        setNotice('')
        try {
          const next = await client.restoreProductionGate()
          if (!mountedRef.current) return
          syncRelease(next, { forceGate: true })
          setLogTab('release')
          flashNotice('已恢复两端原始门禁 JSON 与 enabled 状态。', 3400)
        } catch (cause) {
          const latest = await refreshReleaseOnly()
          if (!mountedRef.current) return
          setError(`恢复门禁失败：${latest?.lastError || errorText(cause)}`)
        } finally {
          if (mountedRef.current) setGateAction('')
        }
      },
    })
  }

  function runIssue(): string {
    if (running || release.phase === 'deploying') return '正式发布正在进行中'
    if (buildingId) return '正式打包进行中'
    if (gateAction) return '门禁操作进行中'
    if (deploy.busy) return '部署目标正在保存'
    if (orderedSelected.length === 0) return '请至少选择一个要发布的正式项目'
    if (!['gate-open', 'waiting-confirm', 'failed', 'cancelled'].includes(release.phase)) {
      return release.gateOpen ? '当前阶段不能发布' : '请先准备门禁、保存门禁信息并开启门禁'
    }
    if (!release.gatePrepared || !release.gateSaved || !release.gateValid || !release.gateOpen) {
      return '门禁未就绪或未开启，不能开始发布'
    }
    for (const projectId of orderedSelected) {
      const project = projects.find((item) => item.id === projectId)
      const issue = productionArtifactValidation(project)
      if (issue) return `${productionProjectLabel(projectId)}：${issue}`
      for (const port of PRODUCTION_PORTS) {
        const check = targetChecks.find((item) => item.projectId === projectId && item.port === port)
        if (!check?.ok) {
          return `${productionProjectLabel(projectId)} · ${port}：${check?.detail || '部署目标不可用'}`
        }
      }
    }
    return ''
  }

  const runIssueText = runIssue()
  const canRunProduction = runIssueText === ''

  async function startProduction(): Promise<void> {
    const issue = runIssue()
    if (issue) {
      setError(issue)
      return
    }
    const ordered = productionProjectOrdered(selected)
    const controller = new AbortController()
    runAbortRef.current = controller
    setRunning(true)
    setCancelling(false)
    setError('')
    setNotice('')
    setLogTab('release')
    setRunProgress({ stage: 'production', percent: 0, message: '准备正式发布' })
    const poll = window.setInterval(() => {
      void client
        .readProductionState()
        .then((next) => {
          if (mountedRef.current) syncRelease(next)
        })
        .catch(() => undefined)
    }, 450)
    try {
      const next = await client.runProduction(
        ordered,
        handleRunProgress,
        controller.signal,
        { resend: resendMode },
      )
      if (!mountedRef.current) return
      syncRelease(next)
      const finished = next.phase === 'waiting-confirm'
      setRunProgress({
        stage: 'production',
        percent: 100,
        message: finished ? '已选项目全部发布成功' : '发布流程结束',
      })
      if (finished) {
        flashNotice('已选项目全部发布成功，核对无误后请最终确认解除门禁。', 4200)
      } else if (next.phase === 'failed') {
        setError(next.lastError || '仍有已尝试项目的步骤未成功，请选择失败项目局部重发。')
      }
    } catch (cause) {
      const latest = await refreshReleaseOnly()
      if (!mountedRef.current) return
      const message = errorText(cause)
      if (message.includes('已取消') || latest?.phase === 'cancelled') {
        setCancelling(false)
        flashNotice('正式发布已取消，门禁保持开启，可重新选择项目发布。', 3800)
      } else {
        setError(message)
      }
    } finally {
      window.clearInterval(poll)
      if (runAbortRef.current === controller) runAbortRef.current = null
      if (mountedRef.current) {
        setRunning(false)
        setCancelling(false)
      }
      await refreshProjectsOnly()
    }
  }

  async function cancelProduction(): Promise<void> {
    if ((!running && release.phase !== 'deploying') || cancelling) return
    setCancelling(true)
    try {
      const result = await client.cancelProduction(release.activeRequestId || undefined)
      if (!mountedRef.current) return
      if (!result.cancelled) {
        setCancelling(false)
        await refreshReleaseOnly()
      }
    } catch (cause) {
      if (!mountedRef.current) return
      setCancelling(false)
      setError(`取消发布失败：${errorText(cause)}`)
    }
  }

  function openGateIssue(): string {
    if (release.gateOpen) return ''
    if (running || buildingId || gateAction || deploy.busy) return '当前有任务进行中，请稍后再开启门禁'
    if (!release.gatePrepared) return '请先准备门禁并完成两端备份'
    if (!['editing', 'gate-ready'].includes(release.phase)) return '请重新准备门禁后再开启'
    if (gateDirty) return '门禁修改尚未保存'
    if (!release.gateSaved) return '请先保存门禁信息'
    if (!gateComplete) return `还有 ${GATE_FIELD_DEFS.length - gateCount} 个必填字段未填写，不能开启门禁`
    if (!release.gateValid || release.phase !== 'gate-ready') return '门禁信息未通过校验，请检查后重新保存'
    return ''
  }

  const openGateIssueText = openGateIssue()
  const canOpenGate = !release.gateOpen && release.gatePrepared && openGateIssueText === ''

  function finalIssue(): string {
    if (running || release.phase === 'deploying') return '正式发布进行中，请等待流程结束或取消'
    if (buildingId) return '正式打包进行中'
    if (gateAction) return '门禁操作进行中'
    if (deploy.busy) return '部署目标正在保存'
    if (release.phase === 'completed') return '本轮已完成，门禁已关闭'
    if (release.phase === 'restored') return '门禁已恢复为原始状态，本轮结束'
    if (release.phase === 'waiting-confirm' && productionReadyToConfirm(release)) {
      if (!release.gatePrepared || !release.gateOpen || !release.gateValid) return '门禁状态异常，无法解除'
      return ''
    }
    if (attemptedFailed.length > 0) {
      return `请先局部重发未成功的项目：${attemptedFailed.map((item) => productionProjectLabel(item)).join('、')}`
    }
    if (release.gateOpen) return '请先完成正式发布，待已选项目全部成功后解除门禁'
    if (release.gatePrepared) return '门禁尚未开启，请先完成门禁并正式发布'
    return '请先准备门禁并完成正式发布'
  }

  const finalIssueText = finalIssue()
  const canFinalConfirm = finalIssueText === ''

  function askFinalConfirm(): void {
    if (!canFinalConfirm) return
    const attempted = release.attemptedProjects.map((item) => productionProjectLabel(item)).join('、') || '无'
    setConfirm({
      title: '确认解除门禁并结束本轮正式部署？',
      detail: `将关闭 ${PRODUCTION_HOST}:20122 / 20222 两端门禁。已尝试项目：${attempted}。解除后本轮结束，如需再次发布需要重新准备门禁。`,
      confirmLabel: '确认解除门禁',
      tone: 'danger',
      run: async () => {
        setGateAction('confirm')
        setError('')
        setNotice('')
        try {
          const next = await client.confirmProductionUnlock()
          if (!mountedRef.current) return
          syncRelease(next)
          setLogTab('release')
          flashNotice('本轮正式环境部署结束，门禁已关闭。', 4200)
        } catch (cause) {
          const latest = await refreshReleaseOnly()
          if (!mountedRef.current) return
          setError(`解除门禁失败：${latest?.lastError || errorText(cause)}`)
        } finally {
          if (mountedRef.current) setGateAction('')
        }
      },
    })
  }

  function runConfirm(): void {
    const current = confirm
    if (!current) return
    setConfirm(null)
    void current.run()
  }

  const canPrepareGate = !locked && ['idle', 'restored', 'completed'].includes(release.phase)
  const canRestoreGate = !locked
    && release.gatePrepared
    && Boolean(release.sessionId)
    && release.phase !== 'deploying'
  const gateInputsLocked = !gateEditable || locked
  const canSaveGate = gateEditable && !locked && (!release.gateSaved || gateDirty)
  const buildLogCount = buildLogs.length
  const releaseLogCount = release.logs.length
  const activeLogs = logTab === 'release' ? releaseLogCount : buildLogCount
  const stepPhaseNote = release.phase === 'deploying'
    ? '正在按 管理端 → 算力端 → 门户端 串行发布，同项目先 20122 后 20222。'
    : release.phase === 'waiting-confirm'
      ? '已选项目全部成功。确认前仍可只勾选部分项目进行局部重发。'
      : release.phase === 'completed'
        ? '本轮正式环境部署已结束，两端门禁已关闭。如需再次发布请重新准备门禁。'
        : resendMode
          ? '可只勾选需要重发的项目再次发布；已尝试项目全部成功后，才能最终确认解除门禁。'
          : '请先完成门禁与目标检查，再开始串行发布。'

  return (
    <div class="pr-prod-panel">
      <div class="pr-prod-envbar">
        <div class="pr-prod-env-main">
          <span class={`pr-prod-phase ${phaseTone(release.phase)}`}>
            <IconShield />
            {productionPhaseLabel(release.phase)}
          </span>
          <span class="pr-prod-env-item"><IconBranch /><code>develop</code></span>
          <span class="pr-prod-env-item"><IconServer /><code>{PRODUCTION_HOST}</code></span>
          <span class="pr-prod-env-item"><code>20122 / 20222</code></span>
          <span class="pr-prod-env-item pr-prod-env-mode">
            {client.embedded ? '宿主已连接' : '模拟数据'}
          </span>
        </div>
        <div class="pr-prod-env-actions">
          <span class="pr-prod-session" title="本轮门禁会话">
            会话 <code>{release.sessionId || '—'}</code>
          </span>
          <button
            class="pr-btn pr-btn-ghost pr-btn-sm"
            type="button"
            onClick={() => void reloadAll()}
            disabled={refreshing || locked}
          >
            <IconRefresh />
            <span>{refreshing ? '刷新中…' : '刷新'}</span>
          </button>
        </div>
      </div>

      {loading ? (
        <div class="pr-prod-loading">
          <QuietLoad label="读取正式发布状态与项目信息…" />
        </div>
      ) : (
        <div class="pr-prod-scroll">
          <div class="pr-prod-inner">
            {error && (
              <div class="pr-prod-banner is-error" role="alert">
                <IconAlert />
                <span>{error}</span>
                <button type="button" class="pr-prod-banner-close" aria-label="关闭错误提示" onClick={() => setError('')}>
                  <IconX />
                </button>
              </div>
            )}
            {notice && (
              <div class="pr-prod-banner is-ok" role="status">
                <IconCheck />
                <span>{notice}</span>
                <button type="button" class="pr-prod-banner-close" aria-label="关闭提示" onClick={() => setNotice('')}>
                  <IconX />
                </button>
              </div>
            )}

            {release.phase === 'completed' && (
              <div class="pr-prod-banner is-done" role="status">
                <IconCheck />
                <span>本轮正式环境部署结束，门禁已关闭。如需再次发布，请重新准备门禁开启新一轮流程。</span>
              </div>
            )}

            <section class="pr-prod-section" aria-labelledby="pr-prod-projects-title">
              <header class="pr-prod-section-head">
                <div>
                  <h2 id="pr-prod-projects-title">正式打包</h2>
                  <p>只允许 develop 分支与 prod-193 预设。按需勾选要发布的项目，可只发布其中一部分；打包参数固定。</p>
                </div>
                <div class="pr-prod-section-meta">
                  <span class={`pr-prod-chip ${orderedSelected.length ? 'is-ok' : 'is-warn'}`}>
                    已选 {orderedSelected.length} / {PRODUCTION_PROJECTS.length}
                  </span>
                </div>
              </header>

              <div class="pr-prod-projects">
                {PRODUCTION_PROJECTS.map((projectId) => {
                  const project = projects.find((item) => item.id === projectId)
                  const buildIssue = productionBuildValidation(project)
                  const artifactIssue = productionArtifactValidation(project)
                  const checked = selected.includes(projectId)
                  const building = buildingId === projectId
                  return (
                    <div
                      class={`pr-prod-project${checked ? ' is-selected' : ''}${project ? '' : ' is-missing'}`}
                      key={projectId}
                    >
                      <div class="pr-prod-project-row">
                        <label class="pr-prod-check">
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={locked}
                            onChange={() => toggleProject(projectId)}
                          />
                          <span class="pr-prod-project-name">
                            <b>{productionProjectLabel(projectId)}</b>
                            <code>{projectId}</code>
                          </span>
                        </label>

                        <div class="pr-prod-project-meta">
                          <span class={`pr-prod-chip${project?.branch === 'develop' ? ' is-ok' : ' is-danger'}`}>
                            <IconBranch />
                            <code>{project?.branch || '—'}</code>
                          </span>
                          <span class="pr-prod-chip">
                            <code>{shortSha(project?.commit || '', 10) || '—'}</code>
                          </span>
                          {project?.dirty && (
                            <span class="pr-prod-chip is-warn" title="工作区存在未提交改动，宿主不会因此阻止正式打包">
                              <code>{project.dirtyFiles} 个未提交改动</code>
                            </span>
                          )}
                          <span class={`pr-prod-chip${project?.zip ? ' is-ok' : ' is-danger'}`}>
                            ZIP {project?.zip ? formatBytes(project.zip.bytes) : '缺失'}
                          </span>
                          {project?.sdkRequired && (
                            <span class={`pr-prod-chip${project.sdkState === 'ready' && project.sdkZip ? ' is-ok' : ' is-danger'}`}>
                              SDK {project.sdkZip && project.sdkState === 'ready' ? formatBytes(project.sdkZip.bytes) : (project.sdkState || '未就绪')}
                            </span>
                          )}
                          <span class="pr-prod-project-path" title={project?.path}>
                            {project?.path || '项目目录不存在'}
                          </span>
                        </div>

                        <div class="pr-prod-project-action">
                          {building ? (
                            <>
                              <span class="pr-prod-build-pct">{Math.round(buildPercent)}%</span>
                              <button class="pr-btn pr-btn-danger pr-btn-sm" type="button" onClick={cancelBuild}>
                                <IconStop />
                                <span>取消打包</span>
                              </button>
                            </>
                          ) : (
                            <button
                              class="pr-btn pr-btn-sm"
                              type="button"
                              onClick={() => void buildProject(projectId)}
                              disabled={locked || Boolean(buildIssue) || !project}
                              title={buildIssue || '按 prod-193 预设执行正式打包'}
                            >
                              <IconPackage />
                              <span>正式打包</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {building && (
                        <div class="pr-prod-buildbar">
                          <div class="pr-prod-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(buildPercent)}>
                            <i style={{ width: `${buildPercent}%` }} />
                          </div>
                          <span>{buildStageLabel(buildProgress.stage)} · {buildProgress.message}</span>
                        </div>
                      )}

                      {!building && buildIssue && (
                        <p class="pr-prod-project-issue is-danger">无法正式打包：{buildIssue}</p>
                      )}
                      {!building && !buildIssue && artifactIssue && (
                        <p class="pr-prod-project-issue">发布产物未就绪：{artifactIssue}</p>
                      )}
                    </div>
                  )
                })}
              </div>
            </section>

            <section class="pr-prod-section" aria-labelledby="pr-prod-gate-title">
              <header class="pr-prod-section-head">
                <div>
                  <h2 id="pr-prod-gate-title">门禁信息</h2>
                  <p>
                    先备份并关闭两端门禁，再编辑保存以下 6 个必填字段。字段不完整或修改未保存时不能开启门禁；
                    准备前可恢复两端原始备份。
                  </p>
                </div>
                <div class="pr-prod-section-meta">
                  <span class={`pr-prod-chip${release.gatePrepared ? ' is-ok' : ''}`}>
                    {release.gatePrepared ? '已备份并关闭' : '未准备'}
                  </span>
                  <span class={`pr-prod-chip${release.gateSaved ? ' is-ok' : ''}`}>
                    {release.gateSaved ? '已保存' : '未保存'}
                  </span>
                  <span class={`pr-prod-chip${release.gateOpen ? ' is-danger' : release.gatePrepared ? ' is-ok' : ''}`}>
                    {release.gateOpen ? '门禁已开启' : release.gatePrepared ? '门禁关闭中' : '门禁未变更'}
                  </span>
                  <span class={`pr-prod-chip${gateDirty ? ' is-warn' : gateComplete ? ' is-ok' : ''}`}>
                    已填写 {gateCount} / {GATE_FIELD_DEFS.length}
                  </span>
                </div>
              </header>

              <div class="pr-prod-gate-paths">
                <span>
                  门禁目录
                  <code>{PRODUCTION_GATE_DIR}</code>
                </span>
                <span class="pr-prod-copy-line">
                  备份目录
                  <code>{release.gateBackupDir || '—'}</code>
                  <button
                    class="pr-icon-btn pr-prod-copy-btn"
                    type="button"
                    aria-label="复制门禁备份目录"
                    title="复制门禁备份目录"
                    disabled={!release.gateBackupDir}
                    onClick={() => void copyText(release.gateBackupDir, '备份目录')}
                  >
                    <IconCopy />
                  </button>
                </span>
              </div>

              <div class="pr-prod-gate-grid">
                {GATE_FIELD_DEFS.map((field) => {
                  const value = gateFields[field.key]
                  const filled = Boolean(value.trim())
                  return (
                    <label
                      class={`pr-field pr-prod-gate-field${field.multiline ? ' is-wide' : ''}${filled ? '' : ' is-empty'}`}
                      key={field.key}
                    >
                      <span class="pr-prod-gate-label">
                        <span>{field.label}<em class="pr-prod-req">必填</em></span>
                        <code>{field.code}</code>
                      </span>
                      {field.multiline ? (
                        <textarea
                          value={value}
                          rows={3}
                          disabled={gateInputsLocked}
                          placeholder={field.placeholder}
                          onInput={(event) => updateGateField(field.key, (event.currentTarget as HTMLTextAreaElement).value)}
                        />
                      ) : (
                        <input
                          value={value}
                          disabled={gateInputsLocked}
                          placeholder={field.placeholder}
                          onInput={(event) => updateGateField(field.key, (event.currentTarget as HTMLInputElement).value)}
                        />
                      )}
                    </label>
                  )
                })}
              </div>

              <div class="pr-prod-gate-foot">
                <div class="pr-prod-gate-hint">
                  {!release.gatePrepared && '请先准备门禁：宿主会读取两端门禁 JSON、保存备份并关闭门禁。'}
                  {release.gatePrepared && gateEditable && gateDirty && '门禁信息有未保存修改，保存后才会重新校验并允许开启门禁。'}
                  {release.gatePrepared && gateEditable && !gateDirty && !gateComplete && `还有 ${GATE_FIELD_DEFS.length - gateCount} 个必填字段未填写。`}
                  {release.gatePrepared && gateEditable && !gateDirty && gateComplete && release.gateSaved && release.gateValid && '必填字段完整且已保存，可以开启门禁。'}
                  {release.gatePrepared && release.gateOpen && '门禁已开启；如需修改门禁信息，请先恢复原始备份或完成本轮部署。'}
                </div>
                <div class="pr-prod-gate-actions">
                  <button
                    class="pr-btn pr-btn-primary pr-btn-sm"
                    type="button"
                    onClick={() => void prepareGate()}
                    disabled={!canPrepareGate}
                    title={canPrepareGate ? '备份并关闭两端门禁' : '当前阶段不能准备门禁'}
                  >
                    <IconShield />
                    <span>{gateAction === 'prepare' ? '准备中…' : '准备并关闭门禁'}</span>
                  </button>
                  <button
                    class="pr-btn pr-btn-sm"
                    type="button"
                    onClick={() => void saveGate()}
                    disabled={!canSaveGate}
                    title={canSaveGate ? '把 6 个字段保存到两端门禁 JSON' : '当前不能保存门禁信息'}
                  >
                    <span>{gateAction === 'save' ? '保存中…' : '保存门禁信息'}</span>
                  </button>
                  <button
                    class="pr-btn pr-btn-primary pr-btn-sm"
                    type="button"
                    onClick={() => void openGate()}
                    disabled={!canOpenGate}
                    title={openGateIssueText || '在两端开启门禁'}
                  >
                    <IconPlay />
                    <span>{gateAction === 'open' ? '开启中…' : '开启门禁'}</span>
                  </button>
                  <button
                    class="pr-btn pr-btn-danger pr-btn-sm"
                    type="button"
                    onClick={askRestoreGate}
                    disabled={!canRestoreGate}
                    title={canRestoreGate ? '恢复两端原始门禁 JSON 与 enabled 状态' : '当前没有可恢复的门禁备份'}
                  >
                    <IconRefresh />
                    <span>{gateAction === 'restore' ? '恢复中…' : '恢复原始门禁'}</span>
                  </button>
                </div>
              </div>
              {!release.gateOpen && release.gatePrepared && openGateIssueText && (
                <p class="pr-prod-gate-blocked"><IconAlert />{openGateIssueText}</p>
              )}
            </section>

            <section class="pr-prod-section" aria-labelledby="pr-prod-targets-title">
              <header class="pr-prod-section-head">
                <div>
                  <h2 id="pr-prod-targets-title">部署目标</h2>
                  <p>
                    固定发布到 {PRODUCTION_HOST} 的 20122 / 20222，共 6 个目标：每个项目在两端各一个。
                    远端目录、SSH 指纹与登录凭据均需通过校验。
                  </p>
                </div>
                <div class="pr-prod-section-meta">
                  <span class={`pr-prod-chip${targetChecks.every((item) => item.ok) ? ' is-ok' : ' is-warn'}`}>
                    通过 {targetChecks.filter((item) => item.ok).length} / {targetChecks.length}
                  </span>
                </div>
              </header>
              {deploy.error && (
                <div class="pr-prod-banner is-error" role="alert">
                  <IconAlert />
                  <span>{deploy.error}</span>
                  <button type="button" class="pr-prod-banner-close" aria-label="关闭目标错误提示" onClick={() => deploy.setError('')}>
                    <IconX />
                  </button>
                </div>
              )}
              {deploy.loading ? (
                <QuietLoad label="读取部署目标…" compact />
              ) : (
                <div class="pr-prod-targets">
                  <div class="pr-prod-target-row pr-prod-target-head" aria-hidden="true">
                    <span>项目</span>
                    <span>端口</span>
                    <span>目标与校验</span>
                    <span>远端目录</span>
                    <span />
                  </div>
                  {targetChecks.map((check) => {
                    const existing = targetFor(check.projectId, check.port)
                    return (
                      <div class={`pr-prod-target-row${check.ok ? '' : ' is-bad'}`} key={`${check.projectId}-${check.port}`}>
                        <span class="pr-prod-target-project">{productionProjectLabel(check.projectId)}</span>
                        <code class="pr-prod-target-port">{check.port}</code>
                        <span class="pr-prod-target-detail">
                          {check.ok ? <IconCheck /> : <IconAlert />}
                          <span>{check.detail}</span>
                        </span>
                        <code class="pr-prod-target-root">{PRODUCTION_REMOTE_ROOTS[check.projectId]}</code>
                        <span class="pr-prod-target-action">
                          <button
                            class="pr-btn pr-btn-sm"
                            type="button"
                            onClick={() => editTarget(check.projectId, check.port)}
                            disabled={locked}
                          >
                            <IconEdit />
                            <span>{existing ? '编辑' : '新增'}</span>
                          </button>
                        </span>
                      </div>
                    )
                  })}
                </div>
              )}
              <p class="pr-prod-target-foot">
                SSH 密码只在“编辑目标”表单里录入并交给宿主用当前 Windows 用户的 DPAPI 加密保存，面板不会回显已保存的凭据；
                首次连接需先读取并核对主机指纹。
              </p>
            </section>

            <section class="pr-prod-section" aria-labelledby="pr-prod-steps-title">
              <header class="pr-prod-section-head">
                <div>
                  <h2 id="pr-prod-steps-title">串行发布</h2>
                  <p>{stepPhaseNote}</p>
                </div>
                <div class="pr-prod-section-meta">
                  <span class="pr-prod-chip">固定顺序 管理端 → 算力端 → 门户端</span>
                  <span class="pr-prod-chip">同项目 20122 → 20222</span>
                </div>
              </header>

              <div class="pr-prod-steps">
                <div class="pr-prod-step-row pr-prod-step-head" aria-hidden="true">
                  <span>项目</span>
                  <span>20122</span>
                  <span>20222</span>
                </div>
                {PRODUCTION_PROJECTS.map((projectId) => {
                  const attempted = release.attemptedProjects.includes(projectId)
                  const isSelectedNow = orderedSelected.includes(projectId)
                  return (
                    <div class={`pr-prod-step-row${attempted ? ' is-attempted' : ''}${isSelectedNow ? ' is-picked' : ''}`} key={projectId}>
                      <div class="pr-prod-step-project">
                        <b>{productionProjectLabel(projectId)}</b>
                        <small>
                          {attempted ? '本轮已尝试' : '本轮未尝试'}
                          {isSelectedNow ? ' · 本次已选' : ''}
                        </small>
                        <code>{PRODUCTION_REMOTE_ROOTS[projectId]}</code>
                      </div>
                      {PRODUCTION_PORTS.map((port) => {
                        const step = productionStepFor(release, projectId, port)
                        const status = step?.status || 'pending'
                        const statusText = status === 'pending'
                          ? (attempted ? '待执行' : '未尝试')
                          : productionStepLabel(status)
                        const duration = step?.startedMs && step?.finishedMs
                          ? Math.max(0, step.finishedMs - step.startedMs)
                          : null
                        return (
                          <div class={`pr-prod-step ${stepToneClass(status)}`} key={port}>
                            <div class="pr-prod-step-top">
                              <span class="pr-prod-step-state">
                                <code class="pr-prod-step-port">{port}</code>
                                <span class="pr-prod-step-badge">{statusText}</span>
                              </span>
                              <code class="pr-prod-step-sha" title={step?.sha256 || ''}>{step?.sha256 ? shortSha(step.sha256, 16) : '—'}</code>
                            </div>
                            {projectId === 'computing' && (
                              <div class="pr-prod-step-sub">
                                SDK <code title={step?.sdkSha256 || ''}>{step?.sdkSha256 ? shortSha(step.sdkSha256, 16) : '—'}</code>
                              </div>
                            )}
                            {step?.error && (
                              <p class="pr-prod-step-error">{step.error}</p>
                            )}
                            <div class="pr-prod-step-times">
                              <span>开始 {step?.startedMs ? formatClock(step.startedMs) : '—'}</span>
                              <span>结束 {step?.finishedMs ? formatClock(step.finishedMs) : '—'}</span>
                              {duration !== null && <span>{duration} ms</span>}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )
                })}
              </div>

              {attemptedFailed.length > 0 && (
                <p class="pr-prod-resend-hint">
                  <IconAlert />
                  以下已尝试项目尚未全部成功：{attemptedFailed.map((item) => productionProjectLabel(item)).join('、')}。
                  保持门禁开启，勾选这些项目后局部重发，全部成功后才能最终确认解除门禁。
                </p>
              )}

              {running && (
                <div class="pr-prod-runbar">
                  <div class="pr-prod-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(runPercent)}>
                    <i style={{ width: `${runPercent}%` }} />
                  </div>
                  <span>{runProgress.message || '正式发布进行中…'} · {Math.round(runPercent)}%</span>
                </div>
              )}
            </section>

            <section class="pr-prod-section pr-prod-log-section" aria-labelledby="pr-prod-log-title">
              <header class="pr-prod-section-head">
                <div>
                  <h2 id="pr-prod-log-title">运行输出</h2>
                  <p>正式发布日志由宿主持久化；打包输出只保留本次面板会话内的最近记录。</p>
                </div>
                <div class="pr-prod-log-tabs" role="tablist" aria-label="运行输出">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={logTab === 'release'}
                    class={`pr-prod-log-tab${logTab === 'release' ? ' is-active' : ''}`}
                    onClick={() => setLogTab('release')}
                  >
                    正式发布日志 <em>{releaseLogCount}</em>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={logTab === 'build'}
                    class={`pr-prod-log-tab${logTab === 'build' ? ' is-active' : ''}`}
                    onClick={() => setLogTab('build')}
                  >
                    打包输出 <em>{buildLogCount}</em>
                  </button>
                </div>
              </header>
              <div
                ref={logBoxRef}
                class="pr-prod-log"
                aria-live="polite"
                onScroll={(event) => {
                  const element = event.currentTarget as HTMLDivElement
                  logStickRef.current = element.scrollHeight - element.scrollTop - element.clientHeight < 24
                }}
              >
                {activeLogs === 0 ? (
                  <div class="pr-prod-log-empty">
                    <IconTerminal />
                    <span>
                      {logTab === 'release'
                        ? '还没有正式发布日志，准备门禁或开始发布后会显示在这里。'
                        : `还没有打包输出${buildTargetId ? `（${productionProjectLabel(buildTargetId)}）` : ''}，开始正式打包后会实时显示在这里。`}
                    </span>
                  </div>
                ) : logTab === 'release' ? (
                  release.logs.map((line, index) => (
                    <div class="pr-prod-log-line" key={`${index}-${line.slice(0, 24)}`}>
                      <span class="pr-prod-log-index">{String(index + 1).padStart(3, '0')}</span>
                      <span>{line}</span>
                    </div>
                  ))
                ) : (
                  buildLogs.map((entry, index) => (
                    <div class={`pr-prod-log-line${entry.stream === 'stderr' ? ' is-err' : ''}`} key={`${index}-${entry.line.slice(0, 24)}`}>
                      <span class="pr-prod-log-index">{String(index + 1).padStart(3, '0')}</span>
                      <span>{entry.line}</span>
                    </div>
                  ))
                )}
              </div>
            </section>
          </div>
        </div>
      )}

      <footer class="pr-prod-actionbar">
        <div class="pr-prod-action-info">
          <span class={`pr-prod-phase ${phaseTone(release.phase)}`}>
            <IconShield />
            {productionPhaseLabel(release.phase)}
          </span>
          <div class="pr-prod-action-text">
            <b>
              {resendMode ? '局部重发' : '正式发布'}
              {' · '}
              {orderedSelected.length
                ? orderedSelected.map((item) => productionProjectLabel(item)).join(' → ')
                : '未选择项目'}
            </b>
            <span>
              {running
                ? (cancelling ? '正在取消，等待当前步骤收尾…' : '串行发布进行中…')
                : canRunProduction
                  ? (resendMode ? '只发布本次勾选的项目，已尝试项目全部成功后才能解除门禁。' : '将在已开启门禁的前提下按固定顺序串行发布。')
                  : runIssueText}
            </span>
          </div>
        </div>
        <div class="pr-prod-action-buttons">
          {(running || release.phase === 'deploying') && (
            <button
              class="pr-btn pr-btn-danger"
              type="button"
              onClick={() => void cancelProduction()}
              disabled={cancelling}
            >
              <IconStop />
              <span>{cancelling ? '取消中…' : '取消发布'}</span>
            </button>
          )}
          <button
            class="pr-btn pr-btn-primary"
            type="button"
            onClick={() => void startProduction()}
            disabled={!canRunProduction}
            title={runIssueText || (resendMode ? '局部重发所选项目' : '开始正式发布')}
          >
            <IconPlay />
            <span>{running ? '发布中…' : resendMode ? '局部重发所选项目' : '开始正式发布'}</span>
          </button>
          <button
            class="pr-btn pr-btn-danger pr-prod-confirm-btn"
            type="button"
            onClick={askFinalConfirm}
            disabled={!canFinalConfirm}
            title={finalIssueText || '确认解除两端门禁并结束本轮正式部署'}
          >
            <IconShield />
            <span>{gateAction === 'confirm' ? '解除中…' : '最终确认并解除门禁'}</span>
          </button>
        </div>
      </footer>

      <DeployTargetDrawer
        open={deploy.editing}
        form={deploy.form}
        busy={deploy.busy}
        probing={deploy.probing}
        saving={deploy.saving}
        firstFieldRef={deploy.firstFieldRef}
        onUpdate={deploy.update}
        onClose={deploy.closeEditor}
        onProbe={() => void deploy.probe()}
        onSave={() => void deploy.saveTarget()}
        onDelete={deploy.deleteTarget}
      />

      <ConfirmDialog
        request={confirm}
        onCancel={() => setConfirm(null)}
        onConfirm={runConfirm}
      />

      <ConfirmDialog
        request={deploy.confirmRequest}
        busy={deploy.busy}
        onCancel={() => deploy.setConfirmRequest(null)}
        onConfirm={deploy.runConfirm}
      />
    </div>
  )
}
