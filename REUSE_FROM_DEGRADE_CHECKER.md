# 从 `chatgpt-degrade-checker` 值得迁移到 AfterChat AutoSync 的功能清单

> 复审日期：2026-11-24
> 对照仓库：`C:\Users\SsuJo_\Documents\GitHub\chatgpt-degrade-checker`
> 目标仓库：`C:\Users\SsuJo_\Documents\GitHub\afterchat-autosync`
> 结论：旧项目里的 **ZIP 备份浏览、原生页面拦截、备份历史查看** 已经被新项目的文件夹同步 + 扩展控制台 + deja 查询取代，不应迁移。真正值得迁移的只有少数 **数据保全** 与 **API 稳健性** 细节，而且都要作为新管道的可选增强，不能替换现有主流程。

## 一、先排除：新项目已经具备或不需要的能力

| 旧项目能力 | 新项目现状 | 结论 |
|---|---|---|
| ZIP 内查看对话、项目、账号 | 新项目直接把 29 个平台的增量写成 `_sync/<平台>/*.md`；扩展控制台能列出目录、平台、文件数、待处理数并查看前 200 行（`extension/console.js:96`、`extension/console.js:149`、`extension/offscreen.js:174`） | 不迁移 ZIP 浏览 |
| `/backend-api/*` 拦截 + 伪造 fetch/XHR 响应 | 新项目是页面 adapter + 文件系统桥，不需要伪造 ChatGPT 原生页面（`js/backups-net.js:152`、`js/backups-page.js:1168`） | 不迁移拦截桥 |
| `/backups/c/{id}` 路由别名、composer 只读锁定 | 新项目没有 ZIP 预览路由，也不需要阻止“在备份里发消息”（`js/backups-navigation.js:1`、`js/backups-page.js:1401`） | 不迁移 |
| 多账号 ZIP、global index、账号菜单 | 官方底档/AfterChat 增量/多平台来源统一进 deja，按 URL + 内容去重（`chat2deja.py:23`、`chat2deja.py:619`）；现有目标不是复原 ChatGPT 账号切换 UI | 不迁移整套账号 UI |
| 全量 ZIP 导出、JSZip 写入 | 新项目的持久化产物是目录 + Markdown + `_sync_index.json`，`chat2deja.py` 再生成 deja 源（`README.md` 数据流节） | 不迁移 |
| 模型额度计数、账号类型展示 | 与对话备份/deja 检索无关，且来自全局 fetch hook（`js/fetch_script.js:43`、`content.js:458`） | 不迁移 |
| 2 秒路由轮询、1.5 秒 composer 保活 | 新项目是启动 15 秒 + 每 10 分钟 + 回前台 60 秒防抖，更省资源（`tools/ac-sync.module.js:25`、`tools/ac-sync.module.js:646`） | 不迁移 |

## 二、真正值得迁移的清单

| 优先级 | 功能 | 旧项目代码 | 新项目现状 | 建议 |
|---|---|---|---|---|
| P0 | ChatGPT 附件发现/下载/校验/manifest | `js/backups-assets.js:531`、`js/backups-assets.js:789`、`js/backups-assets.js:703` | `vendor/afterchat.user.js:6303` 只取 `content_type === 'text'` 的 `parts`，工具/附件内容会丢；`_sync/*.md` 没有资产旁路目录 | 只迁移附件发现与 sidecar，不碰现有 Markdown 路由 |
| P0 | 资产可达性扫描与修复 | `js/backups-assets.js:1150`、`js/backups-assets.js:1218`、`js/backups-assets.js:1401` | 新项目没有资产健康检查 | 第二期做：检查坏文件、悬空引用、孤儿资产 |
| P1 | `Retry-After` 解析 | `js/gpt-export.js:286`、`js/gpt-export.js:3534` | `tools/ac-sync.module.js:36`、`tools/ac-sync.module.js:413`、`tools/ac-sync.module.js:483` 已有 429 文本识别、30 分钟静默、轮内退避、毒丸队列 | 只吸收 header 解析；不要另造限流状态机 |
| P1 | 401/403/404 分类 | `js/gpt-export.js:1778`、`js/gpt-export.js:3534` | 新项目错误基本按字符串处理（`tools/ac-sync.module.js:535`） | 把 404 视为永久失败、401/403 视为需重新认证，减少无效重试 |
| P1 | 归档会话补扫 | `js/gpt-export.js:3711` 同时遍历 `is_archived=false/true` | `vendor/afterchat.user.js:6259` 固定 `is_archived=false&is_starred=false`，会漏归档会话 | 可给 ChatGPT adapter 加低频归档补扫，写独立 sidecar，避免打乱增量锚点 |
| P1 | workspace/项目发现 | `js/gpt-export.js:100`、`js/gpt-export.js:3806`、`js/gpt-export.js:3652` | `vendor/afterchat.user.js:6128` 已支持项目内会话/project conversations，但普通增量只列当前列表（`vendor/afterchat.user.js:6254`） | 只借鉴“从响应头/页面状态发现 workspace”的思路；不要复刻账号菜单 |
| P1 | 任务暂停/恢复语义 | `js/gpt-export.js:3515`、`js/gpt-export.js:3524` | 同步循环已有单飞锁、手动同步、失败退避，但没有暂停/恢复按钮 | 只在需要长时间全量补扫时做；延后 |
| P2 | 严格文件名与容量上限 | `js/backups-assets.js:5`、`js/backups-assets.js:62`、`js/backups-assets.js:71` | `vendor/afterchat.user.js:10672` 已有基础文件名清理；新项目索引 v4 会清理同 ID 旧文件（`tools/ac-sync.module.js:352`） | 仅对新增 sidecar 使用更严格规则，不改已有 `.md` 命名 |
| P2 | 请求体按需 clone | `js/fetch_script.js:48`、`js/fetch_script.js:60` | 新项目没有全局 fetch 统计 hook | 除非新增同类 hook，否则无需迁移 |

## 三、建议迁移功能详单

### 1. ChatGPT 附件保全（P0）

**旧项目能力**

- 引用发现：`discoverReferences()` 递归扫描会话 JSON，识别 `image_asset_pointer`、`file_id`、`sediment://`、`sandbox://`、data URI、DOM 图片 URL，并用 JSON pointer + 文本区间去重（`js/backups-assets.js:531`、`js/backups-assets.js:484`、`js/backups-assets.js:495`）。
- 白名单与隐私：`isAllowedUrl()` 只允许同源 / `oaistatic.com` / estuary 资源路径；`redactUrl()` 落盘前去掉 query 敏感信息（`js/backups-assets.js:405`、`js/backups-assets.js:433`）。
- 限流下载：`readResponseBytes()` 流式读取并及早中断超大响应；`DEFAULT_LIMITS` 限制单会话资源数、单资源 25 MB、总量 200 MB、单 ZIP entry 50 MB（`js/backups-assets.js:5`、`js/backups-assets.js:789`）。
- 内容校验：magic bytes 识别 PNG/JPEG/GIF/WebP/BMP/PDF/ZIP/GZIP/MP3/MP4/WebM/AVIF/HEIC，拒绝 HTML 错误页、metadata JSON、截断内容（`js/backups-assets.js:228`、`js/backups-assets.js:334`）。
- Manifest：`createManifest()` / `normalizeManifest()` 维护 SHA-256 assetId、路径、文件名、MIME、状态（`js/backups-assets.js:703`、`js/backups-assets.js:716`）。
- 扫描与修复：`buildAssetReachability()` 建立资产→会话反向索引，`scanBackupAssets()` 统计可用/坏件/悬空引用/孤儿资产，`repairCorruptedAssets()` 重新拉取坏资源（`js/backups-assets.js:1150`、`js/backups-assets.js:1218`、`js/backups-assets.js:1401`）。

**新项目缺口**

- ChatGPT adapter 的 `_messageText()` 只拼接 `content_type === 'text'` 的字符串，明确跳过 `content_type === 'code'`，附件/图片指针不会进入 Markdown（`vendor/afterchat.user.js:6303`、`vendor/afterchat.user.js:6309`）。
- 同步产物是 `_sync/openai/*.md`，没有资产旁路目录；Markdown 里即使保留远端 URL，也会面临过期和隐私参数问题。
- `chat2deja.py` 用 `## Metadata` / `## Conversation` / `### 🧑‍💻 User` / `### 🤖 Assistant` 切分消息（`chat2deja.py:619`）；资产索引必须避开这个解析器。

**迁移方案**

1. 把 `js/backups-assets.js` 中与 ZIP 无关的部分抽成纯函数模块，只给 ChatGPT adapter 使用；不要移植 `zip` 的文件读写逻辑。
2. Markdown 正文保持现状。新增 `_sync/openai-assets/<conversationId>/manifest.json` 与二进制文件，或者放在 `_sync/openai/_assets/<conversationId>/`；目录名不能是平台 ID，否则会被误当作新平台。
3. 可选在 Markdown 末尾加稳定标记 `> Assets: N (see manifest)`；`chat2deja.py:619` 按消息标题切分，该行落在最后一条 Assistant 消息里会被摄入，因此更稳妥的做法是完全不写 Markdown，只在 manifest 里关联 conversationId。
4. 首期只做发现、下载、校验、manifest；修复/孤儿清理放第二期。
5. sidecar 目录不能让 `chat2deja.py:775` 的 `os.walk(_sync)` 误吞 JSON/MD。建议目录名以 `_` 开头，并在 `chat2deja.py` 的 `dirnames[:]` 过滤里同时跳过 `_assets` / `*-assets`，或让 sidecar 文件扩展名避开转换器接受的 `.md` / `.json` / `.zip`。

### 2. 错误分类与 `Retry-After`（P1）

**旧项目能力**

- `gpt_parseRetryAfterMs()` 同时支持秒数和 HTTP 日期（`js/gpt-export.js:286`）。
- `gpt_fetchWithRetry()` 对 429 读取 `retry-after` header，更新任务面板并按延迟重试（`js/gpt-export.js:3534`）。
- `gpt_isConversationNotFoundError()` 把 404 单独识别为永久失败（`js/gpt-export.js:1778`）。

**新项目落点**

- 新项目已有完整的 429 状态和 30 分钟静默（`tools/ac-sync.module.js:36`、`tools/ac-sync.module.js:483`、`tools/ac-sync.module.js:588`），不要替换。
- 最小改动是在 adapter 抛出的错误里附带结构化字段，例如 `{ status: 404, retryable: false }`；`tools/ac-sync.module.js:413` 先按结构化字段判断，再回退现有文本匹配。
- 如果以后适配器能拿到 response header，再在现有轮内重试处传入 `Retry-After` 解析值，保持 30 分钟平台静默作为上限保护。

### 3. 归档、项目与 workspace（P1，按需求开启）

**旧项目能力**

- `gpt_fetchProjects()` 枚举项目列表，`gpt_collectConversationIds()` 支持项目内 cursor 分页和普通列表的归档/非归档双路枚举（`js/gpt-export.js:3652`、`js/gpt-export.js:3711`）。
- `gpt_detectAllWorkspaceIds()` 从 fetch/XHR 捕获的 `ChatGPT-Account-Id`、`__NEXT_DATA__`、localStorage 汇总 workspace（`js/gpt-export.js:3806`）。

**新项目现状**

- AfterChat 已经支持项目内会话：`getCurrentProject()` 与 `getProjectConversations()` 走 `/backend-api/gizmos/...`（`vendor/afterchat.user.js:6146`、`vendor/afterchat.user.js:6194`）。
- 普通增量只列 `is_archived=false&is_starred=false` 的会话（`vendor/afterchat.user.js:6259`）；新同步模块按当前 adapter 运行，不按 workspace 拆分目录（`tools/ac-sync.module.js:16`、`tools/ac-sync.module.js:670`）。

**建议**

- 不要复制旧项目的多 profile/账号切换 UI；只补一个低频“归档补扫”或“项目会话补扫”，并写入同一 `_sync/openai/`。
- 对归档/项目会话增加 `Source: archived|project:<id>` 元数据要小心：`chat2deja.py:619` 只识别固定标题，新增元数据行最好放在 `## Metadata` 区且以 `- **...:**` 形式存在，避免被当作消息正文。
- workspace 发现目前收益低：新项目目标是聚合可搜，不是按账号复原备份；除非出现多 workspace 混写冲突，否则不做。

### 4. 任务可观测性与恢复（P2）

**旧项目能力**

- `gpt_getBackupIndexStats()` / `gpt_getIncrementalBackupSummary()` 汇总 exported/total/pending/up-to-date（`js/gpt-export.js:2926`、`js/gpt-export.js:2943`）。
- `gpt_waitForTask()` / `gpt_sleepWithTask()` 支持暂停、继续、取消（`js/gpt-export.js:3515`、`js/gpt-export.js:3524`）。

**新项目落点**

- 扩展控制台已有最近聊天、平台文件数、待处理数，15 秒刷新（`extension/console.js:96`、`extension/console.js:149`、`extension/console.js:240`）。
- `window.__AC_SYNC__.state()` 已暴露 enabled、needsAuth、running、anchors（`tools/ac-sync.module.js:1046`）。
- 如果要做暂停/恢复，优先扩展 `tools/ac-sync.module.js:647` 的同步循环，不要在 adapter 内新建第二套状态。

## 四、明确不建议迁移的旧模块

| 旧模块 | 原因 |
|---|---|
| `js/backups-net.js`、`js/backups-page.js`、`js/backups-navigation.js` | 新项目已有文件夹直读控制台与 deja 查询，不需要伪造原生 ChatGPT 页面数据 |
| `js/gpt-export.js` 的 ZIP profile/global index/账号文件绑定 | 与 `_sync/<平台>/` + `_sync_index.json` 的数据模型冲突 |
| `js/fetch_script.js` + `content.js` 的模型统计面板 | 与备份目标无关 |
| JSZip 全量导出 | 新项目产物已是 Markdown + deja 源，重复占空间 |
| 旧 CSS/按钮样式 | 与 AfterChat 面板、扩展控制台风格不一致 |

## 五、分期落地建议

1. **第一期（API 稳健性，低风险）**：错误结构化（404/401/403）+ `Retry-After` 解析；保留现有 429/退避/毒丸逻辑。
2. **第二期（数据完整性）**：ChatGPT 附件 sidecar；先发现 + manifest，不下载大文件；确保 `chat2deja.py` 不会摄入 sidecar。
3. **第三期（按需）**：附件修复、归档/项目补扫、暂停/恢复按钮；这些都应有 feature flag，不影响现有 29 平台同步。

## 五点一、当前可直接开工的任务包

> 复核日期：2026-11-24。以下按“能否在不改主同步语义的前提下落地”排序。

### 任务包 A：错误结构化 + `Retry-After`（立即可做，P1）

- **为什么先做**：旧项目只有 `gpt_parseRetryAfterMs()` 与 404 永久失败判断值得复用；新项目已经有 429 静默、轮内退避、毒丸队列，不能替换。
- **代码落点**：
  - 旧常量参考：`C:\Users\SsuJo_\Documents\GitHub\chatgpt-degrade-checker\js\gpt-export.js:286`、`js/gpt-export.js:1778`、`js/gpt-export.js:3534`。
  - 新同步主循环：`tools/ac-sync.module.js:413`、`tools/ac-sync.module.js:483`、`tools/ac-sync.module.js:571`、`tools/ac-sync.module.js:588`。
  - ChatGPT adapter 的错误源：`vendor/afterchat.user.js:502`、`vendor/afterchat.user.js:6196`、`vendor/afterchat.user.js:6270`、`vendor/afterchat.user.js:6296`；这些位置把 `resp.status` 只拼进 Error 文本。
- **最小改法**：
  1. 在 `vendor/afterchat.user.js` 的 ChatGPT fetch 失败分支给 Error 附带 `{ status, retryAfterMs, retryable, needsAuth }`；不改错误中文文案。
  2. 在 `tools/ac-sync.module.js` 抽一个 `acSyncErrorInfo(err)`：优先读结构化字段，回退现有 `acSyncIsRateLimit()` 文本匹配。
  3. 401/403 → 标记 `needsAuth` 并在平台状态里给出明确提示；404 → 直接转毒丸，不再做 2 次轮内重试；429 → 仍走现有 30 分钟静默，但 `Retry-After` 可缩短或延长本轮等待（保留 30 分钟硬上限）。
  4. 给 `acSyncRun()` 结果补 `lastErrorKind`，仅用于控制台展示，不改变现有返回类型。
- **验收**：静态校验 + 新增针对错误分类的 Node 小测试（不联网），确认旧文本错误仍按原路径工作。
- **风险**：低。只动错误识别和提示，不碰队列、锚点、Markdown 格式。

### 任务包 B：附件发现与 manifest 原型（可并行启动，P0 数据保全）

- **为什么可以做**：旧项目的 `discoverReferences()`、`isAllowedUrl()`、`redactUrl()`、`readResponseBytes()`、`createManifest()` 基本不依赖 ZIP；真正绑 ZIP 的是 `verifyAssetEntry()`、`purgeInvalidAssets()` 和写 JSZip 的部分，不要迁移。
- **代码落点**：
  - 旧纯函数：`C:\Users\SsuJo_\Documents\GitHub\chatgpt-degrade-checker\js\backups-assets.js:5`、`js/backups-assets.js:405`、`js/backups-assets.js:433`、`js/backups-assets.js:531`、`js/backups-assets.js:703`、`js/backups-assets.js:789`。
  - 新 adapter：`vendor/afterchat.user.js:6295` 拿详情 JSON；`vendor/afterchat.user.js:6303` 只导出 `content_type === 'text'`，附件指针会丢。
  - 新同步写盘：`tools/ac-sync.module.js:256` 目前只写文本；`extension/offscreen.js:138` 的桥也只 `stream.write(args.content)`。
- **最小改法**：
  1. 先把附件发现迁成独立纯函数模块（建议 `tools/ac-assets.module.js`），输入整份 conversation JSON，输出稳定 `assetId / sourceUrl / fileId / filename / mimeType / pointer` 列表；URL 落 manifest 时先 `redactUrl()`。
  2. 原型阶段只生成 `_sync/openai/_assets/<conversationId>/manifest.json`，不下载二进制、不改 Markdown、不改扩展桥。manifest 使用 sidecar 专用扩展名 `.manifest.json`，确保 `chat2deja.py` 不会把它当对话摄入。
  3. 在 `chat2deja.py` 的 `os.walk(_sync)` 目录过滤里显式跳过 `_assets`，并在静态校验中加断言；这是对现有 deja 摄入管道的必要保护。
  4. 等 manifest 能被控制台只读查看后，再决定要不要扩桥写二进制；不要一开始就把 ArrayBuffer/base64 塞进现有消息桥。
  5. 首版限额先沿用旧项目思路：单会话 80 个、单资源 25 MB、总量 200 MB；但原型不下载时可只写上限字段。
- **验收**：用一份脱敏 ChatGPT 详情 JSON 跑纯函数，断言能发现 `image_asset_pointer` / `file_id` / estuary URL，重复引用去重，query 参数被移除；静态校验确认 sidecar 不被转换器扫描。
- **风险**：中低。核心风险不是发现逻辑，而是 sidecar 误入 deja；先 manifest-only 可以把风险压住。

### 任务包 C：归档会话补扫（建议放在 A 之后，P1）

- **为什么暂不最先做**：旧项目 `is_archived=false/true` 双路枚举很直接，但新项目用锚点判断增量（`tools/ac-sync.module.js:466`、`tools/ac-sync.module.js:638`）；归档补扫如果混进主增量，会把锚点和待办队列语义搞乱。
- **代码落点**：`vendor/afterchat.user.js:6259` 固定 `is_archived=false&is_starred=false`；`tools/ac-sync.module.js:498` 依赖列表时间推进锚点。
- **启动条件**：任务包 A 的错误分类已落地，且明确“补扫失败不影响主队列锚点”。
- **最小改法**：在 ChatGPT adapter 增加独立的低频补扫入口（例如 `scanArchivedConversations()`），只把 ID 写进单独 sidecar/索引；默认关闭，先用手动触发验证，不接自动调度。
- **风险**：中。容易误伤现有增量语义，所以排在 A 后、B 后。

### 暂不启动

- `Retry-After` 之外的限流状态机：现有 429 静默已经够用。
- workspace 发现、暂停/恢复按钮、资产修复/孤儿清理：收益依赖前面两项先稳定；现在不要并行开多条线。
- ZIP 浏览、原生拦截、全量导出、旧 CSS：文档已明确不迁移。

## 六、验收检查

- `python -X utf8 tools/verify_autosync.py --base .` 通过。
- `tools/test_extension_bridge.mjs` 通过。
- `_sync/<平台>/*.md` 仍保持 `## Metadata` / `## Conversation` / `### 🧑‍💻 User` / `### 🤖 Assistant`，`chat2deja.py:619` 继续可解析。
- 新增 sidecar 不被 `classify_and_process()` 当作对话摄入（`chat2deja.py:702`、`chat2deja.py:775`）。
- 同一 URL + 同一标题重复同步后，`(role, text)` 去重仍生效（`chat2deja.py:202`、`chat2deja.py:619`）。
- 任何改动不得恢复 ZIP 备份浏览、全局 fetch hook 或旧项目轮询频率。
