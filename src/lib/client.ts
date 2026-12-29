import { createPaneClient } from './wensu-pane'
import type {
  BranchList,
  BuildProgress,
  BuildResult,
  DeployHistory,
  DeployProbe,
  DeployProgress,
  DeployResult,
  DeployState,
  DeployTarget,
  DeployTargetCopyInput,
  DeployTargetInput,
  PackProject,
  SavedSettings,
} from '../types'

const pane = createPaneClient({ timeoutMs: 30 * 60_000 })
export const embedded = (() => {
  try {
    return window.parent !== window
  } catch {
    return true
  }
})()

const SETTINGS_KEY = 'packrunner.settings.v1'
const HISTORY_KEY = 'packrunner.history.v1'

let demoProjects: PackProject[] = [
  {
    id: 'admin',
    name: '管理端',
    subtitle: 'data-element-admin-web · Vue CLI',
    path: 'D:\\Develop\\项目\\教育算力共享服务平台\\data-element-admin-web',
    nodeVersion: '16.20.2',
    nodeReady: true,
    layout: 'env-folders',
    exists: true,
    branch: 'buy_product/feature/home-metrics-compute',
    commit: 'd2e4b96',
    dirty: true,
    dirtyFiles: 8,
    presets: [
      { id: 'test', label: '测试环境 (test)', script: 'build:test', cleanScript: null, outputEnv: 'test', zipEnv: 'test', note: '构建到 dist/test；部署脚本按 test 取包。' },
      { id: 'test-193', label: '193 测试 (test-193)', script: 'build:test-193', cleanScript: 'build:test-193:clean', outputEnv: 'test', zipEnv: 'test', note: '该环境当前也输出到 dist/test；服务器按 test 部署。' },
      { id: 'prod-193', label: '193 生产 (production-193)', script: 'build:prod-193', cleanScript: null, outputEnv: 'production-193', zipEnv: 'production', note: '默认把 production-193 改名为 production 后再打包。' },
      { id: 'prod', label: '生产 (production)', script: 'build:prod', cleanScript: null, outputEnv: 'production', zipEnv: 'production', note: '构建到 dist/production，原样打包。' },
    ],
    distEntries: ['development', 'production', 'test'],
    zip: { path: 'D:\\Develop\\项目\\教育算力共享服务平台\\data-element-admin-web\\dist.zip', bytes: 31614793, modifiedMs: Date.now() - 3600_000 },
    sdkZip: null,
    sdkRequired: false,
    sdkState: 'not-applicable',
    error: '',
  },
  {
    id: 'computing',
    name: '算力端',
    subtitle: 'data-element-computing-web · Vite',
    path: 'D:\\Develop\\项目\\教育算力共享服务平台\\data-element-computing-web',
    nodeVersion: '22.12.0',
    nodeReady: true,
    layout: 'flat',
    exists: true,
    branch: 'datagroup/deploy_test',
    commit: '95b94f0b',
    dirty: false,
    dirtyFiles: 0,
    presets: [
      { id: 'test', label: '测试环境 (test)', script: 'build:test', cleanScript: null, outputEnv: null, zipEnv: 'dist', note: '并行构建 main / embed / workOrder，主包输出到 dist。' },
      { id: 'test-193', label: '193 测试 (test-193)', script: 'build:test-193', cleanScript: null, outputEnv: null, zipEnv: 'dist', note: '并行构建 main / embed / workOrder / portal-auth-sdk。' },
      { id: 'prod-193', label: '193 生产 (production-193)', script: 'build:prod-193', cleanScript: null, outputEnv: null, zipEnv: 'dist', note: '并行构建 main / embed / workOrder / portal-auth-sdk。' },
      { id: 'prod', label: '生产 (production)', script: 'build:prod', cleanScript: null, outputEnv: null, zipEnv: 'dist', note: '并行构建 main / embed / workOrder。' },
    ],
    distEntries: ['css', 'js', 'static', 'index.html'],
    zip: { path: 'D:\\Develop\\项目\\教育算力共享服务平台\\data-element-computing-web\\dist.zip', bytes: 93405832, modifiedMs: Date.now() - 7200_000 },
    sdkZip: { path: 'D:\\Develop\\项目\\教育算力共享服务平台\\data-element-computing-web\\dist-portal-auth-sdk.zip', bytes: 149471, modifiedMs: Date.now() - 7200_000 },
    sdkRequired: true,
    sdkState: 'ready',
    error: '',
  },
  {
    id: 'portal',
    name: '门户端',
    subtitle: 'data-portal · Vite',
    path: 'D:\\Develop\\项目\\教育算力共享服务平台\\data-portal',
    nodeVersion: '22.12.0',
    nodeReady: true,
    layout: 'flat',
    exists: true,
    branch: 'deploy_test',
    commit: 'b51ae1c',
    dirty: false,
    dirtyFiles: 0,
    presets: [
      { id: 'test-193', label: '193 测试 (test)', script: 'build:test', cleanScript: null, outputEnv: null, zipEnv: 'dist', note: '目前只发布 193 环境；npm run build:test 扁平输出到 dist/。' },
    ],
    distEntries: ['assets', 'index.html', 'logo.png'],
    zip: { path: 'D:\\Develop\\项目\\教育算力共享服务平台\\data-portal\\dist.zip', bytes: 41422542, modifiedMs: Date.now() - 1800_000 },
    sdkZip: null,
    sdkRequired: false,
    sdkState: 'not-applicable',
    error: '',
  },
]

let demoDeployState: DeployState = {
  targets: [
    {
      id: 'demo-193',
      name: '193 测试机（管理端）',
      projectId: 'admin',
      host: '192.0.2.10',
      port: 22,
      username: 'root',
      auth: 'password',
      privateKeyPath: null,
      remoteRoot: '/docker/site/model-management',
      zipPrefix: 'dist/test',
      postDeployScript: null,
      hostKeyFingerprint: 'SHA256:demo-host-key-fingerprint-not-trusted',
      createdMs: Date.now() - 86_400_000,
      updatedMs: Date.now() - 3_600_000,
      hasSecret: true,
    },
    {
      id: 'demo-193-computing',
      name: '193 测试机（算力端）',
      projectId: 'computing',
      host: '192.0.2.10',
      port: 22,
      username: 'root',
      auth: 'password',
      privateKeyPath: null,
      remoteRoot: '/docker/site/model',
      zipPrefix: null,
      postDeployScript: null,
      hostKeyFingerprint: 'SHA256:demo-host-key-fingerprint-not-trusted',
      createdMs: Date.now() - 86_400_000,
      updatedMs: Date.now() - 3_600_000,
      hasSecret: true,
    },
    {
      id: 'demo-193-portal',
      name: '193 测试机（门户端）',
      projectId: 'portal',
      host: '192.0.2.10',
      port: 22,
      username: 'root',
      auth: 'password',
      privateKeyPath: null,
      remoteRoot: '/docker/site/portal',
      zipPrefix: null,
      postDeployScript: null,
      hostKeyFingerprint: 'SHA256:demo-host-key-fingerprint-not-trusted',
      createdMs: Date.now() - 86_400_000,
      updatedMs: Date.now() - 3_600_000,
      hasSecret: true,
    },
  ],
  history: [],
}

export async function readProjects(): Promise<PackProject[]> {
  if (!embedded) return demoProjects
  return (await pane.call<PackProject[]>('pack.read', 'projects')) || []
}

export async function readBranches(projectId: string): Promise<BranchList> {
  if (!embedded) {
    const project = demoProjects.find((item) => item.id === projectId)
    const branchesByProject: Record<string, string[]> = {
      admin: ['buy_product/feature/home-metrics-compute', 'main', 'test/deploy'],
      computing: ['datagroup/deploy_test', 'main', 'datagroup/feature/clh-vcp'],
      portal: ['deploy_test', 'main', 'feature/clh'],
    }
    const branches = branchesByProject[projectId] || ['main']
    return {
      current: project?.branch || branches[0],
      dirty: project?.dirty || false,
      dirtyFiles: project?.dirtyFiles || 0,
      branches: branches.map((name) => ({ name, current: name === project?.branch })),
    }
  }
  return (await pane.call<BranchList>('pack.read', 'branches', { projectId })) as BranchList
}

export async function switchBranch(projectId: string, branch: string): Promise<void> {
  if (!embedded) {
    demoProjects = demoProjects.map((item) =>
      item.id === projectId ? { ...item, branch, dirty: false, dirtyFiles: 0 } : item,
    )
    return
  }
  await pane.call('pack.run', 'switchBranch', { projectId, branch })
}

export async function runBuild(
  params: Record<string, unknown>,
  onProgress: (progress: BuildProgress) => void,
  signal: AbortSignal,
): Promise<BuildResult> {
  if (!embedded) return mockBuild(params, onProgress, signal)
  return (await pane.call<BuildResult>('pack.run', 'build', params, {
    timeoutMs: 30 * 60_000,
    onProgress,
    signal,
  })) as BuildResult
}

export async function openOutput(projectId: string): Promise<void> {
  if (!embedded) return
  await pane.call('pack.run', 'openOutput', { projectId })
}

export async function readDeployState(): Promise<DeployState> {
  if (!embedded) return structuredClone(demoDeployState)
  return (await pane.call<DeployState>('deploy.read', 'targets')) || { targets: [], history: [] }
}

export async function saveDeployTarget(input: DeployTargetInput): Promise<DeployTarget> {
  if (!embedded) {
    const now = Date.now()
    const existing = demoDeployState.targets.find((item) => item.id === input.id)
    const target: DeployTarget = {
      id: input.id || `demo-${now.toString(36)}`,
      name: input.name,
      projectId: input.projectId || existing?.projectId || null,
      host: input.host,
      port: input.port,
      username: input.username,
      auth: input.auth,
      privateKeyPath: input.privateKeyPath || null,
      remoteRoot: input.remoteRoot,
      zipPrefix: input.zipPrefix,
      postDeployScript: input.postDeployScript || null,
      hostKeyFingerprint: input.hostKeyFingerprint,
      createdMs: existing?.createdMs || now,
      updatedMs: now,
      hasSecret: Boolean(input.password || input.privateKeyPassphrase) || existing?.hasSecret || false,
    }
    const index = demoDeployState.targets.findIndex((item) => item.id === target.id)
    if (index >= 0) demoDeployState.targets[index] = target
    else demoDeployState.targets.push(target)
    return target
  }
  return (await pane.call<DeployTarget>('deploy.run', 'saveTarget', { ...input })) as DeployTarget
}

export async function duplicateDeployTarget(input: DeployTargetCopyInput): Promise<DeployTarget> {
  if (!embedded) {
    const source = demoDeployState.targets.find((item) => item.id === input.sourceId)
    if (!source) throw new Error(`源部署目标不存在：${input.sourceId}`)
    const now = Date.now()
    const projectId = input.projectId ?? source.projectId ?? null
    const copy: DeployTarget = {
      ...source,
      id: `demo-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      name: input.name || `${source.name} 副本`,
      projectId,
      remoteRoot: input.remoteRoot || source.remoteRoot,
      zipPrefix: projectId === 'computing' || projectId === 'portal' ? null : input.zipPrefix,
      createdMs: now,
      updatedMs: now,
    }
    demoDeployState.targets.push(copy)
    return copy
  }
  return (await pane.call<DeployTarget>('deploy.run', 'duplicateTarget', { ...input })) as DeployTarget
}

export async function deleteDeployTarget(id: string): Promise<void> {
  if (!embedded) {
    demoDeployState.targets = demoDeployState.targets.filter((item) => item.id !== id)
    return
  }
  await pane.call('deploy.run', 'deleteTarget', { id })
}

export async function probeDeployHost(input: DeployTargetInput): Promise<DeployProbe> {
  if (!embedded) {
    await new Promise((resolve) => window.setTimeout(resolve, 500))
    return {
      hostKeyFingerprint: 'SHA256:demoHostKeyFingerprint0123456789abcdef',
      hostKeyAlgorithm: 'Ed25519',
    }
  }
  return (await pane.call<DeployProbe>('deploy.run', 'probe', { ...input })) as DeployProbe
}

export async function runDeploy(
  params: Record<string, unknown>,
  onProgress: (progress: DeployProgress) => void,
  signal: AbortSignal,
): Promise<DeployResult> {
  if (!embedded) return mockDeploy(params, onProgress, signal)
  return (await pane.call<DeployResult>('deploy.run', 'deploy', params, {
    timeoutMs: 15 * 60_000,
    onProgress,
    signal,
  })) as DeployResult
}

export async function loadSettings(): Promise<SavedSettings | null> {
  try {
    const raw = await pane.storage.get(SETTINGS_KEY)
    return raw ? (JSON.parse(raw) as SavedSettings) : null
  } catch {
    return null
  }
}

export async function saveSettings(settings: SavedSettings): Promise<void> {
  try {
    await pane.storage.set(SETTINGS_KEY, JSON.stringify(settings))
  } catch {
    // The panel still works when private storage is unavailable.
  }
}

export async function loadHistory(): Promise<unknown[]> {
  try {
    const raw = await pane.storage.get(HISTORY_KEY)
    const parsed = raw ? (JSON.parse(raw) as unknown) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export async function saveHistory(items: unknown[]): Promise<void> {
  try {
    await pane.storage.set(HISTORY_KEY, JSON.stringify(items.slice(0, 12)))
  } catch {
    // History is a convenience, not part of the build contract.
  }
}

export async function markPainted(): Promise<void> {
  if (embedded) pane.markPainted()
}

export function onTheme(handler: Parameters<typeof pane.onTheme>[0]): () => void {
  return pane.onTheme(handler)
}

export function onActive(handler: (active: boolean) => void): () => void {
  return pane.onActive(handler)
}

export async function ready(): Promise<void> {
  if (embedded) await pane.ready()
}

function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(resolve, ms)
    signal.addEventListener(
      'abort',
      () => {
        window.clearTimeout(timer)
        reject(new Error('已取消'))
      },
      { once: true },
    )
  })
}

async function mockBuild(
  params: Record<string, unknown>,
  onProgress: (progress: BuildProgress) => void,
  signal: AbortSignal,
): Promise<BuildResult> {
  const project = demoProjects.find((item) => item.id === params.projectId) || demoProjects[0]
  const preset = project.presets.find((item) => item.id === params.presetId) || project.presets[0]
  const preclean = params.preclean === true
  const started = Date.now()
  const lines = [
    `> node ${project.nodeVersion} · npm run ${preclean && preset.cleanScript ? preset.cleanScript : preset.script}`,
    '构建环境信息',
    `NODE_ENV: production`,
    `VUE_APP_ENV: ${preset.outputEnv || 'dist'}`,
    'Building for production...',
    'DONE  Build complete. The dist directory is ready to be deployed.',
    '整理 dist 目录',
    '生成 dist.zip',
  ]
  onProgress({ stage: 'prepare', percent: 3, message: '检查项目目录与预设' })
  for (let index = 0; index < lines.length; index += 1) {
    await wait(260, signal)
    onProgress({ stage: index < 6 ? 'stdout' : 'zip', percent: Math.min(94, 8 + index * 11), message: lines[index] })
  }
  await wait(400, signal)
  onProgress({ stage: 'done', percent: 100, message: '打包完成' })
  const wantsSdk = project.id === 'computing' && preset.script.includes('-193')
  return {
    projectId: project.id,
    presetId: preset.id,
    label: preset.label,
    nodeVersion: project.nodeVersion,
    branch: project.branch,
    commit: project.commit,
    dirtyAtStart: project.dirty,
    durationMs: Date.now() - started,
    distDir: project.layout === 'flat' ? `${project.path}\\dist` : `${project.path}\\dist\\${preset.zipEnv}`,
    zipPath: `${project.path}\\dist.zip`,
    zipBytes: project.zip?.bytes || 31_614_793,
    zipEntries: 747,
    sdk: wantsSdk
      ? {
          path: `${project.path}\\dist-portal-auth-sdk.zip`,
          dir: `${project.path}\\dist-portal-auth-sdk`,
          bytes: 149471,
          entries: 8,
        }
      : null,
    renamedFrom: preset.outputEnv && preset.outputEnv !== preset.zipEnv ? preset.outputEnv : null,
    renamedTo: preset.outputEnv && preset.outputEnv !== preset.zipEnv ? preset.zipEnv : null,
    removed: project.layout === 'env-folders' ? ['development', 'test'] : [],
    precleaned: preclean
      ? project.layout === 'env-folders'
        ? ['node_modules/.cache', `dist/${preset.outputEnv}`]
        : project.id === 'portal'
          ? ['dist']
          : preset.script.includes('-193')
            ? ['dist', 'dist-embed', 'dist-workOrder', 'dist-portal-auth-sdk']
            : ['dist', 'dist-embed', 'dist-workOrder']
      : [],
    warnings: project.dirty ? [`构建开始时工作区有 ${project.dirtyFiles} 个未提交改动。`] : [],
    log: lines.map((line) => ({ stream: 'stdout', line })),
    logPath: 'D:\\Develop\\packrunner-demo.log',
  }
}

async function mockDeploy(
  params: Record<string, unknown>,
  onProgress: (progress: DeployProgress) => void,
  signal: AbortSignal,
): Promise<DeployResult> {
  const target = demoDeployState.targets.find((item) => item.id === params.targetId) || demoDeployState.targets[0]
  const project = demoProjects.find((item) => item.id === params.projectId) || demoProjects[0]
  const started = Date.now()
  const lines = [
    `连接 ${target.username}@${target.host}:${target.port}`,
    `远端目录 ${target.remoteRoot}`,
    '上传新文件并逐文件校验 SHA256',
    '保留 index.html / version.json 最后写入',
    '直接覆盖目标目录',
    '部署完成',
  ]
  const stages = ['connect', 'upload', 'verify', 'upload', 'verify', 'done']
  const percents = [12, 34, 62, 80, 92, 100]
  for (let index = 0; index < lines.length; index += 1) {
    await wait(420, signal)
    onProgress({ stage: stages[index], percent: percents[index], message: lines[index] })
  }
  const history: DeployHistory = {
    id: `demo-${Date.now().toString(36)}`,
    targetId: target.id,
    targetName: target.name,
    projectId: project.id,
    projectName: project.name,
    at: Date.now(),
    status: 'success',
    zipBytes: project.zip?.bytes || 0,
    sha256: 'demo-sha256',
    sdkRemoteRoot: project.id === 'computing' ? '/docker/site/portal-auth-sdk' : '',
    sdkZipBytes: project.id === 'computing' ? project.sdkZip?.bytes || 0 : 0,
    sdkSha256: project.id === 'computing' ? 'demo-sdk-sha256' : '',
    durationMs: Date.now() - started,
    remoteRoot: target.remoteRoot,
    logPath: 'D:\\Develop\\packrunner-demo-deploy.log',
    error: '',
    logTail: lines,
  }
  demoDeployState.history = [history, ...demoDeployState.history].slice(0, 20)
  return {
    targetId: target.id,
    targetName: target.name,
    projectId: project.id,
    projectName: project.name,
    remoteRoot: target.remoteRoot,
    stripComponents: 2,
    sha256: history.sha256,
    zipBytes: history.zipBytes,
    sdkRemoteRoot: history.sdkRemoteRoot,
    sdkSha256: history.sdkSha256,
    sdkZipBytes: history.sdkZipBytes,
    durationMs: history.durationMs,
    logPath: history.logPath,
    log: lines,
  }
}
