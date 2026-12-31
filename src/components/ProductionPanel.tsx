import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import * as client from '../lib/client'
import { useDeploy } from '../lib/useDeploy'
import { useLogFollow } from '../lib/log-follow'
import { QuietLoad } from '../lib/quiet-load'
import { DeployTargetDrawer } from './DeployTargetDrawer'
import { ConfirmDialog, type ConfirmRequest } from './ConfirmDialog'
import { ProductionFlowCanvas, type ProductionCanvasStage } from './ProductionFlowCanvas'
import { ProductionInspector } from './ProductionInspector'
import { formatBytes } from './deploy-format'
import { IconChevronDown, IconPlay, IconRefresh, IconShield, IconStop, IconX } from './icons'
import {
  EMPTY_GATE_FIELDS,
  PRODUCTION_GATE_FIELD_DEFS,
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
  productionPhaseTone,
  productionProjectLabel,
  productionProjectOrdered,
  productionReadyToConfirm,
  productionStepFor,
  productionTargetChecks,
  type ProductionStageId,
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
  onInspectorChange?: (open: boolean) => void
  active?: boolean
}

type GateAction = '' | 'prepare' | 'save' | 'open' | 'restore' | 'confirm'

interface PendingPanelConfirm extends ConfirmRequest {
  run: () => Promise<void>
}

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

export function ProductionPanel({ onBusyChange, onInspectorChange, active = true }: Props) {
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
  const [selectedStage, setSelectedStage] = useState<ProductionStageId>('gate')
  const [inspectorOpen, setInspectorOpen] = useState(() => window.innerWidth > 1180)
  const [dockTab, setDockTab] = useState<'release' | 'build'>('release')
  const [dockOpen, setDockOpen] = useState(true)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const deploy = useDeploy(undefined, undefined, true)

  const mountedRef = useRef(true)
  const activeRef = useRef(active)
  const sessionRef = useRef<string | null>(null)
  const gateFieldsRef = useRef(gateFields)
  const savedFieldsRef = useRef(savedFields)
  const buildAbortRef = useRef<AbortController | null>(null)
  const runAbortRef = useRef<AbortController | null>(null)
  const noticeTimerRef = useRef(0)
  const logFollow = useLogFollow(
    `${dockTab}:${dockOpen}:${release.sessionId}:${buildTargetId}`,
    [release.logs.length, buildLogs.length],
  )
  const onBusyRef = useRef(onBusyChange)
  onBusyRef.current = onBusyChange
  const onInspectorChangeRef = useRef(onInspectorChange)
  onInspectorChangeRef.current = onInspectorChange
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
  const locked = productionBusy || loading
  const targetChecks = useMemo(
    () => productionTargetChecks(deploy.state.targets),
    [deploy.state.targets],
  )
  const orderedSelected = productionProjectOrdered(selected)
  const attemptedFailed = productionProjectOrdered(release.attemptedProjects).filter((projectId) =>
    PRODUCTION_PORTS.some((port) => productionStepFor(release, projectId, port)?.status !== 'success'),
  )
  const resendMode = release.attemptedProjects.length > 0
    || ['waiting-confirm', 'failed', 'cancelled'].includes(release.phase)
  const buildPercent = Math.max(0, Math.min(100, buildProgress.percent || 0))
  const runPercent = Math.max(0, Math.min(100, runProgress.percent || 0))
  const releaseRunning = running || release.phase === 'deploying'
  const completedPhase = release.phase === 'completed'
  const restoredPhase = release.phase === 'restored'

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

  function showDock(tab: 'release' | 'build'): void {
    setDockTab(tab)
    setDockOpen(true)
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

  async function reloadAll(announce = true): Promise<void> {
    if (locked) return
    setRefreshing(true)
    try {
      const [list, state] = await Promise.all([client.readProjects(), client.readProductionState()])
      if (!mountedRef.current) return
      setProjects(list)
      syncRelease(state)
      if (announce) flashNotice('状态已刷新')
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
    const wasActive = activeRef.current
    activeRef.current = active
    if (!active || wasActive) return
    void reloadAll(false)
    void deploy.refresh()
  }, [active])

  useEffect(() => {
    onBusyRef.current?.(productionBusy)
  }, [productionBusy])

  useEffect(() => {
    onInspectorChangeRef.current?.(inspectorOpen)
  }, [inspectorOpen])

  useEffect(() => {
    const compact = window.matchMedia('(max-width: 760px)')
    setDockOpen(!compact.matches)
  }, [])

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
    showDock('build')
    logFollow.reset()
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
      showDock('release')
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
      showDock('release')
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
      showDock('release')
      setSelectedStage('build')
      flashNotice('两端门禁已开启，可以继续正式打包并开始正式发布。', 3400)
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
          showDock('release')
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
    showDock('release')
    logFollow.reset()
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
        setSelectedStage('confirm')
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
    if (!gateComplete) return `还有 ${PRODUCTION_GATE_FIELD_DEFS.length - gateCount} 个必填字段未填写，不能开启门禁`
    if (!release.gateValid || release.phase !== 'gate-ready') return '门禁信息未通过校验，请检查后重新保存'
    return ''
  }

  const openGateIssueText = openGateIssue()
  const canOpenGate = !release.gateOpen && release.gatePrepared && openGateIssueText === ''

  function finalIssue(): string {
    if (releaseRunning) return '正式发布进行中，请等待流程结束或取消'
    if (buildingId) return '正式打包进行中'
    if (gateAction) return '门禁操作进行中'
    if (deploy.busy) return '部署目标正在保存'
    if (completedPhase) return '本轮已完成，门禁已关闭'
    if (restoredPhase) return '门禁已恢复为原始状态，本轮结束'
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
          showDock('release')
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
  const attemptedReady = productionReadyToConfirm(release)
  const stepPhaseNote = release.phase === 'deploying'
    ? '正在按 管理端 → 算力端 → 门户端 串行发布，同项目先 20122 后 20222。'
    : release.phase === 'waiting-confirm'
      ? '已选项目全部成功。确认前仍可只勾选部分项目进行局部重发。'
      : completedPhase
        ? '本轮正式环境部署已结束，两端门禁已关闭。如需再次发布请重新准备门禁。'
        : resendMode
          ? '可只勾选需要重发的项目再次发布；已尝试项目全部成功后，才能最终确认解除门禁。'
          : '请先完成门禁与目标检查，再开始串行发布。'

  const passedTargets = targetChecks.filter((item) => item.ok).length
  const targetAllOk = passedTargets === targetChecks.length
  const selectedProject = (projectId: ProductionProjectId) => projects.find((item) => item.id === projectId)
  const selectedBuildIssues = orderedSelected.map((projectId) => productionBuildValidation(selectedProject(projectId)))
  const selectedArtifactIssues = orderedSelected.map((projectId) => ({
    projectId,
    issue: productionArtifactValidation(selectedProject(projectId)),
  }))
  const allArtifactsOk = orderedSelected.length > 0 && selectedArtifactIssues.every((item) => !item.issue)
  const buildableSelected = orderedSelected.length > 0 && selectedBuildIssues.every((issue) => !issue)
  const buildableAny = orderedSelected.some((projectId) => !productionBuildValidation(selectedProject(projectId)))
  const artifactReadySelected = selectedArtifactIssues.filter((item) => !item.issue).length

  const attemptedStepList = release.attemptedProjects.flatMap((projectId) =>
    PRODUCTION_PORTS.map((port) => productionStepFor(release, projectId, port)),
  )
  const attemptedStepSuccess = attemptedStepList.filter((step) => step?.status === 'success').length
  const attemptedStepPercent = attemptedStepList.length
    ? Math.round((attemptedStepSuccess / attemptedStepList.length) * 100)
    : 0
  const releaseCanvasPercent = releaseRunning
    ? runPercent
    : attemptedReady || completedPhase
      ? 100
      : attemptedStepPercent
  const showReleaseProgress = releaseRunning || releaseCanvasPercent > 0 || completedPhase

  const gateNodeTone: ProductionCanvasStage['tone'] = gateAction
    ? 'active'
    : completedPhase
      ? 'ok'
      : restoredPhase
        ? 'warn'
        : release.gateOpen
          ? 'active'
          : release.gateSaved && release.gateValid && release.phase === 'gate-ready'
            ? 'ok'
            : release.gatePrepared
              ? 'warn'
              : 'muted'
  const gateNodeNote = release.gateOpen
    ? '两端门禁已开启，发布完成后确认解除'
    : !release.gatePrepared
      ? '先备份并关闭两端门禁'
      : gateDirty
        ? '门禁信息有未保存修改'
        : !gateComplete
          ? `还需填写 ${PRODUCTION_GATE_FIELD_DEFS.length - gateCount} 个必填字段`
          : release.gateSaved && release.gateValid
            ? '字段完整已保存，可以开启门禁'
            : '保存门禁信息后开启门禁'
  const gateCanvas: ProductionCanvasStage = {
    tone: gateNodeTone,
    statusLabel: release.phase === 'idle' ? '待准备' : productionPhaseLabel(release.phase),
    primary: release.phase === 'idle' ? '门禁未准备' : productionPhaseLabel(release.phase),
    checks: [
      { label: '必填字段', value: `${gateCount} / ${PRODUCTION_GATE_FIELD_DEFS.length}`, ok: gateComplete },
      {
        label: '门禁状态',
        value: release.gateOpen ? '已开启' : release.gatePrepared ? '已关闭' : '未准备',
        ok: release.gatePrepared,
      },
    ],
    note: gateNodeNote,
    edgeActive: release.gateOpen,
  }

  const buildChecks = PRODUCTION_PROJECTS.map((projectId) => {
    const project = selectedProject(projectId)
    const buildIssue = productionBuildValidation(project)
    const artifactIssue = productionArtifactValidation(project)
    return {
      label: productionProjectLabel(projectId),
      value: buildIssue
        ? (project?.branch && project.branch !== 'develop' ? '分支不符' : '不可打包')
        : artifactIssue
          ? '待打包'
          : '就绪',
      ok: !buildIssue && !artifactIssue,
    }
  })
  const buildNodeTone: ProductionCanvasStage['tone'] = buildingId
    ? 'active'
    : buildableSelected && allArtifactsOk
      ? 'ok'
      : buildableAny
        ? 'warn'
        : 'warn'
  const buildCanvas: ProductionCanvasStage = {
    tone: buildNodeTone,
    statusLabel: buildingId ? `${Math.round(buildPercent)}%` : `已选 ${orderedSelected.length} / ${PRODUCTION_PROJECTS.length}`,
    primary: buildingId
      ? `${productionProjectLabel(buildingId)} 打包中`
      : `已选 ${orderedSelected.length} / ${PRODUCTION_PROJECTS.length}`,
    progress: buildingId ? { percent: buildPercent } : undefined,
    checks: buildingId ? undefined : buildChecks,
    note: buildingId
      ? `${buildStageLabel(buildProgress.stage)}${buildProgress.message ? ` · ${buildProgress.message}` : ''}`
      : orderedSelected.length === 0
        ? '先在检查器勾选要发布的项目'
        : buildableSelected
          ? '仅 develop 分支 · prod-193 预设'
          : '有项目不在 develop 分支，无法正式打包',
    action: buildingId ? 'build-stop' : null,
    actionTitle: buildingId ? '取消打包' : undefined,
    edgeActive: allArtifactsOk,
  }

  const artifactChecks = orderedSelected.length > 0
    ? selectedArtifactIssues.map(({ projectId, issue }) => {
      const project = selectedProject(projectId)
      return {
        label: productionProjectLabel(projectId),
        value: issue
          ? (project?.zip ? 'SDK 未就绪' : '缺 dist.zip')
          : formatBytes(project!.zip!.bytes),
        ok: !issue,
      }
    })
    : [{ label: '项目选择', value: '未选择', ok: false }]
  const firstArtifactIssue = selectedArtifactIssues.find((item) => item.issue)
  const artifactCanvas: ProductionCanvasStage = {
    tone: allArtifactsOk ? 'ok' : 'warn',
    statusLabel: allArtifactsOk ? '可发布' : '需检查',
    primary: orderedSelected.length > 0
      ? `${artifactReadySelected} / ${orderedSelected.length} 就绪`
      : '未选择项目',
    checks: artifactChecks,
    note: firstArtifactIssue
      ? `${productionProjectLabel(firstArtifactIssue.projectId)}：${firstArtifactIssue.issue}`
      : allArtifactsOk
        ? '主包与 SDK 可供正式发布'
        : '勾选项目后检查产物',
    edgeActive: allArtifactsOk,
  }

  const targetChecksByProject = PRODUCTION_PROJECTS.map((projectId) => {
    const passed = targetChecks.filter((item) => item.projectId === projectId && item.ok).length
    return {
      label: productionProjectLabel(projectId),
      value: `${passed} / ${PRODUCTION_PORTS.length}`,
      ok: passed === PRODUCTION_PORTS.length,
    }
  })
  const targetCanvas: ProductionCanvasStage = {
    tone: targetAllOk ? 'ok' : 'warn',
    statusLabel: targetAllOk ? '目标就绪' : `差 ${targetChecks.length - passedTargets} 个`,
    primary: `通过 ${passedTargets} / ${targetChecks.length}`,
    checks: targetChecksByProject,
    note: targetAllOk
      ? '6 个正式目标已就绪'
      : `固定 ${PRODUCTION_HOST} · 20122 / 20222`,
    edgeActive: targetAllOk,
  }

  const releaseDone = attemptedReady || completedPhase
  const releaseNodeTone: ProductionCanvasStage['tone'] = releaseRunning
    ? 'active'
    : releaseDone
      ? 'ok'
      : release.phase === 'failed' || attemptedFailed.length > 0
        ? 'danger'
        : release.phase === 'cancelled'
          ? 'warn'
          : release.attemptedProjects.length > 0
            ? 'warn'
            : 'muted'
  const releaseCanvas: ProductionCanvasStage = {
    tone: releaseNodeTone,
    statusLabel: releaseRunning
      ? '发布中'
      : releaseDone
        ? '已发布'
        : release.phase === 'failed'
          ? '失败'
          : release.phase === 'cancelled'
            ? '已取消'
            : release.attemptedProjects.length > 0
              ? '待续发'
              : '待开始',
    primary: releaseRunning
      ? '发布中'
      : releaseDone
        ? '已发布'
        : release.phase === 'failed'
          ? '发布失败'
          : release.phase === 'cancelled'
            ? '已取消'
            : release.attemptedProjects.length > 0
              ? '待续发'
              : '待发布',
    progress: showReleaseProgress
      ? {
        percent: releaseCanvasPercent,
        tone: releaseDone ? 'ok' : release.phase === 'failed' || release.phase === 'cancelled' ? 'warn' : undefined,
      }
      : undefined,
    note: releaseRunning
      ? (runProgress.message || '等待发布输出')
      : attemptedFailed.length > 0
        ? `待重发：${attemptedFailed.map((item) => productionProjectLabel(item)).join('、')}`
        : '管理端 → 算力端 → 门户端',
    action: releaseRunning ? 'stop' : 'run',
    actionDisabled: !releaseRunning && !canRunProduction,
    actionTitle: releaseRunning
      ? '停止正式发布'
      : canRunProduction
        ? (resendMode ? '局部重发所选项目' : '开始正式发布')
        : runIssueText,
    edgeActive: releaseDone,
  }

  const confirmNodeTone: ProductionCanvasStage['tone'] = gateAction === 'confirm'
    ? 'active'
    : completedPhase
      ? 'ok'
      : restoredPhase
        ? 'warn'
        : canFinalConfirm
          ? 'active'
          : attemptedFailed.length > 0
            ? 'danger'
            : release.gateOpen
              ? 'warn'
              : 'muted'
  const confirmCanvas: ProductionCanvasStage = {
    tone: confirmNodeTone,
    statusLabel: completedPhase
      ? '已完成'
      : canFinalConfirm
        ? '可解除'
        : attemptedFailed.length > 0
          ? '待重发'
          : release.gateOpen
            ? '等待发布'
            : '未就绪',
    primary: completedPhase
      ? '本轮已完成'
      : restoredPhase
        ? '已恢复原始'
        : canFinalConfirm
          ? '可解除门禁'
          : attemptedFailed.length > 0
            ? '待重发成功'
            : release.gateOpen
              ? '等待发布'
              : '未到确认',
    checks: [
      {
        label: '门禁状态',
        value: release.gateOpen ? '开启中' : completedPhase ? '已解除' : release.gatePrepared ? '已关闭' : '未准备',
        ok: release.gateOpen || completedPhase,
      },
      {
        label: '已尝试项目',
        value: `${release.attemptedProjects.length} / ${PRODUCTION_PROJECTS.length}`,
        ok: attemptedReady || completedPhase,
      },
    ],
    note: completedPhase
      ? '门禁已关闭，本轮结束'
      : canFinalConfirm
        ? '全部成功，核对后解除两端门禁'
        : finalIssueText,
    action: canFinalConfirm ? 'confirm' : null,
    actionTitle: canFinalConfirm ? '确认解除门禁' : undefined,
  }

  const stages: Record<ProductionStageId, ProductionCanvasStage> = {
    gate: gateCanvas,
    build: buildCanvas,
    artifact: artifactCanvas,
    target: targetCanvas,
    release: releaseCanvas,
    confirm: confirmCanvas,
  }

  const stageSubtitle = (() => {
    switch (selectedStage) {
      case 'gate':
        return `${productionPhaseLabel(release.phase)} · 已填写 ${gateCount} / ${PRODUCTION_GATE_FIELD_DEFS.length}`
      case 'build':
        return `已选 ${orderedSelected.length} / ${PRODUCTION_PROJECTS.length} · develop · prod-193`
      case 'artifact':
        return orderedSelected.length > 0
          ? `${artifactReadySelected} / ${orderedSelected.length} 个已选项目就绪`
          : '未选择发布项目'
      case 'target':
        return `通过 ${passedTargets} / ${targetChecks.length} 个正式目标`
      case 'release':
        return releaseRunning
          ? `发布中 · ${Math.round(runPercent)}%`
          : resendMode
            ? '局部重发模式'
            : '固定顺序串行发布'
      case 'confirm':
        return completedPhase
          ? '本轮已完成'
          : canFinalConfirm
            ? '可解除门禁'
            : '尚未满足解除条件'
    }
  })()

  const releaseLogCount = release.logs.length
  const buildLogCount = buildLogs.length
  const activeLogCount = dockTab === 'release' ? releaseLogCount : buildLogCount
  const dockRunning = dockTab === 'release' ? releaseRunning : Boolean(buildingId)
  const dockProgress = dockTab === 'release'
    ? (releaseRunning ? runPercent : attemptedReady || completedPhase ? 100 : attemptedStepPercent)
    : buildPercent
  const dockStage = dockTab === 'release'
    ? (releaseRunning ? '正式发布' : productionPhaseLabel(release.phase))
    : (buildingId ? buildStageLabel(buildProgress.stage) : '待开始')
  const shownError = error || deploy.error
  const shownNotice = notice || deploy.notice

  return (
    <div class="pr-prod-panel" hidden={!active}>
      <section class="wf-canvas-stage pr-canvas-pane" aria-label="正式发布工作流">
        <div class="wf-content-toolbar pr-flowbar">
          <div class="wf-tabs pr-flow-tabs" role="tablist" aria-label="正式流">
            <span class="pr-flow-label">正式流</span>
            <button type="button" role="tab" aria-selected="true" class="wf-tab pr-flow-tab is-active">
              193 正式流
            </button>
            <span class="pr-prod-flow-note">管理端 → 算力端 → 门户端 · 同项目 20122 → 20222</span>
          </div>
          <div class="pr-flow-tools">
            <span class={`pr-prod-phase ${productionPhaseTone(release.phase)}`} title="本轮阶段">
              <IconShield />
              {productionPhaseLabel(release.phase)}
            </span>
            <button
              class="wf-btn wf-btn-ghost pr-btn pr-btn-ghost"
              type="button"
              onClick={() => void reloadAll()}
              disabled={refreshing || locked}
            >
              <IconRefresh />
              <span>{refreshing ? '刷新中…' : '刷新'}</span>
            </button>
            {releaseRunning ? (
              <button
                class="wf-btn wf-btn-danger pr-btn pr-btn-danger"
                type="button"
                onClick={() => void cancelProduction()}
                disabled={cancelling}
              >
                <IconStop />
                <span>{cancelling ? '正在取消…' : '停止流程'}</span>
              </button>
            ) : (
              <button
                class="wf-btn wf-btn-primary pr-btn pr-btn-primary"
                type="button"
                onClick={() => void startProduction()}
                disabled={!canRunProduction}
                title={canRunProduction ? (resendMode ? '局部重发所选项目' : '开始正式发布') : runIssueText}
              >
                <IconPlay />
                <span>{resendMode ? '局部重发' : '开始正式发布'}</span>
              </button>
            )}
          </div>
        </div>

        {loading && (
          <div class="pr-prod-loading">
            <QuietLoad label="读取正式发布状态与项目信息…" />
          </div>
        )}
        {shownError && (
          <div class="pr-alert" role="alert">
            <span class="pr-alert-icon"><IconX /></span>
            <span class="pr-alert-text">{shownError}</span>
            <button
              class="wf-btn wf-btn-ghost wf-btn-sm"
              type="button"
              onClick={() => {
                setError('')
                deploy.setError('')
              }}
            >
              关闭
            </button>
          </div>
        )}
        {shownNotice && <div class="pr-toast" role="status">{shownNotice}</div>}

        <div class="pr-canvas-mount">
          <ProductionFlowCanvas
            selected={inspectorOpen ? selectedStage : null}
            onSelect={(id) => {
              setSelectedStage(id)
              setInspectorOpen(true)
            }}
            stages={stages}
            flowing={releaseRunning}
            onRun={() => void startProduction()}
            onStop={() => void cancelProduction()}
            onBuildStop={cancelBuild}
            onConfirm={askFinalConfirm}
          />
        </div>
      </section>

      {inspectorOpen && (
        <button
          class="pr-inspector-scrim"
          type="button"
          aria-label="关闭检查器"
          onClick={() => setInspectorOpen(false)}
        />
      )}

      {inspectorOpen && (
        <ProductionInspector
          stage={selectedStage}
          subtitle={stageSubtitle}
          onClose={() => setInspectorOpen(false)}
          release={release}
          gateFields={gateFields}
          gateDirty={gateDirty}
          gateCount={gateCount}
          gateComplete={gateComplete}
          gateEditable={gateEditable}
          gateInputsLocked={gateInputsLocked}
          gateAction={gateAction}
          canPrepareGate={canPrepareGate}
          canSaveGate={canSaveGate}
          canOpenGate={canOpenGate}
          canRestoreGate={canRestoreGate}
          openGateIssueText={openGateIssueText}
          onUpdateGateField={updateGateField}
          onPrepareGate={() => void prepareGate()}
          onSaveGate={() => void saveGate()}
          onOpenGate={() => void openGate()}
          onRestoreGate={askRestoreGate}
          onCopyText={(value, label) => void copyText(value, label)}
          projects={projects}
          selected={orderedSelected}
          locked={locked}
          buildingId={buildingId}
          buildProgress={buildProgress}
          buildPercent={buildPercent}
          onToggleProject={toggleProject}
          onBuildProject={(projectId) => void buildProject(projectId)}
          onCancelBuild={cancelBuild}
          targets={deploy.state.targets}
          targetsLoading={deploy.loading}
          targetChecks={targetChecks}
          onEditTarget={editTarget}
          running={releaseRunning}
          cancelling={cancelling}
          runProgress={runProgress}
          runPercent={runPercent}
          resendMode={resendMode}
          attemptedFailed={attemptedFailed}
          canRunProduction={canRunProduction}
          runIssueText={runIssueText}
          stepPhaseNote={stepPhaseNote}
          onStartProduction={() => void startProduction()}
          onCancelProduction={() => void cancelProduction()}
          canFinalConfirm={canFinalConfirm}
          finalIssueText={finalIssueText}
          onAskFinalConfirm={askFinalConfirm}
        />
      )}

          <section class={`wf-dock pr-dock ${dockOpen ? 'is-open' : 'is-collapsed'}`}>
            <header class="pr-dock-head">
              <div class="wf-tabs pr-dock-tabs" role="tablist" aria-label="运行日志">
                <button
                  type="button"
                  role="tab"
                  aria-selected={dockTab === 'release'}
                  class={`wf-tab${dockTab === 'release' ? ' is-active' : ''}`}
                  onClick={() => {
                    setDockTab('release')
                    setDockOpen(true)
                  }}
                >
                  正式发布日志 <em>{releaseLogCount}</em>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={dockTab === 'build'}
                  class={`wf-tab${dockTab === 'build' ? ' is-active' : ''}`}
                  onClick={() => {
                    setDockTab('build')
                    setDockOpen(true)
                  }}
                >
                  打包日志 <em>{buildLogCount}</em>
                </button>
              </div>
              <div class="pr-dock-tools">
                {(dockRunning || dockProgress > 0) && (
                  <span class="pr-dock-stage">{dockStage} · {Math.round(dockProgress)}%</span>
                )}
                <button
                  class="wf-icon-btn pr-icon-btn"
                  type="button"
                  aria-label={dockOpen ? '收起运行日志' : '展开运行日志'}
                  aria-expanded={dockOpen}
                  onClick={() => setDockOpen((value) => !value)}
                >
                  <IconChevronDown />
                </button>
              </div>
            </header>
            {dockOpen && (
              <div
                ref={logFollow.ref}
                class="pr-console"
                aria-live="polite"
                onScroll={logFollow.onScroll}
              >
                {activeLogCount === 0 ? (
                  <div class="pr-console-empty">
                    {dockTab === 'release'
                      ? '还没有正式发布日志，准备门禁或开始发布后会显示在这里。'
                      : `还没有打包输出${buildTargetId ? `（${productionProjectLabel(buildTargetId)}）` : ''}，开始正式打包后会实时显示在这里。`}
                  </div>
                ) : dockTab === 'release' ? (
                  release.logs.map((line, index) => (
                    <div class="pr-log" key={`${index}-${line.slice(0, 24)}`}>
                      <span class="pr-log-index">{String(index + 1).padStart(3, '0')}</span>
                      <span>{line}</span>
                    </div>
                  ))
                ) : (
                  buildLogs.map((entry, index) => (
                    <div class={`pr-log${entry.stream === 'stderr' ? ' is-err' : ''}`} key={`${index}-${entry.line.slice(0, 24)}`}>
                      <span class="pr-log-index">{String(index + 1).padStart(3, '0')}</span>
                      <span>{entry.line}</span>
                    </div>
                  ))
                )}
              </div>
            )}
      </section>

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
    </div>
  )
}
