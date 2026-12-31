import { targetMatchesProject } from '../components/deploy-project'
import type { DeployTarget, PackPreset, PackProject } from '../types'
import { PRODUCTION_HOST, PRODUCTION_PORTS } from './production'

export const PRODUCTION_SERVER_ID = 'production:10.10.48.193'
export const RETIRED_PRESET_ID = 'prod-187'

const PROJECT_ORDER = ['admin', 'computing', 'portal'] as const

export interface ServerRow {
  target: DeployTarget
  project?: PackProject
  preset?: PackPreset
  compatible: boolean
}

export interface ServerGroup {
  id: string
  host: string
  port: number
  username: string
  address: string
  label: string
  name: string
  rows: ServerRow[]
}

export interface ServerView {
  servers: ServerGroup[]
  productionTargets: DeployTarget[]
}

export function serverKey(target: Pick<DeployTarget, 'host' | 'port'>): string {
  return `${target.host}:${target.port}`
}

export function isRetiredTarget(target: DeployTarget): boolean {
  return target.host.includes('187') || target.name.includes('187')
}

export function isProductionTarget(target: DeployTarget): boolean {
  return target.host === PRODUCTION_HOST
    && (PRODUCTION_PORTS as readonly number[]).includes(target.port)
}

export function isWorkbenchTarget(target: DeployTarget): boolean {
  return !isRetiredTarget(target) && !isProductionTarget(target)
}

function projectRank(projectId?: string | null): number {
  if (!projectId) return PROJECT_ORDER.indexOf('admin')
  const index = PROJECT_ORDER.indexOf(projectId as (typeof PROJECT_ORDER)[number])
  return index >= 0 ? index : PROJECT_ORDER.length
}

function findProjectForTarget(
  target: DeployTarget,
  projects: PackProject[],
): PackProject | undefined {
  if (target.projectId) {
    const bound = projects.find((project) => project.id === target.projectId)
    return bound && targetMatchesProject(bound.id, target) ? bound : undefined
  }
  const admin = projects.find((project) => project.id === 'admin')
  return admin && targetMatchesProject(admin.id, target) ? admin : undefined
}

function usablePresets(project: PackProject): PackPreset[] {
  return project.presets.filter((preset) => preset.id !== RETIRED_PRESET_ID)
}

export function recommendedPresetForTarget(
  project: PackProject | undefined,
  target: DeployTarget,
): PackPreset | undefined {
  if (!project) return undefined
  const presets = usablePresets(project)
  if (!presets.length) return undefined
  const byId = (id: string) => presets.find((preset) => preset.id === id)

  if (isProductionTarget(target)) return byId('prod-193') || presets[0]

  const looks193 = target.name.includes('193') || target.host === PRODUCTION_HOST
  const looksRegular = target.name.includes('常规') || target.remoteRoot.startsWith('/data/docker/site/')
  if (looks193) return byId('test-193') || byId('test') || presets[0]
  if (looksRegular) return byId('test') || byId('test-193') || presets[0]

  if (target.name.includes('测试')) return byId('test') || byId('test-193') || presets[0]
  if (target.name.includes('生产') || target.name.includes('正式')) {
    return byId('prod') || byId('prod-193') || presets[0]
  }
  return presets[0]
}

function commonServerName(targets: DeployTarget[]): string {
  const names = new Set(
    targets
      .map((target) => target.name.replace(/[（(][^（）()]*[）)]\s*$/, '').trim())
      .filter(Boolean),
  )
  return names.size === 1 ? Array.from(names)[0] : ''
}

export function buildServerView(
  targets: DeployTarget[],
  projects: PackProject[],
  presetByTarget: Record<string, string> = {},
): ServerView {
  const grouped = new Map<string, DeployTarget[]>()
  for (const target of targets) {
    if (!isWorkbenchTarget(target)) continue
    const key = serverKey(target)
    const rows = grouped.get(key)
    if (rows) rows.push(target)
    else grouped.set(key, [target])
  }

  const servers = Array.from(grouped.entries()).map(([id, list]): ServerGroup => {
    const sorted = [...list].sort((left, right) => {
      const rank = projectRank(left.projectId) - projectRank(right.projectId)
      return rank || left.name.localeCompare(right.name, 'zh-CN')
    })
    const rows: ServerRow[] = sorted.map((target) => {
      const project = findProjectForTarget(target, projects)
      const compatible = Boolean(project && targetMatchesProject(project.id, target))
      const available = project ? usablePresets(project) : []
      const savedId = presetByTarget[target.id]
      const preset = available.find((item) => item.id === savedId)
        || recommendedPresetForTarget(project, target)
      return { target, project, preset, compatible }
    })
    const first = sorted[0]
    const hostTail = first.host.split('.').filter(Boolean).pop() || first.host
    return {
      id,
      host: first.host,
      port: first.port,
      username: first.username,
      address: `${first.username}@${first.host}:${first.port}`,
      label: `${hostTail}:${first.port}`,
      name: commonServerName(sorted),
      rows,
    }
  })

  return {
    servers,
    productionTargets: targets.filter((target) => !isRetiredTarget(target) && isProductionTarget(target)),
  }
}
