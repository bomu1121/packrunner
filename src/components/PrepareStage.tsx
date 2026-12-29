import type { BranchList, PackPreset, PackProject } from '../types'
import { SelectMenu } from './SelectMenu'

interface Props {
  project?: PackProject
  preset?: PackPreset
  branches: BranchList | null
  branchChoice: string
  branchBusy: boolean
  branchError: string
  dirtyCount: number
  branchLocked: boolean
  running: boolean
  preclean: boolean
  prune: boolean
  renameTo: string
  renameOptions: string[]
  openWhenDone: boolean
  zipText: string
  onBranchChoice: (value: string) => void
  onSwitchBranch: () => void
  onSelectPreset: (id: string) => void
  onChangePreclean: (value: boolean) => void
  onChangePrune: (value: boolean) => void
  onChangeRename: (value: string) => void
  onChangeOpenWhenDone: (value: boolean) => void
  onNext: () => void
}

function BranchIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <circle cx="4.5" cy="4" r="1.5" />
      <circle cx="11.5" cy="4" r="1.5" />
      <circle cx="4.5" cy="12" r="1.5" />
      <path d="M4.5 5.5v5M6 4h4M11.5 5.5c0 3-7 2.5-7 5" />
    </svg>
  )
}

function PresetIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d="M2.5 4.5h11M4.5 8h7M6.5 11.5h3" />
      <circle cx="5.5" cy="4.5" r="1.25" />
      <circle cx="10.5" cy="8" r="1.25" />
    </svg>
  )
}

function OptionsIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d="M3 4.5h3M9 4.5h4M3 8h6M12 8h1M3 11.5h2M8 11.5h5" />
      <circle cx="7.5" cy="4.5" r="1.5" />
      <circle cx="10.5" cy="8" r="1.5" />
      <circle cx="6.5" cy="11.5" r="1.5" />
    </svg>
  )
}

function ProjectIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d="M2 4.5A1.5 1.5 0 0 1 3.5 3h3l1.5 2h4.5A1.5 1.5 0 0 1 14 6.5v4A1.5 1.5 0 0 1 12.5 12h-9A1.5 1.5 0 0 1 2 10.5z" />
    </svg>
  )
}

function ShieldIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d="M8 2.2 13 4v3.7c0 2.8-1.8 4.8-5 6.1-3.2-1.3-5-3.3-5-6.1V4z" />
      <path d="m5.8 8 1.5 1.5 2.9-3" />
    </svg>
  )
}

export function PrepareStage({
  project,
  preset,
  branches,
  branchChoice,
  branchBusy,
  branchError,
  dirtyCount,
  branchLocked,
  running,
  preclean,
  prune,
  renameTo,
  renameOptions,
  openWhenDone,
  zipText,
  onBranchChoice,
  onSwitchBranch,
  onSelectPreset,
  onChangePreclean,
  onChangePrune,
  onChangeRename,
  onChangeOpenWhenDone,
  onNext,
}: Props) {
  const checks = [
    { label: '项目目录可用', detail: project?.path || '等待项目状态', ok: Boolean(project?.exists) },
    { label: 'Node 运行时可用', detail: project?.nodeVersion ? `Node ${project.nodeVersion}` : '未检测到 Node 版本', ok: project?.nodeReady !== false },
    { label: '工作区没有未提交改动', detail: dirtyCount > 0 ? `${dirtyCount} 个文件待处理` : '可以安全切换分支', ok: dirtyCount === 0 },
    { label: '打包预设已选择', detail: preset?.label || '还没有可用预设', ok: Boolean(preset) },
  ]
  const readyCount = checks.filter((item) => item.ok).length
  const readyPercent = Math.round((readyCount / checks.length) * 100)

  return (
    <div class="pr-stage-grid">
      <div class="pr-stage-main">
        {!project?.exists && (
          <div class="pr-alert is-soft">
            <b>项目目录不可用</b>
            <span>{project?.error || '宿主找不到这个项目的固定路径。'}</span>
          </div>
        )}
        {project?.exists && project.nodeReady === false && (
          <div class="pr-alert is-soft">
            <b>Node 版本缺失</b>
            <span>找不到 Node {project.nodeVersion}；先执行 nvm install {project.nodeVersion}。</span>
          </div>
        )}

        <section class="pr-card pr-branch-card">
          <header class="pr-card-head">
            <div>
              <span class="pr-kicker">工作区</span>
              <h2>分支与工作区</h2>
            </div>
            <span class="pr-card-icon"><BranchIcon /></span>
          </header>
          <div class="pr-branch-current">
            <span class="pr-branch-state">
              <span class={`pr-dot ${dirtyCount > 0 ? 'is-dirty' : 'is-ready'}`} />
              当前分支
            </span>
            <div class="pr-branch-line">
              <b>{project?.branch || '—'}</b>
              <code>{project?.commit || '—'}</code>
            </div>
            {dirtyCount > 0 && <em>{dirtyCount} 个未提交改动</em>}
          </div>
          <div class="pr-branch-control">
            <div class="pr-field">
              <span>切换到本机分支</span>
              <SelectMenu
                ariaLabel="切换到本机分支"
                value={branchChoice}
                options={(branches?.branches || []).map((item) => ({
                  value: item.name,
                  label: `${item.name}${item.current ? '（当前）' : ''}`,
                }))}
                placeholder={branches ? '没有本机分支' : '读取分支…'}
                disabled={branchLocked || !branches || branches.branches.length === 0}
                onChange={onBranchChoice}
              />
            </div>
            <button
              class="pr-btn"
              type="button"
              onClick={onSwitchBranch}
              disabled={branchLocked || !branchChoice || branchChoice === project?.branch}
            >
              {branchBusy ? '处理中…' : '切换分支'}
            </button>
          </div>
          {dirtyCount > 0 && <p class="pr-hint is-warn">工作区不干净，切分支已锁定；先提交或 stash。</p>}
          {branchError && <p class="pr-hint is-error">{branchError}</p>}
          {!branchError && dirtyCount === 0 && <p class="pr-hint">只列出本机分支；切换前不会自动 stash。</p>}
        </section>

        <section class="pr-card pr-presets-card">
          <header class="pr-card-head">
            <div>
              <span class="pr-kicker">构建预设</span>
              <h2>打包预设</h2>
            </div>
            <div class="pr-card-tools">
              <span class="pr-card-icon"><PresetIcon /></span>
              <span class="pr-count">{project?.presets.length || 0}</span>
            </div>
          </header>
          <div class="pr-preset-grid">
            {project?.presets.map((item) => (
              <button
                key={item.id}
                type="button"
                class={`pr-preset ${item.id === preset?.id ? 'is-active' : ''}`}
                onClick={() => onSelectPreset(item.id)}
                disabled={running}
              >
                <span class="pr-preset-top">
                  <b>{item.label}</b>
                  {item.id === preset?.id && <span class="pr-check">✓</span>}
                </span>
                <code>npm run {preclean && item.cleanScript ? item.cleanScript : item.script}</code>
                <small>{item.note}</small>
              </button>
            ))}
          </div>
        </section>

        <section class="pr-card pr-options-card">
          <header class="pr-card-head">
            <div>
              <span class="pr-kicker">清理与输出</span>
              <h2>构建选项</h2>
            </div>
            <div class="pr-card-tools">
              <span class="pr-card-note">这些选择会写进下一次打包</span>
              <span class="pr-card-icon"><OptionsIcon /></span>
            </div>
          </header>
          <div class="pr-option-row">
            <label class="pr-check-line">
              <input
                type="checkbox"
                checked={preclean}
                disabled={running}
                onChange={(event) => onChangePreclean((event.currentTarget as HTMLInputElement).checked)}
              />
              <span>构建前清理上次产物</span>
            </label>
            <label class={`pr-check-line ${project?.layout !== 'env-folders' ? 'is-disabled' : ''}`}>
              <input
                type="checkbox"
                checked={prune}
                disabled={running || project?.layout !== 'env-folders'}
                onChange={(event) => onChangePrune((event.currentTarget as HTMLInputElement).checked)}
              />
              <span>构建后只保留本次环境</span>
            </label>
            {project?.layout === 'env-folders' ? (
              <div class="pr-field">
                <span>产物目录名</span>
                <SelectMenu
                  ariaLabel="产物目录名"
                  value={renameTo}
                  options={renameOptions.map((name) => ({ value: name, label: name }))}
                  placeholder="无可选目录"
                  disabled={running || renameOptions.length === 0}
                  onChange={onChangeRename}
                />
              </div>
            ) : (
              <span class="pr-flat-note">扁平 dist：压缩 dist/，不改名</span>
            )}
            <label class="pr-check-line">
              <input
                type="checkbox"
                checked={openWhenDone}
                disabled={running}
                onChange={(event) => onChangeOpenWhenDone((event.currentTarget as HTMLInputElement).checked)}
              />
              <span>完成后打开文件夹</span>
            </label>
          </div>
          <div class="pr-option-foot">
            <span>
              {!preclean
                ? '构建前不清理'
                : project?.layout === 'flat'
                  ? project.id === 'portal'
                    ? '构建前删除 dist（门户端无 SDK 产物）'
                    : preset?.id.includes('193')
                      ? '构建前删除 dist、embed、workOrder 与 193 SDK 产物'
                      : '构建前删除 dist、embed、workOrder'
                  : preset?.cleanScript
                    ? `构建前运行 ${preset.cleanScript}（含 HardSource 缓存）`
                    : '构建前删除本次环境目录，保留 HardSource 缓存'}
            </span>
            {project?.layout === 'env-folders' && preset?.outputEnv && renameTo && renameTo !== preset.outputEnv ? (
              <span class="pr-rename">dist/{preset.outputEnv} → dist/{renameTo}</span>
            ) : (
              <span>输出：{project?.layout === 'env-folders' ? `dist/${renameTo || preset?.zipEnv || 'production'}` : 'dist/'}</span>
            )}
            <span>ZIP 内保留 dist/ 一层，匹配部署脚本</span>
          </div>
        </section>

        <div class="pr-stage-next">
          <div class="pr-next-copy">
            <span class={`pr-next-mark ${readyCount === checks.length ? 'is-ok' : ''}`}>
              {readyCount === checks.length ? '✓' : `${readyCount}/${checks.length}`}
            </span>
            <div>
            <b>{readyCount === checks.length ? '准备完成' : `${readyCount}/${checks.length} 项就绪`}</b>
              <span>下一步会运行固定构建脚本，面板不能输入任意命令。</span>
            </div>
          </div>
          <button class="pr-btn pr-btn-primary" type="button" onClick={onNext} disabled={!project?.exists || !preset}>
            下一步：打包
          </button>
        </div>
      </div>

      <aside class="pr-stage-side">
        <section class="pr-card pr-check-card">
          <header class="pr-card-head">
            <div>
              <span class="pr-kicker">自动核验</span>
              <h2>准备检查</h2>
            </div>
            <div class="pr-card-tools">
              <span class="pr-card-icon"><ShieldIcon /></span>
              <span class={`pr-check-score ${readyCount === checks.length ? 'is-ok' : ''}`}>{readyCount}/{checks.length}</span>
            </div>
          </header>
          <div class={`pr-score-track ${readyCount === checks.length ? 'is-ok' : ''}`} aria-hidden="true">
            <span style={`width:${readyPercent}%`} />
          </div>
          <div class="pr-check-list">
            {checks.map((item) => (
              <div class={`pr-check-item ${item.ok ? 'is-ok' : 'is-warn'}`} key={item.label}>
                <span aria-hidden="true">{item.ok ? '✓' : '!'}</span>
                <div><b>{item.label}</b><small>{item.detail}</small></div>
              </div>
            ))}
          </div>
        </section>

        <section class="pr-card pr-facts-card">
          <header class="pr-card-head">
            <div>
              <span class="pr-kicker">只读信息</span>
              <h2>当前项目</h2>
            </div>
            <div class="pr-card-tools">
              <span class="pr-card-icon"><ProjectIcon /></span>
              <span class={`pr-dot ${project?.exists ? (dirtyCount > 0 ? 'is-dirty' : 'is-ready') : 'is-missing'}`} />
            </div>
          </header>
          <div class="pr-fact-list">
            <div><span>项目</span><b>{project?.name || '—'}</b></div>
            <div><span>分支</span><b>{project?.branch || '—'}</b></div>
            <div><span>提交</span><b>{project?.commit || '—'}</b></div>
            <div><span>Node</span><b>{project?.nodeVersion || '—'}</b></div>
            <div><span>现有产物</span><b>{zipText}</b></div>
            <div><span>预设</span><b>{preset?.label || '—'}</b></div>
            <div class="is-wide"><span>固定路径</span><b title={project?.path}>{project?.path || '—'}</b></div>
          </div>
        </section>
      </aside>
    </div>
  )
}
