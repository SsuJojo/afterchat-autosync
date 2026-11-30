# web-chats-deja — 把网页对话喂给 deja

管道：**网页打开即增量（AfterChat 自动同步写 `_sync`；Takeout、官方导出 zip 放 `_inbox`）→ 转换成 deja 本地源格式 → `deja index` 增量索引 → `deja` recall 可搜。**

已实测（2026-11-15 全量接入）：29 个平台全量索引成功，合计约 2.1 万条消息。

## 目录布局

```
C:\Users\SsuJo_\Documents\GitHub\afterchat-autosync\
├── chat2deja.py              # 主转换器（多类输入自动识别）
├── sync.cmd                  # 一键管道：转换 + deja index（计划任务调用这个）
├── README.md                 # 本文件
├── _inbox\                   # 手动放导出的地方（Takeout zip、官方导出 zip 等）
├── _sync\                    # AfterChat 自动同步落点：<平台>\ 子目录，转换器递归扫描（_failed\ 与 _sync_index.json 跳过）
├── _state\                   # 已处理输入指纹 processed.jsonl + sync.log（日志尾部保留 400 行）
├── amp-threads\              # → DEJA_AMP_ROOT     （28 个网页平台对话，Amp thread 格式）
├── gemini-home\tmp\Gemini\chats\   # → DEJA_GEMINI_ROOT （Gemini 对话，Gemini CLI jsonl 格式）
└── grok-home\sessions\…\          # → DEJA_GROK_ROOT  （Grok 对话，Grok CLI summary+updates 格式）
```

## 数据流（全平台增量 + 官方底档，自动合并去重）

| 来源 | 日常增量（转换器默认扫 `_inbox` + `_sync`） | 底档 / 一次性回填 |
|---|---|---|
| ChatGPT | AfterChat 自动同步 → `_sync\openai\*.md` → Amp store | 官方导出 zip（conversations.json）放 `_inbox` |
| Gemini | AfterChat 自动同步 → `_sync\gemini\*.md` → Gemini CLI 原生 store | 官方 Google Takeout（`我的活动/Gemini Apps/我的活动记录.json`）：放进 `_inbox`，或 `--with-takeout` 一次性回填 `G:\我的云端硬盘\Takeout`（zip 或散装 json） |
| Grok | AfterChat 自动同步 → `_sync\grok\*.md`（含 `grokcom`）→ Grok CLI 原生 store | grok.com 官方导出（含 prod-grok-backend.json 的 zip 或散装），放 `_inbox` |
| 其余平台 | AfterChat 自动同步 → `_sync\<平台>\ *.md`，带 `[平台名]` 前缀统一进 Amp store | 无官方底档；浏览器访问对应站点即可增量备份 |

转换器默认只扫 `_inbox` + `_sync`（`_sync` 递归，覆盖 `<平台>\` 子目录，目录名作为平台提示）。Gemini / Grok 写各自原生 deja store；**其余平台统一以 `[平台名]` 前缀写入 Amp store**，保留原始 URL 和完整消息（含 System），因此 `deja "关键词"` 可全局搜到。`_sync` 下路径中带 `_failed` 目录组件的文件会被跳过（失败件没有有效 AfterChat 元数据）。

> **为什么统一进 Amp，而不是各平台原生 store？** deja 没有通用 `import` 或多轮对话 JSONL 格式；Qwen/Kimi/MiniMax/DeepSeek/Copilot 的 schema 各异，且 DeepSeek 要 zstd、Kimi 要事件序列重建、Copilot Chat 随 VS Code 版本漂移，直接写活跃 store 风险高。Amp 则由 `DEJA_AMP_ROOT` 指向本仓自有目录，writer 字段（id / created 毫秒 / content 块）与 deja 官方 `amp.go` 解析器逐项吻合，幂等且不会污染其他应用的活跃数据。

转换器按内容自动识别格式，不认文件名；同一对话多来源按 (role, text) 哈希去重合并，时间戳取较新。处理过的输入记录 sha256，重复出现零处理。

## 日常使用

**平时什么都不用做。**浏览器打开任意已适配站点（29 个平台），AfterChat 自动同步就把「上次同步之后」的新对话直接写进 `_sync\<平台>\`；两个计划任务（`deja-chat-sync` 22:30、`deja-chat-sync-noon` 12:30）自动扫 `_inbox` + `_sync`，有新文件就转换并 `deja index`。手动跑：双击 `sync.cmd` 或 `Start-ScheduledTask deja-chat-sync`。想马上搜到刚同步的对话，也直接运行 `C:\Users\SsuJo_\Documents\GitHub\afterchat-autosync\sync.cmd`（增量，几秒到几分钟）。

历史导出 zip 放 `_inbox` 即被默认扫描；若留在 Downloads，用 `--with-downloads` 回填一次。

### 一次性准备（已完成的部分）

1. ✅ **Gemini 底档（2026-11-15 已完成）**：官方 Takeout 已在 `G:\我的云端硬盘\Takeout\`，此前已接入。该目录**不再日常扫**；今后拿到新 Takeout，放进 `_inbox`，或运行 `python chat2deja.py --with-takeout` 再跑 `sync.cmd` 回填。
2. ✅ **Grok（2026-11-15 已完成）**：60 个对话已通过 AfterChat 导出 zip 接入。日常增量改由自动同步写 `_sync\grok\`（见下节）。3. **全平台增量**：油猴里用 AfterChat + AutoSync（安装见下节）。在任意 29 个已适配站点打开网页即自动增量同步，不用再点导出、不再产生 Downloads 文件；手动导出 / 全量导出能力仍保留，但产物落在 Downloads 后需 `--with-downloads` 回填或手动移入 `_inbox`。

## 自动同步（AfterChat AutoSync · 全面热备份）

AfterChat 油猴脚本加了常驻同步模块：打开**任意 29 个已适配站点**就把「上次同步之后」的新对话直接写进 `_sync\<平台>\`，不再下载 zip、不进 Downloads。浏览器不开就不同步；deja 12:30 / 22:30 两班索引兜底。

### 推荐：MV3 扩展（一次选目录 + 控制台）

- **安装 / 更新（手动 + AI Agent 两种方式）**：完整步骤见 [INSTALL.md](INSTALL.md)。简要版：从 [Releases](https://github.com/SsuJojo/afterchat-autosync/releases/latest) 下载 `afterchat-autosync-extension-<版本>.zip`，解压到固定目录，`edge://extensions` / `chrome://extensions` 开开发者模式 → 加载解压缩的扩展 → 选该目录。扩展内置检查更新提醒（每 6 小时 + 手动检查），发现新版会在工具栏显示「新」角标，按 [INSTALL.md](INSTALL.md#更新扩展) 手动换文件即可。扩展没打包上架，本地加载即可。
- **让 AI Agent 安装**：把 [INSTALL.md](INSTALL.md#二让-ai-agent-安装) 里那段提示词复制给 Codex / Claude Code / DSH 等 Agent，它会下载并解压到固定目录，最后你在浏览器里点「加载解压缩的扩展」即可（Agent 不能代点浏览器按钮）。
- **首次使用**：点工具栏扩展图标 → 控制台里「选择/更换目录」→ 打开或刷新任意已适配站点，在 `⇅` 面板点「开启自动同步」。目录句柄存在**扩展自己的** IndexedDB（`acSyncExtDb/handles/root`），29 个站点共用同一个，不再逐站重选。
- **控制台**：工具栏图标打开，显示当前目录、「最近聊天」（平台 / 时间 / 标题，点一行看前 200 行对话内容）与各平台文件数、待处理数，15 秒自动刷新。只读查看，刻意不做「一键全开」。
- **为什么扩展能做到**：`showDirectoryPicker` 只在扩展页面里由手势调用，句柄存在扩展源；站点的 MAIN-world 内容脚本注入同一份 patched bundle，ISOLATED-world 桥把文件操作转发给后台服务 worker，再交给同源 offscreen 文档执行 File System Access。Chromium 的 MV3 service worker 不能可靠使用目录句柄，因此文件读写必须放在 offscreen 文档里。
- **不要双开**：扩展与油猴里的同名 AfterChat 脚本二选一；同时装会出现两套 UI 和两个调度器。

### 油猴脚本（兼容保留）

- **安装 / 升级（手动 + AI Agent 两种方式）**：完整步骤见 [INSTALL.md](INSTALL.md#一手动安装)。简要版：从 GitHub Releases 安装 `afterchat-autosync.user.js`。产物已写 `@updateURL` / `@downloadURL` 指向 latest Release；CI 每 3 小时跟随上游 AfterChat，发现新版自动构建并发 Release，Tampermonkey 通常会在之后自动升级。若要本地构建：`python tools/patch_afterchat.py` 会用 `vendor/afterchat.user.js` + `tools/ac-sync.module.js` + `tools/ac-assets.module.js` 生成 `dist/afterchat-autosync.user.js`（在 `try { initialize(); }` 注入口前注入，同名同 namespace，可直接覆盖旧脚本槽位）。
- **首次启用**：在任意支持站点点右下角导出按钮左侧的 `⇅` 小圆钮 → 面板里「开启自动同步」→ 选目录。建议选一个空目录（首次先手工建好）；多人共用一台机器可各自选别的目录。每个平台在所选目录下建 `<平台>\` 与 `<平台>\_failed\`。
- **少选一次目录（同站点复用）**：目录句柄存在本站点浏览器里（IndexedDB）。同一站点再次点「开启自动同步」会直接复用已选目录，**不再弹目录选择器**；面板里的「选择目录」也是复用优先（无存档或复用失败才弹选择器），「更换目录」则总是弹选择器换到别的目录。选择器带固定 `id`（`ac-sync-root`），浏览器会记住该站点上次所选目录，下次选择默认停在原处。锚点保留、文件同名覆盖，重绑不会重导。
- **跨站限制（仅油猴模式，浏览器规则，绕不开）**：目录句柄按站点隔离，浏览器不允许跨域名传递或复用——在 ChatGPT 站选过的目录，Grok / Gemini 站仍要各选一次（29 个站点各选一次）。这不是脚本偷懒：File System Access 的句柄和 `showDirectoryPicker({ id })` 的记忆都是按源（origin）保存的，跨站 `postMessage` 传句柄会被浏览器拒绝，权限请求也要求同源页+用户手势。要真正做到「全站只选一次」+ 控制台，用上面的 MV3 扩展。重选时默认停在上次目录，只需点一下确认，已经把操作压到最少。
- **权限**：选目录时浏览器授予一次；重启浏览器后可能需要再点 `⇅` → 「立即同步」完成一次授权（浏览器要求手势，脚本不会自动弹窗）。部分 Chrome/Edge 版本在授权时勾选「每次访问都允许」，可省掉重启后的再次授权。
- **触发时机**：脚本启动 15 秒跑一轮，之后每 10 分钟一轮，从别的标签切回页面也触发（60 秒防抖）；后台页不跑。连续失败会退避，单飞锁防止并发。
- **平台范围（29 个，全部默认开启）**：M365 Copilot、Microsoft Copilot、腾讯 ima、Z.ai、智谱清言、DuckDuckGo、Perplexity、DeepSeek、通义千问、千问、腾讯元宝、腾讯混元、Kimi、豆包/Dola、MiniMax Agent、Google AI Studio、ChatGPT、Grok(x.com)、Grok Web、Gemini、Google AI Mode、Arena、Mistral、Sakana、Claude、Poe、Monica、StepFun Studio、StepFun Chat。要缩减范围就在同步模块的 `AC_SYNC_PLATFORMS` 数组里删对应 id。
- **只读导出**：只读取网页对话并写 `_sync` 文件，不会在网站上创建或修改任何对话。
- **失败与重试**：每平台的待办队列持久化在 `_sync\<平台>\_sync_index.json`，逐条处理、处理一条落一次盘，浏览器崩溃/重启后从索引续传不丢账。单条拉取失败指数退避轮内重试，跨轮累计超限（6 次）转挂起：写 `_failed\<时间>-<标题>.md` 并定时跳过 24h 后自动重试。错误会区分 401/403（需重新授权）、404（永久缺失）、429（限流），兼容旧版仅状态码文本的报错；命中站点限流（429）时本轮即停，读取 `Retry-After` 并在 30 分钟上限内静默后自动续排，期间批量收窄。转换器递归扫描 `_sync` 时会跳过所有名为 `_failed` 的目录组件，`_sync_index.json` 也按 JSON 门控自动跳过，两者都不会被摄入。有任何欠账（待办/挂起/限流）时同步锚点不推进，下一轮自动补齐。
- **ChatGPT 附件保全**：ChatGPT 对话同步时会扫描 `image_asset_pointer`、`file_id`、estuary URL、data URI 等引用，尝试下载并校验二进制附件，写入 `_sync\openai\_assets\files\<sha256>.<ext>`；清单在 `_sync\openai\_assets\<conversationId>.manifest.json`，URL 去掉查询参数后再落盘，不改现有 Markdown。单资源 25 MB、单会话 200 MB；HTML 错误页和下载元数据 JSON 不会冒充附件。转换器扫描 `_sync` 时会跳过所有名为 `_assets` 的目录组件，清单和二进制都不会被当作对话摄入。
- **原生 JSON 事实源**：为防 Markdown 派生层丢字段，每个会话会额外保存 adapter 详情接口返回的完整 JSON 到 `_sync\<平台>\_raw\<会话ID>.json`；ChatGPT 对应 `/backend-api/conversation/<id>` 的完整响应体，保留 `mapping`、工具调用、附件指针、metadata 和分支结构。Markdown 仅用于 deja 检索，raw JSON 才是恢复/迁移用的事实源。raw 和 Markdown 一起写入；raw 失败则本条重试，不会留下“只有 MD”的假成功。升级到新版后会自动为已有登记会话补拉一次原生 JSON；转换器跳过 `_raw` 目录，不会摄入 deja。
- **附件保全细节**：附件下载沿用 `chatgpt-degrade-checker` 已验证的策略：发现引用后立即下载/校验/落盘（不是只建 manifest）；同站请求带 adapter 的 Bearer token 和 `oai-device-id`；从当前页面 DOM 的 `img/source/a` 里 recovery estuary 直链；同一引用的多个 manifest 条目共享一次下载结果。旧版“空 manifest/只有 discovered 状态”的会话会在原生 JSON 补齐后自动补扫修复。
- **ChatGPT 归档与项目补扫**：每 24 小时补扫一次归档会话和项目空间会话（首次在索引里没有补扫时间时立即执行），与主增量队列共用待办但不移动主增量锚点；补扫时间分别记在 `_sync\openai\_sync_index.json` 的 `lastArchivedScanAt`、`lastProjectScanAt`。项目会话在待办快照里带 `source: project:<id>`。
- **重置起点(重导)**：面板里「重置起点(重导)」删锚点并清该平台的 `_sync_index.json` 与 `_failed\`，下一轮按新起点重拉；因为转换器按 URL 会话 ID + 内容去重，重导在 deja 里是零增量（repair 语义）。

## CI / 自动更新

- `version.json` 记录上游版本和本仓发布版本（如 `1.25.2`）；`vendor/afterchat.user.js` 是可复现构建的上游快照。
- GitHub Actions：`upstream` 工作流每 3 小时拉取 AfterChat 上游 raw 快照比对；上游版本或内容有变化就更新 `vendor/` 快照、**发布版本取上游 patch + 1**（如上游 `1.25.1` → 发布 `1.25.2`），先构建校验再推 commit + `v<release>` tag，由 `release` 工作流构建、校验并创建 Release。遇到 rebase 冲突或 tag 已存在会直接报错，不静默覆盖。推 tag 或手动触发也能构建发版。
- Release 里固定资产名 `afterchat-autosync.user.js`，因此 userscript 的 `@updateURL` / `@downloadURL` 可用 latest-release 稳定地址自动升级。
- **扩展检查更新**：MV3 扩展每 6 小时查一次 GitHub Release，发现新版显示角标与控制台提醒；但手动加载的扩展不会被浏览器自动更新，仍需按 [INSTALL.md](INSTALL.md#更新扩展) 手动换文件。
- 本地校验：`python tools/verify_autosync.py --base .`。

## 查询

- `deja "关键词"` — 全局搜（Gemini/Grok 原生来源 + Amp 槽位里的其余 28 个平台，标题带 `[平台名]`）
- `deja --harness amp "…"` — 只搜 Amp 槽位的 28 个网页平台
- `deja --harness gemini "…"` — 只搜 Gemini
- `deja --harness grok "…"` — 只搜 Grok

## 注意事项 / 已知边界

- `setx` 设置的 `DEJA_*_ROOT` 对**已开着的**终端不生效——老终端里手动跑 `deja` 前先 `$env:DEJA_GEMINI_ROOT="C:\Users\SsuJo_\Documents\GitHub\afterchat-autosync\gemini-home"` 等三行（sync.cmd 内部已带）。**新开终端无此问题。**
- Gemini 官方 Takeout 是活动日志：多数条目只有“提问 + 回复”各一条，追问轮次的用户原文常缺失（标题取首条提问），个别纯图片提问记为 `[图片 N 张]`——这是 Google 导出的固有限制，AfterChat 同步的 md 补齐后有完整对话。
- 云盘挂载的 `G:\我的云端硬盘\Takeout` 现在只在 `--with-takeout` 时扫，用文件大小+mtime 做指纹（不整份重读 350MB zip）。
- 手动重新转换所有输入（忽略处理记录）：`python chat2deja.py --force`；处理记录会在每次运行后自动去重压缩。`--with-downloads` / `--with-takeout` 分别临时加上 Downloads / `G:\我的云端硬盘\Takeout` 扫描根，用于一次性回填。查看全部选项：`python chat2deja.py --help`（不写盘）。
- Grok 官方导出中 AI 消息的 create_time 缺失时按顺序排在用户消息后，排序可能略粗。
- 非同步目录下的散装 Markdown 不按对话摄入（避免误吞剪藏等无关文件）；`_sync\<平台>\` 里的 md 才有效。
- amp-threads 里 conversation_id 重复的文件名会被 sanitize 截断——如遇极端重名冲突，文件会覆盖（平台 id 均 uuid 或 URL 哈希，实际不会撞）。

## 撤销 / 卸载

```powershell
# 停自动任务
Unregister-ScheduledTask -TaskName "deja-chat-sync","deja-chat-sync-noon" -Confirm:$false
# 从索引移除全部导入对话
deja forget --harness amp --all; deja forget --harness gemini --all; deja forget --harness grok --all
# 删数据
Remove-Item -Recurse -Force C:\Users\SsuJo_\Documents\GitHub\afterchat-autosync
# 清环境变量
[Environment]::SetEnvironmentVariable("DEJA_AMP_ROOT",$null,"User")  # gemini/grok 同理
```
