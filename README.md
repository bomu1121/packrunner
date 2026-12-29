# 打包台（packrunner.workbench）

页边笔记的私有工作区插件：把三个固定项目的常用打包动作和 SSH 发布收进一个面板。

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
- `data-portal`（门户端，Vite）
  - 固定使用 **Node 22.12.0**
  - 目前只发布 193 环境：`build:test` → 扁平 `dist/`，只压成 `dist.zip`
  - 不参与算力端 193 的 `portal-auth-sdk` 双包发布

## 处理规则

- 管理端：构建成功后，默认把选中的环境目录改名为面板里指定的名字（默认 `production` / `test`），清空 `dist` 中其他环境，再压缩成项目根目录的 `dist.zip`。ZIP 内保留 `dist/` 一层，和现有部署脚本匹配。
- 算力端：`dist` 是扁平输出，构建工具自己覆盖；插件不再清理 `dist`，直接把 `dist/` 连同外层目录压成 `dist.zip`。
- 门户端：同样是扁平 `dist/`，宿主清理旧 `dist` 后运行 `build:test`，把 `dist/` 连同外层目录压成 `dist.zip`。
- 算力端 193 预设：同时压缩 `dist-portal-auth-sdk/`，要求 `portal-auth-sdk.js`、`portal-auth-sdk.css`、`version.json` 都存在；发布时两份 ZIP 必须来自同一次构建。
- 需要改名的目标目录已存在时，会先移到 `%APPDATA%\com.yebian.notes\packrunner\backups\<project>\`；直接构建到同名目录（如 `build:prod` → `dist/production`）由构建工具覆盖，不再另备份。构建日志写到同目录的 `logs\`。
- 默认开启「构建前清理上次产物」：管理端 `test-193` 直接运行项目已有的 `build:test-193:clean`（`rimraf node_modules/.cache dist/test && npm run build:test-193`），其他预设由宿主只删除本次目标环境、保留 `node_modules/.cache`（项目已按构建命令隔离 HardSource 缓存）；算力端普通预设删除 `dist`、`dist-embed`、`dist-workOrder`，193 预设额外删除 `dist-portal-auth-sdk`。这一步和「构建后只保留本次环境」是两个独立选项。
- 切分支只在工作区没有未提交改动时允许。有改动会直接拒绝，不会自动 stash 或覆盖。

## SSH 发布（0.2.0）

在画布上选中「发布目标」检查器选择已保存目标，再执行「发布当前包」或直接「运行流程」。宿主负责全部网络与文件操作，面板不接触密码、私钥、Tauri 或任意 shell。

## 界面：画布工作流

面板主体是一张可拖拽、可缩放的点阵画布，把原先的打包与发布逻辑收束成六个模块节点：

1. **工作区**：当前分支、提交和未提交改动，切换本机分支。
2. **构建配置**：打包预设与构建选项（清理、只保留本次环境、目录改名、完成后打开文件夹）。
3. **打包执行**：运行固定构建脚本、实时进度与产物摘要。
4. **产物校验**：`dist.zip` 与算力端 193 SDK 包状态。
5. **发布目标**：已保存的 SSH 目标、主机指纹与远端目录。
6. **发布执行**：上传、逐文件校验与直接覆盖。

工具条「定制流」把每个项目的预设收束成可直接切换的流：193 生产流、193 测试流、常规测试流、常规生产流（管理端/算力端另有 187 生产流，门户端目前只有 193 测试流）。切换流会清空未完成的运行结果，并自动匹配 193 / 常规测试目标。

「模块」菜单可按流显示或隐藏工作区、产物校验模块。右侧检查器集中展示所选模块的详情、参数和操作；底部日志坞保留打包 / 发布日志切换、清空和折叠；顶部「记录」打开当前项目的打包与部署记录抽屉；目标编辑仍在右侧抽屉完成，保留指纹读取、DPAPI 凭据、删除和保存行为。窄屏下检查器转为覆盖抽屉，日志坞默认折叠。

「断点」取代原先部署前的前置阻断：打包执行与发布执行节点各有一个可开关的断点，也可用工具条「断点」一键全开或全关。开启后「运行流程」会在对应节点前暂停，可查看检查器后继续或停止；关闭后连续完成打包与发布，页面不再用预检清单拦住按钮（宿主仍会执行自身的安全校验）。

### 样式基准

界面沿用主平台 `plugin-sdk/workbench-base.css` 的圆角、边框与宿主 token，但把面板内文字收束为四档字号：

- 11px 辅助信息、12px 控件与说明、13px 正文与节点摘要、15px 抽屉与面板标题。
- UI 只使用宿主无衬线字体，等宽字体只用于分支、提交、命令、路径、指纹、日志等代码型内容。
- 顶部栏 46px、流工具条 48px；节点与卡片 8px 圆角、1px 边框；按钮 30px，字段 32px。
- 颜色全部落回宿主 token：`--shell-*`、`--blue`、`--green`、`--gold`、`--red`；选中态保持中性灰。

发布流程：

1. 只读取三个固定项目根目录的固定产物；算力端 193 构建同时要求 `dist.zip` 和 `dist-portal-auth-sdk.zip`，常规 `test` / `prod` 构建只发布 `dist.zip` 主包；门户端只发布 `dist.zip`。
2. 部署目标需要绑定所属项目：管理端目标用于 `admin`，算力端目标用于 `computing`，门户端目标用于 `portal`（旧目标未绑定时仅兼容管理端）。算力端和门户端目标会自动清空并忽略「ZIP 内目录」，按扁平 ZIP 识别 `dist/`，避免误套管理端的 `dist/test`。发布目标检查器支持复制已有目标，连接的已保存凭据由宿主内部复制，界面不接触明文；复制到另一个项目时必须填写新的远端目录。选中不匹配目标时会显示「复制为当前项目目标」按钮，预填管理端 `/docker/site/model-management`、算力端 `/docker/site/model` 或门户端 `/docker/site/portal`。
3. 主包自动按最浅的 `index.html` 找部署根；管理端 ZIP 含多个环境时，在「ZIP 内目录」填 `dist/production`，只发布该子树。SDK 包按三个入口文件识别 `dist-portal-auth-sdk/` 外层。
4. 用保存的 SSH 主机指纹校验服务器，密码或私钥只在宿主内使用；不创建远端备份目录或临时目录。
5. 直接从本地 ZIP 读取文件，经 SFTP 写入目标目录并逐文件回读校验 SHA256；不在服务器保留 ZIP、临时解压目录或备份。
6. 先写静态资源，最后才覆盖主包 `index.html` 和 SDK `version.json`，避免旧入口引用未就绪的新资源。
7. 算力端 193 构建把 SDK 直接写入主站父目录下的 `portal-auth-sdk/`；常规构建不写 SDK。
8. 可选执行主站远端目录内的相对 `.sh`。
9. 部署结果写入本地历史；服务器上不保留备份，不支持回滚。重复发布会覆盖同名文件，旧哈希资源不会被主动清理。

算力端 SDK 配对优先使用打包台清单；若两份 ZIP 在打包台外同时重建，则回退比较主包 `dist/index.html` 的 ZIP 时间与 SDK `version.json` 的 `builtAt`，相差不超过 10 分钟才视为同一次构建。只有一份 ZIP 与旧清单不符时仍拦截为过期。

## 权限边界

- `pack:read`：读取固定项目的分支、未提交改动、`dist` 项和 `dist.zip` 状态。
- `pack:run`：切分支、执行清单里写死的 npm 脚本、整理 `dist` 并生成 ZIP。
- `deploy:read`：读取部署目标与部署历史。
- `deploy:run`：保存/删除目标、探测主机指纹、部署和取消。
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
- 当前产物：JS **105.17 kB / gzip 34.00 kB**，CSS **51.20 kB / gzip 8.54 kB**，SDK **1.2.0 / `4e20c9984765`**。
- 画布工作流界面已在独立 Vite 预览中完成 1662 / 1480 / 1280 / 1100 / 900 / 760 / 680 / 600px 与暗色检查：节点全部落在画布内、无内容裁切、仅 4 档字号与无衬线/等宽两类字体。模拟宿主上验证了定制流切换、模块显隐、节点拖拽、画布缩放/平移、断点暂停/继续/停止、关闭断点后的连续全链路（约 5.2s 完成打包与发布）、记录抽屉与目标编辑抽屉。
- 算力端 193 构建会同时生成项目根目录的 `dist.zip` 与 `dist-portal-auth-sdk.zip`，并把两份 ZIP 的大小/修改时间写入 `packrunner/artifacts/computing.json`；发布前缺包、过期或不是同一次构建都会拦截。外部同时重建两份 ZIP 时会回退到 ZIP 构建时间判断配对，避免旧清单误拦。
- 宿主 `packrunner` 相关过滤测试 10/10 通过：改名并只保留目标环境、保留其他环境、ZIP 保留 `dist/` 外层、目录名拒绝穿越、项目 Node 版本固定、预清理只删目标环境并保留缓存、扁平布局只有 193 预设才清 `dist-portal-auth-sdk`，以及 SDK ZIP 与配对清单、旧清单过期后的 ZIP 构建时间回退。
- 宿主 `deploy` 相关过滤测试 21 passed / 1 ignored：ZIP 路径安全、符号链接拒绝、多环境目录拒绝与显式前缀、远端目录、脚本路径、DPAPI 往返、SDK 同级目录、目标复制、目标项目绑定、算力端忽略旧 ZIP 前缀、目标目录预检、直接覆盖双包、资源失败/校验失败时在入口覆盖前中止、不产生 `.wensu-*` 或 `/docker/backups` 目录、发布后脚本失败不上报回滚；另有 1 个 `github.com:22` 真实 SSH 握手冒烟默认 ignored（只读主机指纹，不认证、不上传），本次未运行。
- 宿主的 Node 版本固定与预清理逻辑已补单测；真实子进程 PATH 已验证管理端 `node16` 返回 Node 16.20.2 / npm 8.19.4，算力端 Node 22.12.0 / npm 10.9.0。
- 宿主 `packrunner_rpc` 已完成管理端、算力端的真实 dev 只读冒烟：分支、提交、未提交改动、5 个预设和既有 `dist.zip` 都能读回；工作区有改动时切分支按钮锁定。

## 诚实边界

- **没有真正执行过一次打包**。验收只读回真实项目的状态，没有运行 `npm run build:*`，避免覆盖现有的 `dist` / `dist.zip`；第一次真实打包需要你确认后再跑。
- **没有对真实 SSH 服务器执行过一次 live 部署**。密码/私钥认证、SFTP 回读校验、带口令私钥和真实远端文件权限都还没有联调；本轮用本地模拟远端验证了直接覆盖与“入口文件最后写入”顺序，但仍不等同于真实服务器验收。
- 仅支持 Windows，项目路径和预设写死在宿主 `src-tauri/src/packrunner.rs`；换机器或换项目要改 Rust，不是可配置的通用打包器。
- 算力端并行构建的失败归因仍以 npm 汇总日志为准，没有逐子包结构化结果。
- 仓库已托管在 `https://github.com/bomu1121/packrunner`，只提交源码与校验脚本；`site/`、`dist/`、本地截图和测试产物不入库。尚未按插件市场分发包发布。
