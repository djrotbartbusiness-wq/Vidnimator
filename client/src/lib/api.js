const RETRYABLE_STATUS = new Set([502, 503, 504]);
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function friendlyError(status) {
  if (status === 502 || status === 503 || status === 504) {
    return 'Server unavailable — the Vidnimator API is restarting or offline. If you use the dev server, start the API too (`npm run server`), then try again.';
  }
  if (status === 0) {
    return 'Cannot reach the Vidnimator server. Is `npm run server` running on port 5174?';
  }
  return null;
}

async function request(path, options = {}, attempt = 0) {
  const opts = { credentials: 'same-origin', ...options };
  if (opts.body && !(opts.body instanceof Blob) && !(opts.body instanceof ArrayBuffer) && typeof opts.body !== 'string') {
    opts.headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
    opts.body = JSON.stringify(opts.body);
  }
  const method = (opts.method || 'GET').toUpperCase();
  const retryable = method === 'GET' || path.includes('/status');
  let res;
  try {
    res = await fetch(path, opts);
  } catch (cause) {
    // Network failure (server down, dev proxy refused, tab offline).
    if (retryable && attempt < 2) {
      await wait(350 * (attempt + 1) * 2);
      return request(path, options, attempt + 1);
    }
    const error = new Error(friendlyError(0));
    error.status = 0;
    error.cause = cause;
    throw error;
  }
  const ct = res.headers.get('content-type') || '';
  const data = ct.includes('application/json') ? await res.json().catch(() => ({})) : null;
  if (!res.ok) {
    if (retryable && RETRYABLE_STATUS.has(res.status) && attempt < 2) {
      await wait(400 * (attempt + 1) * 2);
      return request(path, options, attempt + 1);
    }
    const error = new Error(data?.error || friendlyError(res.status) || `Request failed (${res.status})`);
    error.status = res.status;
    error.data = data;
    throw error;
  }
  return data;
}

export const api = {
  get: (path) => request(path),
  post: (path, body) => request(path, { method: 'POST', body }),
  put: (path, body) => request(path, { method: 'PUT', body }),
  patch: (path, body) => request(path, { method: 'PATCH', body }),
  del: (path) => request(path, { method: 'DELETE' }),
  upload: async (file) => {
    let res;
    try {
      res = await fetch('/api/media', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': file.type || 'application/octet-stream',
          'x-file-name': encodeURIComponent(file.name || 'asset'),
        },
        body: file,
      });
    } catch (cause) {
      const error = new Error(friendlyError(0));
      error.status = 0;
      error.cause = cause;
      throw error;
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || friendlyError(res.status) || 'Upload failed');
    return data;
  },
  raw: async (path, blob, headers = {}) => {
    let res;
    try {
      res = await fetch(path, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': blob.type || 'application/octet-stream', ...headers },
        body: blob,
      });
    } catch (cause) {
      const error = new Error(friendlyError(0));
      error.status = 0;
      error.cause = cause;
      throw error;
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || friendlyError(res.status) || `Request failed (${res.status})`);
    return data;
  },
};
