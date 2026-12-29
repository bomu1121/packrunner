export interface PackPreset {
  id: string
  label: string
  script: string
  cleanScript: string | null
  outputEnv: string | null
  zipEnv: string
  note: string
}

export interface ZipInfo {
  path: string
  bytes: number
  modifiedMs: number
}

export interface PackProject {
  id: string
  name: string
  subtitle: string
  path: string
  nodeVersion: string
  nodeReady: boolean
  layout: 'env-folders' | 'flat'
  exists: boolean
  branch: string
  commit: string
  dirty: boolean
  dirtyFiles: number
  presets: PackPreset[]
  distEntries: string[]
  zip: ZipInfo | null
  sdkZip: ZipInfo | null
  sdkRequired: boolean
  sdkState: 'not-applicable' | 'not-required' | 'none' | 'ready' | 'stale' | 'missing' | string
  error: string
}

export interface BranchInfo {
  name: string
  current: boolean
}

export interface BranchList {
  current: string
  dirty: boolean
  dirtyFiles: number
  branches: BranchInfo[]
}

export interface BuildLogEntry {
  stream: 'stdout' | 'stderr' | string
  line: string
}

export interface BuildResult {
  projectId: string
  presetId: string
  label: string
  nodeVersion: string
  branch: string
  commit: string
  dirtyAtStart: boolean
  durationMs: number
  distDir: string
  zipPath: string
  zipBytes: number
  zipEntries: number
  sdk: {
    path: string
    dir: string
    bytes: number
    entries: number
  } | null
  renamedFrom: string | null
  renamedTo: string | null
  removed: string[]
  precleaned: string[]
  warnings: string[]
  log: BuildLogEntry[]
  logPath: string
}

export type ModuleId = 'workspace' | 'config' | 'build' | 'artifact' | 'target' | 'release'

export type BreakpointId = 'beforeBuild' | 'beforeDeploy'

export interface FlowPrefs {
  beforeBuild: boolean
  beforeDeploy: boolean
  showWorkspace: boolean
  showArtifact: boolean
}

export interface BuildProgress {
  stage: string
  percent: number
  message: string
}

export type DeployProjectId = 'admin' | 'computing' | 'portal'

export interface DeployTarget {
  id: string
  name: string
  projectId?: DeployProjectId | null
  host: string
  port: number
  username: string
  auth: 'password' | 'key'
  privateKeyPath: string | null
  remoteRoot: string
  zipPrefix: string | null
  postDeployScript: string | null
  hostKeyFingerprint: string
  createdMs: number
  updatedMs: number
  hasSecret: boolean
}

export interface DeployTargetInput {
  id?: string
  name: string
  projectId?: DeployProjectId | null
  host: string
  port: number
  username: string
  auth: 'password' | 'key'
  privateKeyPath?: string
  remoteRoot: string
  zipPrefix: string | null
  postDeployScript?: string
  hostKeyFingerprint: string
  password?: string
  privateKeyPassphrase?: string
  clearSecret?: boolean
}

export interface DeployTargetCopyInput {
  sourceId: string
  name: string
  projectId?: DeployProjectId | null
  remoteRoot: string
  zipPrefix: string | null
}

export interface DeployProbe {
  hostKeyFingerprint: string
  hostKeyAlgorithm: string
}

export interface DeployProgress {
  stage: string
  percent: number
  message: string
}

export interface DeployHistory {
  id: string
  targetId: string
  targetName: string
  projectId: string
  projectName: string
  at: number
  status: 'success' | 'failed' | 'cancelled' | 'rollback' | 'rollbackFailed' | string
  zipBytes: number
  sha256: string
  sdkRemoteRoot?: string
  sdkZipBytes?: number
  sdkSha256?: string
  durationMs: number
  remoteRoot: string
  logPath: string
  error: string
  logTail: string[]
}

export interface DeployState {
  targets: DeployTarget[]
  history: DeployHistory[]
}

export interface DeployResult {
  targetId: string
  targetName: string
  projectId?: string
  projectName?: string
  remoteRoot: string
  stripComponents?: number
  sha256?: string
  zipBytes?: number
  sdkRemoteRoot?: string
  sdkSha256?: string
  sdkZipBytes?: number
  durationMs: number
  logPath: string
  log: string[]
}

export interface DeployActivity {
  running: boolean
  progress: DeployProgress
  logs: string[]
  result: DeployResult | null
}

export interface HistoryItem {
  id: string
  at: number
  projectId: string
  projectName: string
  presetLabel: string
  branch: string
  commit: string
  zipPath: string
  zipBytes: number
  zipEntries: number
  sdkPath?: string
  sdkBytes?: number
  durationMs: number
}

export interface SavedSettings {
  activeId?: string
  presetByProject?: Record<string, string>
  preclean?: boolean
  prune?: boolean
  /** v0.1.0 name for `prune`; kept so saved settings survive the upgrade. */
  clean?: boolean
  renameTo?: string
  openWhenDone?: boolean
  flowPrefs?: Record<string, FlowPrefs>
}

export type ProductionProjectId = DeployProjectId

export type ProductionPhase =
  | 'idle'
  | 'editing'
  | 'gate-ready'
  | 'gate-open'
  | 'deploying'
  | 'waiting-confirm'
  | 'failed'
  | 'cancelled'
  | 'completed'
  | 'restored'

export interface ProductionStepState {
  projectId: string
  port: number
  status: 'pending' | 'running' | 'success' | 'failed' | 'cancelled' | string
  sha256: string
  sdkSha256: string
  error: string
  startedMs: number | null
  finishedMs: number | null
}

export interface ProductionReleaseState {
  sessionId: string
  phase: ProductionPhase | string
  selectedProjects: string[]
  attemptedProjects: string[]
  steps: ProductionStepState[]
  gatePrepared: boolean
  gateClosed: boolean
  gateSaved: boolean
  gateValid: boolean
  gateOpen: boolean
  gateJson: Record<string, unknown>
  gateBackupDir: string
  activeRequestId: string
  lastError: string
  logs: string[]
  confirmedAtMs: number | null
  completedAtMs: number | null
  updatedMs: number
}

export interface ProductionGateFields {
  documentTitle: string
  title: string
  greeting: string
  noticeText: string
  startTime: string
  endTime: string
}
