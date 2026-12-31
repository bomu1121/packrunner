import type { FlowPrefs, ModuleId, PackPreset, PackProject } from './types'

export const DEFAULT_FLOW_PREFS: FlowPrefs = {
  beforeBuild: false,
  beforeDeploy: true,
  showWorkspace: true,
  showArtifact: true,
}

const FLOW_ORDER: Record<string, number> = {
  'prod-193': 0,
  'test-193': 1,
  test: 2,
  prod: 3,
  'prod-187': 4,
}

export function flowLabel(preset: PackPreset): string {
  switch (preset.id) {
    case 'prod-193':
      return '193 生产流'
    case 'test-193':
      return '193 测试流'
    case 'test':
      return '常规测试流'
    case 'prod':
      return '常规生产流'
    case 'prod-187':
      return '187 生产流'
    default: {
      const name = preset.label.replace(/[（(].*?[）)]/g, '').trim()
      return name ? `${name}流` : '定制流'
    }
  }
}

export function orderedPresets(project: PackProject | undefined): PackPreset[] {
  if (!project) return []
  return project.presets
    .filter((preset) => preset.id !== 'prod-187')
    .sort((a, b) => (FLOW_ORDER[a.id] ?? 50) - (FLOW_ORDER[b.id] ?? 50))
}

export function flowKey(projectId: string, presetId: string): string {
  return `${projectId}:${presetId}`
}

export function resolveFlowPrefs(
  map: Record<string, FlowPrefs> | undefined,
  key: string,
): FlowPrefs {
  return { ...DEFAULT_FLOW_PREFS, ...(map?.[key] || {}) }
}

export function activeModules(prefs: FlowPrefs): ModuleId[] {
  const modules: ModuleId[] = []
  if (prefs.showWorkspace) modules.push('workspace')
  modules.push('config', 'build')
  if (prefs.showArtifact) modules.push('artifact')
  modules.push('target', 'release')
  return modules
}
