# AfterChat AutoSync 安装与更新指南

本仓库提供两种形态，**二选一，不要同时启用**：

| 形态 | 优点 | 局限 |
|---|---|---|
| **MV3 浏览器扩展**（推荐） | 全站只需要选一次同步目录；带控制台；能检查更新提醒 | 不进商店，需要手动加载 / 手动更新 |
| **油猴脚本** | 从 GitHub Release 安装后可自动更新 | 每个站点都要单独选一次目录；没有控制台 |

下面的 `vX.Y.Z` 指 [GitHub Releases](https://github.com/SsuJojo/afterchat-autosync/releases) 里的版本号，最新一版始终在 `releases/latest`。

---

## 一、手动安装

### 1. MV3 浏览器扩展（推荐）

适合 Edge / Chrome（Chromium 系）。

1. 打开 <https://github.com/SsuJojo/afterchat-autosync/releases/latest>。
2. 下载附件 `afterchat-autosync-extension-<版本>.zip`。
3. 解压到一个**固定目录**，例如：
   - Windows：`C:\Users\<你的用户名>\afterchat-autosync-extension\`
   - 解压后应能直接看到 `manifest.json`、`background.js`、`console.html` 等文件。
4. 打开浏览器扩展管理页：
   - Edge：`edge://extensions`
   - Chrome：`chrome://extensions`
5. 打开右上角 **开发人员模式**。
6. 点 **加载解压缩的扩展**，选择第 3 步的解压目录（就是含 `manifest.json` 的那层）。
7. 工具栏出现 **AfterChat AutoSync Console** 图标即安装成功。

**首次使用**：

1. 点工具栏图标打开控制台。
2. 点 **选择/更换目录**，选一个专门存放同步内容的文件夹（建议空目录）。
3. 刷新任意已适配站点（ChatGPT、Grok、Gemini、DeepSeek 等 29 个），在 AfterChat 的 `⇅` 面板里点 **开启自动同步**。
4. 目录句柄存在扩展自己的 IndexedDB（`acSyncExtDb/handles/root`），29 个站点共用，不用重复选。
5. 想换目录：控制台点 **选择/更换目录**；换完刷新已打开的聊天页。

> 注意：扩展目录不能删。浏览器每次启动会从该目录读取文件；删了扩展就失效。

### 2. 油猴脚本

1. 浏览器安装 [Tampermonkey](https://www.tampermonkey.net/) 或 Violentmonkey。
2. 打开 <https://github.com/SsuJojo/afterchat-autosync/releases/latest>。
3. 点击附件 `afterchat-autosync.user.js`，Tampermonkey 会拦截并弹出安装页。
4. 点 **安装**。脚本内部已写 `@updateURL` / `@downloadURL`，指向 latest Release 的固定资产名，之后 Tampermonkey 会按自己的节奏自动升级。
5. 打开任意已适配站点，在 `⇅` 面板点 **开启自动同步**，选目录。

> 油猴模式下目录句柄按站点隔离。29 个站点需要各选一次目录；重启浏览器后可能要再点一次「立即同步」完成授权。想只选一次目录，用上面的 MV3 扩展。

---

## 二、让 AI Agent 安装

把下面整段复制给你用的 AI Agent（Codex / Claude Code / DSH / Cursor 等），它会按步骤下载、解压并给出加载路径。Agent 可以完成下载和解压，但**最后一步"加载扩展"必须在浏览器里点**，无法由 Agent 代劳。

```text
请帮我安装 AfterChat AutoSync 的浏览器扩展（MV3 版），按下面步骤做：

1. 用 gh 或 Invoke-WebRequest 获取 GitHub 仓库 SsuJojo/afterchat-autosync 的
   latest Release 信息，找到以 afterchat-autosync-extension- 开头、以 .zip 结尾的附件。
2. 下载这个 zip 到 C:\Users\<我的用户名>\afterchat-autosync-extension\downloads\。
3. 解压到 C:\Users\<我的用户名>\afterchat-autosync-extension\current\，
   确保该目录下直接有 manifest.json（不要多套一层文件夹）。
4. 如果 current 目录已存在旧版本，先把旧目录改名为 current.bak-<日期> 备份，再解压新版。
5. 打印 manifest.json 里的 version 字段，确认版本号。
6. 告诉我下一步要在浏览器里怎么加载（edge://extensions 或 chrome://extensions
   → 开发人员模式 → 加载解压缩的扩展 → 选 current 目录）。

注意：不要帮我点浏览器里的任何按钮，也不要执行安装脚本，只做下载、解压和路径确认。
```

Agent 做完第 5 步后，你手动做第 6 步即可。若想让 Agent 之后帮你升级，把"更新"一节里的步骤发给它。

---

## 三、更新扩展

### 自动提醒（已内置）

扩展现在会自己检查新版本：

- 每 **6 小时**自动查一次 GitHub Release；安装时和 service worker 唤醒时也会查。
- 发现新版本时：
  - 工具栏图标出现红色「新」角标；
  - 弹出一条系统通知；
  - 点开控制台能看到「发现新版本 vX.Y.Z」卡片。
- 手动检查：打开控制台 → 版本区点 **检查更新**。
- 卡片里有三个入口：**查看更新方法**（本文档）、**Release 页面**、**下载扩展 zip**（直接下载最新版附件）。
- 不想看可点 **忽略**，角标会消失；下次版本再变化时仍会提醒。

> 提醒只是提醒。**手动加载的扩展不会被浏览器静默更新**，必须按下面步骤换文件。

### 手动更新步骤（MV3 扩展）

1. 先备份旧版本目录，例如把
   `C:\Users\<你的用户名>\afterchat-autosync-extension\current\`
   改名为 `current.bak-20261130`。
2. 从扩展控制台的 **下载扩展 zip** 链接（或 [Releases 页面](https://github.com/SsuJojo/afterchat-autosync/releases/latest)）下载最新版 zip。
3. 解压到原来的 `current\` 路径，确保该目录下**直接**有 `manifest.json`。
4. 打开 `edge://extensions` / `chrome://extensions`，找到 **AfterChat AutoSync Console**，点 **重新加载**。
   - 如果报错，先确认扩展目录路径没变、manifest.json 在正确层级，再重试。
5. 打开控制台，确认「当前扩展版本」已经是新版本号。
6. 同步目录句柄存在浏览器 IndexedDB 里，**更新扩展不会丢**，不用重新选目录；但刷新已打开的聊天页让新的内容脚本生效。

### 让 AI Agent 更新扩展

```text
请帮我更新 AfterChat AutoSync 浏览器扩展：

1. 读取 C:\Users\<我的用户名>\afterchat-autosync-extension\current\manifest.json
   里的当前版本号。
2. 用 gh api repos/SsuJojo/afterchat-autosync/releases/latest 查最新 tag_name。
3. 如果最新 tag 的版本号高于当前版本：
   - 把 current 目录改名为 current.bak-<今天日期> 备份；
   - 下载 latest Release 里 afterchat-autosync-extension-*.zip 附件；
   - 解压到 current 目录，确保 manifest.json 在该目录根层；
   - 打印新旧版本号和解压后的目录路径。
4. 如果已是最新，直接告诉我无需更新。
5. 最后提醒我去浏览器扩展页点"重新加载"。

不要替我点浏览器按钮，也不要删除备份目录。
```

### 油猴脚本更新

- **自动**：Tampermonkey 按 `@updateURL` 检查 latest Release，发现新版会自动装。可在 Tampermonkey  dashboard 里手动点「立即检查更新」。
- **手动**：从 [Releases 页面](https://github.com/SsuJojo/afterchat-autosync/releases/latest) 打开 `afterchat-autosync.user.js` 附件，Tampermonkey 会提示覆盖安装。
- 同名同 namespace，覆盖不会丢同步目录句柄和 `_sync_index.json` 锚点。

---

## 四、验证安装是否成功

1. 扩展图标出现在工具栏；点开控制台能显示「当前扩展版本」和同步目录名。
2. 打开 ChatGPT / Grok 等站点，右下角 AfterChat 面板出现 `⇅` 小圆钮。
3. 点 `⇅` → 开启自动同步 → 选目录；等一轮后控制台「最近聊天」出现文件。
4. 检查 `_sync\<平台>\` 目录下是否生成 `.md` 文件。

---

## 五、常见问题

**Q：控制台一直显示"更新检查失败"？**
A：扩展需要访问 `api.github.com`。如果你所在网络访问 GitHub 受限，属正常现象；同步功能不受影响，照样能用。可以稍后点「检查更新」重试。

**Q：点了"重新加载"还是旧版本？**
A：确认浏览器加载的是你刚更新的那个目录（`current\`），不是备份目录或旧路径。可在 `chrome://extensions` 里点扩展卡片上的「详细信息」查看实际路径。

**Q：更新后发现要重新选目录？**
A：正常情况下不会。目录句柄按扩展 ID 存在 IndexedDB；只要还是同一个浏览器、同一个扩展目录（ID 不变），句柄就还在。若浏览器 profile 被重置才会丢。

**Q：油猴和扩展能不能同时装？**
A：不能。会出现两套 `⇅` UI 和两个调度器，重复同步。二选一。

**Q：一定要发到 Chrome 商店吗？**
A：不用。油猴脚本从 GitHub Release 自动更新；MV3 扩展靠内置的检查更新提醒 + 手动换目录文件，不需要商店。只有想要"无感自动更新"的扩展体验时才需要上架商店。
