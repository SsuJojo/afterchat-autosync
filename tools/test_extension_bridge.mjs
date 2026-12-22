import assert from 'node:assert/strict';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const repoRoot = resolve(import.meta.dirname, '..');
const moduleText = readFileSync(resolve(repoRoot, 'tools/ac-sync.module.js'), 'utf8');
const assetsModuleText = readFileSync(resolve(repoRoot, 'tools/ac-assets.module.js'), 'utf8');

class NodeDirectoryHandle {
  constructor(name, parentPath, root) {
    this.name = name;
    this.kind = 'directory';
    this.parentPath = parentPath;
    this.root = root;
  }

  get path() {
    return [...this.parentPath, this.name];
  }

  async getDirectoryHandle(name, options = {}) {
    const childPath = [...this.path, name];
    if (!this.root.directories.has(childPath.join('/'))) {
      if (!options.create) throw new Error(`目录不存在: ${name}`);
      this.root.directories.add(childPath.join('/'));
    }
    return new NodeDirectoryHandle(name, this.path, this.root);
  }

  async getFileHandle(name, options = {}) {
    const childPath = [...this.path, name];
    if (!this.root.files.has(childPath.join('/'))) {
      if (!options.create) throw new Error(`文件不存在: ${name}`);
      this.root.files.set(childPath.join('/'), '');
    }
    return {
      name,
      kind: 'file',
      __path: childPath,
      __root: this.root,
      getFile: async () => ({ text: async () => String(this.root.files.get(childPath.join('/')) ?? '') }),
    };
  }

  async removeEntry(name) {
    const childPath = [...this.path, name].join('/');
    if (!this.root.files.delete(childPath) && !this.root.directories.delete(childPath)) {
      throw new Error(`条目不存在: ${name}`);
    }
  }

  async *entries() {
    const prefix = this.path.length ? `${this.path.join('/')}/` : '';
    const names = new Set();
    for (const key of this.root.directories) {
      if (!key.startsWith(prefix)) continue;
      const rest = key.slice(prefix.length);
      if (rest && !rest.includes('/')) names.add(`${rest}|directory`);
    }
    for (const key of this.root.files.keys()) {
      if (!key.startsWith(prefix)) continue;
      const rest = key.slice(prefix.length);
      if (rest && !rest.includes('/')) names.add(`${rest}|file`);
    }
    for (const item of names) {
      const [name, kind] = item.split('|');
      yield [name, kind === 'directory'
        ? new NodeDirectoryHandle(name, this.path, this.root)
        : { name, kind, __path: [...this.path, name], __root: this.root }];
    }
  }
}

const root = {
  name: '_sync',
  directories: new Set(),
  files: new Map(),
};
const rootHandle = new NodeDirectoryHandle('_sync', [], root);

function fromSegments(segments) {
  let dir = rootHandle;
  for (const segment of segments) dir = new NodeDirectoryHandle(segment, dir.path, root);
  return dir;
}

const calls = [];
function bridge(op, args = {}) {
  calls.push([op, args]);
  const dir = fromSegments(args.path || []);
  switch (op) {
    case 'getRoot':
      return { name: root.name };
    case 'getDirectoryHandle':
      return dir.getDirectoryHandle(args.name, { create: args.create });
    case 'getFileHandle':
      if (args.create) {
        const key = [...args.path, args.name].join('/');
        if (!root.files.has(key)) root.files.set(key, '');
      } else if (!root.files.has([...args.path, args.name].join('/'))) {
        return { __error: '文件不存在' };
      }
      return { ok: true };
    case 'removeEntry':
      return root.files.delete([...args.path, args.name].join('/')) ||
        root.directories.delete([...args.path, args.name].join('/')) ||
        { __error: '条目不存在' };
    case 'entries':
      return dir.entries();
    case 'getFileText':
      return root.files.get([...args.path, args.name].join('/')) ?? { __error: '文件不存在' };
    case 'createWritable': {
      const key = [...args.path, args.name].join('/');
      if (!root.files.has(key)) root.files.set(key, '');
      return key;
    }
    case 'write':
      root.files.set(args.token, typeof args.base64 === 'string'
        ? Uint8Array.from(Buffer.from(args.base64, 'base64'))
        : args.content);
      return { ok: true };
    case 'close':
      return { ok: true };
    case 'queryPermission':
    case 'requestPermission':
      return 'granted';
    default:
      throw new Error(`未知操作: ${op}`);
  }
}

const globals = globalThis;
globals.window = {
  __AC_SYNC_EXT_CALL__: bridge,
  addEventListener() {},
  dispatchEvent() {},
};
globals.document = {
  hidden: false,
  addEventListener() {},
};
globals.localStorage = {
  store: new Map(),
  getItem(key) { return this.store.get(key) ?? null; },
  setItem(key, value) { this.store.set(key, String(value)); },
  removeItem(key) { this.store.delete(key); },
};
globals.MessageEvent = class MessageEvent {
  constructor(type, init) {
    this.type = type;
    Object.assign(this, init);
  }
};
globals.atob = (value) => Buffer.from(String(value), 'base64').toString('binary');
globals.indexedDB = {
  open() {
    const request = {};
    setTimeout(() => request.onerror?.(), 0);
    return request;
  }
};

const harness = `
globalThis.crypto = globalThis.crypto || { subtle: { digest: async (_alg, bytes) => {
  let hash = 2166136261;
  for (const byte of bytes) { hash ^= byte; hash = Math.imul(hash, 16777619); }
  const hex = (hash >>> 0).toString(16).padStart(8, '0').repeat(8);
  return Uint8Array.from(hex.match(/../g), (part) => parseInt(part, 16));
} } };
if (!globalThis.TextDecoder) globalThis.TextDecoder = class TextDecoder {
  decode(bytes) { return Buffer.from(bytes || []).toString('utf8'); }
};
const parseStartInput = (value) => {
  if (!value) return null;
  const ms = Number(value);
  return Number.isFinite(ms) ? ms : new Date(value).getTime();
};
const getConversationSortTime = () => null;
const makeMarkdownZipFilename = () => 'unused.md';
const PLATFORM_ADAPTERS = [];
const CONFIG = { API_DELAY: 0 };
const sleep = () => Promise.resolve();
const formatLocalTime = () => '';
const getChatTitle = () => 'title';
const fmtStartStamp = () => '';
const sanitizeFilename = (value) => String(value);
let createUI = () => {};
${moduleText.replace(/\/\/ ---- UI：[\s\S]*$/, '').replace(/const acSyncExtReady = new Promise\([\s\S]*?\n  \}\);/, 'const acSyncExtReady = Promise.resolve(true);')}
${assetsModuleText}
globalThis.__AC_TEST__ = {
  getExtensionMode: () => acSyncExtensionMode,
  refreshRoot: () => acSyncRefreshExtRoot(),
  acSyncGetHandle,
  acSyncUpgradeExportedFiles,
  acSyncReadIndex,
  acSyncWriteIndex,
  acSyncConversationIdFromUrl,
  acSyncErrorInfo,
  acSyncParseRetryAfterMs,
  acSyncWrapOpenAiAdapter,
  acSyncWrapGeminiAdapter,
  acSyncWriteBytes,
  acSyncMaterializeAssets,
  acAssets: globalThis.window.__AC_ASSETS__,
  parseStartInput,
  acSyncRunStamp,
  acSyncWriteRawJson,
};
acSyncExtensionMode = true;
`;

const harnessUrl = pathToFileURL(resolve(repoRoot, '_sync/.ac-bridge-test-harness.mjs')).href;
writeFileSync(new URL(harnessUrl), harness, 'utf8');
try {
  await import(harnessUrl);
  const test = globalThis.__AC_TEST__;
  assert.ok(test, 'module harness did not initialize');
  assert.equal(test.getExtensionMode(), true, 'extension mode should be active');
  await test.refreshRoot();
  const handle = await test.acSyncGetHandle();
  assert.equal(handle.name, '_sync');
  assert.deepEqual(handle.__path, []);

  const grokDir = await handle.getDirectoryHandle('grokcom', { create: true });
  assert.deepEqual(grokDir.__path, ['grokcom']);

  const url = 'https://grok.com/c/84c59435-67e4-4d06-ae91-aeb0aece7c85';
  assert.equal(
    await (await (await grokDir.getFileHandle('probe.md', { create: true })).getFile()).text(),
    ''
  );
  root.files.delete('grokcom/probe.md');
  const rawName = await test.acSyncWriteRawJson(grokDir, 'conv-raw-1', { mapping: { node: { message: '完整原生 JSON' } } });
  assert.equal(rawName, 'conv-raw-1.json');
  const rawDirHandle = await grokDir.getDirectoryHandle('_raw', { create: false });
  const rawFileHandle = await rawDirHandle.getFileHandle(rawName, { create: false });
  const rawFile = await rawFileHandle.getFile();
  const rawText = await rawFile.text();
  assert.deepEqual(JSON.parse(rawText), { mapping: { node: { message: '完整原生 JSON' } } });
  assert.equal(
    test.acSyncConversationIdFromUrl(url),
    '84c59435-67e4-4d06-ae91-aeb0aece7c85'
  );
  const notFound = test.acSyncErrorInfo(Object.assign(new Error('详情API 404: Not Found'), { status: 404 }));
  assert.equal(notFound.kind, 'not-found');
  assert.equal(notFound.retryable, false);
  const needsAuth = test.acSyncErrorInfo(Object.assign(new Error('列表API 403: Forbidden'), { status: 403 }));
  assert.equal(needsAuth.kind, 'needs-auth');
  assert.equal(needsAuth.needsAuth, true);
  const legacy429 = test.acSyncErrorInfo(new Error('列表API 429: Too Many Requests'));
  assert.equal(legacy429.kind, 'rate-limit');
  assert.equal(test.acSyncParseRetryAfterMs('12'), 12000);
  const baseAdapter = {
    id: 'openai',
    async _headers() { return { authorization: 'Bearer test' }; },
    async getAllConversations() {
      const params = new URLSearchParams({ offset: '0', is_archived: 'false' });
      const response = await fetch('/backend-api/conversations?' + params);
      return [{ id: response.isArchived || 'unset' }];
    },
  };
  const wrappedAdapter = test.acSyncWrapOpenAiAdapter(baseAdapter);
  assert.equal(wrappedAdapter.__acSyncWrapped, true);
  const makeGeminiTurns = (prefix, start, count) => Array.from({ length: count }, (_, index) => [
    [],
    [[`${prefix}-user-${start + index}`]],
    [],
    [],
    [start + index, 0],
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    `${prefix}-turn-${start + index}`,
  ]);
  const geminiPages = [
    { turns: makeGeminiTurns('new', 100, 100), cursor: 'cursor-2' },
    { turns: makeGeminiTurns('old', 0, 100), cursor: null },
  ];
  const geminiCalls = [];
  const geminiAdapter = {
    id: 'gemini',
    async getConversationDetails() {
      return { turns: geminiPages[0].turns, title: 'long chat', updatedMs: 100000 };
    },
    async _rpc(_rpcId, proto) {
      const args = JSON.parse(proto);
      geminiCalls.push(args);
      assert.equal(args[1], 100);
      assert.equal(args.slice(4).join('|'), '1|[0]|[4]|null|1');
      if (!args[2]) return [geminiPages[0].turns, geminiPages[0].cursor, null, []];
      const page = geminiPages.find((item) => item.cursor === args[2]);
      assert.ok(page, 'unknown cursor');
      return [page.turns, page.cursor, null, []];
    },
  };
  const wrappedGemini = test.acSyncWrapGeminiAdapter(geminiAdapter);
  const fullDetails = await wrappedGemini.getConversationDetails('gemini-long');
  assert.equal(fullDetails.turns.length, 200);
  assert.equal(fullDetails.turns[0][15], 'new-turn-100');
  assert.equal(fullDetails.turns.at(-1)[15], 'old-turn-99');
  assert.equal(fullDetails.__acSyncFullTurnsComplete, true);
  assert.equal(geminiCalls.length, 2);
  assert.equal(geminiCalls[0][2], null);
  assert.equal(geminiCalls[1][2], 'cursor-2');
  assert.equal(geminiCalls.every((args) => !Array.isArray(args[8])), true);
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (resource) => {
    const url = new URL(String(resource), 'https://chatgpt.com');
    assert.equal(url.pathname, '/backend-api/conversations');
    return { isArchived: url.searchParams.get('is_archived'), ok: true, status: 200 };
  };
  const pngBytes = Uint8Array.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 1, 0, 0, 0, 1,
  ]);
  const pngValidation = test.acAssets.validateAssetBytes(pngBytes, { mimeType: 'image/png', filename: 'asset-test.png' });
  assert.equal(pngValidation.valid, true);
  assert.equal(await test.acAssets.sha256(pngBytes), await test.acAssets.sha256(pngBytes));
  const materializeDir = await grokDir.getDirectoryHandle('_assets', { create: true });
  const pngBase64 = Buffer.from(pngBytes).toString('base64');
  await test.acSyncMaterializeAssets(
    { id: 'openai' },
    materializeDir,
    'conv-materialized',
    [{
      sourceKey: 'data:png-materialize-test',
      sourceValue: `data:image/png;base64,${pngBase64}`,
      sourceUrl: `data:image/png;base64,${pngBase64}`,
      fileId: null,
      pointer: null,
      jsonPath: '/test/png',
      filename: 'asset-materialize.png',
      mimeType: 'image/png',
      kind: 'image',
    }],
    null
  );
  const materializedHandle = await materializeDir.getFileHandle('conv-materialized.manifest.json', { create: false });
  const materialized = JSON.parse(await (await materializedHandle.getFile()).text());
  assert.equal(materialized.statistics.assetCount, 1);
  assert.equal(materialized.statistics.availableCount, 1);
  assert.equal(Object.values(materialized.assets)[0].status, 'available');
  assert.equal((await wrappedAdapter.getAllConversations(null, { includeArchived: true }))[0].id, 'true');
  assert.equal((await wrappedAdapter.getAllConversations(null, {}))[0].id, 'false');
  assert.equal(globalThis.fetch, originalFetch);
  await test.acSyncWriteBytes(grokDir, 'openai/_assets/files/asset-test.png', pngBytes);
  assert.deepEqual(root.files.get('grokcom/openai/_assets/files/asset-test.png'), pngBytes);
  assert.equal(calls.some(([op, args]) => op === 'write' && typeof args.base64 === 'string'), true);
  const refs = await test.acAssets.discoverReferences({
    mapping: {
      n1: { message: { content: { content_type: 'image_asset_pointer', image_asset_pointer: { file_id: 'file_abc123' } } } },
    },
  });
  assert.ok(refs.some((ref) => ref.fileId === 'file_abc123'));
  const descriptors = test.acAssets.buildDescriptors(refs);
  const manifest = test.acAssets.applyManifest(null, 'conv-1', descriptors);
  assert.equal(manifest.conversationId, 'conv-1');
  assert.equal(manifest.statistics.assetCount, descriptors.length);
  const oldName = '20261120-215251-罗小黑战记观看顺序.md';
  const newName = '20261120-215908-罗小黑战记观看顺序.md';
  root.directories.add('grokcom');
  root.files.set(`grokcom/${oldName}`, `- **URL:** ${url}\nold\n`);
  root.files.set(`grokcom/${newName}`, `- **URL:** ${url}\nnew\n`);

  const index = {
    v: 2,
    platform: 'grokcom',
    exportedConversations: { '84c59435-67e4-4d06-ae91-aeb0aece7c85': 1795183148572 },
    exportOrder: [],
    exportedFilenames: [oldName, newName],
    exportedFiles: {},
    pendingConversationIds: [],
    pendingConversations: {},
    poison: {},
    backoffUntil: 0,
    recent429Count: 0,
    last429At: 0,
  lastArchivedScanAt: 0,
  };

  await test.acSyncUpgradeExportedFiles(grokDir, index);
  assert.equal(index.v, 4);
  assert.equal(index.exportedFiles['84c59435-67e4-4d06-ae91-aeb0aece7c85'], newName);
  assert.equal(root.files.has(`grokcom/${oldName}`), false);
  assert.equal(root.files.has(`grokcom/${newName}`), true);

  const indexFile = await grokDir.getFileHandle('_sync_index.json');
  assert.equal((await (await indexFile.getFile()).text()).includes('"v": 4'), true);
  assert.equal((await (await indexFile.getFile()).text()).includes(oldName), false);

  const findCall = (op, name) => calls.find(([callOp, args]) => callOp === op && args.name === name);
  assert.ok(findCall('getDirectoryHandle', 'grokcom'));
  assert.ok(findCall('getFileHandle', '_sync_index.json'));
  assert.ok(findCall('removeEntry', oldName));
  assert.equal(calls.some(([op, args]) => op === 'getDirectoryHandle' && args.name === '_sync_index.json'), false);

  console.log('PASS extension bridge runtime smoke test');
} finally {
  rmSync(new URL(harnessUrl), { force: true });
  process.exit(process.exitCode || 0);
}
