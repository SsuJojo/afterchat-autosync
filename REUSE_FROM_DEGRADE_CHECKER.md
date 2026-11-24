# 从 `chatgpt-degrade-checker` 值得迁移到 AfterChat AutoSync 的功能清单

> 审计日期：2026-11-24  
> 对照仓库：`C:\Users\SsuJo_\Documents\GitHub\chatgpt-degrade-checker`（`main`，工作树干净）  
> 目标仓库：`C:\Users\SsuJo_\Documents\GitHub\afterchat-autosync`（`main`，工作树干净）  
> 结论：旧项目不宜整体移植。优先复用 **附件保全、ZIP 备份浏览、API 稳健性、诊断 UI** 四组模块；请求桥和 UI 挂载只借鉴设计，不照搬代码。

## 一、总览与优先级

| 优先级 | 功能 | 旧项目代码 | 新项目现状 | 建议 |
|---|---|---|---|---|
| P0 | ChatGPT 附件发现、下载、校验、去重、ZIP 保全 | `js/backups-assets.js:5`、`js/backups-assets.js:531`、`js/backups-assets.js:831`、`js/backups-assets.js:1401` | `extension/patched.user.js:6299` 的 ChatGPT `toMarkdown()` 只取 `content.parts` 文本；`extension/patched.user.js:6305` 明确跳过 `content_type === 'code'` | 作为独立 sidecar 首期接入；不要改动 29 个 adapter 的 Markdown 主流程 |
| P0 | 备份 ZIP 原生页面浏览 + 只读拦截桥 | `js/backups-net.js:1`、`js/backups-page.js:1`、`js/backups-navigation.js:1` | 新项目是 Markdown 文件同步 + deja 查询，没有浏览器内备份查看器 | 只在需要“查看历史 ZIP / 项目 / 账号”时移植；默认保持只读 |
| P1 | 429 / Retry-After / 指数退避重试 | `js/gpt-export.js:211`、`js/gpt-export.js:3534` | `tools/ac-sync.module.js:415`、`tools/ac-sync.module.js:483`、`tools/ac-sync.module.js:573` 已有平台级 30 分钟退避和轮内重试 | 吸收 `Retry-After` 解析和 401/403/404 分类；不要重复实现限流状态机 |
| P1 | 多账号 / workspace 发现与隔离 | `js/gpt-export.js:66`、`js/gpt-export.js:441`、`js/gpt-export.js:3806` | 当前同步按当前站点 adapter 运行，没有 ChatGPT 团队 workspace 维度 | 只对 ChatGPT adapter 增补；文件仍写 `_sync/openai/` |
| P1 | 项目 / gizmo 会话枚举与恢复 | `js/gpt-export.js:3652`、`js/gpt-export.js:3711`、`js/backups-page.js:472` | ChatGPT adapter 列表仅 `is_archived=false/is_starred=false`（`extension/patched.user.js:6257`）；新项目 notifications 只保留顶层 URL | 增加项目 ID 元数据 + 单独 sidecar，避免破坏 deja 去重 |
| P1 | 增量备份统计、诊断与暂停/恢复任务面板 | `js/gpt-export.js:2926`、`js/gpt-export.js:2943`、`js/gpt-export.js:3029`、`js/gpt-export.js:3390` | 新项目有 15 秒刷新控制台（`extension/console.js:188`、`extension/console.js:240`），但只有最近聊天/平台数/待处理数 | 抽取统计卡、错误明细、暂停/恢复/重试按钮到现有控制台 |
| P1 | 请求最小化：仅必要时 clone `Request` | `js/fetch_script.js:43`、`js/fetch_script.js:48`、`js/fetch_script.js:53` | 新项目在页面内已有 fetch 拦截式 adapter，暂无同类优化 | 若再增加全局 fetch hook，沿用“先判定 URL/方法/body，再 clone”的模式 |
| P2 | File System Access 句柄验证、恢复与失效清理 | `js/gpt-export.js:801`、`js/gpt-export.js:853`、`js/backups-page.js:689`、`js/backups-page.js:721` | `extension/offscreen.js:15`、`extension/offscreen.js:28`、`extension/console.js:202` 已实现扩展源单次选目录和权限检查 | 只吸收 `NotFoundError/TypeMismatchError` 自动清理与重授权提示 |
| P2 | 统一文件名清理与容量限制 | `js/backups-assets.js:62`、`js/backups-assets.js:5`、`js/gpt-export.js:223` | `extension/patched.user.js:10674` 已有基础清理；`tools/ac-sync.module.js:362` 已有索引升级 | 统一到更严格的 60 字符/控制字符/尾部分隔符处理；附件容量限制保留在 sidecar |

## 二、建议迁移功能详单

### 1. 附件资产保全（P0，最值得迁移）

**旧项目能力**

- 资源发现：`GptbpAssets.discoverReferences()` 递归扫描会话 JSON，识别 `image_asset_pointer`、`file_id`、`sediment://`、`sandbox://`、data URI、DOM 图片 URL，并用 JSON pointer + 文本区间去重（`js/backups-assets.js:531`、`js/backups-assets.js:484`、`js/backups-assets.js:495`）。
- 白名单与隐私：`isAllowedUrl()` 只允许同源 / `oaistatic.com` / estuary 资源路径，`redactUrl()` 落盘前去掉 query 敏感信息（`js/backups-assets.js:405`、`js/backups-assets.js:433`）。
- 下载与限流：`readResponseBytes()` 按流读取并及早中断超大响应；`DEFAULT_LIMITS` 限制单会话 80 个资源、25 MB/资源、200 MB 总量、50 MB 单 ZIP entry（`js/backups-assets.js:789`、`js/backups-assets.js:5`）。
- 内容校验：按 magic bytes 识别 PNG/JPEG/GIF/WebP/BMP/PDF/ZIP/GZIP/MP3/MP4/WebM/AVIF/HEIC，并拒绝 HTML 错误页、metadata JSON、截断内容（`js/backups-assets.js:228`、`js/backups-assets.js:334`）。
- 寻址与归一化：JSON pointer get/set、`normalizeZipPath()`、`normalizeMime()`、扩展名推断、安全文件名（`js/backups-assets.js:23`、`js/backups-assets.js:37`、`js/backups-assets.js:62`、`js/backups-assets.js:71`、`js/backups-assets.js:79`）。
- Manifest 与修复：`createManifest()` / `normalizeManifest()` 维护 SHA-256 assetId、路径、文件名、MIME、状态；`repairCorruptedAssets()` 从对话引用重新拉取坏资源，`purgeInvalidAssets()` 清理无效条目（`js/backups-assets.js:703`、`js/backups-assets.js:716`、`js/backups-assets.js:1401`、`js/backups-assets.js:1312`）。
- 导出侧接入：`gpt_prepareConversationForBackup()` 把发现到的资源写入 ZIP，并把引用写回 `__gptbp_backup`（`js/gpt-export.js:913`）；`gpt_runAutoAssetRepair()` / `gpt_backfillLegacyConversationAssets()` 在增量备份启动时做修复和回填（`js/gpt-export.js:1066`、`js/gpt-export.js:1133`）。

**新项目缺口**

- ChatGPT adapter 的 `_messageText()` 只拼接 `content.parts` 里的字符串，附件/图片指针不会进入 Markdown（`extension/patched.user.js:6299`）。
- 同步产物是每会话一个 `.md`（现有 58 个 `openai/*.md`），没有资产旁路目录；Markdown 中即使保留 URL，也存在过期和隐私参数问题。
- `chat2deja.py` 按 Markdown 标题切分消息（`chat2deja.py:619`），新增资产块会干扰解析，除非写入独立 sidecar 或固定 footer。

**迁移方案**

1. 把 `backups-assets.js` 抽成独立模块，以 `window.__AC_ASSETS__` 或扩展桥形式注入，只给 ChatGPT adapter 使用。
2. 保持现有 `_sync/openai/*.md` 正文完全不变；新增 `_sync/openai-assets/<conversationId>/manifest.json` 与二进制文件，或直接在 `_sync/openai/_assets/` 下存放。
3. `toMarkdown()` 只追加一行可忽略的资产索引，例如 `> Assets: 3 (see manifest)`；`chat2deja.py` 的 `parse_afterchat_markdown()` 明确跳过该行。
4. 首期只做发现、下载、校验、manifest；修复和清理放到第二期，避免把旧项目的 ZIP 写入逻辑强加给 Markdown 管道。

### 2. 备份 ZIP 原生页面浏览（P0，按需求迁移）

**旧项目能力**

- 主世界网络拦截：`backups-net.js` 拦截 `/backend-api/me`、`/backend-api/gizmos/snorlax/sidebar`、`/backend-api/conversations`、`/backend-api/conversation/{id}`、`/backend-api/gizmos/{id}/conversations`，用 `window.postMessage` 向 ISOLATED world 要数据（`js/backups-net.js:12`、`js/backups-net.js:162`、`js/backups-net.js:330`）。
- 伪造同步响应：`gptbpCreateInterceptResponse()` 与 `gptbpRespondXhr()` 同时支持 `fetch` 和 XHR，保持 `readyState/status/response/responseText/headers/事件` 语义（`js/backups-net.js:447`、`js/backups-net.js:489`、`js/backups-net.js:505`）。
- 严格只读：拦截备份上下文里的写请求并返回 403，普通对话页一律 passthrough（`js/backups-net.js:402`、`js/backups-net.js:412`）；路由状态用 sessionStorage 记录，离开备份页立即清除（`js/backups-net.js:102`、`js/backups-net.js:126`）。
- 内容侧数据供给：`backups-page.js` 从 ZIP 读取索引/manifest/projects/global index，构建原生页面需要的 profile/list/project/conversation 响应（`js/backups-page.js:452`、`js/backups-page.js:472`、`js/backups-page.js:530`、`js/backups-page.js:1164`）。
- 缓存与生命周期：ZIP 缓存上限 8、对话缓存 60、资产 URL 缓存 80；离开路由时释放 ObjectURL、恢复输入框、移除 chip（`js/backups-page.js:26`、`js/backups-page.js:1031`、`js/backups-page.js:1090`、`js/backups-page.js:1935`）。
- 路由别名：把 `/backups/c/{id}` 临时改写成 `/c/{id}` 让原生前端加载详情，加载后改回 display path；带 15 秒超时兜底（`js/backups-navigation.js:38`、`js/backups-navigation.js:52`、`js/backups-navigation.js:81`）。
- 交互保护：捕获 keydown/submit 阻止在备份预览里发送消息，并禁用输入框/按钮且可恢复（`js/backups-page.js:1363`、`js/backups-page.js:1401`、`js/backups-page.js:1447`、`js/backups-page.js:1467`）。
- 账号/项目菜单与自动重授权：从 handle 读取多个备份文件，按账号/项目切换，权限失效时在菜单中提示点击重授权（`js/backups-page.js:689`、`js/backups-page.js:721`、`js/backups-page.js:742`、`js/backups-page.js:1683`）。

**新项目现状**

- 扩展桥已经是 MAIN → ISOLATED → service worker → offscreen 的 Promise 调用链（`extension/page-bridge.js:11`、`extension/content-bridge.js:17`、`extension/background.js:11`、`extension/offscreen.js:239`）。
- 文件操作全在 offscreen 文档执行，避免 service worker 中 File System Access 句柄不可靠（`extension/background.js:3`）。
- 同步模块本身只写 Markdown 和 `_sync_index.json`（`tools/ac-sync.module.js:256`、`tools/ac-sync.module.js:312`）。

**迁移方案**

- 如果目标只是“能搜到”，不要迁移整套浏览器查看器；保留 deja 查询即可。
- 如果要“查看旧 ZIP 原文/图片/项目”，把 `backups-net.js` 作为独立 feature flag 模块接到现有 `page-bridge.js`，不要叠加第二套 window 消息协议。
- 保留旧项目的“只在 route 明确命中时激活 + 写请求 403 + 离开即 deactivate”，这是避免普通对话误入备份模式的关键（`js/backups-net.js:126`、`js/backups-net.js:412`、`js/backups-page.js:1958`）。

### 3. API 稳健性与多账号（P1）

**可复用点**

- `gpt_fetchWithRetry()`：429 时解析 `Retry-After`（秒数或 HTTP 日期），按 1.5s 基数、最多 40s、32 次重试，并更新任务面板状态（`js/gpt-export.js:211`、`js/gpt-export.js:3534`）。
- `gpt_ensureAccessToken()`：从 `/api/auth/session?unstable_client=true` 取 access token，带缓存失效和无登录告警冷却（`js/gpt-export.js:169`）。
- `gpt_buildHeaders()`：补齐 `Authorization`、`oai-device-id`、workspace 头（`js/gpt-export.js:3637`）。
- `gpt_detectAllWorkspaceIds()`：从 fetch/XHR 捕获的 `ChatGPT-Account-Id`、`__NEXT_DATA__.props.pageProps.user.accounts`、localStorage 中 `ws-...` 模式汇总 workspace（`js/gpt-export.js:100`、`js/gpt-export.js:3806`）。
- `gpt_fetchProjects()` / `gpt_collectConversationIds()`：项目列表、项目内 cursor 分页、归档/非归档双路枚举（`js/gpt-export.js:3652`、`js/gpt-export.js:3711`）。
- `gpt_isConversationNotFoundError()` 与 pending 队列调和：404 视为永久失败，重新发现时调和 pending 与 indexed 状态（`js/gpt-export.js:1778`、`js/gpt-export.js:332`）。
- 请求前按需 clone：只有目标 POST/body 需要检查时才 clone `Request`，避免每个请求都复制 body（`js/fetch_script.js:43`、`js/fetch_script.js:53`）。

**新项目对应关系**

- 已有 429 文本识别 + 平台静默 30 分钟（`tools/ac-sync.module.js:415`、`tools/ac-sync.module.js:483`），轮内失败重试与毒丸（`tools/ac-sync.module.js:550`、`tools/ac-sync.module.js:604`）；不要重复造状态机。
- ChatGPT adapter 已有列表分页与详情请求（`extension/patched.user.js:6254`、`extension/patched.user.js:6290`），但没接 workspace/项目枚举。
- ChatGPT `toMarkdown()` 的 references 已经会收集 `content_references` 并输出 `References`（`extension/patched.user.js:6355`、`extension/patched.user.js:6383`），这部分比旧项目更完整，不要回退。

### 4. 进度、统计与可观测性（P1）

**可复用点**

- 索引统计与全局聚合：`gpt_getBackupIndexStats()` / `gpt_getIncrementalBackupSummary()` 输出 exported/total/pending/up-to-date，并把多账号汇总成面板（`js/gpt-export.js:2926`、`js/gpt-export.js:2943`）。
- 增量备份对话框：模式、账号、文件、待补详情、最近同步、开始/全局/手动/更换/聚合/停止按钮（`js/gpt-export.js:3029`）。
- 导出进度面板：状态、错误、资源数量/KB、暂停/继续/重试/停止，并支持从任务中 sleep 与可中断等待（`js/gpt-export.js:3390`、`js/gpt-export.js:3515`、`js/gpt-export.js:3524`）。
- 统一配置：延迟、分页、重试、索引文件名、manifest 版本集中定义（`js/gpt-export.js:4`）。
- 桥接日志去重：`gptbpNetLog()` 与 `gptbpPageLog()` 用 signature 去重，高频路由轮询不刷屏（`js/backups-net.js:25`、`js/backups-page.js:62`）。

**新项目落点**

- 扩展控制台 `extension/console.js:188` 每 15 秒刷新，`extension/console.js:127` 统计平台，`extension/console.js:162` 看前 200 行；把旧项目的 pending/error/资源统计合并到这里。
- `__AC_SYNC__.state()` 已暴露 enabled/anchors/pending 等诊断（`tools/ac-sync.module.js:1046`），可作为首期数据来源，不必先改 UI。
- 旧项目的“暂停/恢复/重试”任务模型适合接到 `tools/ac-sync.module.js:670` 的同步循环，而不是接到 adapter 内部。

### 5. 生命周期与小工具（P2）

- 句柄失效自动清理：`NotFoundError/TypeMismatchError` 时删除存储的 handle（`js/backups-page.js:699`）。
- 权限恢复：`queryPermission` 失败时记录 pending handle，菜单点击 `requestPermission` 后继续导入（`js/backups-page.js:721`）。
- 严格文件名：`GptbpAssets.sanitizeFilename()` 处理非法字符/路径穿越，`normalizeZipPath()` 拒绝 `.` / `..` / 空段（`js/backups-assets.js:62`、`js/backups-assets.js:71`）。
- 多平台 UI 挂载：`gptbpSafeAppendStyle()` 和 `gptbpGetDomMountTarget()` 在 DOM 未就绪时重试，不阻断数据桥（`js/backups-page.js:1491`、`js/backups-page.js:1508`）。
- 低开销计时器：旧项目当前调度已改成 2 秒路由检查 + 1.5 秒 composer 保活，启动延迟定时器和统计脚本 Request 克隆都已收敛（`js/backups-page.js:1924`、`js/fetch_script.js:53`）。新项目已有 15 秒 boot + 10 分钟常规轮询 + 60 秒可见性防抖（`tools/ac-sync.module.js:721`、`tools/ac-sync.module.js:728`），效率更高，不要回退到旧项目频率。

## 三、明确不建议迁移的部分

| 项目 | 原因 |
|---|---|
| 模型计数与账号类型 UI（`js/fetch_script.js:43`、`content.js:150`） | 与 AfterChat 的对话备份目标无关，且会持续监听所有 fetch |
| 自动备份对话框的复杂模式切换（`js/gpt-export.js:3029`） | 新项目已有统一的目录/同步面板；只抽取统计和错误展示即可 |
| 旧项目的 2 秒路由轮询、1.5 秒 composer 保活（`js/backups-page.js:1924`） | 新项目调度更省电；除非实现完整的 ZIP 预览，否则不要引入 |
| JSZip 全量导出流程（`js/gpt-export.js:3898`、`js/gpt-export.js:3970`） | 新项目产物是 Markdown + deja；全量 ZIP 会重复占空间并增加隐私面 |
| 旧项目的 CSS/按钮样式（`js/backups-page.js:1532`、`content.js:700`） | 与新项目控制台/AfterChat UI 风格不一致，只保留交互语义 |

## 四、分期落地建议

1. **第一期（低风险）**：只做 P1 小patch —— `Retry-After` 解析、404/401/403 分类、Request 按需 clone、控制台统计字段；不动同步主流程。
2. **第二期（数据完整性）**：接入附件 sidecar；先只做发现和 manifest，不下载大文件；在 `chat2deja.py` 增加忽略 marker。
3. **第三期（按需求）**：如果要取代旧项目的“查看备份”功能，再把拦截桥和 ZIP 浏览模块 feature-flag 化接入；默认关闭。

## 五、验收检查

- `python -X utf8 tools/verify_autosync.py --base .` 通过。
- `tools/test_extension_bridge.mjs` 通过。
- `_sync/openai/*.md` 正文格式保持 `## Metadata` / `## Conversation` / `### 🧑‍💻 User` / `### 🤖 Assistant`，确保 `chat2deja.py:619` 继续可解析。
- 新增 sidecar 不进入 `classify_and_process()` 的对话摄入路径（`chat2deja.py:702`），或明确跳过。
- 对同一 URL + 同一标题重复同步后，`chat2deja.py` 的 `(role,text)` 去重仍生效（`chat2deja.py:205`、`chat2deja.py:225`）。
