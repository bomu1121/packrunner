import type { DeployProjectId, DeployTarget } from '../types'

export function asDeployProjectId(projectId?: string | null): DeployProjectId | null {
  if (projectId === 'admin' || projectId === 'computing' || projectId === 'portal') return projectId
  return null
}

export function defaultRemoteRootForProject(projectId?: string | null): string {
  if (projectId === 'admin') return '/docker/site/model-management'
  if (projectId === 'computing') return '/docker/site/model'
  if (projectId === 'portal') return '/docker/site/portal'
  return ''
}

export function deployProjectLabel(projectId?: string | null): string {
  if (projectId === 'admin') return '管理端'
  if (projectId === 'computing') return '算力端'
  if (projectId === 'portal') return '门户端'
  return '未绑定'
}

export function targetMatchesProject(projectId: string | undefined, target?: DeployTarget | null): boolean {
  if (!projectId || !target) return false
  if (projectId === 'computing') return target.projectId === 'computing'
  if (projectId === 'portal') return target.projectId === 'portal'
  if (projectId === 'admin') return !target.projectId || target.projectId === 'admin'
  return false
}

function isRegularTestTarget(target: DeployTarget): boolean {
  return target.name.includes('常规') || target.remoteRoot.startsWith('/data/docker/site/')
}

export function defaultTargetForPreset(
  projectId: string | undefined,
  presetId: string | undefined,
  targets: DeployTarget[],
): DeployTarget | undefined {
  const compatible = targets.filter((target) => targetMatchesProject(projectId, target))
  if (!compatible.length) return undefined
  if (presetId === 'test') {
    const regular = compatible.find(isRegularTestTarget)
    if (regular) return regular
  }
  if (presetId?.includes('193')) {
    const tagged = compatible.find((target) => target.name.includes('193'))
    if (tagged) return tagged
  }
  return compatible[0]
}

export function targetMismatchText(projectId: string | undefined, target?: DeployTarget | null): string {
  if (!projectId) return '等待项目信息后校验部署目标'
  if (!target) return '请选择或新增部署目标'
  if (projectId === 'computing') {
    if (!target.projectId) {
      return '该目标未绑定所属项目（旧目标仅兼容管理端）；请新增算力端目标，或编辑后把所属项目改为「算力端」。'
    }
    return `该目标绑定的是${deployProjectLabel(target.projectId)}，不能用于算力端；请选择或新增算力端目标。`
  }
  if (projectId === 'portal') {
    if (!target.projectId) {
      return '该目标未绑定所属项目（旧目标仅兼容管理端）；请新增门户端目标，或编辑后把所属项目改为「门户端」。'
    }
    return `该目标绑定的是${deployProjectLabel(target.projectId)}，不能用于门户端；请选择或新增门户端目标。`
  }
  if (projectId === 'admin' && target.projectId && target.projectId !== 'admin') {
    return `该目标绑定的是${deployProjectLabel(target.projectId)}，不能用于管理端；请选择或新增管理端目标。`
  }
  return '该目标不属于当前项目；请重新选择目标。'
}

export function copiedTargetName(sourceName: string, projectId?: string | null): string {
  const label = deployProjectLabel(projectId)
  if (!label || label === '未绑定') return `${sourceName} 副本`
  const stripped = sourceName.replace(/[（(](管理端|算力端|门户端)[）)]$/, '').trim()
  return `${stripped || sourceName}（${label}）`
}
