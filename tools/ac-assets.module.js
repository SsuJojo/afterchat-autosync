  //  ChatGPT 附件发现 / 校验 / manifest —— 从 chatgpt-degrade-checker 的
  //  backups-assets.js 抽出与 ZIP 无关的部分，供 AC AutoSync sidecar 使用。
  //  不写 ZIP、不下载二进制，不修改聊天 Markdown。

  const AC_ASSET_LIMITS = Object.freeze({
    maxAssetCountPerConversation: 80,
    maxAssetBytes: 25 * 1024 * 1024,
    maxTotalBytes: 200 * 1024 * 1024,
  });
  const AC_ASSET_MANIFEST_VERSION = 2;
  const AC_ACTIVE_CONTENT_MIME = /^(text\/(html|xml|css)|image\/svg\+xml|application\/(javascript|x-javascript|xml)|text\/javascript)$/i;
  const AC_ASSET_KEY_RE = /(?:attachment|file|image|asset|download|generated|sandbox|output)/i;
  const AC_URL_KEY_RE = /(?:url|uri|href|src|link|pointer|path|file_id|attachment_id|asset_id|download)/i;
  const AC_FILE_ID_RE = /^file[_-][a-z0-9._-]+$/i;
  const AC_SEDIMENT_RE = /^sediment:\/\/(file[_-][a-z0-9._-]+)(?:\/.*)?$/i;
  const AC_URL_RE = /https?:\/\/[^\s<>"'`]+|\/backend-api\/estuary\/content\?[^\s<>"'`]+|sandbox:\/\/[^\s<>"'`]+|sandbox:\/[^\s<>"'`]+|sediment:\/\/[^\s<>"'`]+|data:[^\s<>"'`]+/gi;
  const AC_MIME_FORMATS = Object.freeze({
    'image/png': 'png', 'image/jpeg': 'jpeg', 'image/jpg': 'jpeg', 'image/gif': 'gif',
    'image/webp': 'webp', 'image/avif': 'avif', 'image/bmp': 'bmp', 'application/pdf': 'pdf',
    'application/zip': 'zip', 'application/x-zip-compressed': 'zip', 'application/gzip': 'gzip',
    'application/x-gzip': 'gzip', 'audio/mpeg': 'mp3', 'audio/mp3': 'mp3', 'audio/wav': 'wav',
    'audio/x-wav': 'wav', 'video/mp4': 'mp4', 'video/quicktime': 'mp4', 'video/webm': 'webm',
    'application/json': 'json',
  });

  function acAssetIsRecord(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  }

  function acAssetEscapePointerPart(value) {
    return String(value).replace(/~/g, '~0').replace(/\//g, '~1');
  }

  function acAssetSanitizeFilename(value, fallback = 'download') {
    const cleaned = String(value || '')
      .replace(/[\\/\0\x00-\x1f\x7f?%*:|"<>]/g, '-')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/^\.+|\.+$/g, '');
    return (cleaned || fallback).slice(0, 180);
  }

  function acAssetNormalizeMime(value, fallback = 'application/octet-stream') {
    const mime = String(value || '').split(';', 1)[0].trim().toLowerCase();
    return /^[a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*$/i.test(mime) ? mime : fallback;
  }

  function acAssetExtensionFromName(name) {
    const match = String(name || '').match(/\.([a-z0-9]{1,12})$/i);
    return match ? match[1].toLowerCase() : null;
  }

  function acAssetExtensionFromMime(value) {
    const mimes = {
      'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp',
      'image/avif': 'avif', 'image/bmp': 'bmp', 'image/svg+xml': 'svg',
      'application/pdf': 'pdf', 'text/plain': 'txt', 'text/csv': 'csv',
      'application/json': 'json', 'application/zip': 'zip', 'application/gzip': 'gz',
      'audio/mpeg': 'mp3', 'audio/wav': 'wav', 'video/mp4': 'mp4',
    };
    return mimes[acAssetNormalizeMime(value, '')] || 'bin';
  }

  function acAssetIsAllowedUrl(value, origin = 'https://chatgpt.com') {
    if (typeof value !== 'string') return false;
    if (value.startsWith('data:') || value.startsWith('sandbox:')) return true;
    let parsed;
    try { parsed = new URL(value, origin); } catch (e) { return false; }
    if (!/^https?:$/.test(parsed.protocol)) return false;
    const host = parsed.hostname.toLowerCase();
    const sameOrigin = parsed.origin === origin;
    const knownHost = host === 'chatgpt.com' || host.endsWith('.chatgpt.com') ||
      host === 'openai.com' || host.endsWith('.openai.com') ||
      host === 'oaiusercontent.com' || host.endsWith('.oaiusercontent.com') ||
      host === 'oaistatic.com' || host.endsWith('.oaistatic.com');
    if (!sameOrigin && !knownHost) return false;
    return /(?:estuary\/content|file|files|asset|upload|attachment|download|generated|conversation)/i.test(parsed.pathname);
  }

  function acAssetRedactUrl(value, origin = 'https://chatgpt.com') {
    try {
      const parsed = new URL(value, origin);
      return { host: parsed.hostname, pathname: parsed.pathname, protocol: parsed.protocol };
    } catch (e) {
      return { pathname: String(value || '').slice(0, 300) };
    }
  }

  function acAssetGetKind(key, semantic) {
    const text = `${key || ''} ${semantic || ''}`.toLowerCase();
    if (text.includes('image')) return 'image';
    if (text.includes('download') || text.includes('generated') || text.includes('output')) return 'download';
    if (text.includes('attachment')) return 'attachment';
    return 'file';
  }

  function acAssetGetFilename(value, fallback) {
    if (typeof value !== 'string') return fallback;
    const withoutQuery = value.split(/[?#]/, 1)[0];
    return acAssetSanitizeFilename(withoutQuery.split(/[\\/]/).pop(), fallback);
  }

  function acAssetExtractFileId(value) {
    if (typeof value !== 'string') return null;
    const sedimentMatch = value.trim().match(AC_SEDIMENT_RE);
    if (sedimentMatch) return sedimentMatch[1];
    const normalized = value.trim();
    return AC_FILE_ID_RE.test(normalized) ? normalized : null;
  }

  function acAssetExtractEstuaryFileId(value, origin = 'https://chatgpt.com') {
    try {
      const parsed = new URL(value, origin);
      if (parsed.pathname !== '/backend-api/estuary/content') return null;
      return acAssetExtractFileId(parsed.searchParams.get('id'));
    } catch (e) { return null; }
  }

  function acAssetGetFileIdFromValue(value, origin = 'https://chatgpt.com') {
    return acAssetExtractFileId(value) || acAssetExtractEstuaryFileId(value, origin);
  }

  function acAssetSha256Sync(value) {
    let hash = 2166136261;
    for (let i = 0; i < value.length; i += 1) {
      hash ^= value.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    let out = '';
    let x = hash >>> 0;
    for (let i = 0; i < 8; i += 1) {
      out = (x & 0xf).toString(16) + out;
      x = Math.floor(x / 16);
    }
    return (out + out + out + out + out + out + out + out).slice(0, 64);
  }

  async function acAssetSha256(value) {
    const bytes = value instanceof ArrayBuffer ? new Uint8Array(value)
      : value instanceof Uint8Array ? value : new TextEncoder().encode(String(value));
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
  }

  function acAssetNormalizeCandidate(value, origin = 'https://chatgpt.com') {
    if (typeof value !== 'string') return null;
    const trimmed = value.trim().replace(/[),.;]+$/g, '');
    if (!trimmed || trimmed.startsWith('javascript:') || trimmed.startsWith('vbscript:')) return null;
    const fileId = acAssetGetFileIdFromValue(trimmed, origin);
    if (AC_SEDIMENT_RE.test(trimmed)) return { sourceValue: trimmed, pointer: trimmed, fileId, sourceUrl: null };
    if (trimmed.startsWith('data:')) return { sourceValue: trimmed, sourceUrl: trimmed, fileId: null };
    if (trimmed.startsWith('sandbox:')) return { sourceValue: trimmed, pointer: trimmed, fileId: null, sourceUrl: null };
    if (AC_FILE_ID_RE.test(trimmed)) return { sourceValue: trimmed, fileId, sourceUrl: null };
    if (acAssetIsAllowedUrl(trimmed, origin)) return { sourceValue: trimmed, sourceUrl: trimmed, fileId };
    return null;
  }

  async function acAssetDiscoverReferences(conversation, options = {}) {
    const origin = options.origin || (typeof location !== 'undefined' ? location.origin : 'https://chatgpt.com');
    const references = [];
    const seen = new Set();
    const visited = new WeakSet();
    const metadataByFileId = new Map();
    const limits = { ...AC_ASSET_LIMITS, ...(options.limits || {}) };

    const registerMetadata = (value) => {
      if (!value || typeof value !== 'object') return;
      const fileId = acAssetGetFileIdFromValue(value.id || value.file_id || value.asset_pointer, origin);
      if (!fileId) return;
      const filename = value.name || value.file_name || value.filename;
      const mimeType = value.mime_type || value.mimeType;
      const previous = metadataByFileId.get(fileId) || {};
      metadataByFileId.set(fileId, {
        filename: typeof filename === 'string' && filename.trim() ? filename : previous.filename || null,
        mimeType: typeof mimeType === 'string' && mimeType.trim() ? mimeType : previous.mimeType || null,
      });
    };

    const collectMetadata = (value, seenValues = new WeakSet()) => {
      if (value == null || typeof value !== 'object' || seenValues.has(value)) return;
      seenValues.add(value);
      if (Array.isArray(value)) { value.forEach((item) => collectMetadata(item, seenValues)); return; }
      registerMetadata(value);
      Object.values(value).forEach((child) => collectMetadata(child, seenValues));
    };
    collectMetadata(conversation);

    const addReference = async (candidate, pointer, context, start = 0, end = null, sourceText = candidate) => {
      if (references.length >= limits.maxAssetCountPerConversation) return;
      const normalized = acAssetNormalizeCandidate(candidate, origin);
      if (!normalized || pointer.endsWith('/content_type')) return;
      const text = String(sourceText);
      const requestedEnd = end == null ? String(candidate).length : end;
      let boundedEnd = Math.min(requestedEnd, text.length);
      while (boundedEnd > start && /[\])}>,.;:!?]/.test(text[boundedEnd - 1])) boundedEnd -= 1;
      if (start < 0 || boundedEnd <= start) return;
      const valueHash = await acAssetSha256(text.slice(start, boundedEnd));
      const sourceKey = normalized.fileId ? `file:${normalized.fileId}`
        : normalized.sourceUrl?.startsWith('data:') ? `data:${await acAssetSha256(normalized.sourceValue)}`
          : normalized.sourceUrl ? `url:${normalized.sourceUrl}`
            : `pointer:${normalized.pointer || normalized.sourceValue}`;
      const dedupeKey = `${sourceKey}:${pointer}:${start}:${boundedEnd}`;
      if (seen.has(dedupeKey)) return;
      seen.add(dedupeKey);
      const fallbackName = normalized.fileId || 'download';
      const metadata = normalized.fileId ? metadataByFileId.get(normalized.fileId) : null;
      let filename = context.filename || metadata?.filename || acAssetGetFilename(normalized.sourceValue, fallbackName);
      if (metadata?.filename && acAssetExtensionFromName(metadata.filename) && !acAssetExtensionFromName(filename)) {
        filename = metadata.filename;
      }
      const mimeType = context.mimeType || metadata?.mimeType || '';
      references.push({
        sourceKey,
        sourceValue: normalized.sourceValue,
        sourceUrl: normalized.sourceUrl || null,
        redactedSource: normalized.sourceUrl ? acAssetRedactUrl(normalized.sourceUrl, origin) : null,
        fileId: normalized.fileId || null,
        pointer: normalized.pointer || null,
        jsonPath: pointer,
        start,
        end: boundedEnd,
        valueHash,
        kind: acAssetGetKind(context.key, context.semantic),
        filename: acAssetSanitizeFilename(filename, fallbackName),
        mimeType: acAssetNormalizeMime(mimeType, ''),
      });
    };

    const visit = async (value, pointer, context, depth) => {
      if (depth > 50 || references.length >= limits.maxAssetCountPerConversation) return;
      if (typeof value === 'string') {
        const semantic = Boolean(context.semantic || AC_ASSET_KEY_RE.test(context.key || ''));
        const candidates = [];
        if (semantic || AC_URL_KEY_RE.test(context.key || '')) {
          const direct = acAssetNormalizeCandidate(value, origin);
          if (direct) candidates.push({ value, start: 0, end: value.length });
        }
        if (semantic || context.key === 'content' || context.key === 'parts') {
          for (const match of value.matchAll(AC_URL_RE)) {
            candidates.push({ value: match[0], start: match.index || 0, end: (match.index || 0) + match[0].length });
          }
        }
        for (const candidate of candidates) {
          await addReference(candidate.value, pointer, context, candidate.start, candidate.end, value);
        }
        return;
      }
      if (value == null || typeof value !== 'object' || visited.has(value)) return;
      visited.add(value);
      if (Array.isArray(value)) {
        for (let index = 0; index < value.length; index += 1) {
          await visit(value[index], `${pointer}/${index}`, context, depth + 1);
        }
        return;
      }
      const isFileLike = Boolean(value.filename || value.file_name ||
        (value.id && (value.mime_type || value.mimeType || value.download_url || value.file_size_bytes)));
      const siblingFilename = value.filename || value.file_name || (isFileLike ? (value.name || value.title || null) : null);
      const siblingMimeType = value.mime_type || value.mimeType || null;
      for (const [key, child] of Object.entries(value)) {
        if (key === '__gptbp_backup') continue;
        const semantic = Boolean(context.semantic || AC_ASSET_KEY_RE.test(key) ||
          AC_ASSET_KEY_RE.test(context.key || '') || value.content_type === 'image_asset_pointer');
        await visit(child, `${pointer}/${acAssetEscapePointerPart(key)}`, {
          key,
          semantic,
          filename: typeof siblingFilename === 'string' ? siblingFilename : context.filename,
          mimeType: typeof siblingMimeType === 'string' ? siblingMimeType : context.mimeType,
        }, depth + 1);
      }
    };

    await visit(conversation, '', { key: '', semantic: false, filename: null, mimeType: null }, 0);
    return references;
  }

  function acAssetCreateManifest(kind = 'afterchat-openai-assets') {
    const now = new Date().toISOString();
    return {
      schemaVersion: AC_ASSET_MANIFEST_VERSION,
      kind,
      createdAt: now,
      updatedAt: now,
      assetRoot: 'files/',
      assets: {},
      statistics: { assetCount: 0, availableCount: 0, missingCount: 0 },
      limits: { ...AC_ASSET_LIMITS },
    };
  }

  function acAssetBuildDescriptors(references) {
    return (references || []).map((reference) => {
      const key = reference.fileId || reference.sourceKey || acAssetSha256Sync(reference.sourceValue || reference.pointer || '');
      const assetId = /^[a-f0-9]{64}$/i.test(String(key)) ? String(key).toLowerCase() : acAssetSha256Sync(String(key));
      const filename = acAssetSanitizeFilename(reference.filename, 'download');
      const ext = acAssetExtensionFromName(filename) || acAssetExtensionFromMime(reference.mimeType);
      return {
        assetId,
        filename,
        mimeType: acAssetNormalizeMime(reference.mimeType),
        size: 0,
        status: 'discovered',
        fileId: reference.fileId || null,
        kind: reference.kind || 'file',
        jsonPath: reference.jsonPath || '',
        source: reference.redactedSource || (reference.sourceValue ? acAssetRedactUrl(reference.sourceValue) : null),
        path: `files/${assetId}.${ext}`,
        previewable: /^(?:image\/(?:jpeg|png|gif|webp|avif|bmp)|application\/pdf|audio\/|video\/)/i.test(reference.mimeType || ''),
        unsafe: AC_ACTIVE_CONTENT_MIME.test(reference.mimeType || ''),
      };
    });
  }

  function acAssetApplyManifest(manifest, conversationId, descriptors) {
    const normalized = acAssetCreateManifest(manifest?.kind || 'afterchat-openai-assets');
    normalized.createdAt = manifest?.createdAt || normalized.createdAt;
    normalized.conversationId = String(conversationId || '');
    for (const asset of descriptors || []) {
      const key = String(asset.assetId || '').toLowerCase();
      if (!/^[a-f0-9]{64}$/.test(key)) continue;
      normalized.assets[key] = { ...asset, assetId: key };
    }
    normalized.statistics.assetCount = Object.keys(normalized.assets).length;
    normalized.statistics.availableCount = Object.values(normalized.assets).filter((asset) => asset.status === 'available').length;
    normalized.statistics.missingCount = normalized.statistics.assetCount - normalized.statistics.availableCount;
    normalized.updatedAt = new Date().toISOString();
    return normalized;
  }

  const acAssetsApi = {
    DEFAULT_LIMITS: AC_ASSET_LIMITS,
    discoverReferences: acAssetDiscoverReferences,
    buildDescriptors: acAssetBuildDescriptors,
    createManifest: acAssetCreateManifest,
    applyManifest: acAssetApplyManifest,
    isAllowedUrl: acAssetIsAllowedUrl,
    redactUrl: acAssetRedactUrl,
    normalizeMime: acAssetNormalizeMime,
    sanitizeFilename: acAssetSanitizeFilename,
    getFileIdFromValue: acAssetGetFileIdFromValue,
    formatFromMime: (value) => AC_MIME_FORMATS[acAssetNormalizeMime(value, '')] || null,
  };

  if (typeof window !== 'undefined') window.__AC_ASSETS__ = acAssetsApi;
