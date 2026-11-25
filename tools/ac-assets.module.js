  //  ChatGPT 附件发现 / 下载 / 校验 / manifest —— 从 chatgpt-degrade-checker 的
  //  backups-assets.js 抽出与 ZIP 无关的部分，供 AC AutoSync sidecar 使用。
  //  不写 ZIP、不修改聊天 Markdown；二进制由同步模块写到本地目录。

  const AC_ASSET_LIMITS = Object.freeze({
    maxAssetCountPerConversation: 80,
    maxAssetBytes: 25 * 1024 * 1024,
    maxTotalBytes: 200 * 1024 * 1024,
  });
  const AC_ASSET_MANIFEST_VERSION = 3;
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
  const AC_MIME_FORMAT_BY_MIME = Object.freeze({
    'image/png': 'png', 'image/jpeg': 'jpeg', 'image/jpg': 'jpeg', 'image/gif': 'gif',
    'image/webp': 'webp', 'image/avif': 'avif', 'image/bmp': 'bmp', 'application/pdf': 'pdf',
    'application/zip': 'zip', 'application/x-zip-compressed': 'zip', 'application/gzip': 'gzip',
    'application/x-gzip': 'gzip', 'audio/mpeg': 'mp3', 'audio/mp3': 'mp3', 'audio/wav': 'wav',
    'video/mp4': 'mp4', 'video/quicktime': 'mp4', 'video/webm': 'webm', 'application/json': 'json',
  });
  const AC_FORMAT_EXTENSIONS = Object.freeze({
    png: 'png', apng: 'png', jpg: 'jpg', jpeg: 'jpeg', jpe: 'jpg', gif: 'gif', webp: 'webp',
    avif: 'avif', bmp: 'bmp', pdf: 'pdf', zip: 'zip', docx: 'zip', docm: 'zip',
    xlsx: 'zip', xlsm: 'zip', pptx: 'zip', pptm: 'zip', gz: 'gz', tgz: 'gz',
    mp3: 'mp3', wav: 'wav', mp4: 'mp4', m4v: 'mp4', mov: 'mp4', webm: 'webm', json: 'json',
  });
  const AC_FORMAT_MIMES = Object.freeze({
    png: 'image/png', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp',
    avif: 'image/avif', bmp: 'image/bmp', pdf: 'application/pdf', zip: 'application/zip',
    gzip: 'application/gzip', mp3: 'audio/mpeg', wav: 'audio/wav', mp4: 'video/mp4',
    webm: 'video/webm', json: 'application/json',
  });
  const AC_SIGNATURE_FORMATS = ['png', 'jpeg', 'gif', 'webp', 'wav', 'bmp', 'pdf', 'zip', 'gzip', 'mp3', 'mp4', 'webm', 'avif'];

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

  function acAssetIsGenericMime(value) {
    const mime = acAssetNormalizeMime(value, '');
    return !mime || mime === 'application/octet-stream' || mime === 'binary/octet-stream';
  }

  function acAssetEqualsBytes(bytes, signature, offset = 0) {
    if (!bytes || bytes.length < offset + signature.length) return false;
    return signature.every((value, index) => bytes[offset + index] === value);
  }

  function acAssetReadText(bytes) {
    try { return new TextDecoder('utf-8', { fatal: false }).decode(bytes || new Uint8Array()); }
    catch (e) { return ''; }
  }

  function acAssetIsDownloadMetadata(value) {
    if (!acAssetIsRecord(value) || typeof value.download_url !== 'string') return false;
    return Boolean(value.status != null || value.file_name != null || value.filename != null ||
      value.file_size_bytes != null || value.mime_type != null);
  }

  function acAssetDetectFormat(bytes) {
    const text = acAssetReadText(bytes).replace(/^\uFEFF/, '').replace(/^\s+/, '');
    const prefix = text.slice(0, 4096);
    if (/^(?:<!doctype\s+html\b|<html(?:[\s>]|$)|<head(?:[\s>]|$)|<body(?:[\s>]|$))/i.test(prefix) ||
      /<(?:html|head|body)\b/i.test(prefix)) {
      return { format: 'html', mimeType: 'text/html', validSignature: true };
    }
    if (text.startsWith('{') || text.startsWith('[')) {
      try {
        const parsed = JSON.parse(text);
        return {
          format: acAssetIsDownloadMetadata(parsed) ? 'metadata-json' : 'json',
          mimeType: 'application/json',
          validSignature: true,
        };
      } catch (e) { /* 继续按二进制识别 */ }
    }
    if (acAssetEqualsBytes(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
      return { format: 'png', mimeType: 'image/png', validSignature: bytes.length >= 24 && acAssetEqualsBytes(bytes, [0x49, 0x48, 0x44, 0x52], 12) };
    }
    if (acAssetEqualsBytes(bytes, [0xff, 0xd8, 0xff])) return { format: 'jpeg', mimeType: 'image/jpeg', validSignature: bytes.length >= 4 };
    if (acAssetEqualsBytes(bytes, [0x47, 0x49, 0x46, 0x38]) && bytes.length >= 10) return { format: 'gif', mimeType: 'image/gif', validSignature: true };
    if (acAssetEqualsBytes(bytes, [0x52, 0x49, 0x46, 0x46]) && bytes.length >= 12) {
      if (acAssetEqualsBytes(bytes, [0x57, 0x45, 0x42, 0x50], 8)) return { format: 'webp', mimeType: 'image/webp', validSignature: true };
      if (acAssetEqualsBytes(bytes, [0x57, 0x41, 0x56, 0x45], 8)) return { format: 'wav', mimeType: 'audio/wav', validSignature: true };
    }
    if (acAssetEqualsBytes(bytes, [0x42, 0x4d]) && bytes.length >= 26) return { format: 'bmp', mimeType: 'image/bmp', validSignature: true };
    if (acAssetEqualsBytes(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) return { format: 'pdf', mimeType: 'application/pdf', validSignature: bytes.length >= 6 };
    if (acAssetEqualsBytes(bytes, [0x50, 0x4b, 0x03, 0x04]) || acAssetEqualsBytes(bytes, [0x50, 0x4b, 0x05, 0x06]) || acAssetEqualsBytes(bytes, [0x50, 0x4b, 0x07, 0x08])) {
      return { format: 'zip', mimeType: 'application/zip', validSignature: true };
    }
    if (acAssetEqualsBytes(bytes, [0x1f, 0x8b, 0x08])) return { format: 'gzip', mimeType: 'application/gzip', validSignature: true };
    if (acAssetEqualsBytes(bytes, [0x49, 0x44, 0x33]) && bytes.length >= 10) return { format: 'mp3', mimeType: 'audio/mpeg', validSignature: true };
    if (bytes.length >= 2 && bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0 && (bytes[1] & 0x06) !== 0) {
      return { format: 'mp3', mimeType: 'audio/mpeg', validSignature: true };
    }
    if (bytes.length >= 12 && acAssetEqualsBytes(bytes, [0x66, 0x74, 0x79, 0x70], 4)) {
      const brand = String.fromCharCode(...bytes.slice(8, 12)).toLowerCase();
      const format = /^(?:avif|avis|heic|heix|hevc|hevx|mif1|msf1)$/.test(brand) ? 'avif' : 'mp4';
      return { format, mimeType: format === 'avif' ? 'image/avif' : 'video/mp4', validSignature: true };
    }
    if (acAssetEqualsBytes(bytes, [0x1a, 0x45, 0xdf, 0xa3])) return { format: 'webm', mimeType: 'video/webm', validSignature: true };
    return { format: null, mimeType: null, validSignature: false };
  }

  function acAssetFormatFromMime(value) {
    return AC_MIME_FORMAT_BY_MIME[acAssetNormalizeMime(value, '')] || null;
  }

  function acAssetFormatFromFilename(value) {
    const ext = acAssetExtensionFromName(value);
    return ext ? AC_FORMAT_EXTENSIONS[ext] || null : null;
  }

  function acAssetValidateBytes(value, options = {}) {
    const bytes = value instanceof ArrayBuffer ? new Uint8Array(value)
      : value instanceof Uint8Array ? value : new Uint8Array(value || []);
    const declaredMime = acAssetNormalizeMime(options.mimeType, '');
    const filename = typeof options.filename === 'string' ? options.filename : '';
    const expectedFormat = acAssetFormatFromMime(declaredMime) || acAssetFormatFromFilename(filename);
    const detected = acAssetDetectFormat(bytes);
    const base = {
      bytes,
      actualFormat: detected.format,
      actualMimeType: detected.mimeType,
      mimeType: acAssetIsGenericMime(declaredMime)
        ? detected.mimeType || AC_FORMAT_MIMES[acAssetFormatFromFilename(filename)] || declaredMime || 'application/octet-stream'
        : declaredMime,
    };
    if (!bytes.length) return { ...base, valid: false, status: 'invalid-content', reason: 'empty-content' };
    if (detected.format === 'html') return { ...base, valid: false, status: 'html-response', reason: 'html-response' };
    if (detected.format === 'metadata-json') return { ...base, valid: false, status: 'metadata-response', reason: 'download-metadata' };
    if (detected.format && !detected.validSignature) return { ...base, valid: false, status: 'invalid-content', reason: 'truncated-content' };
    if (expectedFormat && detected.format && expectedFormat !== detected.format) {
      return { ...base, valid: false, status: 'unexpected-format', reason: `${expectedFormat}-expected-${detected.format}` };
    }
    if (expectedFormat && AC_SIGNATURE_FORMATS.includes(expectedFormat) && !detected.format) {
      return { ...base, valid: false, status: 'unverified-content', reason: `${expectedFormat}-signature-missing` };
    }
    if (declaredMime && AC_ACTIVE_CONTENT_MIME.test(declaredMime) && detected.format === 'json') {
      return { ...base, valid: false, status: 'unexpected-format', reason: 'active-mime-json' };
    }
    return { ...base, valid: true, status: 'available', reason: detected.format ? 'signature-validated' : 'content-unverified' };
  }

  function acAssetIsSafePath(value) {
    const path = String(value || '');
    return path.startsWith('files/') && !path.includes('\\') && !path.includes('/../') && !path.endsWith('/..') && !path.includes('/./');
  }

  function acAssetGetCandidates(reference, _options = {}) {
    const origin = options.origin || (typeof location !== 'undefined' ? location.origin : 'https://chatgpt.com');
    const candidates = [];
    if (reference?.sourceUrl) candidates.push(reference.sourceUrl);
    if (reference?.fileId) {
      const id = encodeURIComponent(reference.fileId);
      candidates.push(`/backend-api/estuary/content?id=${id}&p=fs&ts=0`);
      candidates.push(`/backend-api/files/${id}/download`);
      candidates.push(`/backend-api/files/${id}`);
      candidates.push(`/files/${id}`);
    }
    if (typeof reference?.pointer === 'string' && reference.pointer.startsWith('sandbox:')) {
      const name = reference.pointer.replace(/^sandbox:\/?/i, '');
      if (name) candidates.push(`/backend-api/files/${encodeURIComponent(name)}/download`);
    }
    return [...new Set(candidates)].filter((candidate) => acAssetIsAllowedUrl(candidate, origin));
  }

  async function acAssetReadDataUri(value) {
    const comma = String(value || '').indexOf(',');
    if (comma < 0) throw new Error('无效的 data URI');
    const header = String(value).slice(0, comma);
    const body = String(value).slice(comma + 1);
    const mime = acAssetNormalizeMime(header.match(/^data:([^;,]+)/i)?.[1], '');
    if (/;base64/i.test(header)) {
      const binary = typeof atob === 'function' ? atob(body) : Buffer.from(body, 'base64').toString('binary');
      return { bytes: Uint8Array.from(binary, (char) => char.charCodeAt(0)), mime };
    }
    return { bytes: new TextEncoder().encode(decodeURIComponent(body)), mime };
  }

  function acAssetReadResponseBytes(response, maxBytes) {
    const contentLength = Number(response?.headers?.get?.('content-length'));
    if (Number.isFinite(contentLength) && contentLength > maxBytes) {
      return Promise.reject(Object.assign(new Error('资源超过大小限制'), { code: 'too-large' }));
    }
    if (!response?.arrayBuffer) return Promise.reject(new Error('响应不支持读取二进制'));
    return response.arrayBuffer().then((buffer) => {
      if (buffer.byteLength > maxBytes) throw Object.assign(new Error('资源超过大小限制'), { code: 'too-large' });
      return buffer;
    });
  }

  async function acAssetFetchAsset(reference, fetcher, options = {}) {
    const limits = { ...AC_ASSET_LIMITS, ...(options.limits || {}) };
    const origin = options.origin || (typeof location !== 'undefined' ? location.origin : 'https://chatgpt.com');
    const assetRoot = 'files/';
    const buildResult = async (buffer, mimeType, filename, source) => {
      const validation = acAssetValidateBytes(buffer, { mimeType, filename });
      if (!validation.valid) return { status: validation.status, reason: validation.reason, reference };
      const assetId = await acAssetSha256(validation.bytes);
      const descriptorMime = validation.mimeType || mimeType;
      const ext = acAssetExtensionFromName(filename) || acAssetExtensionFromMime(descriptorMime);
      return {
        status: 'available',
        assetId,
        bytes: validation.bytes,
        descriptor: {
          assetId,
          path: `${assetRoot}${assetId}.${ext}`,
          filename: acAssetSanitizeFilename(filename, 'download'),
          mimeType: descriptorMime,
          size: validation.bytes.byteLength,
          sha256: assetId,
          fileId: reference.fileId || null,
          status: 'available',
          previewable: /^(?:image\/(?:jpeg|png|gif|webp|avif|bmp)|application\/pdf|audio\/|video\/)/i.test(descriptorMime),
          unsafe: AC_ACTIVE_CONTENT_MIME.test(descriptorMime),
          source,
        },
        reference,
      };
    };

    if (reference?.sourceUrl?.startsWith('data:')) {
      try {
        const inline = await acAssetReadDataUri(reference.sourceUrl);
        if (inline.bytes.byteLength > limits.maxAssetBytes) return { status: 'too-large', reference };
        const mime = acAssetNormalizeMime(inline.mime || reference.mimeType, '');
        const filename = acAssetSanitizeFilename(reference.filename, 'download');
        return await buildResult(inline.bytes, mime, filename, { kind: reference.kind, protocol: 'data' });
      } catch (e) { return { status: 'unresolved', reference }; }
    }
    if (typeof fetcher !== 'function') return { status: 'unresolved', reference };
    const candidates = acAssetGetCandidates(reference, { origin });
    let lastStatus = 'unresolved';
    for (const candidate of candidates) {
      try {
        let response = await fetcher(candidate);
        if (response?.status === 429) {
          const error = new Error('资源限流 429');
          error.status = 429;
          throw error;
        }
        if (response.status === 401) return { status: 'unauthorized', reference };
        if (response.status === 404) { lastStatus = 'missing'; continue; }
        if (response.status === 403 || !response.ok) {
          lastStatus = response.status >= 500 ? 'missing' : 'blocked';
          continue;
        }
        const responseMime = acAssetNormalizeMime(response.headers?.get?.('content-type'), '');
        if (responseMime === 'application/json' && response.clone) {
          const payload = await response.clone().json().catch(() => null);
          if (acAssetIsDownloadMetadata(payload) && acAssetIsAllowedUrl(payload.download_url, origin)) {
            let downloadResponse = await fetcher(payload.download_url);
            if (downloadResponse?.status === 429) {
              const error = new Error('资源限流 429');
              error.status = 429;
              throw error;
            }
            if (downloadResponse.status === 401) return { status: 'unauthorized', reference };
            if (!downloadResponse.ok) {
              lastStatus = downloadResponse.status === 403 ? 'blocked' : 'missing';
              continue;
            }
            const bytes = await acAssetReadResponseBytes(downloadResponse, limits.maxAssetBytes);
            const downloadMime = acAssetNormalizeMime(downloadResponse.headers?.get?.('content-type'), '');
            const filename = acAssetSanitizeFilename(
              reference.filename || payload.file_name || payload.filename || acAssetGetFilename(payload.download_url, 'download'),
              'download'
            );
            const result = await buildResult(bytes, acAssetIsGenericMime(downloadMime) ? acAssetNormalizeMime(reference.mimeType, '') : downloadMime, filename, { kind: reference.kind, ...acAssetRedactUrl(payload.download_url, origin) });
            if (result.status === 'available') return result;
            lastStatus = result.status;
            continue;
          }
        }
        const bytes = await acAssetReadResponseBytes(response, limits.maxAssetBytes);
        const mime = acAssetIsGenericMime(responseMime) ? acAssetNormalizeMime(reference.mimeType, '') : responseMime;
        const filename = acAssetSanitizeFilename(reference.filename || acAssetGetFilename(candidate, 'download'), 'download');
        const result = await buildResult(bytes, mime, filename, { kind: reference.kind, ...acAssetRedactUrl(candidate, origin) });
        if (result.status === 'available') return result;
        lastStatus = result.status;
      } catch (error) {
        if (error?.code === 'too-large') return { status: 'too-large', reference };
        if (Number(error?.status) === 429) return { status: 'rate-limit', reference };
        if (Number(error?.status) === 401) return { status: 'unauthorized', reference };
        lastStatus = 'missing';
      }
    }
    return { status: lastStatus, reference };
  }

  function acAssetIdForReference(reference, descriptor) {
    if (descriptor?.fileId) return descriptor.fileId;
    return reference?.sourceKey || reference?.fileId || reference?.pointer || descriptor?.assetId || null;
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

  // 与 chatgpt-degrade-checker 一样，从当前 DOM 抓 estuary 访问 URL：
  // fetch 接口返回的 file id 未必能凭空拼出可用下载 URL，页面里 img/a 的 currentSrc 才是实测可用来源。
  function acAssetCollectDomAssetUrls() {
    const urls = new Map();
    if (typeof document === 'undefined' || typeof document.querySelectorAll !== 'function') return urls;
    document.querySelectorAll('img[src], source[src], a[href]').forEach((element) => {
      const value = element.currentSrc || element.src || element.href || '';
      const fileId = acAssetExtractEstuaryFileId(value);
      if (fileId && !urls.has(fileId)) urls.set(fileId, value);
    });
    return urls;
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

  async function acAssetSha256(value, options = {}) {
    const bytes = value instanceof ArrayBuffer ? new Uint8Array(value)
      : value instanceof Uint8Array ? value : new TextEncoder().encode(String(value));
    const subtle = typeof crypto !== 'undefined' ? crypto.subtle : globalThis.crypto?.subtle;
    if (subtle) {
      const digest = await subtle.digest('SHA-256', bytes);
      return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
    }
    if (!options.allowInsecureFallback) throw new Error('SHA-256 不可用');
    return acAssetSha256Sync(String(value));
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
    const domUrls = acAssetCollectDomAssetUrls();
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
      const domUrl = normalized.fileId ? domUrls.get(normalized.fileId) : null;
      let filename = context.filename || metadata?.filename || acAssetGetFilename(normalized.sourceValue, fallbackName);
      if (metadata?.filename && acAssetExtensionFromName(metadata.filename) && !acAssetExtensionFromName(filename)) {
        filename = metadata.filename;
      }
      const mimeType = context.mimeType || metadata?.mimeType || '';
      references.push({
        sourceKey,
        sourceValue: normalized.sourceValue,
        sourceUrl: normalized.sourceUrl || domUrl || null,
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
    references.forEach((reference) => {
      if (!reference.fileId || reference.sourceUrl) return;
      const domUrl = domUrls.get(reference.fileId);
      if (domUrl) reference.sourceUrl = domUrl;
    });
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
        sha256: null,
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
    normalized.statistics.unavailableCount = normalized.statistics.missingCount;
    normalized.updatedAt = new Date().toISOString();
    return normalized;
  }

  const acAssetsApi = {
    DEFAULT_LIMITS: AC_ASSET_LIMITS,
    discoverReferences: acAssetDiscoverReferences,
    buildDescriptors: acAssetBuildDescriptors,
    createManifest: acAssetCreateManifest,
    applyManifest: acAssetApplyManifest,
    validateAssetBytes: acAssetValidateBytes,
    detectAssetFormat: acAssetDetectFormat,
    sha256: (value) => acAssetSha256(value, { allowInsecureFallback: true }),
    getAssetCandidates: acAssetGetCandidates,
    fetchAsset: acAssetFetchAsset,
    assetIdForReference: acAssetIdForReference,
    isSafeAssetPath: acAssetIsSafePath,
    isDownloadMetadata: acAssetIsDownloadMetadata,
    isAllowedUrl: acAssetIsAllowedUrl,
    redactUrl: acAssetRedactUrl,
    normalizeMime: acAssetNormalizeMime,
    sanitizeFilename: acAssetSanitizeFilename,
    getFileIdFromValue: acAssetGetFileIdFromValue,
    collectDomAssetUrls: acAssetCollectDomAssetUrls,
    formatFromMime: (value) => AC_MIME_FORMATS[acAssetNormalizeMime(value, '')] || null,
  };

  if (typeof window !== 'undefined') window.__AC_ASSETS__ = acAssetsApi;
