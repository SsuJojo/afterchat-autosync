/*
 * background.js — MV3 service worker.
 * File System Access handles are not dependable inside a service worker, so
 * this worker only routes bridge requests to the hidden offscreen document.
 */
'use strict';

var OFFSCREEN_DOCUMENT_PATH = 'offscreen.html';
var creatingOffscreen = null;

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
  callOffscreen(msg.op, msg.args).then(
    function (value) { sendResponse(value); },
    function (e) { sendResponse({ __error: String((e && e.message) || e) }); }
  );
  return true;
});
