import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { applyThemeTokens, type PaneTheme } from './lib/wensu-pane'
import * as client from './lib/client'
import { useDeploy } from './lib/useDeploy'
import { FlowCanvas, type CanvasArtifact, type CanvasBuild, type CanvasDeploy } from './components/FlowCanvas'
import { Inspector } from './components/Inspector'
import { RecordsDrawer } from './components/RecordsDrawer'
import { DeployTargetDrawer } from './components/DeployTargetDrawer'
import { ConfirmDialog } from './components/ConfirmDialog'
import { SelectMenu } from './components/SelectMenu'
import { ProductionPanel } from './components/ProductionPanel'
import { deployStageLabel, formatBytes } from './components/deploy-format'
import {
  IconBlocks,
  IconBranch,
  IconChevronDown,
  IconFlag,
  IconHistory,
  IconPackage,
  IconPlay,
  IconRefresh,
  IconShield,
  IconStop,
  IconX,
} from './components/icons'
import { activeModules, flowKey, flowLabel, orderedPresets, resolveFlowPrefs } from './workflow'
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

type WorkbenchMode = 'workbench' | 'production'

function errorText(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause)
}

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

function defaultPreset(project: PackProject | undefined): PackPreset | undefined {
  if (!project) return undefined
  return project.presets.find((item) => item.id === 'prod-193') || project.presets[0]
}

function isHistoryItem(value: unknown): value is HistoryItem {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const row = value as Record<string, unknown>
  return typeof row.id === 'string' && typeof row.projectId === 'string' && typeof row.zipPath === 'string'
}

function projectState(project: PackProject): 'ready' | 'dirty' | 'empty' | 'missing' {
  if (!project.exists) return 'missing'
  if (project.dirty) return 'dirty'
  if (project.zip) return 'ready'
  return 'empty'
}

export function App() {
  const [mode, setMode] = useState<WorkbenchMode>('workbench')
  const [productionBusy, setProductionBusy] = useState(false)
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
  const [progress, setProgress] = useState<BuildProgress>({ stage: '', percent: 0, message: '' })
  const [logs, setLogs] = useState<BuildLogEntry[]>([])
  const [result, setResult] = useState<BuildResult | null>(null)
  const [history, setHistory] = useState<HistoryItem[]>([])
  const [selectedModule, setSelectedModule] = useState<ModuleId>('build')
  const [inspectorOpen, setInspectorOpen] = useState(() => window.innerWidth > 1180)
  const [modulesOpen, setModulesOpen] = useState(false)
  const [recordsOpen, setRecordsOpen] = useState(false)
  const [dockTab, setDockTab] = useState<'build' | 'deploy'>('build')
  const [dockOpen, setDockOpen] = useState(true)
  const [chainRunning, setChainRunning] = useState(false)
  const [pausedAt, setPausedAt] = useState<BreakpointId | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [booted, setBooted] = useState(false)
  const abortRef = useRef<AbortController | null>(null)
  const consoleRef = useRef<HTMLDivElement | null>(null)
  const consoleStickRef = useRef(true)
  const consoleViewKeyRef = useRef('')
  const flowTabsRef = useRef<HTMLDivElement | null>(null)
  const pauseResolverRef = useRef<((cont: boolean) => void) | null>(null)
  const chainAbortRef = useRef(false)
  const modulesPopRef = useRef<HTMLDivElement | null>(null)
  const noticeTimerRef = useRef(0)

  const project = useMemo(
    () => projects.find((item) => item.id === activeId) || projects[0],
    [projects, activeId],
  )
  const preset = useMemo(() => {
    if (!project) return undefined
    return project.presets.find((item) => item.id === presetByProject[project.id]) || defaultPreset(project)
  }, [project, presetByProject])
  const deploy = useDeploy(project, preset?.id, running)
  const deployRef = useRef(deploy)
  deployRef.current = deploy

  const flowList = useMemo(() => orderedPresets(project), [project])
  const currentFlowKey = project && preset ? flowKey(project.id, preset.id) : ''
  const prefs = resolveFlowPrefs(flowPrefs, currentFlowKey)
  const modules = activeModules(prefs)
  const effectiveSelected: ModuleId = modules.includes(selectedModule) ? selectedModule : modules[0] || 'build'
  const renameOptions = useMemo(() => {
    if (!preset || project?.layout !== 'env-folders') return []
    return Array.from(new Set([preset.outputEnv, preset.zipEnv].filter((item): item is string => Boolean(item))))
  }, [preset, project])
  const dirtyCount = project?.dirtyFiles || branches?.dirtyFiles || 0
  const branchLocked = running || deploy.running || branchBusy || dirtyCount > 0 || chainRunning || Boolean(pausedAt)
  const busy = running || deploy.running || deploy.saving || deploy.probing
  const flowLocked = busy || branchBusy || chainRunning || Boolean(pausedAt)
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
  const activeBreakpoints = Number(prefs.beforeBuild) + Number(prefs.beforeDeploy)
  const modeLocked = busy || productionBusy || branchBusy || chainRunning || Boolean(pausedAt)

  const command = preset
    ? preclean && preset.cleanScript
      ? `npm run ${preset.cleanScript} && npm run ${preset.script}`
      : `npm run ${preset.script}`
    : '等待选择预设'
  const optionTags: string[] = []
  if (preclean) optionTags.push('前置清理')
  if (project?.layout === 'env-folders') {
    if (preset?.outputEnv && preset.zipEnv && preset.outputEnv !== preset.zipEnv) optionTags.push(`改名 ${renameTo || preset.zipEnv}`)
    if (prune) optionTags.push('仅留本次')
  } else if (project?.layout === 'flat') {
    optionTags.push('扁平 dist')
  }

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
  const buildModel: CanvasBuild = {
    running,
    result,
    percent: progressPercent,
    stageText,
    message: progress.message,
  }
  const deployModel: CanvasDeploy = {
    running: deploy.running,
    percent: deploy.percent,
    stageText: deploy.progress.stage ? deployStageLabel(deploy.progress.stage) : '发布中',
    message: deploy.progress.message,
    latest: deploy.latestDeploy,
  }
  const canRunBuild = Boolean(booted && project?.exists && preset && !deploy.running && !chainRunning && !pausedAt)
  const canRunDeploy = Boolean(project?.exists && deploy.target && !running && !deploy.running && !deploy.busy && !chainRunning && !pausedAt)

  useEffect(() => {
    let disposed = false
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
        void client.markPainted()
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
    const element = consoleRef.current
    if (!element) return
    const viewKey = `${dockTab}:${dockOpen}`
    if (consoleViewKeyRef.current !== viewKey) {
      consoleViewKeyRef.current = viewKey
      consoleStickRef.current = true
    }
    if (consoleStickRef.current) element.scrollTop = element.scrollHeight
  }, [logs.length, deploy.logs.length, dockTab, dockOpen])

  useEffect(() => {
    const element = flowTabsRef.current
    if (!element) return
    const el = element
    function onWheel(event: WheelEvent): void {
      if (el.scrollWidth <= el.clientWidth + 1) return
      if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return
      event.preventDefault()
      const delta = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY
      el.scrollLeft += delta
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])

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
    if (!modulesOpen) return
    function onPointerDown(event: PointerEvent): void {
      if (!modulesPopRef.current?.contains(event.target as Node)) setModulesOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [modulesOpen])

  useEffect(() => {
    function onKeydown(event: KeyboardEvent): void {
      if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
        event.preventDefault()
        if (mode === 'workbench' && !running && !deployRef.current.running && !chainRunning && !chainAbortRef.current && !pausedAt) void startBuild()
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

  function switchMode(next: WorkbenchMode): void {
    if (next === mode || modeLocked) return
    setMode(next)
    setRecordsOpen(false)
    setModulesOpen(false)
    if (next === 'workbench') void refresh()
  }

  function selectProject(id: string): void {
    if (busy || chainRunning || pausedAt) return
    setActiveId(id)
    setSelectedModule('build')
    setBranches(null)
    setBranchError('')
    setError('')
    setResult(null)
    setLogs([])
    setProgress({ stage: '', percent: 0, message: '' })
  }

  function selectFlow(id: string): void {
    if (!project || id === preset?.id || flowLocked) return
    setPresetByProject((current) => ({ ...current, [project.id]: id }))
    setResult(null)
    setLogs([])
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

  function toggleAllBreakpoints(): void {
    const next = activeBreakpoints === 0
    updatePrefs({ beforeBuild: next, beforeDeploy: next })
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

  function pushHistory(next: BuildResult): void {
    const item: HistoryItem = {
      id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      at: Date.now(),
      projectId: next.projectId,
      projectName: project?.name || next.projectId,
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

  async function startBuild(): Promise<boolean> {
    if (!project || !preset || running || deploy.running || !project.exists) return false
    setSelectedModule('build')
    const controller = new AbortController()
    abortRef.current = controller
    setRunning(true)
    setError('')
    setNotice('')
    setResult(null)
    setLogs([])
    setProgress({ stage: 'prepare', percent: 0, message: '准备打包' })
    try {
      const next = await client.runBuild(
        {
          projectId: project.id,
          presetId: preset.id,
          preclean,
          prune: project.layout === 'env-folders' ? prune : false,
          renameTo: project.layout === 'env-folders' ? renameTo || preset.zipEnv : undefined,
        },
        handleProgress,
        controller.signal,
      )
      setResult(next)
      if (next.log?.length) setLogs(next.log)
      pushHistory(next)
      if (openWhenDone) void client.openOutput(project.id)
      try {
        await refreshProjects()
        const latest = await client.readBranches(project.id)
        setBranches(latest)
        setBranchChoice(latest.current)
      } catch (cause) {
        flashNotice(`打包完成，但状态刷新失败：${errorText(cause)}`, 3000)
      }
      return true
    } catch (cause) {
      const message = errorText(cause)
      if (message.includes('已取消') || controller.signal.aborted) {
        setProgress({ stage: 'cancelled', percent: 0, message: '已取消' })
      } else {
        setError(message)
      }
      return false
    } finally {
      setRunning(false)
      abortRef.current = null
    }
  }

  function cancelBuild(): void {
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
    if (!project || !preset || busy || chainRunning) return
    if (!project.exists) {
      setError('项目目录不可用，无法运行流程')
      return
    }
    const snapshot = resolveFlowPrefs(flowPrefs, currentFlowKey)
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
      const built = await startBuild()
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
      const controller = deployRef.current
      if (!controller.target) {
        setError('流程停在发布前：还没有可用的部署目标')
        return
      }
      const deployed = await controller.deploy()
      if (deployed) {
        flashNotice(`全链路完成 · 已发布到 ${controller.target.name}`, 2800)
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

  function onConsoleScroll(event: Event): void {
    const element = event.currentTarget as HTMLDivElement
    consoleStickRef.current = element.scrollHeight - element.scrollTop - element.clientHeight < 24
  }

  return (
    <main class="pr-shell">
      <header class={`pr-head${mode === 'production' ? ' is-production' : ''}`}>
        <div class="pr-brand">
          <span class="pr-mark"><IconPackage /></span>
          <b>打包台</b>
        </div>

        <div class="pr-head-project">
          <div class="pr-mode-switch" role="group" aria-label="工作模式">
            <button
              type="button"
              class={mode === 'workbench' ? 'is-active' : ''}
              aria-pressed={mode === 'workbench'}
              aria-label="工作台"
              title="日常打包与测试发布"
              disabled={modeLocked}
              onClick={() => switchMode('workbench')}
            >
              <IconBlocks />
              <span>工作台</span>
            </button>
            <button
              type="button"
              class={mode === 'production' ? 'is-active' : ''}
              aria-pressed={mode === 'production'}
              aria-label="正式发布"
              title="193 正式环境发布"
              disabled={modeLocked}
              onClick={() => switchMode('production')}
            >
              <IconShield />
              <span>正式发布</span>
            </button>
          </div>
          {mode === 'workbench' ? (
            <>
              <SelectMenu
                className="pr-project-switch"
                ariaLabel="切换项目"
                value={project?.id || ''}
                options={projects.map((item) => ({ value: item.id, label: item.name }))}
                placeholder="读取项目…"
                disabled={busy || chainRunning || Boolean(pausedAt)}
                onChange={selectProject}
                leading={<span class={`pr-dot ${project ? `is-${projectState(project)}` : 'is-empty'}`} />}
              />
              <span class="pr-head-meta" title={project?.path}>{project?.subtitle || '固定项目'}</span>
            </>
          ) : (
            <span class="pr-prod-head-env">
              <span class="pr-prod-head-env-item"><IconBranch /><code>develop</code></span>
              <span class="pr-prod-head-env-item"><code>10.10.48.193</code></span>
              <span class="pr-prod-head-env-item"><code>20122 / 20222</code></span>
            </span>
          )}
        </div>

        <div class="pr-head-right">
          {mode === 'workbench' && project && (
            <span class="pr-head-branch" title={`${project.branch || '无分支'}${dirtyCount > 0 ? ` · ${dirtyCount} 个未提交改动` : ''}`}>
              <IconBranch />
              <code>{project.branch || '—'}</code>
              {dirtyCount > 0 && <i class="pr-dirty-dot" aria-hidden="true" />}
            </span>
          )}
          {mode === 'workbench' && (
            <>
              <button
                class="pr-btn pr-btn-ghost"
                type="button"
                aria-label="运行记录"
                title="运行记录"
                onClick={() => setRecordsOpen(true)}
              >
                <IconHistory />
                <span>记录</span>
                <em class="pr-head-count">{recordCount}</em>
              </button>
              <button class="pr-icon-btn" type="button" aria-label="刷新状态" title="刷新状态" onClick={() => void refresh()} disabled={busy}>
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

      {mode === 'workbench' ? (
        <>
      <div class="pr-flowbar">
        <div ref={flowTabsRef} class="pr-flow-tabs" role="tablist" aria-label="定制流">
          <span class="pr-flow-label">定制流</span>
          {flowList.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={item.id === preset?.id}
              class={`pr-flow-tab${item.id === preset?.id ? ' is-active' : ''}`}
              disabled={flowLocked}
              onClick={() => selectFlow(item.id)}
              title={item.note}
            >
              {flowLabel(item)}
            </button>
          ))}
          {flowList.length === 0 && <span class="pr-flow-empty">读取预设…</span>}
        </div>

        <div class="pr-flow-tools" ref={modulesPopRef}>
          <div class="pr-pop-anchor">
            <button
              class="pr-btn pr-btn-ghost"
              type="button"
              aria-label="画布模块"
              title="画布模块"
              aria-expanded={modulesOpen}
              onClick={() => setModulesOpen((value) => !value)}
              disabled={!project || flowLocked}
            >
              <IconBlocks />
              <span>模块</span>
              <IconChevronDown />
            </button>
            {modulesOpen && (
              <div class="pr-popover" role="dialog" aria-label="画布模块">
                <div class="pr-popover-head">
                  <b>画布模块</b>
                  <span>按需显示，配置会随定制流保存</span>
                </div>
                <label class="pr-pop-check">
                  <input
                    type="checkbox"
                    checked={prefs.showWorkspace}
                    onChange={(event) => updatePrefs({ showWorkspace: (event.currentTarget as HTMLInputElement).checked })}
                  />
                  <span>工作区</span>
                </label>
                <label class="pr-pop-check">
                  <input
                    type="checkbox"
                    checked={prefs.showArtifact}
                    onChange={(event) => updatePrefs({ showArtifact: (event.currentTarget as HTMLInputElement).checked })}
                  />
                  <span>产物校验</span>
                </label>
                <p class="pr-popover-foot">构建配置、打包执行、发布目标、发布执行始终保留。</p>
              </div>
            )}
          </div>
          <button
            class={`pr-btn pr-btn-ghost pr-bp-toggle${activeBreakpoints > 0 ? ' is-on' : ''}`}
            type="button"
            aria-label={`断点 ${activeBreakpoints}/2`}
            onClick={toggleAllBreakpoints}
            title={activeBreakpoints > 0 ? '点击关闭全部断点' : '点击开启全部断点'}
            disabled={!project}
          >
            <IconFlag />
            <span>断点 {activeBreakpoints}/2</span>
          </button>
          {chainRunning ? (
            <button class="pr-btn pr-btn-danger" type="button" onClick={stopFlow}>
              <IconStop />
              <span>停止流程</span>
            </button>
          ) : (
            <button
              class="pr-btn pr-btn-primary"
              type="button"
              onClick={() => void runFlow()}
              disabled={!booted || !project?.exists || !preset || busy || flowLocked}
            >
              <IconPlay />
              <span>运行流程</span>
            </button>
          )}
        </div>
      </div>

      {shownError && (
        <div class="pr-alert" role="alert">
          <span class="pr-alert-icon"><IconX /></span>
          <span class="pr-alert-text">{shownError}</span>
          <button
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

      <div class="pr-body">
        <section class="pr-canvas-pane" aria-label="画布工作流">
          <FlowCanvas
            project={project}
            preset={preset}
            modules={modules}
            prefs={prefs}
            selected={inspectorOpen ? effectiveSelected : null}
            onSelect={(id) => {
              setSelectedModule(id)
              setInspectorOpen(true)
            }}
            onToggleBreakpoint={toggleBreakpoint}
            branch={{
              current: project?.branch || '',
              commit: project?.commit || '',
              dirtyCount,
              loading: branchBusy,
            }}
            command={command}
            optionTags={optionTags}
            build={buildModel}
            artifact={artifact}
            target={deploy.target}
            targetCompatible={deploy.targetCompatible}
            deploy={deployModel}
            pausedAt={pausedAt}
            chainRunning={chainRunning}
            canBuild={canRunBuild}
            canDeploy={canRunDeploy}
            onStartBuild={() => void startBuild()}
            onCancelBuild={cancelBuild}
            onDeploy={() => void deploy.deploy()}
            onCancelDeploy={deploy.cancel}
            onResume={() => resolvePause(true)}
            onStopPaused={() => resolvePause(false)}
          />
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
            chainRunning={chainRunning}
            pausedAt={pausedAt}
            onDeploy={() => void deploy.deploy()}
            onOpenTargetDrawer={() => {
              if (deploy.target) deploy.openEdit(deploy.target)
              else deploy.openNew()
            }}
          />
        )}
      </div>

      <section class={`pr-dock ${dockOpen ? 'is-open' : 'is-collapsed'}`}>
        <header class="pr-dock-head">
          <div class="pr-dock-tabs" role="tablist" aria-label="运行日志">
            <button
              type="button"
              role="tab"
              aria-selected={dockTab === 'build'}
              class={dockTab === 'build' ? 'is-active' : ''}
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
              class={dockTab === 'deploy' ? 'is-active' : ''}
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
            <button class="pr-btn pr-btn-ghost pr-btn-sm" type="button" onClick={clearDock} disabled={dockRunning || activeLogs.length === 0}>
              清空
            </button>
            <button
              class="pr-icon-btn"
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
          <div class="pr-console" ref={consoleRef} aria-live="polite" onScroll={onConsoleScroll}>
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
        projectName={project?.name || ''}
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
      ) : (
        <ProductionPanel onBusyChange={setProductionBusy} />
      )}
    </main>
  )
}
