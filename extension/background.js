/*
 * background.js — MV3 service worker.
 * File System Access handles are not dependable inside a service worker, so
 * this worker only routes bridge requests to the hidden offscreen document.
 */
'use strict';

var OFFSCREEN_DOCUMENT_PATH = 'offscreen.html';
var creatingOffscreen = null;

/* ------------------------------------------------------------------ */
/* Update check                                                        */
/* ------------------------------------------------------------------ */
// 手动加载的扩展不会被浏览器自动更新；这里只做"提醒"，不自动下载安装。
var UPDATE_REPO = 'SsuJojo/afterchat-autosync';
var UPDATE_API = 'https://api.github.com/repos/' + UPDATE_REPO + '/releases/latest';
var UPDATE_PAGE = 'https://github.com/' + UPDATE_REPO + '/releases/latest';
var UPDATE_GUIDE = 'https://github.com/' + UPDATE_REPO + '/blob/main/INSTALL.md#更新扩展';
var UPDATE_ALARM = 'acSyncUpdateCheck';
var UPDATE_CHECK_MINUTES = 360; // 6 小时
var UPDATE_STORE_KEY = 'updateCheck';

function parseVersion(value) {
  var m = String(value || '').trim().match(/^v?(\d+)\.(\d+)\.(\d+)(?:-ac(\d+))?$/i);
  if (!m) return null;
  return {
    major: parseInt(m[1], 10),
    minor: parseInt(m[2], 10),
    patch: parseInt(m[3], 10),
    ac: m[4] ? parseInt(m[4], 10) : 0,
  };
}

function compareVersion(a, b) {
  if (!a || !b) return 0;
  var keys = ['major', 'minor', 'patch', 'ac'];
  for (var i = 0; i < keys.length; i += 1) {
    if (a[keys[i]] > b[keys[i]]) return 1;
    if (a[keys[i]] < b[keys[i]]) return -1;
  }
  return 0;
}

function currentVersion() {
  return parseVersion(chrome.runtime.getManifest().version);
}

async function fetchLatestRelease() {
  var response = await fetch(UPDATE_API, {
    headers: { Accept: 'application/vnd.github+json' },
    cache: 'no-store',
  });
  if (!response.ok) throw new Error('GitHub API 返回 ' + response.status);
  var data = await response.json();
  var tag = String(data.tag_name || '').trim();
  var latest = parseVersion(tag);
  if (!latest) throw new Error('无法解析最新版本：' + (tag || '空'));
  var assets = Array.isArray(data.assets) ? data.assets : [];
  var zip = assets.find(function (a) {
    return /afterchat-autosync-extension-.*\.zip$/i.test(a.name || '');
  });
  return {
    tag: tag,
    name: String(data.name || tag),
    url: String(data.html_url || UPDATE_PAGE),
    zipUrl: zip ? String(zip.browser_download_url || '') : '',
    publishedAt: String(data.published_at || ''),
    version: latest,
  };
}

async function saveUpdateState(state) {
  var payload = {};
  payload[UPDATE_STORE_KEY] = state;
  await chrome.storage.local.set(payload);
}

async function loadUpdateState() {
  var payload = await chrome.storage.local.get(UPDATE_STORE_KEY);
  return payload[UPDATE_STORE_KEY] || null;
}

async function setUpdateBadge(visible) {
  try {
    await chrome.action.setBadgeText({ text: visible ? '新' : '' });
    if (visible) await chrome.action.setBadgeBackgroundColor({ color: '#cf222e' });
  } catch (e) { /* older browsers may lack action badge APIs */ }
}

async function notifyNewVersion(latest) {
  try {
    await chrome.notifications.create('acSyncUpdate', {
      type: 'basic',
      iconUrl: chrome.runtime.getURL('console.html'),
      title: 'AfterChat AutoSync 有新版本',
      message: latest.tag + ' 已发布。点扩展图标查看更新方法。',
      priority: 1,
    });
  } catch (e) { /* notifications are best-effort */ }
}

async function runUpdateCheck(notify) {
  var state;
  try {
    var latest = await fetchLatestRelease();
    var diff = compareVersion(latest.version, currentVersion());
    state = {
      checkedAt: new Date().toISOString(),
      ok: true,
      current: chrome.runtime.getManifest().version,
      latest: latest.tag,
      latestUrl: latest.url,
      zipUrl: latest.zipUrl,
      name: latest.name,
      newer: diff > 0,
      error: '',
    };
    await saveUpdateState(state);
    await setUpdateBadge(state.newer);
    if (state.newer && notify) await notifyNewVersion(latest);
  } catch (e) {
    state = {
      checkedAt: new Date().toISOString(),
      ok: false,
      current: chrome.runtime.getManifest().version,
      latest: '',
      latestUrl: UPDATE_PAGE,
      zipUrl: '',
      name: '',
      newer: false,
      error: String((e && e.message) || e),
    };
    await saveUpdateState(state);
  }
  return state;
}

async function ensureUpdateAlarm() {
  try {
    var existing = await chrome.alarms.get(UPDATE_ALARM);
    if (!existing) {
      chrome.alarms.create(UPDATE_ALARM, {
        delayInMinutes: 1,
        periodInMinutes: UPDATE_CHECK_MINUTES,
      });
    }
  } catch (e) { /* alarms unavailable — manual check still works */ }
}

chrome.alarms.onAlarm.addListener(function (alarm) {
  if (alarm && alarm.name === UPDATE_ALARM) runUpdateCheck(true);
});

chrome.runtime.onInstalled.addListener(function () {
  ensureUpdateAlarm();
  runUpdateCheck(false);
});

// Service workers restart frequently; re-arm the alarm and refresh once on wake.
ensureUpdateAlarm();
runUpdateCheck(false);

async function ensureOffscreen() {
  var offscreenUrl = chrome.runtime.getURL(OFFSCREEN_DOCUMENT_PATH);
  if (chrome.runtime.getContexts) {
    var contexts = await chrome.runtime.getContexts({
      contextTypes: ['OFFSCREEN_DOCUMENT'],
      documentUrls: [offscreenUrl],
    });
    if (contexts.length) return;
  }
  if (creatingOffscreen) return creatingOffscreen;
  creatingOffscreen = chrome.offscreen.createDocument({
    url: OFFSCREEN_DOCUMENT_PATH,
    reasons: ['BLOBS'],
    justification: '读写用户选择的 AfterChat 同步目录中的 Markdown 文件。',
  }).catch(function (e) {
    if (!/already exists/i.test(String((e && e.message) || e))) throw e;
  }).finally(function () {
    creatingOffscreen = null;
  });
  return creatingOffscreen;
}

var lastOffscreenError = null;

function callOffscreen(op, args) {
  if (op === 'openConsole') {
    return Promise.resolve(chrome.tabs.create({ url: chrome.runtime.getURL('console.html') }))
      .then(function () { return { opened: true }; });
  }
  return new Promise(function (resolve, reject) {
    ensureOffscreen().then(function () {
      chrome.runtime.sendMessage({ __acSyncOffscreen: true, op: op, args: args || {} }, function (response) {
        var lastError = chrome.runtime.lastError;
        if (lastError) {
          lastOffscreenError = lastError.message || String(lastError);
          reject(new Error('offscreen 文件宿主未响应: ' + lastOffscreenError));
          return;
        }
        if (response && response.__error) {
          lastOffscreenError = String(response.__error);
          reject(new Error(lastOffscreenError));
          return;
        }
        lastOffscreenError = null;
        resolve(response === undefined ? { ok: true } : response);
      });
    }).catch(reject);
  });
}

chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
  if (!msg || msg.__acSyncExt !== true) return false;
  if (msg.op === '__diagnostics') {
    sendResponse({
      extension: chrome.runtime.getManifest().version,
      offscreenError: lastOffscreenError
    });
    return true;
  }
  if (msg.op === 'getUpdateState') {
    loadUpdateState().then(function (state) { sendResponse({ state: state, guideUrl: UPDATE_GUIDE, pageUrl: UPDATE_PAGE }); },
      function (e) { sendResponse({ __error: String((e && e.message) || e) }); });
    return true;
  }
  if (msg.op === 'checkUpdate') {
    runUpdateCheck(true).then(
      function (state) { sendResponse({ state: state, guideUrl: UPDATE_GUIDE, pageUrl: UPDATE_PAGE }); },
      function (e) { sendResponse({ __error: String((e && e.message) || e) }); }
    );
    return true;
  }
  if (msg.op === 'dismissUpdate') {
    setUpdateBadge(false).then(
      function () { sendResponse({ ok: true }); },
      function (e) { sendResponse({ __error: String((e && e.message) || e) }); }
    );
    return true;
  }
  callOffscreen(msg.op, msg.args).then(
    function (value) { sendResponse(value); },
    function (e) { sendResponse({ __error: String((e && e.message) || e) }); }
  );
  return true;
});
