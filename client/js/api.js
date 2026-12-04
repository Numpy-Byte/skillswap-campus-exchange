window.API = {
  async request(path, options = {}) {
    const isForm = options.body instanceof FormData;
    const res = await fetch(path, {
      credentials: 'include',
      headers: isForm ? (options.headers || {}) : { 'Content-Type': 'application/json', ...(options.headers || {}) },
      ...options,
      body: options.body && !isForm && typeof options.body !== 'string' ? JSON.stringify(options.body) : options.body,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || `Request failed (${res.status})`);
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  },
  get: (p) => window.API.request(p),
  post: (p, b) => window.API.request(p, { method: 'POST', body: b }),
  patch: (p, b) => window.API.request(p, { method: 'PATCH', body: b }),
  del: (p) => window.API.request(p, { method: 'DELETE' }),
};
