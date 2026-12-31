import type { ServerGroup } from '../lib/servers'
import { PRODUCTION_SERVER_ID } from '../lib/servers'
import { IconServer, IconShield } from './icons'

interface Props {
  servers: ServerGroup[]
  activeServerId: string
  productionActive: boolean
  productionReady: boolean
  disabled?: boolean
  onSelectServer: (server: ServerGroup) => void
  onSelectProduction: () => void
}

export function ServerTabs({
  servers,
  activeServerId,
  productionActive,
  productionReady,
  disabled = false,
  onSelectServer,
  onSelectProduction,
}: Props) {
  return (
    <div class="pr-server-tabs" role="tablist" aria-label="服务器">
      {servers.map((server) => {
        const active = !productionActive && server.id === activeServerId
        return (
          <button
            key={server.id}
            type="button"
            role="tab"
            aria-selected={active}
            class={`pr-server-tab${active ? ' is-active' : ''}`}
            title={`${server.name ? `${server.name} · ` : ''}${server.address} · ${server.rows.length} 个项目`}
            disabled={disabled}
            onClick={() => onSelectServer(server)}
          >
            <IconServer />
            <span>{server.label}</span>
            <em>{server.rows.length}</em>
          </button>
        )
      })}
      <button
        type="button"
        role="tab"
        aria-selected={productionActive}
        class={`pr-server-tab pr-server-tab-production${productionActive ? ' is-active' : ''}`}
        title="10.10.48.193 · 20122 / 20222 · 双端口共享快照正式发布"
        data-server-id={PRODUCTION_SERVER_ID}
        disabled={disabled}
        onClick={onSelectProduction}
      >
        <IconShield />
        <span>193 正式</span>
        <i class={`pr-server-ready${productionReady ? ' is-ok' : ' is-warn'}`} aria-label={productionReady ? '正式目标齐全' : '正式目标未配齐'} />
      </button>
    </div>
  )
}
