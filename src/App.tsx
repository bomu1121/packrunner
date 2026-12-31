import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { applyThemeTokens, type PaneTheme } from './lib/wensu-pane'
import * as client from './lib/client'
import { useDeploy } from './lib/useDeploy'
import { useLogFollow } from './lib/log-follow'
import type { CanvasArtifact } from './components/FlowCanvas'
import { Inspector } from './components/Inspector'
import { RecordsDrawer } from './components/RecordsDrawer'
import { DeployTargetDrawer } from './components/DeployTargetDrawer'
import { ConfirmDialog } from './components/ConfirmDialog'
import { ProductionPanel } from './components/ProductionPanel'
import {
  ServerCanvas,
  type BuildableServerRow,
  type OperationBatchView,
} from './components/ServerCanvas'
import { ServerTabs } from './components/ServerTabs'
import { deployStageLabel, formatBytes } from './components/deploy-format'
import {
  IconBranch,
  IconChevronDown,
  IconHistory,
  IconRefresh,
  IconSliders,
  IconX,
} from './components/icons'
import { buildServerView, isWorkbenchTarget, type ServerGroup, type ServerRow } from './lib/servers'
import { productionTargetChecks } from './lib/production'
import { flowKey, orderedPresets, resolveFlowPrefs } from './workflow'
import type {
  BranchList,
  BreakpointId,
  BuildLogEntry,
  BuildProgress,
  BuildResult,
  FlowPrefs,
  HistoryItem,
  ModuleId,
  PackPreset,
  PackProject,
} from './types'

function errorText(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause)
}

const WORKBENCH_MODULES: ModuleId[] = ['workspace', 'config', 'build', 'artifact', 'target', 'release']

function stageLabel(stage: string): string {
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
    case 'stdout':
    case 'stderr':
      return '构建中'
    default:
      return stage || '待开始'
  }
}

function isHistoryItem(value: unknown): value is HistoryItem {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const row = value as Record<string, unknown>
  return typeof row.id === 'string' && typeof row.projectId === 'string' && typeof row.zipPath === 'string'
}

export function App() {
  const [productionActive, setProductionActive] = useState(false)
  const [productionMounted, setProductionMounted] = useState(false)
  const [productionBusy, setProductionBusy] = useState(false)
  const [productionInspectorOpen, setProductionInspectorOpen] = useState(() => window.innerWidth > 1180)
  const [activeServerId, setActiveServerId] = useState('')
  const [theme, setTheme] = useState<PaneTheme | null>(null)
  const [active, setActive] = useState(true)
  const [projects, setProjects] = useState<PackProject[]>([])
  const [activeId, setActiveId] = useState('')
  const [presetByProject, setPresetByProject] = useState<Record<string, string>>({})
  const [branches, setBranches] = useState<BranchList | null>(null)
  const [branchChoice, setBranchChoice] = useState('')
  const [branchBusy, setBranchBusy] = useState(false)
  const [branchError, setBranchError] = useState('')
  const [preclean, setPreclean] = useState(true)
  const [prune, setPrune] = useState(true)
  const [renameTo, setRenameTo] = useState('')
  const [openWhenDone, setOpenWhenDone] = useState(false)
  const [flowPrefs, setFlowPrefs] = useState<Record<string, FlowPrefs>>({})
  const [running, setRunning] = useState(false)
  const [buildBatch, setBuildBatch] = useState<OperationBatchView | null>(null)
  const [progress, setProgress] = useState<BuildProgress>({ stage: '', percent: 0, message: '' })
  const [logs, setLogs] = useState<BuildLogEntry[]>([])
  const [result, setResult] = useState<BuildResult | null>(null)
  const [history, setHistory] = useState<HistoryItem[]>([])
  const [selectedModule, setSelectedModule] = useState<ModuleId>('build')
  const [inspectorOpen, setInspectorOpen] = useState(() => window.innerWidth > 1180)
  const [recordsOpen, setRecordsOpen] = useState(false)
  const [dockTab, setDockTab] = useState<'build' | 'deploy'>('build')
  const [dockOpen, setDockOpen] = useState(true)
  const [chainRunning, setChainRunning] = useState(false)
  const [pausedAt, setPausedAt] = useState<BreakpointId | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [booted, setBooted] = useState(false)
  const abortRef = useRef<AbortController | null>(null)
  const batchCancelRef = useRef(false)
  const pauseResolverRef = useRef<((cont: boolean) => void) | null>(null)
  const chainAbortRef = useRef(false)
  const noticeTimerRef = useRef(0)
  const activeIdRef = useRef(activeId)
  activeIdRef.current = activeId

  const project = useMemo(
    () => projects.find((item) => item.id === activeId) || projects[0],
    [projects, activeId],
  )
  const preset = useMemo(() => {
    if (!project) return undefined
    const list = orderedPresets(project)
    const saved = list.find((item) => item.id === presetByProject[project.id])
    return saved || list.find((item) => item.id === 'prod-193') || list[0]
  }, [project, presetByProject])
  const deploy = useDeploy(project, preset?.id, running, isWorkbenchTarget)
  const deployRef = useRef(deploy)
  deployRef.current = deploy
  const logFollow = useLogFollow(`${dockTab}:${dockOpen}`, [logs.length, deploy.logs.length])

  const presetByTarget = useMemo(() => {
    const map: Record<string, string> = {}
    for (const item of deploy.state.targets) {
      const projectId = item.projectId || 'admin'
      const chosen = presetByProject[projectId]
      if (chosen) map[item.id] = chosen
    }
    return map
  }, [deploy.state.targets, presetByProject])
  const serverView = useMemo(
    () => buildServerView(deploy.state.targets, projects, presetByTarget),
    [deploy.state.targets, projects, presetByTarget],
  )
  const activeServer = useMemo(
    () => serverView.servers.find((server) => server.id === activeServerId) || serverView.servers[0],
    [serverView.servers, activeServerId],
  )
  const productionReady = useMemo(
    () => productionTargetChecks(deploy.state.targets).every((check) => check.ok),
    [deploy.state.targets],
  )
  const activeRow = activeServer?.rows.find((row) => row.target.id === deploy.targetId)
    || activeServer?.rows.find((row) => row.project?.id === project?.id)
  const activeServerRowsKey = activeServer ? activeServer.rows.map((row) => row.target.id).join('|') : ''
  const deployBatchView: OperationBatchView | null = deploy.batch
    ? {
        total: deploy.batch.total,
        index: deploy.batch.index,
        currentKey: deploy.batch.currentTargetId,
        currentLabel: deploy.batch.currentLabel,
        completedKeys: deploy.batch.completedTargetIds,
      }
    : null

  const flowList = useMemo(() => orderedPresets(project), [project])
  const currentFlowKey = project && preset ? flowKey(project.id, preset.id) : ''
  const prefs = resolveFlowPrefs(flowPrefs, currentFlowKey)
  const modules = WORKBENCH_MODULES
  const effectiveSelected: ModuleId = modules.includes(selectedModule) ? selectedModule : modules[0] || 'build'
  const renameOptions = useMemo(() => {
    if (!preset || project?.layout !== 'env-folders') return []
    return Array.from(new Set([preset.outputEnv, preset.zipEnv].filter((item): item is string => Boolean(item))))
  }, [preset, project])
  const dirtyCount = project?.dirtyFiles || branches?.dirtyFiles || 0
  const branchLocked = running || deploy.running || branchBusy || dirtyCount > 0 || chainRunning || Boolean(pausedAt)
  const busy = running || deploy.running || deploy.saving || deploy.probing
  const flowLocked = busy || branchBusy || chainRunning || Boolean(pausedAt)
  const serverLocked = flowLocked
  const progressPercent = Math.max(0, Math.min(100, progress.percent || 0))
  const stageText = progress.stage ? stageLabel(progress.stage) : '待开始'
  const projectBuildHistory = history.filter((item) => item.projectId === project?.id)
  const projectDeployHistory = deploy.projectDeployHistory
  const recordCount = projectBuildHistory.length + projectDeployHistory.length
  const deployEntries = deploy.logs.map((line) => ({ stream: 'stdout', line }))
  const activeLogs = dockTab === 'build' ? logs : deployEntries
  const dockRunning = dockTab === 'build' ? running : deploy.running
  const dockProgress = dockTab === 'build' ? progressPercent : deploy.percent
  const dockStage = dockTab === 'build'
    ? stageText
    : deploy.progress.stage
      ? deployStageLabel(deploy.progress.stage)
      : deploy.running
        ? '发布中'
        : '待开始'
  const shownError = error || deploy.error
  const shownNotice = notice || deploy.notice
  const modeLocked = busy || productionBusy || branchBusy || chainRunning || Boolean(pausedAt)
  const activeInspectorOpen = productionActive ? productionInspectorOpen : inspectorOpen

  const command = preset
    ? preclean && preset.cleanScript
      ? `npm run ${preset.cleanScript} && npm run ${preset.script}`
      : `npm run ${preset.script}`
    : '等待选择预设'

  const sdkRequired = Boolean(project?.sdkRequired)
  const mainOk = Boolean(project?.zip || result)
  const sdkOk = !sdkRequired || (result ? Boolean(result.sdk) : project?.sdkState === 'ready')
  const artifact: CanvasArtifact = {
    mainOk,
    mainLabel: result ? formatBytes(result.zipBytes) : project?.zip ? formatBytes(project.zip.bytes) : '缺失',
    sdkRequired,
    sdkOk,
    sdkLabel: sdkRequired
      ? sdkOk
        ? result?.sdk
          ? formatBytes(result.sdk.bytes)
          : '就绪'
        : project?.sdkState === 'stale'
          ? '过期'
          : '未就绪'
      : '无需',
    warning: sdkRequired && !sdkOk ? 'SDK 包与主包不同步，发布会被宿主拦截' : null,
  }

  useEffect(() => {
    let disposed = false
    // The shell is complete on this first commit; settings and project data
    // only fill local placeholders, so release the host boot immediately.
    void client.markPainted()
    const apply = (next: PaneTheme) => {
      if (disposed) return
      applyThemeTokens(next)
      setTheme(next)
    }
    const stopTheme = client.onTheme(apply)
    const stopActive = client.onActive((next) => {
      if (!disposed) setActive(next)
    })
    async function boot(): Promise<void> {
      try {
        await client.ready()
        const [settings, historyRaw, list] = await Promise.all([
          client.loadSettings(),
          client.loadHistory(),
          client.readProjects(),
        ])
        if (disposed) return
        setProjects(list)
        const nextActive = list.find((item) => item.id === settings?.activeId)?.id || list[0]?.id || ''
        setActiveId(nextActive)
        setPresetByProject(settings?.presetByProject || {})
        setPreclean(settings?.preclean ?? true)
        setPrune(settings?.prune ?? settings?.clean ?? true)
        setOpenWhenDone(settings?.openWhenDone ?? false)
        setFlowPrefs(settings?.flowPrefs || {})
        setHistory(historyRaw.filter(isHistoryItem).slice(0, 12))
        setBooted(true)
      } catch (cause) {
        if (!disposed) setError(errorText(cause))
      } finally {
        void client.markHydrated()
      }
    }
    void boot()
    return () => {
      disposed = true
      stopTheme()
      stopActive()
    }
  }, [])

  useEffect(() => {
    if (!project) return
    setBranchError('')
    let cancelled = false
    setBranchBusy(true)
    client
      .readBranches(project.id)
      .then((next) => {
        if (cancelled) return
        setBranches(next)
        setBranchChoice(next.current)
      })
      .catch((cause) => {
        if (!cancelled) setBranchError(errorText(cause))
      })
      .finally(() => {
        if (!cancelled) setBranchBusy(false)
      })
    return () => {
      cancelled = true
    }
  }, [project?.id, project?.branch])

  useEffect(() => {
    if (!preset) return
    setRenameTo(preset.zipEnv)
  }, [preset?.id, project?.id])

  useEffect(() => {
    if (!booted || !project) return
    void client.saveSettings({
      activeId: project.id,
      presetByProject,
      preclean,
      prune,
      renameTo,
      openWhenDone,
      flowPrefs,
    })
  }, [booted, project?.id, presetByProject, preclean, prune, renameTo, openWhenDone, flowPrefs])

  useEffect(() => {
    const compact = window.matchMedia('(max-width: 760px)')
    setDockOpen(!compact.matches)
  }, [])

  useEffect(() => {
    if (!running) return
    setDockTab('build')
    setDockOpen(true)
  }, [running])

  useEffect(() => {
    if (!deploy.running) return
    setDockTab('deploy')
    setDockOpen(true)
  }, [deploy.running])

  useEffect(() => {
    if (!serverView.servers.length) return
    if (serverView.servers.some((server) => server.id === activeServerId)) return
    setActiveServerId(serverView.servers[0].id)
  }, [serverView.servers, activeServerId])

  useEffect(() => {
    if (productionActive || !activeServer) return
    const currentRow = activeServer.rows.find((row) => row.target.id === deploy.targetId)
    if (currentRow) {
      if (currentRow.project && currentRow.project.id !== activeId) {
        setActiveId(currentRow.project.id)
        resetProjectOutput()
      }
      if (currentRow.project && currentRow.preset) {
        const projectId = currentRow.project.id
        const presetId = currentRow.preset.id
        setPresetByProject((current) => current[projectId] === presetId ? current : { ...current, [projectId]: presetId })
      }
      return
    }
    const row = chooseServerRow(activeServer, activeId)
    if (!row) return
    if (row.project && row.project.id !== activeId) {
      setActiveId(row.project.id)
      resetProjectOutput()
    }
    if (row.project && row.preset) {
      const projectId = row.project.id
      const presetId = row.preset.id
      setPresetByProject((current) => current[projectId] === presetId ? current : { ...current, [projectId]: presetId })
    }
    deploy.setTargetId(row.target.id)
  }, [productionActive, activeServer?.id, activeServerRowsKey, deploy.targetId, activeId])

  useEffect(() => {
    function onKeydown(event: KeyboardEvent): void {
      if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
        event.preventDefault()
        if (!productionActive && !running && !deployRef.current.running && !chainRunning && !chainAbortRef.current && !pausedAt) void startBuild()
      }
    }
    window.addEventListener('keydown', onKeydown)
    return () => window.removeEventListener('keydown', onKeydown)
  })

  function flashNotice(text: string, ms = 1800): void {
    window.clearTimeout(noticeTimerRef.current)
    setNotice(text)
    noticeTimerRef.current = window.setTimeout(() => setNotice((current) => (current === text ? '' : current)), ms)
  }

  async function refreshProjects(): Promise<void> {
    try {
      const list = await client.readProjects()
      setProjects(list)
      if (!list.some((item) => item.id === activeId)) setActiveId(list[0]?.id || '')
    } catch (cause) {
      setError(errorText(cause))
    }
  }

  async function refresh(): Promise<void> {
    setError('')
    setNotice('')
    await refreshProjects()
    if (project) {
      try {
        const next = await client.readBranches(project.id)
        setBranches(next)
        setBranchChoice(next.current)
      } catch (cause) {
        setBranchError(errorText(cause))
      }
    }
    await deploy.refresh()
    flashNotice('状态已刷新')
  }

  function chooseServerRow(server: ServerGroup, projectId?: string): ServerRow | undefined {
    return server.rows.find((row) => projectId && row.project?.id === projectId)
      || server.rows.find((row) => row.project && row.compatible)
      || server.rows.find((row) => row.project)
      || server.rows[0]
  }

  function resetProjectOutput(): void {
    setBranches(null)
    setBranchError('')
    setError('')
    setResult(null)
    setLogs([])
    logFollow.reset()
    setProgress({ stage: '', percent: 0, message: '' })
  }

  function applyRow(row: ServerRow, resetOutput: boolean): void {
    if (row.project) {
      const projectId = row.project.id
      if (projectId !== activeId) setActiveId(projectId)
      if (row.preset) {
        const presetId = row.preset.id
        setPresetByProject((current) => current[projectId] === presetId ? current : { ...current, [projectId]: presetId })
      }
    }
    deploy.setTargetId(row.target.id)
    if (resetOutput) resetProjectOutput()
  }

  function selectRow(row: ServerRow): void {
    if (serverLocked) return
    setError('')
    setNotice('')
    applyRow(row, Boolean(row.project && row.project.id !== activeId))
  }

  function selectTargetFromInspector(id: string): void {
    const row = activeServer?.rows.find((item) => item.target.id === id)
    if (row) selectRow(row)
    else deploy.setTargetId(id)
  }

  function selectServer(server: ServerGroup): void {
    if (modeLocked) return
    if (!productionActive && server.id === activeServer?.id) return
    const fromProduction = productionActive
    setProductionActive(false)
    setActiveServerId(server.id)
    setRecordsOpen(false)
    setError('')
    setNotice('')
    const row = chooseServerRow(server, activeIdRef.current)
    if (row) applyRow(row, Boolean(row.project && row.project.id !== activeIdRef.current))
    if (fromProduction) void refresh()
  }

  function selectProduction(): void {
    if (modeLocked || productionActive) return
    setProductionMounted(true)
    setProductionActive(true)
    setRecordsOpen(false)
    setError('')
    setNotice('')
  }

  function selectFlow(id: string): void {
    if (!project || id === preset?.id || flowLocked) return
    setPresetByProject((current) => ({ ...current, [project.id]: id }))
    setResult(null)
    setLogs([])
    logFollow.reset()
    setProgress({ stage: '', percent: 0, message: '' })
    setError('')
    setNotice('')
    setSelectedModule('build')
  }

  function updatePrefs(patch: Partial<FlowPrefs>): void {
    if (!currentFlowKey) return
    setFlowPrefs((current) => {
      const base = resolveFlowPrefs(current, currentFlowKey)
      return { ...current, [currentFlowKey]: { ...base, ...patch } }
    })
    if (patch.showWorkspace === false && effectiveSelected === 'workspace') setSelectedModule('config')
    if (patch.showArtifact === false && effectiveSelected === 'artifact') setSelectedModule('target')
  }

  function toggleBreakpoint(id: BreakpointId): void {
    updatePrefs({ [id]: !prefs[id] })
  }

  async function switchCurrentBranch(): Promise<void> {
    if (!project || !branchChoice || branchBusy || running) return
    if (dirtyCount > 0) {
      setBranchError(`工作区有 ${dirtyCount} 个未提交改动，宿主拒绝切分支。`)
      return
    }
    setBranchBusy(true)
    setBranchError('')
    try {
      await client.switchBranch(project.id, branchChoice)
      await refreshProjects()
      const next = await client.readBranches(project.id)
      setBranches(next)
      setBranchChoice(next.current)
      flashNotice(`已切换到 ${next.current}`, 2200)
    } catch (cause) {
      setBranchError(errorText(cause))
    } finally {
      setBranchBusy(false)
    }
  }

  function handleProgress(next: BuildProgress): void {
    if (next.stage === 'stdout' || next.stage === 'stderr') {
      setLogs((current) => {
        const appended = [...current, { stream: next.stage, line: next.message }]
        return appended.length > 1200 ? appended.slice(-1200) : appended
      })
      setProgress((current) => ({
        ...current,
        percent: Math.max(current.percent, next.percent),
      }))
      return
    }
    setProgress(next)
  }

  function pushHistory(next: BuildResult, sourceProject?: PackProject): void {
    const named = projects.find((item) => item.id === next.projectId) || sourceProject
    const item: HistoryItem = {
      id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      at: Date.now(),
      projectId: next.projectId,
      projectName: named?.name || next.projectId,
      presetLabel: next.label,
      branch: next.branch,
      commit: next.commit,
      zipPath: next.zipPath,
      zipBytes: next.zipBytes,
      zipEntries: next.zipEntries,
      sdkPath: next.sdk?.path,
      sdkBytes: next.sdk?.bytes,
      durationMs: next.durationMs,
    }
    setHistory((current) => {
      const rows = [item, ...current].slice(0, 12)
      void client.saveHistory(rows)
      return rows
    })
  }

  async function executeBuild(projectArg: PackProject, presetArg: PackPreset, batch: boolean): Promise<boolean> {
    if (!projectArg.exists) {
      setError(`${projectArg.name} 项目目录不可用`)
      return false
    }
    const controller = new AbortController()
    abortRef.current = controller
    setSelectedModule('build')
    setError('')
    setNotice('')
    if (!batch) {
      setResult(null)
      setLogs([])
      logFollow.reset()
      setProgress({ stage: 'prepare', percent: 0, message: '准备打包' })
    } else {
      setProgress({ stage: 'prepare', percent: 0, message: `${projectArg.name} · ${presetArg.label}` })
    }
    let streamed = 0
    const onProgress = (next: BuildProgress): void => {
      if (next.stage === 'stdout' || next.stage === 'stderr') streamed += 1
      handleProgress(next)
    }
    const sameSelection = projectArg.id === project?.id && presetArg.id === preset?.id
    const rename = sameSelection ? renameTo || presetArg.zipEnv : presetArg.zipEnv
    try {
      const next = await client.runBuild(
        {
          projectId: projectArg.id,
          presetId: presetArg.id,
          preclean,
          prune: projectArg.layout === 'env-folders' ? prune : false,
          renameTo: projectArg.layout === 'env-folders' ? rename : undefined,
        },
        onProgress,
        controller.signal,
      )
      setResult(next)
      if (!batch && next.log?.length) setLogs(next.log)
      else if (batch && streamed === 0 && next.log?.length) {
        setLogs((current) => [...current, ...next.log].slice(-1200))
      }
      pushHistory(next, projectArg)
      if (!batch && openWhenDone) void client.openOutput(projectArg.id)
      try {
        await refreshProjects()
        if (activeIdRef.current === projectArg.id) {
          const latest = await client.readBranches(projectArg.id)
          setBranches(latest)
          setBranchChoice(latest.current)
        }
      } catch (cause) {
        flashNotice(`打包完成，但状态刷新失败：${errorText(cause)}`, 3000)
      }
      return true
    } catch (cause) {
      const message = errorText(cause)
      if (message.includes('已取消') || controller.signal.aborted) {
        setProgress({ stage: 'cancelled', percent: 0, message: '已取消' })
      } else {
        setError(`${projectArg.name} 打包失败：${message}`)
      }
      return false
    }
  }

  async function startBuild(projectArg?: PackProject, presetArg?: PackPreset): Promise<boolean> {
    const targetProject = projectArg || project
    const targetPreset = presetArg || preset
    if (!targetProject || !targetPreset || running || deploy.running || !targetProject.exists) return false
    batchCancelRef.current = false
    setRunning(true)
    setBuildBatch(null)
    try {
      return await executeBuild(targetProject, targetPreset, false)
    } finally {
      setRunning(false)
      abortRef.current = null
    }
  }

  async function batchBuild(rows: BuildableServerRow[]): Promise<void> {
    if (running || deploy.running || chainRunning || pausedAt) return
    const seen = new Set<string>()
    const tasks: { project: PackProject; preset: PackPreset }[] = []
    for (const row of rows) {
      if (!row.project || !row.preset || seen.has(row.project.id)) continue
      seen.add(row.project.id)
      tasks.push({ project: row.project, preset: row.preset })
    }
    if (!tasks.length) return
    batchCancelRef.current = false
    setRunning(true)
    setBuildBatch(null)
    setSelectedModule('build')
    setError('')
    setNotice('')
    setResult(null)
    setLogs([])
    logFollow.reset()
    setProgress({ stage: 'prepare', percent: 0, message: `准备串行打包 ${tasks.length} 个项目` })
    const completed: string[] = []
    let failed = false
    try {
      for (let index = 0; index < tasks.length; index += 1) {
        const task = tasks[index]
        if (batchCancelRef.current) {
          failed = true
          break
        }
        setBuildBatch({
          total: tasks.length,
          index: index + 1,
          currentKey: task.project.id,
          currentLabel: `${task.project.name} · ${task.preset.label}`,
          completedKeys: [...completed],
        })
        setLogs((current) => [
          ...current,
          { stream: 'stdout', line: `\n=== [${index + 1}/${tasks.length}] ${task.project.name} · ${task.preset.label} ===` },
        ].slice(-1200))
        const ok = await executeBuild(task.project, task.preset, true)
        if (!ok) {
          setBuildBatch((current) => current ? { ...current, failedKey: task.project.id } : current)
          failed = true
          break
        }
        completed.push(task.project.id)
        setLogs((current) => [
          ...current,
          { stream: 'stdout', line: `[完成] ${task.project.name} · ${task.preset.label}` },
        ].slice(-1200))
      }
      if (!failed) {
        flashNotice(`已串行打包 ${completed.length} 个项目`, 2800)
        if (openWhenDone) {
          const lastProjectId = tasks[tasks.length - 1].project.id
          void client.openOutput(lastProjectId).catch(() => undefined)
        }
      } else if (completed.length > 0) {
        flashNotice(`已完成 ${completed.length}/${tasks.length} 项，后续已停止`, 3200)
      }
    } finally {
      setRunning(false)
      setBuildBatch(null)
      abortRef.current = null
    }
  }

  function cancelBuild(): void {
    batchCancelRef.current = true
    abortRef.current?.abort()
    setProgress((current) => ({ ...current, stage: 'cancelled', message: '正在取消…' }))
  }

  async function copyPath(path: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(path)
      flashNotice('路径已复制', 1500)
    } catch {
      flashNotice(path, 1800)
    }
  }

  async function revealOutput(): Promise<void> {
    if (!project) return
    try {
      await client.openOutput(project.id)
    } catch (cause) {
      setError(errorText(cause))
    }
  }

  function waitAtBreakpoint(at: BreakpointId): Promise<boolean> {
    setSelectedModule(at === 'beforeBuild' ? 'build' : 'release')
    if (window.innerWidth > 1180) setInspectorOpen(true)
    setPausedAt(at)
    return new Promise<boolean>((resolve) => {
      pauseResolverRef.current = resolve
    })
  }

  function resolvePause(cont: boolean): void {
    const resolve = pauseResolverRef.current
    pauseResolverRef.current = null
    setPausedAt(null)
    resolve?.(cont)
  }

  async function runFlow(): Promise<void> {
    const row = activeServer?.rows.find((item) => item.target.id === deploy.targetId)
      || activeServer?.rows.find((item) => item.project?.id === project?.id)
    const flowProject = row?.project || project
    const flowPreset = row?.preset || preset
    const flowTarget = row?.target || deploy.target
    if (!flowProject || !flowPreset || !flowTarget || busy || chainRunning) return
    if (!flowProject.exists) {
      setError('项目目录不可用，无法运行流程')
      return
    }
    const snapshot = resolveFlowPrefs(flowPrefs, flowKey(flowProject.id, flowPreset.id))
    setChainRunning(true)
    chainAbortRef.current = false
    setError('')
    setNotice('')
    setSelectedModule('build')
    try {
      if (snapshot.beforeBuild) {
        const proceed = await waitAtBreakpoint('beforeBuild')
        if (!proceed || chainAbortRef.current) {
          setNotice('流程已停止')
          return
        }
      }
      const built = await startBuild(flowProject, flowPreset)
      if (chainAbortRef.current) {
        if (!built) setNotice('流程已停止')
        return
      }
      if (!built) return
      setSelectedModule('release')
      if (snapshot.beforeDeploy) {
        const proceed = await waitAtBreakpoint('beforeDeploy')
        if (!proceed || chainAbortRef.current) {
          setNotice('流程已停在发布前')
          return
        }
      }
      logFollow.reset()
      const deployed = await deployRef.current.deployTo(flowProject, flowTarget)
      if (deployed) {
        flashNotice(`全链路完成 · 已发布到 ${flowTarget.name}`, 2800)
      }
    } finally {
      setChainRunning(false)
      setPausedAt(null)
      pauseResolverRef.current = null
      chainAbortRef.current = false
    }
  }

  function stopFlow(): void {
    chainAbortRef.current = true
    if (pauseResolverRef.current) {
      resolvePause(false)
      return
    }
    if (running) cancelBuild()
    if (deployRef.current.running) deployRef.current.cancel()
  }

  function clearDock(): void {
    if (dockRunning) return
    if (dockTab === 'build') setLogs([])
    else deploy.clearLogs()
  }

  const headProject = activeRow?.project || project
  const headDirty = headProject?.dirtyFiles || (headProject?.id === project?.id ? dirtyCount : 0)

  return (
    <main class={`wf-workbench wf-pane is-canvas pr-shell${activeInspectorOpen ? ' has-inspector' : ''}`}>
      <header class={`wf-commandbar pr-head${productionActive ? ' is-production' : ''}`}>
        <h1 class="wf-commandbar-title">{productionActive ? '正式发布' : '打包台'}</h1>

        <ServerTabs
          servers={serverView.servers}
          activeServerId={activeServer?.id || activeServerId}
          productionActive={productionActive}
          productionReady={productionReady}
          disabled={modeLocked}
          onSelectServer={selectServer}
          onSelectProduction={selectProduction}
        />

        <div class="wf-commandbar-context pr-head-project">
          {!productionActive ? (
            activeServer ? (
              <span class="pr-server-head" title={`${activeServer.name || activeServer.label} · ${activeServer.address}`}>
                <b>{activeServer.name || activeServer.label}</b>
                <code>{activeServer.address}</code>
              </span>
            ) : (
              <span class="pr-head-meta">读取服务器…</span>
            )
          ) : (
            <span class="pr-prod-head-env">
              <span class="pr-prod-head-env-item"><IconBranch /><code>develop</code></span>
              <span class="pr-prod-head-env-item"><code>10.10.48.193</code></span>
              <span class="pr-prod-head-env-item"><code>20122 / 20222</code></span>
            </span>
          )}
        </div>

        <div class="wf-commandbar-actions pr-head-right">
          {!productionActive && headProject && (
            <span
              class="pr-head-branch"
              title={`${headProject.name} · ${headProject.branch || '无分支'}${headDirty > 0 ? ` · ${headDirty} 个未提交改动` : ''}`}
            >
              <IconBranch />
              <code>{headProject.branch || '—'}</code>
              {headDirty > 0 && <i class="pr-dirty-dot" aria-hidden="true" />}
            </span>
          )}
          {!productionActive && (
            <>
              <button
                class={`wf-icon-btn pr-icon-btn pr-head-inspector${inspectorOpen ? ' is-on' : ''}`}
                type="button"
                aria-label={inspectorOpen ? '收起检查器' : '展开检查器'}
                aria-pressed={inspectorOpen}
                title={inspectorOpen ? '收起检查器' : '展开检查器'}
                onClick={() => setInspectorOpen((value) => !value)}
              >
                <IconSliders />
              </button>
              <button
                class="wf-btn wf-btn-ghost pr-btn pr-btn-ghost"
                type="button"
                aria-label="运行记录"
                title={headProject ? `${headProject.name} 的运行记录` : '运行记录'}
                onClick={() => setRecordsOpen(true)}
              >
                <IconHistory />
                <span>记录</span>
                <em class="pr-head-count">{recordCount}</em>
              </button>
              <button
                class="wf-icon-btn pr-icon-btn"
                type="button"
                aria-label="刷新状态"
                title="刷新状态"
                onClick={() => void refresh()}
                disabled={busy}
              >
                <IconRefresh />
              </button>
            </>
          )}
          <span
            class={`pr-conn${client.embedded ? ' is-live' : ''}`}
            title={`${theme?.theme || 'neutral'} / ${theme?.mode || 'light'}`}
          >
            <i />
            <span class="pr-conn-text">{client.embedded ? (active ? '宿主已连接' : '面板在后台') : '模拟数据'}</span>
          </span>
        </div>
      </header>

      {!productionActive && (
        <>
          <section class="wf-canvas-stage pr-canvas-pane pr-server-stage" aria-label="服务器发布画布">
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

            <div class="pr-canvas-mount pr-server-mount">
              {activeServer ? (
                <ServerCanvas
                  server={activeServer}
                  history={deploy.state.history}
                  activeProjectId={project?.id}
                  activeTargetId={deploy.targetId}
                  buildRunning={running}
                  deployRunning={deploy.running}
                  locked={serverLocked}
                  buildBatch={buildBatch}
                  deployBatch={deployBatchView}
                  chainRunning={chainRunning}
                  pausedAt={pausedAt}
                  onSelectRow={selectRow}
                  onBuildRow={(row) => void startBuild(row.project, row.preset)}
                  onDeployRow={(row) => {
                    logFollow.reset()
                    void deploy.deployTo(row.project, row.target)
                  }}
                  onEditTarget={(row) => deploy.openEdit(row.target)}
                  onBatchBuild={(rows) => void batchBuild(rows)}
                  onBatchDeploy={(rows) => {
                    logFollow.reset()
                    void deploy.deployMany(rows.map(({ project: rowProject, target }) => ({
                      project: rowProject,
                      target,
                    })))
                  }}
                  onCancelBuild={cancelBuild}
                  onCancelDeploy={deploy.cancel}
                  onRunFlow={() => void runFlow()}
                  onStopFlow={stopFlow}
                  onResume={() => resolvePause(true)}
                  onStopPaused={() => resolvePause(false)}
                />
              ) : (
                <div class="pr-server-empty pr-server-empty-stage">
                  <b>还没有可用的打包服务器</b>
                  <span>部署目标加载完成后，会按服务器地址自动分组显示；187 不在此处展示。</span>
                </div>
              )}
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
            <Inspector
              project={project}
              preset={preset}
              module={effectiveSelected}
              prefs={prefs}
              onToggleBreakpoint={toggleBreakpoint}
              onClose={() => setInspectorOpen(false)}
              branches={branches}
              branchChoice={branchChoice}
              branchBusy={branchBusy}
              branchError={branchError}
              dirtyCount={dirtyCount}
              branchLocked={branchLocked}
              onBranchChoice={setBranchChoice}
              onSwitchBranch={() => void switchCurrentBranch()}
              presets={flowList}
              renameTo={renameTo}
              renameOptions={renameOptions}
              preclean={preclean}
              prune={prune}
              openWhenDone={openWhenDone}
              locked={running || deploy.running || chainRunning || Boolean(pausedAt)}
              onSelectPreset={selectFlow}
              onChangePreclean={setPreclean}
              onChangePrune={setPrune}
              onChangeRename={setRenameTo}
              onChangeOpenWhenDone={setOpenWhenDone}
              command={command}
              buildRunning={running}
              buildResult={result}
              buildPercent={progressPercent}
              buildStageText={stageText}
              buildMessage={progress.message}
              onBuild={() => void startBuild()}
              onCancelBuild={cancelBuild}
              onReveal={() => void revealOutput()}
              onCopy={(path) => void copyPath(path)}
              artifact={artifact}
              deploy={deploy}
              targetOptions={activeServer?.rows.map((row) => row.target)}
              modules={modules}
              onSelectModule={(id) => {
                setSelectedModule(id)
                setInspectorOpen(true)
              }}
              onSelectTarget={selectTargetFromInspector}
              chainRunning={chainRunning}
              pausedAt={pausedAt}
              onDeploy={() => {
                logFollow.reset()
                void deploy.deploy()
              }}
              onOpenTargetDrawer={() => {
                if (deploy.target) deploy.openEdit(deploy.target)
                else deploy.openNew()
              }}
            />
          )}

          <section class={`wf-dock pr-dock ${dockOpen ? 'is-open' : 'is-collapsed'}`}>
            <header class="pr-dock-head">
              <div class="wf-tabs pr-dock-tabs" role="tablist" aria-label="运行日志">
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
                  打包日志 <em>{logs.length}</em>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={dockTab === 'deploy'}
                  class={`wf-tab${dockTab === 'deploy' ? ' is-active' : ''}`}
                  onClick={() => {
                    setDockTab('deploy')
                    setDockOpen(true)
                  }}
                >
                  发布日志 <em>{deploy.logs.length}</em>
                </button>
              </div>
              <div class="pr-dock-tools">
                {(dockRunning || dockProgress > 0) && (
                  <span class="pr-dock-stage">{dockStage} · {Math.round(dockProgress)}%</span>
                )}
                <button
                  class="wf-btn wf-btn-ghost wf-btn-sm pr-btn pr-btn-ghost pr-btn-sm"
                  type="button"
                  onClick={clearDock}
                  disabled={dockRunning || activeLogs.length === 0}
                >
                  清空
                </button>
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
              <div class="pr-console" ref={logFollow.ref} aria-live="polite" onScroll={logFollow.onScroll}>
                {activeLogs.length === 0 ? (
                  <div class="pr-console-empty">
                    {dockTab === 'build'
                      ? '还没有构建输出，开始打包后会实时显示在这里。'
                      : '还没有发布日志，执行发布后会显示在这里。'}
                  </div>
                ) : (
                  activeLogs.map((entry, index) => (
                    <div class={`pr-log${entry.stream === 'stderr' ? ' is-err' : ''}`} key={`${index}-${entry.line.slice(0, 16)}`}>
                      <span class="pr-log-index">{String(index + 1).padStart(3, '0')}</span>
                      <span>{entry.line}</span>
                    </div>
                  ))
                )}
              </div>
            )}
          </section>

          <RecordsDrawer
            open={recordsOpen}
            projectName={headProject?.name || ''}
            buildHistory={projectBuildHistory}
            deployHistory={projectDeployHistory}
            loading={deploy.loading}
            onClose={() => setRecordsOpen(false)}
            onCopy={(path) => void copyPath(path)}
          />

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
            request={deploy.confirmRequest}
            onCancel={() => deploy.setConfirmRequest(null)}
            onConfirm={deploy.runConfirm}
          />
        </>
      )}

      {productionMounted && (
        <ProductionPanel
          active={productionActive}
          onBusyChange={setProductionBusy}
          onInspectorChange={setProductionInspectorOpen}
        />
      )}
    </main>
  )
}
