# AGENTS.md — afterchat-autosync

本仓库把 29 个网页平台的对话增量同步到本地 `_sync/`，再经 `chat2deja.py` 转成 deja 可索引格式。两种交付物共用同一份同步模块：**油猴脚本**和 **MV3 浏览器扩展**。

## 仓库地图

| 路径 | 角色 | 是否手写 |
|---|---|---|
| `vendor/afterchat.user.js` | 上游 AfterChat 脚本快照，可复现构建的输入 | 否：由 `tools/sync_upstream.py` 生成 |
| `tools/ac-sync.module.js` | 同步逻辑事实源（平台、队列、重试、桥接） | 是 |
| `tools/ac-assets.module.js` | ChatGPT 附件发现/下载/校验 sidecar | 是 |
| `tools/patch_afterchat.py` | 把模块注入上游，产出 `dist/afterchat-autosync.user.js` | 是 |
| `tools/build_extension.py` | 复制 dist 到扩展并同步 manifest 版本 | 是 |
| `tools/verify_autosync.py` | 静态验收 + 构建一致性检查 | 是 |
| `tools/test_extension_bridge.mjs` | 扩展桥接端到端测试 | 是 |
| `extension/background.js` | MV3 service worker：消息路由、更新检查、通知/角标 | 是 |
| `extension/offscreen.js` / `offscreen.html` | 真正持有目录句柄并执行 File System Access | 是 |
| `extension/console.js` / `console.html` | 工具栏控制台：目录、最近聊天、平台状态、更新提醒 | 是 |
| `extension/page-bridge.js` / `content-bridge.js` | MAIN world 与 ISOLATED world 消息桥 | 是 |
| `extension/manifest.json` | Chrome/Edge 扩展清单，版本取 `version.json.release` 的纯数字核心 | 是 |
| `extension/patched.user.js` | 构建产物，**禁止手改** | 否 |
| `dist/afterchat-autosync.user.js` | 构建产物，**禁止手改** | 否 |
| `chat2deja.py` / `sync.cmd` | 转换器与计划任务入口 | 是 |
| `INSTALL.md` | 安装/更新指南：手动 + AI Agent、油猴 + 扩展 | 是 |
| `README.md` / `AUTOMATION.md` | 总说明与自动化约定 | 是 |
| `REUSE_FROM_DEGRADE_CHECKER.md` | 旧项目迁移审计，**明确排除了不迁移项** | 是 |

**永不提交**：`_inbox/`、`_state/`、`_sync/`、`amp-threads/`、`gemini-home/`、`grok-home/` 里的真实对话数据；构建缓存 `dist/`、`__pycache__/`、`*.log`、`extension/patched.user.js`、根目录 `afterchat-autosync.user.js`。这些都已在 `.gitignore` 中。

## 构建与验收

Windows 上用 PowerShell，Python 走 `uv run python -X utf8`。发版/改版本前先跑：

```powershell
$v = (Get-Content version.json -Raw | ConvertFrom-Json).release
$tag = $v.Split('-')[-1]
uv run python -X utf8 tools/patch_afterchat.py --version-tag $tag
uv run python -X utf8 tools/build_extension.py --sync-version
uv run python -X utf8 tools/verify_autosync.py --base .
node --check extension/background.js
node --check extension/console.js
node --check extension/content-bridge.js
node --check extension/page-bridge.js
node --check tools/ac-sync.module.js
node --check dist/afterchat-autosync.user.js
node tools/test_extension_bridge.mjs
```

`verify_autosync.py` 是 CI 门禁，新增扩展权限、文件、文档或构建步骤时同步补断言，别让本地绿、CI 红。

## 版本与发版约定

- `version.json.upstream`：上游 AfterChat 版本；`version.json.release`：本仓发布版本。
- **发布版本 = 上游 patch + 1**（`1.25.1 → 1.25.2`），由 `tools/sync_upstream.py:release_from_upstream()` 计算；不再使用 `-acN` 后缀。tag 必须严格等于 `v<release>`，否则 `release.yml` 校验失败。
- `--version-tag` 传完整版本号；`patch_afterchat.py` 幂等写入 `@version`。`verify_autosync.py` 同时接受纯数字和 `-acN`（兼容旧产物）。
- `build_extension.py --sync-version` 把 `release` 的数字核心写进 manifest；Chrome 扩展版本不接受后缀。
- 三种发版触发：推 `v*` tag；`workflow_dispatch`（`release: true`）；`upstream` 工作流检测到上游变更自动 commit + tag + push。
- `upstream.yml` 在 commit 前跑完整构建校验；rebase 冲突或 tag 已存在时**直接报错 exit 1**，不静默跳过。
- **发版（改版本号、推分支/tag、创建 Release、写发布说明正文）必须先取得用户明确确认**。代码任务验证通过后可以本地英文 commit；默认不 push、不打 tag、不建 Release。
- `upstream` 机器人 commit 可能和本地提交抢线；遇到分叉先 rebase，保留用户已有改动。只有用户明确要求时才删除/重建 Release 或强推 tag。
- 重发同名版本前，先确认远端 tag/Release 是否存在；GitHub 不允许同名 tag 重复建 Release，必要时先经用户确认再删旧 Release/tag。

## CI / PR

- `.github/workflows/upstream.yml`：每 3 小时拉上游 raw，变化时更新 vendor/version、构建校验、打 `v<上游 patch+1>` tag；冲突或 tag 已存在直接报错。
- `.github/workflows/release.yml`：tag 触发，构建油猴 + 扩展 zip，静态校验，上传 artifact，创建 Release。释放资产固定文件名：`afterchat-autosync.user.js`、`afterchat-autosync-extension-<version>.zip`。
- `.github/workflows/auto-pr.yml`：`feat/**`、`fix/**`、`chore/**`、`refactor/**`、`docs/**` 分支 push 后自动验收、建/刷新 draft PR、自动审查；失败时开 `bug` + `automation` issue。PR 需 `ready-for-review` 标签才转 ready；合并后删源分支。
- 不要在 `main` 上直接堆未完成改动；独立任务用上述前缀分支。

## 浏览器扩展行为

- 扩展不进商店；安装在 `edge://extensions` / `chrome://extensions` 的「加载解压缩的扩展」，目录是解压后的 `extension/`。
- 手动加载的扩展**不会被浏览器静默更新**。扩展内的更新检查只做提醒（GitHub Releases API + `alarms` + `notifications` + 角标），仍需按 `INSTALL.md` 手动换文件后点「重新加载」。
- 目录句柄存在扩展自己的 IndexedDB（`acSyncExtDb/handles/root`），由 offscreen 文档执行文件读写；service worker 不稳定持有句柄。改动文件桥时保留这个边界。
- 控制台只读查看；不要加「一键全开」或写对话到网站的能力。
- 油猴模式目录句柄按站点隔离，29 个站点各选一次；这是浏览器规则，别试图跨源传句柄。

## 迁移边界（来自 REUSE_FROM_DEGRADE_CHECKER.md）

不迁移旧 `chatgpt-degrade-checker` 的 ZIP 备份浏览、原生页面拦截、备份历史查看、多账号 ZIP/账号菜单、全局 fetch hook、2 秒轮询。只吸收数据保全/API 稳健性增强：附件 sidecar、原生 JSON、`Retry-After`、错误分类、归档/项目补扫、安全文件名。任何改动不得恢复被排除能力。

## 本机环境（用户全局约定摘要）

- 网络优先走系统代理 `http://127.0.0.1:7897`；GitHub 操作优先 `gh` / `gh release download`。
- Windows 上显式使用 PowerShell；不要把 PowerShell 语法交给 bash/WSL。
- 临时目录用 `D:\T`。`D:\env` 是工具链中心；本项目通过 junction 使用 `.venv`，不要删。
- 执行 git 前单独确认仓库根：`git rev-parse --show-toplevel` 与预期一致再继续。
- 提交前检查 `git status`，保留用户已有的无关改动。
