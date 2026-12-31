import type {
  DeployTarget,
  PackProject,
  ProductionGateFields,
  ProductionProjectId,
  ProductionReleaseState,
  ProductionStepState,
} from '../types'

export const PRODUCTION_HOST = '10.10.48.193'
export const PRODUCTION_PORTS = [20122, 20222] as const
export const PRODUCTION_PROJECTS: readonly ProductionProjectId[] = ['admin', 'computing', 'portal']
export const PRODUCTION_REMOTE_ROOTS: Record<ProductionProjectId, string> = {
  admin: '/docker/site/model-management',
  computing: '/docker/site/model',
  portal: '/docker/site/portal',
}
export const PRODUCTION_GATE_DIR = '/docker/site'
export const PRODUCTION_GATE_JSON_PATH = `${PRODUCTION_GATE_DIR}/release-gate.json`
export const PRODUCTION_GATE_ENABLED_PATH = `${PRODUCTION_GATE_DIR}/enabled`

export const PRODUCTION_STAGES = ['gate', 'build', 'artifact', 'target', 'release', 'confirm'] as const
export type ProductionStageId = (typeof PRODUCTION_STAGES)[number]

export const EMPTY_GATE_FIELDS: ProductionGateFields = {
  documentTitle: '',
  title: '',
  greeting: '',
  noticeText: '',
  startTime: '',
  endTime: '',
}

export interface ProductionGateFieldDef {
  key: keyof ProductionGateFields
  label: string
  code: string
  placeholder: string
  multiline?: boolean
}

export const PRODUCTION_GATE_FIELD_DEFS: readonly ProductionGateFieldDef[] = [
  { key: 'documentTitle', label: '页面标题', code: 'documentTitle', placeholder: '浏览器标签与页面标题' },
  { key: 'title', label: '主标题', code: 'title', placeholder: '门禁页面主标题' },
  { key: 'greeting', label: '问候语', code: 'greeting', placeholder: '例如：您好' },
  { key: 'startTime', label: '开始时间', code: 'startTime', placeholder: '例如：2026-12-29 22:00' },
  { key: 'endTime', label: '结束时间', code: 'endTime', placeholder: '例如：2026-12-29 23:00' },
  { key: 'noticeText', label: '公告内容', code: 'noticeText', placeholder: '门禁页面公告文案', multiline: true },
]

const GATE_FIELD_PATHS: ReadonlyArray<readonly [keyof ProductionGateFields, readonly string[]]> = [
  ['documentTitle', ['page', 'documentTitle']],
  ['title', ['page', 'title']],
  ['greeting', ['page', 'greeting']],
  ['noticeText', ['page', 'noticeText']],
  ['startTime', ['page', 'schedule', 'startTime']],
  ['endTime', ['page', 'schedule', 'endTime']],
]

export interface ProductionTargetCheck {
  projectId: ProductionProjectId
  port: number
  ok: boolean
  detail: string
  targetName: string
}

export function productionProjectLabel(projectId?: string): string {
  if (projectId === 'admin') return '管理端'
  if (projectId === 'computing') return '算力端'
  if (projectId === 'portal') return '门户端'
  return projectId || '未知项目'
}

export function productionPhaseLabel(phase: string): string {
  switch (phase) {
    case 'idle':
      return '待开始'
    case 'editing':
      return '编辑门禁'
    case 'gate-ready':
      return '门禁就绪'
    case 'gate-open':
      return '门禁已开启'
    case 'deploying':
      return '串行发布中'
    case 'waiting-confirm':
      return '等待最终确认'
    case 'failed':
      return '发布失败'
    case 'cancelled':
      return '已取消'
    case 'completed':
      return '本轮已完成'
    case 'restored':
      return '门禁已恢复'
    default:
      return phase || '未知阶段'
  }
}

export function productionPhaseTone(phase: string): string {
  if (phase === 'completed') return 'is-ok'
  if (phase === 'failed') return 'is-danger'
  if (phase === 'deploying' || phase === 'gate-open' || phase === 'waiting-confirm') return 'is-active'
  if (phase === 'cancelled' || phase === 'restored') return 'is-warn'
  return ''
}

export function productionStepLabel(status: string): string {
  switch (status) {
    case 'pending':
      return '待执行'
    case 'running':
      return '发布中'
    case 'success':
      return '成功'
    case 'failed':
      return '失败'
    case 'cancelled':
      return '已取消'
    default:
      return status || '未知'
  }
}

export function productionProjectOrdered(projectIds: readonly string[]): ProductionProjectId[] {
  const wanted = new Set(projectIds)
  return PRODUCTION_PROJECTS.filter((projectId) => wanted.has(projectId))
}

export function productionSteps(): ProductionStepState[] {
  return PRODUCTION_PROJECTS.flatMap((projectId) =>
    PRODUCTION_PORTS.map((port) => ({
      projectId,
      port,
      status: 'pending',
      sha256: '',
      sdkSha256: '',
      error: '',
      startedMs: null,
      finishedMs: null,
    })),
  )
}

export function emptyProductionReleaseState(): ProductionReleaseState {
  return {
    sessionId: '',
    phase: 'idle',
    selectedProjects: [],
    attemptedProjects: [],
    steps: productionSteps(),
    gatePrepared: false,
    gateClosed: false,
    gateSaved: false,
    gateValid: false,
    gateOpen: false,
    gateJson: {},
    gateBackupDir: '',
    activeRequestId: '',
    lastError: '',
    logs: [],
    confirmedAtMs: null,
    completedAtMs: null,
    updatedMs: 0,
  }
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

function readStringAtPath(raw: unknown, path: readonly string[]): string {
  let cursor: unknown = raw
  for (const key of path) {
    if (!cursor || typeof cursor !== 'object' || Array.isArray(cursor)) return ''
    cursor = (cursor as Record<string, unknown>)[key]
  }
  return typeof cursor === 'string' ? cursor : ''
}

export function extractGateFields(raw: unknown): ProductionGateFields {
  const next = { ...EMPTY_GATE_FIELDS }
  for (const [field, path] of GATE_FIELD_PATHS) {
    next[field] = readStringAtPath(raw, path)
  }
  return next
}

export function mergeGateFields(raw: unknown, fields: ProductionGateFields): Record<string, unknown> {
  let base: Record<string, unknown>
  try {
    base = raw && typeof raw === 'object' && !Array.isArray(raw)
      ? structuredClone(raw as Record<string, unknown>)
      : {}
  } catch {
    base = {}
  }
  const page = asRecord(base.page)
  const schedule = asRecord(page.schedule)
  base.page = {
    ...page,
    documentTitle: fields.documentTitle,
    title: fields.title,
    greeting: fields.greeting,
    noticeText: fields.noticeText,
    schedule: {
      ...schedule,
      startTime: fields.startTime,
      endTime: fields.endTime,
    },
  }
  return base
}

export function gateFieldCount(fields: ProductionGateFields): number {
  return GATE_FIELD_PATHS.reduce(
    (count, [field]) => count + (fields[field].trim() ? 1 : 0),
    0,
  )
}

export function gateFieldsComplete(fields: ProductionGateFields): boolean {
  return gateFieldCount(fields) === GATE_FIELD_PATHS.length
}

export function gateFieldsSignature(fields: ProductionGateFields): string {
  return JSON.stringify(GATE_FIELD_PATHS.map(([field]) => fields[field]))
}

export function productionStepFor(
  state: ProductionReleaseState,
  projectId: string,
  port: number,
): ProductionStepState | undefined {
  return state.steps.find((step) => step.projectId === projectId && step.port === port)
}

export function productionReadyToConfirm(state: ProductionReleaseState): boolean {
  if (state.attemptedProjects.length === 0) return false
  return state.attemptedProjects.every((projectId) =>
    PRODUCTION_PORTS.every((port) =>
      state.steps.some(
        (step) =>
          step.projectId === projectId &&
          step.port === port &&
          step.status === 'success',
      ),
    ),
  )
}

export function productionBuildValidation(project?: PackProject): string {
  if (!project) return '项目不存在'
  if (project.error.trim()) return `项目状态异常：${project.error.trim()}`
  if (!project.exists) return '项目目录不存在'
  if (project.branch !== 'develop') {
    return `分支必须是 develop，当前为 ${project.branch || '未知'}`
  }
  if (!project.commit.trim()) return '无法读取当前提交'
  if (!project.presets.some((preset) => preset.id === 'prod-193')) {
    return '缺少 prod-193 正式预设'
  }
  return ''
}

export function productionArtifactValidation(project?: PackProject): string {
  const baseError = productionBuildValidation(project)
  if (baseError) return baseError
  if (!project!.zip) return '缺少 dist.zip，请先正式打包'
  if (project!.sdkRequired && (project!.sdkState !== 'ready' || !project!.sdkZip)) {
    const state = project!.sdkState
    if (state === 'stale') return '算力端 SDK 包已过期，请重新正式打包'
    if (state === 'missing' || state === 'none') return '算力端缺少 SDK 包，请重新正式打包'
    return '算力端 SDK 包未就绪，请重新正式打包'
  }
  return ''
}

export function productionBuildParams(projectId: ProductionProjectId): Record<string, unknown> {
  if (projectId === 'admin') {
    return {
      projectId,
      presetId: 'prod-193',
      preclean: true,
      prune: true,
      renameTo: 'production',
    }
  }
  return {
    projectId,
    presetId: 'prod-193',
    preclean: true,
    prune: false,
  }
}

export function productionTargetIssue(
  projectId: ProductionProjectId,
  port: number,
  targets: DeployTarget[],
): { ok: boolean; detail: string; targetName: string } {
  const matches = targets.filter(
    (target) =>
      target.host === PRODUCTION_HOST &&
      target.port === port &&
      target.projectId === projectId,
  )
  const label = productionProjectLabel(projectId)
  if (matches.length === 0) {
    return {
      ok: false,
      detail: `缺少 ${label} 在 ${PRODUCTION_HOST}:${port} 的目标`,
      targetName: '',
    }
  }
  if (matches.length > 1) {
    return {
      ok: false,
      detail: `匹配到多个目标（${matches.map((item) => item.name).join('、')}），必须唯一`,
      targetName: '',
    }
  }
  const target = matches[0]
  const expectedRoot = PRODUCTION_REMOTE_ROOTS[projectId]
  if (target.remoteRoot !== expectedRoot) {
    return {
      ok: false,
      detail: `远端目录必须是 ${expectedRoot}，当前为 ${target.remoteRoot || '空'}`,
      targetName: target.name,
    }
  }
  if (!target.hostKeyFingerprint.trim()) {
    return { ok: false, detail: '尚未确认 SSH 主机指纹', targetName: target.name }
  }
  if (target.auth === 'password' && !target.hasSecret) {
    return { ok: false, detail: '未保存 SSH 密码', targetName: target.name }
  }
  if (target.auth === 'key' && !target.privateKeyPath?.trim()) {
    return { ok: false, detail: '未配置私钥路径', targetName: target.name }
  }
  if (projectId === 'admin' && target.zipPrefix !== 'dist/production') {
    return {
      ok: false,
      detail: `管理端 ZIP 内目录必须是 dist/production，当前为 ${target.zipPrefix || '空'}`,
      targetName: target.name,
    }
  }
  return {
    ok: true,
    detail: `${target.name} · ${target.username}@${target.host}:${target.port}`,
    targetName: target.name,
  }
}

export function productionTargetChecks(targets: DeployTarget[]): ProductionTargetCheck[] {
  const rows: ProductionTargetCheck[] = []
  for (const projectId of PRODUCTION_PROJECTS) {
    for (const port of PRODUCTION_PORTS) {
      const result = productionTargetIssue(projectId, port, targets)
      rows.push({
        projectId,
        port,
        ok: result.ok,
        detail: result.detail,
        targetName: result.targetName,
      })
    }
  }
  return rows
}

export function shortSha(value: string, length = 12): string {
  if (!value) return ''
  if (value.length <= length) return value
  return `${value.slice(0, length)}…`
}
