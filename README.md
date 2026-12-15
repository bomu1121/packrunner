# 打包台（packrunner.workbench）

页边笔记的私有工作区插件：把两个固定项目的常用打包动作和 SSH 发布收进一个面板。

## 支持的项目

- `data-element-admin-web`（管理端，Vue CLI）
  - 固定使用 **Node 16.20.2**（等价于原来的 `node16 npm run ...`，只改子进程 PATH，不动 nvm 全局版本）
  - `build:test` → `dist/test`
  - `build:test-193` → `dist/test`
  - `build:prod-193` → `dist/production-193`，默认改名为 `production`
  - `build:prod` → `dist/production`
  - `build:prod-187` → `dist/production-187`，默认改名为 `production`
- `data-element-computing-web`（算力端，Vite）
  - 固定使用 **Node 22.12.0**（项目 `.nvmrc` 的版本）
  - `build:test`、`build:test-193`、`build:prod-193`、`build:prod`、`build:prod-187`
  - 主包输出扁平 `dist/`
  - 193 预设额外输出 `dist-portal-auth-sdk/`，打包时生成 `dist-portal-auth-sdk.zip` 并与主包记录配对指纹

## 处理规则

- 管理端：构建成功后，默认把选中的环境目录改名为面板里指定的名字（默认 `production` / `test`），清空 `dist` 中其他环境，再压缩成项目根目录的 `dist.zip`。ZIP 内保留 `dist/` 一层，和现有部署脚本匹配。
- 算力端：`dist` 是扁平输出，构建工具自己覆盖；插件不再清理 `dist`，直接把 `dist/` 连同外层目录压成 `dist.zip`。
- 算力端 193 预设：同时压缩 `dist-portal-auth-sdk/`，要求 `portal-auth-sdk.js`、`portal-auth-sdk.css`、`version.json` 都存在；发布时两份 ZIP 必须来自同一次构建。
- 需要改名的目标目录已存在时，会先移到 `%APPDATA%\com.yebian.notes\packrunner\backups\<project>\`；直接构建到同名目录（如 `build:prod` → `dist/production`）由构建工具覆盖，不再另备份。构建日志写到同目录的 `logs\`。
- 默认开启「构建前清理上次产物」：管理端 `test-193` 直接运行项目已有的 `build:test-193:clean`（`rimraf node_modules/.cache dist/test && npm run build:test-193`），其他预设由宿主只删除本次目标环境、保留 `node_modules/.cache`（项目已按构建命令隔离 HardSource 缓存）；算力端普通预设删除 `dist`、`dist-embed`、`dist-workOrder`，193 预设额外删除 `dist-portal-auth-sdk`。这一步和「构建后只保留本次环境」是两个独立选项。
- 切分支只在工作区没有未提交改动时允许。有改动会直接拒绝，不会自动 stash 或覆盖。

## SSH 发布（0.2.0）

打包完成后进入「发布」站，选择已保存的部署目标，点“部署当前包”。宿主负责全部网络与文件操作，面板不接触密码、私钥、Tauri 或任意 shell。

## 界面：四站式工作流

面板按真实发布顺序拆成四个站点，左侧轨道持续显示当前状态与最近结果：

1. **准备**：项目、分支、打包预设、构建选项和就绪检查。
2. **打包**：固定构建命令、当前任务、产物事实与构建警告。
3. **发布**：`dist.zip → SSH target` 交接、目标选择、宿主 runbook、发布前检查和发布动作。
4. **记录**：只展示当前项目真实产生的构建与部署记录，可回滚有备份的发布。

打包与发布日志共用底部日志坞，可按「打包 / 发布」切换、清空和折叠；目标编辑收进右侧抽屉，保留指纹读取、DPAPI 凭据、删除和保存行为。窄屏下站点轨道转为横向四站条，日志坞默认折叠。

### 样式基准

界面直接沿用主平台 `plugin-sdk/workbench-base.css` 和设置页的排版层级，不再单独维护一套“工程面板”字号：

- 正文 13px；阶段标题 22px / 600；卡片标题 13.5px / 600；说明 12.5px / 1.6；辅助文字 11.5px / 1.5。
- 键值行统一 12px 无衬线、值 500 字重；等宽字体只用于分支、提交、命令、路径、指纹、日志等代码型内容。
- 顶部栏 46px，圆角与主平台标题栏一致；卡片 8px 圆角、1px 边框、无投影；按钮 30px / 12px，字段 32px / 12.5px。
- 颜色全部落回宿主 token：`--shell-*`、`--blue`、`--green`、`--gold`、`--red`，不另外维护近似的状态色。
- 选中态保持中性灰，蓝色只用于焦点和语义连接；状态胶囊使用 10.5px 无衬线文字与 `tabular-nums`。

发布流程：

1. 只读取两个固定项目根目录的固定产物；算力端同时要求 `dist.zip` 和 `dist-portal-auth-sdk.zip`。
2. 部署目标需要绑定所属项目：管理端目标用于 `admin`，算力端目标用于 `computing`（旧目标未绑定时仅兼容管理端）。算力端目标会自动清空并忽略「ZIP 内目录」，按扁平 ZIP 识别 `dist/`，避免误套管理端的 `dist/test`。发布站支持复制已有目标，连接的已保存凭据由宿主内部复制，界面不接触明文；复制到另一个项目时必须填写新的远端目录。选中不匹配目标时会显示「复制为当前项目目标」按钮，预填管理端 `/docker/site/model-management` 或算力端 `/docker/site/model`。
3. 主包自动按最浅的 `index.html` 找部署根；管理端 ZIP 含多个环境时，在「ZIP 内目录」填 `dist/production`，只发布该子树。SDK 包按三个入口文件识别 `dist-portal-auth-sdk/` 外层。
4. 用保存的 SSH 主机指纹校验服务器，密码或私钥只在宿主内使用；认证后先检查远端 `sha256sum` / `unzip` / `cp` / `rm` 与发布父目录可写，通过后才上传。
5. SFTP 上传后，分别计算两份 ZIP 的远端 `sha256sum` 并与本地比对。
6. 分别解压到临时目录，检查主包 `index.html` 和 SDK 三个入口文件。
7. 算力端把 SDK 部署到主站父目录下的 `portal-auth-sdk/`，先备份两份旧目录，再同步原子切换；失败或取消会一起恢复。
8. 可选执行主站远端目录内的相对 `.sh`。
9. 两份产物各保留最近 5 个备份，历史里可一键联合回滚；回滚会校验记录归属当前目标和远端目录，移开当前版本中途失败时恢复已移开的目录。

算力端 SDK 配对优先使用打包台清单；若两份 ZIP 在打包台外同时重建，则回退比较主包 `dist/index.html` 的 ZIP 时间与 SDK `version.json` 的 `builtAt`，相差不超过 10 分钟才视为同一次构建。只有一份 ZIP 与旧清单不符时仍拦截为过期。

## 权限边界

- `pack:read`：读取固定项目的分支、未提交改动、`dist` 项和 `dist.zip` 状态。
- `pack:run`：切分支、执行清单里写死的 npm 脚本、整理 `dist` 并生成 ZIP。
- `deploy:read`：读取部署目标与部署历史。
- `deploy:run`：保存/删除目标、探测主机指纹、部署、取消和回滚。
- `storage:readwrite`：记住上次选择的项目/预设和最近几次结果。

插件不会接收任意目录、任意 ZIP 或任意 shell 命令；项目路径、预设脚本和发布产物都在宿主 `src-tauri/src/packrunner.rs` / `src-tauri/src/deploy.rs` 里固定。

## 开发

```powershell
git clone https://github.com/bomu1121/packrunner.git
cd packrunner
npm install
npm run verify
npm run install:local
```

开发时在 `plugin/plugin.json` 的 panel 上临时加 `"devPaneUrl": "http://127.0.0.1:3946"`，安装一次后直接用宿主 debug 窗口 + Vite HMR；发布前删掉该字段。

## 当前验证

- `npm run verify` 通过：TypeScript 类型检查、SDK 字节校验、生产构建、清单/站点断言。
- 当前产物：JS **94.61 kB / gzip 30.14 kB**，CSS **49.29 kB / gzip 8.56 kB**，SDK **1.2.0 / `4e20c9984765`**。
- 工作流界面已在独立 Vite 预览中完成 1600 / 900 / 680 / 600px 与暗色截图验收；打包 → 产物 → 发布 → 记录交互链在模拟宿主上通过，打包和发布日志能分别写入底部日志坞。
- 算力端 193 构建会同时生成项目根目录的 `dist.zip` 与 `dist-portal-auth-sdk.zip`，并把两份 ZIP 的大小/修改时间写入 `packrunner/artifacts/computing.json`；发布前缺包、过期或不是同一次构建都会拦截。外部同时重建两份 ZIP 时会回退到 ZIP 构建时间判断配对，避免旧清单误拦。
- 宿主 `packrunner` 相关过滤测试 10/10 通过：改名并只保留目标环境、保留其他环境、ZIP 保留 `dist/` 外层、目录名拒绝穿越、项目 Node 版本固定、预清理只删目标环境并保留缓存、扁平布局只有 193 预设才清 `dist-portal-auth-sdk`，以及 SDK ZIP 与配对清单、旧清单过期后的 ZIP 构建时间回退。
- 宿主 `deploy` 相关过滤测试 22 passed / 1 ignored：ZIP 路径安全、符号链接拒绝、多环境目录拒绝与显式前缀、远端目录、脚本路径、DPAPI 往返、SDK 同级目录、目标复制、目标项目绑定、算力端忽略旧 ZIP 前缀、远端预检命令、回滚记录校验，以及本地模拟远端上的双包部署/联合回滚、SDK 切换失败恢复、发布后脚本失败恢复和回滚中途失败恢复；另有 1 个 `github.com:22` 真实 SSH 握手冒烟默认 ignored（只读主机指纹，不认证、不上传），本次未运行。
- 宿主的 Node 版本固定与预清理逻辑已补单测；真实子进程 PATH 已验证管理端 `node16` 返回 Node 16.20.2 / npm 8.19.4，算力端 Node 22.12.0 / npm 10.9.0。
- 宿主 `packrunner_rpc` 已完成管理端、算力端的真实 dev 只读冒烟：分支、提交、未提交改动、5 个预设和既有 `dist.zip` 都能读回；工作区有改动时切分支按钮锁定。

## 诚实边界

- **没有真正执行过一次打包**。验收只读回真实项目的状态，没有运行 `npm run build:*`，避免覆盖现有的 `dist` / `dist.zip`；第一次真实打包需要你确认后再跑。
- **没有对真实 SSH 服务器执行过一次 live 部署**。密码/私钥认证、不同发行版的 `sha256sum` / `unzip` / `cp` 行为、带口令私钥和远端预检都还没有联调；本轮用本地模拟远端验证了事务链，但仍不等同于真实服务器验收。
- 仅支持 Windows，项目路径和预设写死在宿主 `src-tauri/src/packrunner.rs`；换机器或换项目要改 Rust，不是可配置的通用打包器。
- 算力端并行构建的失败归因仍以 npm 汇总日志为准，没有逐子包结构化结果。
- 仓库已托管在 `https://github.com/bomu1121/packrunner`，只提交源码与校验脚本；`site/`、`dist/`、本地截图和测试产物不入库。尚未按插件市场分发包发布。
