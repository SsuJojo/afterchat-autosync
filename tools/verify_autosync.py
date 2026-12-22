# -*- coding: utf-8 -*-
"""静态验收：AfterChat AutoSync 交付物。不联网、不改文件。"""
import argparse
import json
import os
import re
import sys
from pathlib import Path

DEFAULT_BASE = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description="AfterChat AutoSync 静态验收")
parser.add_argument("--base", default=str(DEFAULT_BASE), help="项目根目录，默认为本脚本所在仓库")
args = parser.parse_args()

BASE = os.path.abspath(args.base)
TOOLS = os.path.join(BASE, "tools")
MODULE = os.path.join(TOOLS, "ac-sync.module.js")
ASSET_MODULE = os.path.join(TOOLS, "ac-assets.module.js")
PATCH = os.path.join(TOOLS, "patch_afterchat.py")
OUT = os.path.join(BASE, "dist", "afterchat-autosync.user.js")
BUILD_EXT = os.path.join(TOOLS, "build_extension.py")
EXT_DIR = os.path.join(BASE, "extension")
EXT_MANIFEST = os.path.join(EXT_DIR, "manifest.json")
EXT_BACKGROUND = os.path.join(EXT_DIR, "background.js")
EXT_OFFSCREEN = os.path.join(EXT_DIR, "offscreen.html")
EXT_OFFSCREEN_JS = os.path.join(EXT_DIR, "offscreen.js")
EXT_PAGE_BRIDGE = os.path.join(EXT_DIR, "page-bridge.js")
EXT_CONTENT_BRIDGE = os.path.join(EXT_DIR, "content-bridge.js")
EXT_BUNDLE = os.path.join(EXT_DIR, "patched.user.js")
EXT_CONSOLE = os.path.join(EXT_DIR, "console.html")
CONVERTER = os.path.join(BASE, "chat2deja.py")
README = os.path.join(BASE, "README.md")
VERSION_FILE = os.path.join(BASE, "version.json")

failed = []


def check(name, ok, detail=""):
    print(("PASS " if ok else "FAIL ") + name + (("  -- " + detail) if detail else ""))
    if not ok:
        failed.append(name)


def text(path):
    if not os.path.isfile(path):
        return None
    with open(path, "r", encoding="utf-8-sig", errors="replace") as f:
        return f.read()


check("module exists", os.path.isfile(MODULE))
check("asset module exists", os.path.isfile(ASSET_MODULE))
check("patch script exists", os.path.isfile(PATCH))
check("converter exists", os.path.isfile(CONVERTER))
check("README exists", os.path.isfile(README))

mod = text(MODULE) or ""
assets_mod = text(ASSET_MODULE) or ""
if mod:
    check("module: no IIFE wrapper", not re.search(r"^\s*\(\s*function\s*\(", mod, re.M))
    check("module: no module.exports", "module.exports" not in mod)
    # 顶层 return 检测：按花括号深度判断（模块整体缩进 2 空格且无 IIFE 包裹）
    depth = 0
    top_return = False
    for _line in mod.splitlines():
        _code = _line.split("//")[0]
        if depth <= 0 and re.search(r"\breturn\b", _code):
            top_return = True
        depth += _code.count("{") - _code.count("}")
    check("module: no top-level return", not top_return)
    all_platforms = [
        "m365", "copilot", "ima", "zai", "chatglm", "duck", "pplx",
        "deepseek", "qwen", "qianwen", "yuanbao", "hunyuan", "kimi",
        "doubao", "minimax", "aistudio", "openai", "grok", "grokcom",
        "gemini", "gaim", "arena", "mistral", "sakana", "claude",
        "poe", "monica", "stepfun", "stepfunchat",
    ]
    check("module: all 29 platforms enabled",
          all(("'" + p + "'") in mod for p in all_platforms))
    check("module: FSA directory picker", "showDirectoryPicker" in mod)
    check("module: permission query", "queryPermission" in mod and "requestPermission" in mod)
    check("module: IndexedDB handle store", "indexedDB" in mod and "acSyncDb" in mod)
    check("module: own anchor key", "ac-sync-anchor-" in mod)
    check("module: no writes to AfterChat anchor",
          not re.search(r"m365-export-anchor-[^'\"]*['\"][^)]*setItem", mod))
    check("module: read-only (no conversation creation APIs)",
          not re.search(r"createConversation|newConversation|sendChatMessage|conversation/create", mod, re.I))
    check("module: retries/failure log", "_failed" in mod and "lastError" in mod)
    check("module: scheduler 10min + boot", bool(re.search(
        r"AC_SYNC_BASE_INTERVAL\s*=\s*10\s*\*\s*60\s*\*\s*1000", mod)) and bool(re.search(
        r"AC_SYNC_BOOT_DELAY\s*=\s*15\s*\*\s*1000", mod)))
    check("module: single-flight lock", bool(re.search(r"syncing|inFlight|running", mod, re.I)))
    check("module: diagnostics hook", "__AC_SYNC__" in mod)
    check("module: stable picker id",
          "AC_SYNC_PICKER_ID" in mod and "showDirectoryPicker({ id: AC_SYNC_PICKER_ID" in mod)
    check("module: explicit select-directory action", "acSyncSelectDirectory" in mod and "选择目录" in mod)
    check("module: enable accepts reusable handle", "async function acSyncEnableSync(handle)" in mod)
    check("module: rebind forces fresh picker", bool(re.search(
        r"async function acSyncChangeDirectory\(\)[\s\S]{0,200}acSyncPickDirectory", mod)))
    check("module: extension bridge fallback", "acSyncExtCall" in mod and "acSyncExtensionMode" in mod)
    check("module: extension handle proxies track parent directories",
          "class AcSyncExtFileHandle" in mod and
          "class AcSyncExtDirectoryHandle" in mod and
          "this.__parent = parent" in mod and
          "new AcSyncExtFileHandle(name, this)" in mod and
          "new AcSyncExtDirectoryHandle(name, [...this.__path, name], this)" in mod)
    check("module: extension bridge forwards __error responses",
          "if (response && response.__error)" in mod)
    check("module: extension root refresh", "acSyncRefreshExtRoot" in mod and "__acSyncExtRootChanged" in mod)
    check("module: structured error classification", "acSyncErrorInfo" in mod and "lastErrorKind" in mod)
    check("module: Retry-After parsing", "acSyncParseRetryAfterMs" in mod)
    check("module: ChatGPT asset sidecar", "_assets" in mod and "__AC_ASSETS__" in mod)
    check("module: raw JSON sidecar", "AC_SYNC_RAW_DIR = '_raw'" in mod and "acSyncWriteRawJson" in mod and "acSyncBackfillRaw" in mod)
    check("module: ChatGPT asset bytes", "acSyncWriteBytes" in mod and "writeBytes" in mod)
    check("module: archived scan field", "lastArchivedScanAt" in mod)
    check("module: project scan field", "lastProjectScanAt" in mod and "project:" in mod)
    check("module: upstream-safe adapter wrapping", "acSyncWrapOpenAiAdapter" in mod)
    check("module: Gemini full-turn cursor paging",
          "acSyncWrapGeminiAdapter" in mod
          and "hNvQHb" in mod
          and "acSyncDetailCursor" in mod
          and "fullTurnRepaired" in mod
          and "acSyncRepairFullTurns" in mod
          and "allTurns.length]" not in mod)
    check(
        "module: filesystem-safe filenames",
        "acSyncSanitizeFsName" in mod
        and r"\ud800-\udfff" in mod
        and "acSyncSanitizeFsName(upstreamFilename" in mod,
    )
    check("module: round-level lastErrorKind scope", "let lastErrorKind = null;\n    while (index.pendingConversationIds" in mod)
    check("module: archived URLSearchParams rewrite",
          "searchParams.set('is_archived'" in mod and "/backend-api/conversations" in mod)
    check("asset module: reference discovery", "discoverReferences" in assets_mod)
    check("asset module: URL redaction", "redactUrl" in assets_mod)
    check("asset module: manifest", "createManifest" in assets_mod and "applyManifest" in assets_mod)
    check("asset module: binary fetch and validation",
          "fetchAsset" in assets_mod and "validateAssetBytes" in assets_mod and "detectAssetFormat" in assets_mod)
    check("asset module: DOM estuary URL recovery", "collectDomAssetUrls" in assets_mod)

patch = text(PATCH) or ""
if patch:
    for flag in ("--source-file", "--source-url", "--module", "--out", "--version-tag", "--check"):
        check("patch CLI " + flag, flag in patch)
    check("patch: injection markers", "AC-SYNC BEGIN" in patch and "AC-SYNC END" in patch)
    check("patch: anchor detection", "try { initialize(); } catch {}" in patch)
    check("patch: version bump", "@version" in patch)
    check("patch: idempotent replace", bool(re.search(r"replace|find|index", patch, re.I)))

cv = text(CONVERTER) or ""
if cv:
    check("converter: SYNC root", re.search(r"^SYNC\s*=\s*os\.path\.join\(BASE,\s*[\"']_sync[\"']\)", cv, re.M) is not None)
    check("converter: --with-downloads", "--with-downloads" in cv)
    check("converter: --with-takeout", "--with-takeout" in cv)
    check("converter: skips _failed", "_failed" in cv)
    check("converter: skips _assets", '"_assets"' in cv)
    check("converter: skips _raw sidecar", '"_raw"' in cv)
    check("converter: recursive walk", "os.walk" in cv)
    check("converter: --force preserved", "--force" in cv)
    check("converter: platform hint from _sync", "platform_hint" in cv and "WEB_PLATFORM_NAMES" in cv)
    check("converter: generic Web -> Amp fallback",
          'WRITER.add("amp", conv_id, label, url, msgs)' in cv)
    check("converter: every AfterChat md gets a route",
          "platform_hint or platform_from_url(url) or \"web\"" in cv and
          "n = 1 if which else 0" in cv)

rd = text(README) or ""
if rd:
    check("README: AutoSync section", "AfterChat AutoSync" in rd)
    check("README: optional directory", "选目录" in rd or "自选" in rd)
    check("README: no daily Downloads scan", "--with-downloads" in rd)
    check("README: all-platform scope", "29 个" in rd and "全面" in rd)
    check("README: extension console", "MV3 扩展" in rd and "控制台" in rd)
    check("README: install guide link", "INSTALL.md" in rd and "AI Agent" in rd)
    install_doc = text(os.path.join(BASE, "INSTALL.md")) or ""
    check("INSTALL: manual install", "手动安装" in install_doc and "加载解压缩的扩展" in install_doc)
    check("INSTALL: AI agent install", "AI Agent" in install_doc)
    check("INSTALL: update steps", "更新扩展" in install_doc and "重新加载" in install_doc)

if os.path.isfile(OUT):
    out = text(OUT) or ""
    check("built: one BEGIN marker", out.count("AC-SYNC BEGIN") == 1, str(out.count("AC-SYNC BEGIN")))
    check("built: one END marker", out.count("AC-SYNC END") == 1, str(out.count("AC-SYNC END")))
    check("built: release version", bool(re.search(r"// @version\s+\d+(?:\.\d+){1,3}(?:-ac\d+)?\s*$", out, re.M | re.I)))
    check("built: auto update metadata", "@updateURL" in out and "@downloadURL" in out)
    check("built: contains module", "showDirectoryPicker" in out)
    check("built: stable picker id", "AC_SYNC_PICKER_ID" in out)
else:
    print("SKIP built userscript checks (not generated yet)")

# ---- MV3 extension ----
if os.path.isfile(BUILD_EXT):
    be = text(BUILD_EXT) or ""
    check("extension: build script", "build_extension.py" in be and "--check" in be)

for label, path in (
    ("manifest", EXT_MANIFEST),
    ("background", EXT_BACKGROUND),
    ("offscreen document", EXT_OFFSCREEN),
    ("offscreen file host", EXT_OFFSCREEN_JS),
    ("page bridge", EXT_PAGE_BRIDGE),
    ("content bridge", EXT_CONTENT_BRIDGE),
    ("console", EXT_CONSOLE),
):
    check("extension: " + label + " exists", os.path.isfile(path))

if os.path.isfile(EXT_MANIFEST):
    mf = text(EXT_MANIFEST) or ""
    try:
        m = json.loads(mf)
        check("extension: MV3", m.get("manifest_version") == 3)
        check("extension: offscreen permission", "offscreen" in m.get("permissions", []))
        check("extension: update-check permissions",
              "alarms" in m.get("permissions", []) and
              "notifications" in m.get("permissions", []))
        check("extension: GitHub API host permission",
              "https://api.github.com/*" in m.get("host_permissions", []))
        try:
            release = json.loads(text(VERSION_FILE) or "{}").get("release")
        except Exception:
            release = None
        extension_version = release.split("-", 1)[0] if release else None
        check("extension: Chrome-valid version matches release core",
              bool(re.fullmatch(r"\d+(?:\.\d+){0,3}", str(m.get("version", "")))) and
              m.get("version") == extension_version,
              f"manifest={m.get('version')} release={release}")
        check("extension: MAIN world bridge", any(
            s.get("world") == "MAIN" and s.get("js") == ["page-bridge.js"]
            for s in m.get("content_scripts", [])))
        check("extension: MAIN world bundle", any(
            s.get("world") == "MAIN" and s.get("js") == ["patched.user.js"]
            for s in m.get("content_scripts", [])))
        check("extension: 29 host permissions", len(m.get("host_permissions", [])) >= 29)
    except Exception as e:
        check("extension: manifest parses", False, str(e))

for label, path, needles in (
    ("background routes to offscreen", EXT_BACKGROUND,
      ("chrome.offscreen.createDocument", "documentUrls", "__acSyncOffscreen", "callOffscreen")),
    ("offscreen holds handle", EXT_OFFSCREEN_JS,
     ("acSyncExtDb", "getRoot", "createWritable", "listChats")),
    ("offscreen router keeps channel open", EXT_OFFSCREEN_JS,
      ("sendResponse({ __error:", "return true;")),
    ("offscreen supports binary writes", EXT_OFFSCREEN_JS,
      ("args.base64", "new Uint8Array")),
    ("page bridge API", EXT_PAGE_BRIDGE, ("__AC_SYNC_EXT_CALL__", "__acSyncExtReq")),
    ("content bridge relay", EXT_CONTENT_BRIDGE, ("chrome.runtime.sendMessage", "__acSyncExtRootChanged")),
    ("background update check", EXT_BACKGROUND,
      ("releases/latest", "chrome.alarms.create", "setBadgeText", "getUpdateState", "checkUpdate")),
    ("console update UI", os.path.join(EXT_DIR, "console.js"),
      ("getUpdateState", "checkUpdateBtn", "发现新版本", "查看更新方法")),
):
    body = text(path) or ""
    check("extension: " + label, all(n in body for n in needles))

if os.path.isfile(OUT) and os.path.isfile(EXT_BUNDLE):
    check("extension: bundle matches dist", text(EXT_BUNDLE) == text(OUT))

print("\n%d check(s) failed" % len(failed))
sys.exit(1 if failed else 0)
