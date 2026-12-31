import { useEffect, useRef } from 'preact/hooks'
import type { DeployForm } from './deploy-form'
import { SelectMenu } from './SelectMenu'

interface Props {
  open: boolean
  form: DeployForm
  busy: boolean
  probing: boolean
  saving: boolean
  firstFieldRef: { current: HTMLInputElement | null }
  onUpdate: <K extends keyof DeployForm>(key: K, value: DeployForm[K]) => void
  onClose: () => void
  onProbe: () => void
  onSave: () => void
  onDelete: () => void
}

function CloseIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d="M4 4l8 8M12 4l-8 8" />
    </svg>
  )
}

export function DeployTargetDrawer({
  open,
  form,
  busy,
  probing,
  saving,
  firstFieldRef,
  onUpdate,
  onClose,
  onProbe,
  onSave,
  onDelete,
}: Props) {
  const drawerRef = useRef<HTMLElement | null>(null)

  useEffect(() => {
    if (!open) return
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    return () => {
      if (previous?.isConnected) previous.focus()
    }
  }, [open])

  if (!open) return null

  function onKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      if (busy) return
      event.preventDefault()
      event.stopPropagation()
      onClose()
      return
    }
    if (event.key !== 'Tab' || !drawerRef.current) return
    const items = [
      ...drawerRef.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    ].filter((element) => element.getClientRects().length > 0)
    const first = items[0]
    const last = items[items.length - 1]
    if (!first || !last) return
    if (event.shiftKey && (document.activeElement === first || document.activeElement === drawerRef.current)) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && (document.activeElement === last || document.activeElement === drawerRef.current)) {
      event.preventDefault()
      first.focus()
    }
  }

  return (
    <div
      class="pr-drawer-layer"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onClose()
      }}
    >
      <aside
        ref={drawerRef}
        class="pr-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pr-target-drawer-title"
        tabIndex={-1}
        onKeyDown={onKeyDown}
      >
        <header class="pr-drawer-head">
          <div>
            <span class="pr-kicker">SSH 发布目标</span>
            <h2 id="pr-target-drawer-title">{form.id ? '编辑部署目标' : '新增部署目标'}</h2>
            <p>凭据只交给宿主保存，面板不会读取已保存的密码或私钥口令。</p>
          </div>
          <button class="wf-icon-btn pr-icon-btn" type="button" aria-label="关闭" onClick={onClose} disabled={busy}>
            <CloseIcon />
          </button>
        </header>

        <div class="pr-drawer-body">
          <section class="pr-form-section">
            <header>
              <div><b>基本信息</b><small>用于在发布站识别这台服务器</small></div>
            </header>
            <div class="pr-form-grid">
              <label class="wf-field pr-field is-wide">
                <span>目标名称</span>
                <input
                  class="wf-input"
                  ref={firstFieldRef}
                  value={form.name}
                  onInput={(event) => onUpdate('name', (event.currentTarget as HTMLInputElement).value)}
                  placeholder="193 测试机"
                />
              </label>
              <div class="wf-field pr-field is-wide">
                <span>所属项目</span>
                <SelectMenu
                  ariaLabel="所属项目"
                  value={form.projectId}
                  options={[
                    { value: 'admin', label: '管理端' },
                    { value: 'computing', label: '算力端（同步发布 SDK 包）' },
                    { value: 'portal', label: '门户端' },
                  ]}
                  placeholder="未绑定（仅兼容管理端）"
                  onChange={(value) => onUpdate('projectId', value as DeployForm['projectId'])}
                />
                <small>算力端目标自动识别扁平 ZIP 目录，并同步发布同级 portal-auth-sdk；门户端也按扁平 dist/ 自动识别；管理端可另填 ZIP 内目录。</small>
              </div>
              <div class="wf-field pr-field is-wide">
                <span>认证方式</span>
                <SelectMenu
                  ariaLabel="认证方式"
                  value={form.auth}
                  options={[
                    { value: 'password', label: '密码（DPAPI 保存）' },
                    { value: 'key', label: '私钥' },
                  ]}
                  onChange={(value) => onUpdate('auth', value as DeployForm['auth'])}
                />
              </div>
            </div>
          </section>

          <section class="pr-form-section">
            <header>
              <div><b>SSH 连接</b><small>主机、端口和登录身份</small></div>
            </header>
            <div class="pr-form-grid">
              <label class="wf-field pr-field is-wide">
                <span>主机</span>
                <input
                  class="wf-input"
                  value={form.host}
                  onInput={(event) => onUpdate('host', (event.currentTarget as HTMLInputElement).value)}
                  placeholder="10.48.193.193"
                />
              </label>
              <label class="wf-field pr-field">
                <span>端口</span>
                <input
                  class="wf-input"
                  value={form.port}
                  inputMode="numeric"
                  onInput={(event) => onUpdate('port', (event.currentTarget as HTMLInputElement).value)}
                />
              </label>
              <label class="wf-field pr-field">
                <span>用户名</span>
                <input
                  class="wf-input"
                  value={form.username}
                  onInput={(event) => onUpdate('username', (event.currentTarget as HTMLInputElement).value)}
                />
              </label>
              {form.auth === 'password' ? (
                <label class="wf-field pr-field is-wide">
                  <span>密码</span>
                  <input
                    class="wf-input"
                    type="password"
                    value={form.password}
                    onInput={(event) => onUpdate('password', (event.currentTarget as HTMLInputElement).value)}
                    placeholder={form.id ? '留空则保持已保存的密码' : '只发送给宿主'}
                    autoComplete="new-password"
                  />
                </label>
              ) : (
                <>
                  <label class="wf-field pr-field is-wide">
                    <span>私钥路径</span>
                    <input
                      class="wf-input"
                      value={form.privateKeyPath}
                      onInput={(event) => onUpdate('privateKeyPath', (event.currentTarget as HTMLInputElement).value)}
                      placeholder="C:\\Users\\you\\.ssh\\id_ed25519"
                    />
                  </label>
                  <label class="wf-field pr-field is-wide">
                    <span>私钥口令</span>
                    <input
                      class="wf-input"
                      type="password"
                      value={form.privateKeyPassphrase}
                      onInput={(event) => onUpdate('privateKeyPassphrase', (event.currentTarget as HTMLInputElement).value)}
                      placeholder="可留空"
                      autoComplete="new-password"
                    />
                  </label>
                </>
              )}
              <label class="wf-field pr-field is-wide">
                <span>主机指纹</span>
                <input
                  class="wf-input"
                  value={form.hostKeyFingerprint}
                  onInput={(event) => onUpdate('hostKeyFingerprint', (event.currentTarget as HTMLInputElement).value)}
                  placeholder="先读取，确认后再保存"
                />
              </label>
            </div>
            <div class="pr-form-inline-action">
              <button class="wf-btn pr-btn" type="button" onClick={onProbe} disabled={busy || !form.host}>
                {probing ? '读取中…' : '读取主机指纹'}
              </button>
              <small>首次连接先核对 SHA256 指纹，确认是目标服务器后再保存。</small>
            </div>
          </section>

          <section class="pr-form-section">
            <header>
              <div><b>发布路径</b><small>决定包解压到哪里，以及发布后执行什么</small></div>
            </header>
            <div class="pr-form-grid">
              <label class="wf-field pr-field is-wide">
                <span>远端目录</span>
                <input
                  class="wf-input"
                  value={form.remoteRoot}
                  onInput={(event) => onUpdate('remoteRoot', (event.currentTarget as HTMLInputElement).value)}
                  placeholder="/docker/site/model"
                />
              </label>
              <label class="wf-field pr-field is-wide">
                <span>ZIP 内目录</span>
                <input
                  class="wf-input"
                  value={form.zipPrefix}
                  onInput={(event) => onUpdate('zipPrefix', (event.currentTarget as HTMLInputElement).value)}
                  placeholder={form.projectId === 'computing'
                    ? '算力端自动识别扁平 dist/'
                    : form.projectId === 'portal'
                      ? '门户端自动识别扁平 dist/'
                      : '自动识别；多环境填 dist/production'}
                  disabled={form.projectId === 'computing' || form.projectId === 'portal'}
                />
              </label>
              <label class="wf-field pr-field is-wide">
                <span>发布后脚本</span>
                <input
                  class="wf-input"
                  value={form.postDeployScript}
                  onInput={(event) => onUpdate('postDeployScript', (event.currentTarget as HTMLInputElement).value)}
                  placeholder="可选，例如 restart.sh"
                />
              </label>
            </div>
          </section>

          <section class="pr-form-section is-security">
            <header>
              <div><b>安全信息</b><small>凭据边界</small></div>
            </header>
            <p>
              密码和私钥口令使用当前 Windows 用户的 DPAPI 加密保存，不会回传给面板。
              {form.id ? ' 留空密码表示沿用已保存凭据。' : ''}
            </p>
          </section>
        </div>

        <footer class="pr-drawer-foot">
          <div>
            {form.id && (
              <button class="wf-btn wf-btn-danger pr-btn pr-btn-danger" type="button" onClick={onDelete} disabled={busy}>
                删除目标
              </button>
            )}
          </div>
          <div>
            <button class="wf-btn pr-btn" type="button" onClick={onClose} disabled={busy}>取消</button>
            <button class="wf-btn wf-btn-primary pr-btn pr-btn-primary" type="button" onClick={onSave} disabled={busy || !form.hostKeyFingerprint}>
              {saving ? '保存中…' : '保存目标'}
            </button>
          </div>
        </footer>
      </aside>
    </div>
  )
}
