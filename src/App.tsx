import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { applyThemeTokens, type PaneTheme } from './lib/wensu-pane'
import * as client from './lib/client'
import { BuildStage } from './components/BuildStage'
import { DeployPanel } from './components/DeployPanel'
import { PrepareStage } from './components/PrepareStage'
import { SelectMenu } from './components/SelectMenu'
import type {
  BranchList,
  BuildLogEntry,
  BuildProgress,
  BuildResult,
  DeployActivity,
  DeployState,
  HistoryItem,
  PackPreset,
  PackProject,
} from './types'

type FlowStage = 'prepare' | 'build' | 'release' | 'records'

const STAGE_COPY: Record<FlowStage, { index: string; label: string; title: string; description: string }> = {
  prepare: {
    index: '01',
    label: '准备',
    title: '确认这次要发布什么',
    description: '锁定项目、分支、打包预设和构建选项，先把准备工作做干净。',
  },
  build: {
    index: '02',
    label: '打包',
    title: '生成可发布的 dist.zip',
    description: '运行固定构建脚本，检查产物与警告，然后把包交给发布站。',
  },
  release: {
    index: '03',
    label: '发布',
    title: '把当前包交给 SSH 目标',
    description: '选择已保存目标，确认预检项，由宿主完成上传、校验、备份和切换。',
  },
  records: {
    index: '04',
    label: '记录',
    title: '回看真实发生的构建与发布',
    description: '只展示当前项目已经产生的记录；没有发生的操作不会在这里补数。',
  },
}

function errorText(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause)
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${bytes} B`
}

function formatClock(ms: number): string {
  if (!ms) return '—'
  const date = new Date(ms)
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function formatDuration(ms: number): string {
  if (ms < 1000) return `${Math.max(0, Math.round(ms))} ms`
  const seconds = Math.round(ms / 1000)
  if (seconds < 60) return `${seconds}s`
  return `${Math.floor(seconds / 60)}m ${seconds % 60}s`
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

function RefreshIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d="M13 5.5A5.5 5.5 0 1 0 13.3 10" />
      <path d="M13 2.5v3.2H9.8" />
    </svg>
  )
}

export function App() {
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
  const [running, setRunning] = useState(false)
  const [progress, setProgress] = useState<BuildProgress>({ stage: '', percent: 0, message: '' })
  const [logs, setLogs] = useState<BuildLogEntry[]>([])
  const [result, setResult] = useState<BuildResult | null>(null)
  const [history, setHistory] = useState<HistoryItem[]>([])
  const [stage, setStage] = useState<FlowStage>('prepare')
  const [deployState, setDeployState] = useState<DeployState>({ targets: [], history: [] })
  const [deployActivity, setDeployActivity] = useState<DeployActivity>({
    running: false,
    progress: { stage: '', percent: 0, message: '' },
    logs: [],
    result: null,
  })
  const [dockTab, setDockTab] = useState<'build' | 'deploy'>('build')
  const [dockOpen, setDockOpen] = useState(true)
  const [deployClearSignal, setDeployClearSignal] = useState(0)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [booted, setBooted] = useState(false)
  const abortRef = useRef<AbortController | null>(null)
  const consoleRef = useRef<HTMLDivElement | null>(null)

  const project = useMemo(
    () => projects.find((item) => item.id === activeId) || projects[0],
    [projects, activeId],
  )
  const preset = useMemo(() => {
    if (!project) return undefined
    return project.presets.find((item) => item.id === presetByProject[project.id]) || defaultPreset(project)
  }, [project, presetByProject])
  const renameOptions = useMemo(() => {
    if (!preset || project?.layout !== 'env-folders') return []
    return Array.from(new Set([preset.outputEnv, preset.zipEnv].filter((item): item is string => Boolean(item))))
  }, [preset, project])
  const dirtyCount = project?.dirtyFiles || branches?.dirtyFiles || 0
  const branchLocked = running || branchBusy || dirtyCount > 0
  const busy = running || branchBusy
  const deployRunning = deployActivity.running
  const progressPercent = Math.max(0, Math.min(100, progress.percent || 0))
  const stageText = progress.stage ? stageLabel(progress.stage) : '待开始'
  const projectBuildHistory = history.filter((item) => item.projectId === project?.id)
  const projectDeployHistory = deployState.history.filter((item) => item.projectId === project?.id)
  const latestDeploy = projectDeployHistory[0]
  const recordCount = projectBuildHistory.length + projectDeployHistory.length
  const deployEntries = deployActivity.logs.map((line) => ({ stream: 'stdout', line }))
  const activeLogs = dockTab === 'build' ? logs : deployEntries
  const dockRunning = dockTab === 'build' ? running : deployActivity.running
  const dockProgress = dockTab === 'build' ? progressPercent : Math.max(0, Math.min(100, deployActivity.progress.percent || 0))
  const dockStage = dockTab === 'build'
    ? stageText
    : deployActivity.progress.stage || (deployActivity.running ? '发布中' : '待开始')
  const stageCopy = STAGE_COPY[stage]
  const stations: Array<{
    id: FlowStage
    index: string
    label: string
    meta: string
    tag: string
    done: boolean
  }> = [
    {
      id: 'prepare',
      index: '01',
      label: '准备',
      meta: `${project?.branch || '无分支'} · ${preset?.label || '未选预设'}`,
      tag: dirtyCount > 0 ? '需留意' : project?.exists ? '就绪' : '待处理',
      done: Boolean(project?.exists && project.nodeReady !== false && preset),
    },
    {
      id: 'build',
      index: '02',
      label: '打包',
      meta: result
        ? `${formatBytes(result.zipBytes)} · ${formatDuration(result.durationMs)}`
        : project?.zip ? `${formatBytes(project.zip.bytes)} · 已有产物` : '还没有 dist.zip',
      tag: running ? '进行中' : result ? '已完成' : project?.zip ? '已有产物' : '待打包',
      done: Boolean(result || project?.zip),
    },
    {
      id: 'release',
      index: '03',
      label: '发布',
      meta: deployState.targets.length > 0 ? `${deployState.targets.length} 个目标` : '未配置目标',
      tag: deployActivity.running ? '进行中' : latestDeploy?.status === 'success' ? '已发布' : '待发布',
      done: latestDeploy?.status === 'success',
    },
    {
      id: 'records',
      index: '04',
      label: '记录',
      meta: recordCount > 0 ? `${formatClock(projectBuildHistory[0]?.at || projectDeployHistory[0]?.at || 0)} · ${recordCount} 条` : '暂无记录',
      tag: recordCount > 0 ? `${recordCount}` : '空',
      done: false,
    },
  ]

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
    async function boot() {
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
    })
  }, [booted, project?.id, presetByProject, preclean, prune, renameTo, openWhenDone])

  useEffect(() => {
    const element = consoleRef.current
    if (element) element.scrollTop = element.scrollHeight
  }, [logs.length, deployActivity.logs.length, dockTab, dockOpen])

  useEffect(() => {
    const compact = window.matchMedia('(max-width: 760px)')
    setDockOpen(!compact.matches)
  }, [])

  useEffect(() => {
    if (stage === 'release') setDockTab('deploy')
    if (stage === 'build') setDockTab('build')
  }, [stage])

  useEffect(() => {
    if (!running) return
    setDockTab('build')
    setDockOpen(true)
  }, [running])

  useEffect(() => {
    if (!deployActivity.running) return
    setDockTab('deploy')
    setDockOpen(true)
  }, [deployActivity.running])

  useEffect(() => {
    function onKeydown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
        event.preventDefault()
        if (!running) void startBuild()
      }
    }
    window.addEventListener('keydown', onKeydown)
    return () => window.removeEventListener('keydown', onKeydown)
  })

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
    setNotice('状态已刷新')
    window.setTimeout(() => setNotice(''), 1800)
  }

  function selectProject(id: string): void {
    if (running || deployActivity.running) return
    setActiveId(id)
    setStage('prepare')
    setDockTab('build')
    setBranches(null)
    setBranchError('')
    setError('')
    setResult(null)
    setLogs([])
    setProgress({ stage: '', percent: 0, message: '' })
  }

  function selectPreset(id: string): void {
    if (!project || running) return
    setPresetByProject((current) => ({ ...current, [project.id]: id }))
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
      setNotice(`已切换到 ${next.current}`)
      window.setTimeout(() => setNotice(''), 2200)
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

  async function startBuild(): Promise<void> {
    if (!project || !preset || running || deployActivity.running || !project.exists) return
    setStage('build')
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
          renameTo: project.layout === 'env-folders' ? renameTo : undefined,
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
        setNotice(`打包完成，但状态刷新失败：${errorText(cause)}`)
      }
    } catch (cause) {
      const message = errorText(cause)
      if (message.includes('已取消') || controller.signal.aborted) {
        setProgress({ stage: 'cancelled', percent: 0, message: '已取消' })
      } else {
        setError(message)
      }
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
      setNotice('路径已复制')
      window.setTimeout(() => setNotice(''), 1500)
    } catch {
      setNotice(path)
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
  function clearDock(): void {
    if (dockRunning) return
    if (dockTab === 'build') setLogs([])
    else setDeployClearSignal((value) => value + 1)
  }

  return (
    <main class="pr-shell">
      <header class="pr-head">
        <div class="pr-brand">
          <span class="pr-mark">PK</span>
          <div>
            <b>打包台</b>
            <small>构建与 SSH 发布</small>
          </div>
        </div>

        <div class="pr-head-project">
          <SelectMenu
            className="pr-project-switch"
            ariaLabel="切换项目"
            value={project?.id || ''}
            options={projects.map((item) => ({ value: item.id, label: item.name }))}
            placeholder="读取项目…"
            disabled={running || deployRunning}
            onChange={selectProject}
            leading={<span class={`pr-dot ${project ? `is-${projectState(project)}` : 'is-empty'}`} />}
          />
          <span class="pr-head-meta" title={project?.path}>{project?.subtitle || '固定项目'}</span>
        </div>

        <div class="pr-head-right">
          <span class={`pr-conn ${client.embedded ? 'is-live' : ''}`} title={`${theme?.theme || 'neutral'} / ${theme?.mode || 'light'}`}>
            <i />
            {client.embedded ? (active ? '宿主已连接' : '面板在后台') : '独立预览 · 模拟数据'}
          </span>
          <button class="pr-btn pr-btn-ghost" type="button" onClick={() => void refresh()} disabled={busy}>
            <RefreshIcon />
            <span>刷新</span>
          </button>
        </div>
      </header>

      {notice && <div class="pr-toast" role="status">{notice}</div>}
      {error && (
        <div class="pr-alert" role="alert">
          <b>操作失败</b>
          <span>{error}</span>
          <button type="button" onClick={() => setError('')}>关闭</button>
        </div>
      )}

      <div class="pr-workflow">
        <aside class="pr-flow" aria-label="构建与发布工作流">
          <div class="pr-flow-head">
            <span class="pr-kicker">Workflow</span>
            <b>构建与发布</b>
            <small>四个固定站点，状态来自真实运行结果</small>
          </div>

          <nav class="pr-stations">
            {stations.map((item) => (
              <button
                key={item.id}
                type="button"
                class={`pr-station ${stage === item.id ? 'is-active' : ''} ${item.done ? 'is-done' : ''}`}
                onClick={() => setStage(item.id)}
                aria-current={stage === item.id ? 'step' : undefined}
              >
                <span class="pr-station-index">{item.done ? '✓' : item.index}</span>
                <span class="pr-station-copy">
                  <b>{item.label}</b>
                  <small>{item.meta}</small>
                </span>
                <span class="pr-station-tag">{item.tag}</span>
              </button>
            ))}
          </nav>

          <div class="pr-flow-foot">
            <span>固定路径</span>
            <code title={project?.path}>{project?.path || '等待宿主返回项目状态'}</code>
          </div>
        </aside>

        <section class="pr-stage" aria-label={`${stageCopy.label}站`}>
          <header class="pr-stage-head">
            <div>
              <span class="pr-stage-kicker">STATION {stageCopy.index}</span>
              <h1>{stageCopy.title}</h1>
              <p>{stageCopy.description}</p>
            </div>
            <div class="pr-stage-badges">
              {stage === 'prepare' && (
                <>
                  <span class={`pr-stage-badge ${dirtyCount > 0 ? 'is-warn' : 'is-ok'}`}>{dirtyCount > 0 ? `${dirtyCount} 个改动` : '工作区干净'}</span>
                  <span class="pr-stage-chip">{preset?.label || '未选预设'}</span>
                </>
              )}
              {stage === 'build' && (
                <>
                  <span class={`pr-stage-badge ${running ? 'is-live' : result ? 'is-ok' : 'is-warn'}`}>{running ? stageText : result ? '产物已生成' : project?.zip ? '已有产物' : '等待打包'}</span>
                  <span class="pr-stage-chip">{progressPercent}%</span>
                </>
              )}
              {stage === 'release' && (
                <>
                  <span class={`pr-stage-badge ${project?.zip ? 'is-ok' : 'is-warn'}`}>{project?.zip ? formatBytes(project.zip.bytes) : '没有 dist.zip'}</span>
                  <span class="pr-stage-chip">{deployState.targets.length} 个目标</span>
                </>
              )}
              {stage === 'records' && (
                <>
                  <span class="pr-stage-chip">{projectBuildHistory.length} 构建</span>
                  <span class="pr-stage-chip">{projectDeployHistory.length} 发布</span>
                </>
              )}
            </div>
          </header>

          <div class="pr-stage-view">
            {stage === 'prepare' && (
              <PrepareStage
                project={project}
                preset={preset}
                branches={branches}
                branchChoice={branchChoice}
                branchBusy={branchBusy}
                branchError={branchError}
                dirtyCount={dirtyCount}
                branchLocked={branchLocked}
                running={running}
                preclean={preclean}
                prune={prune}
                renameTo={renameTo}
                renameOptions={renameOptions}
                openWhenDone={openWhenDone}
                zipText={project?.zip ? formatBytes(project.zip.bytes) : '未生成'}
                onBranchChoice={setBranchChoice}
                onSwitchBranch={() => void switchCurrentBranch()}
                onSelectPreset={selectPreset}
                onChangePreclean={setPreclean}
                onChangePrune={setPrune}
                onChangeRename={setRenameTo}
                onChangeOpenWhenDone={setOpenWhenDone}
                onNext={() => setStage('build')}
              />
            )}

            {stage === 'build' && (
              <BuildStage
                project={project}
                preset={preset}
                result={result}
                running={running}
                booted={booted}
                locked={deployRunning}
                progressPercent={progressPercent}
                stageText={stageText}
                progressMessage={progress.message}
                preclean={preclean}
                renameTo={renameTo}
                onBuild={() => void startBuild()}
                onCancel={cancelBuild}
                onReveal={() => void revealOutput()}
                onCopy={(path) => void copyPath(path)}
                onNext={() => setStage('release')}
              />
            )}

            <DeployPanel
              project={project}
              result={result}
              disabled={running}
              mode={stage === 'records' ? 'records' : 'release'}
              visible={stage === 'release' || stage === 'records'}
              buildHistory={history}
              clearLogsSignal={deployClearSignal}
              onActivity={setDeployActivity}
              onStateChange={setDeployState}
              onOpenRecords={() => setStage('records')}
              onOpenRelease={() => setStage('release')}
            />
          </div>
        </section>
      </div>

      <section class={`pr-dock ${dockOpen ? 'is-open' : 'is-collapsed'}`}>
        <header class="pr-dock-head">
          <div class="pr-dock-tabs" role="tablist" aria-label="运行日志">
            <button
              type="button"
              role="tab"
              aria-selected={dockTab === 'build'}
              class={dockTab === 'build' ? 'is-active' : ''}
              onClick={() => { setDockTab('build'); setDockOpen(true) }}
            >
              打包日志 <em>{logs.length}</em>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={dockTab === 'deploy'}
              class={dockTab === 'deploy' ? 'is-active' : ''}
              onClick={() => { setDockTab('deploy'); setDockOpen(true) }}
            >
              发布日志 <em>{deployActivity.logs.length}</em>
            </button>
          </div>
          <div class="pr-dock-tools">
            <span class="pr-dock-stage">{dockStage} · {dockProgress}%</span>
            <button class="pr-dock-clear" type="button" onClick={clearDock} disabled={dockRunning || activeLogs.length === 0}>清空</button>
            <button
              class="pr-icon-btn"
              type="button"
              aria-label={dockOpen ? '收起运行日志' : '展开运行日志'}
              aria-expanded={dockOpen}
              onClick={() => setDockOpen((value) => !value)}
            >
              <span class="pr-chevron">{dockOpen ? '▾' : '▴'}</span>
            </button>
          </div>
        </header>
        {dockOpen && (
          <div class="pr-console pr-dock-console" ref={consoleRef} aria-live="polite">
            {activeLogs.length === 0 ? (
              <div class="pr-console-empty">
                {dockTab === 'build'
                  ? '还没有构建输出。开始打包后，stdout / stderr 会实时出现在这里。'
                  : '还没有发布日志。点击“部署当前包”后，宿主执行过程会出现在这里。'}
              </div>
            ) : activeLogs.map((entry, index) => (
              <div class={`pr-log ${entry.stream === 'stderr' ? 'is-err' : ''}`} key={`${index}-${entry.line.slice(0, 16)}`}>
                <span class="pr-log-index">{String(index + 1).padStart(3, '0')}</span>
                <span>{entry.line}</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </main>
  )
}
