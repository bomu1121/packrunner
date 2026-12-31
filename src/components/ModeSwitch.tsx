import { IconPackage, IconShield } from './icons'

export type WorkbenchMode = 'workbench' | 'production'

interface Props {
  mode: WorkbenchMode
  disabled?: boolean
  onChange: (mode: WorkbenchMode) => void
}

export function ModeSwitch({ mode, disabled = false, onChange }: Props) {
  return (
    <div class="wf-seg pr-mode-switch" role="group" aria-label="工作模式">
      <button
        type="button"
        class={mode === 'workbench' ? 'is-active' : ''}
        aria-pressed={mode === 'workbench'}
        aria-label="打包"
        title="日常打包与测试发布"
        disabled={disabled}
        onClick={() => onChange('workbench')}
      >
        <IconPackage />
        <span>打包</span>
      </button>
      <button
        type="button"
        class={mode === 'production' ? 'is-active' : ''}
        aria-pressed={mode === 'production'}
        aria-label="正式发布"
        title="193 正式环境发布"
        disabled={disabled}
        onClick={() => onChange('production')}
      >
        <IconShield />
        <span>正式发布</span>
      </button>
    </div>
  )
}
