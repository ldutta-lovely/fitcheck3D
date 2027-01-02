import { apiOrigin } from './apiOrigin';

async function request(path, { token, signal, method = 'GET', body } = {}) {
  const headers = { Accept: 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body) headers['Content-Type'] = 'application/json';
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) abort();
  else signal?.addEventListener('abort', abort, { once: true });
  const timeout = setTimeout(abort, 12000);
  try {
    const response = await fetch(`${apiOrigin}/api${path}`, {
      method, headers, signal: controller.signal,
      cache: 'no-store', credentials: 'omit', redirect: 'error',
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data) {
      const error = new Error(data?.details?.[0] || data?.error || 'Account service unavailable. Try again.');
      error.status = response.status;
      throw error;
    }
    return data;
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', abort);
  }
}

export async function authenticate(mode, fields, signal) {
  const data = await request(`/auth/${mode === 'register' ? 'register' : 'login'}`, {
    method: 'POST', body: fields, signal,
  });
  if (typeof data.token !== 'string' || !data.user?.id || !Number.isFinite(data.expiresIn) || data.expiresIn <= 0) {
    throw new Error('Invalid account response. Try again.');
  }
  return { token: data.token, user: data.user, expiresAt: Date.now() + data.expiresIn * 1000 };
}

export async function readCloudProfile(options) {
  const { profiles } = await request('/profiles', options);
  if (!Array.isArray(profiles)) throw new Error('Invalid profile response');
  return profiles.find(profile => profile.isDefault) ?? profiles[0] ?? null;
}

export async function writeCloudProfile(id, body, options) {
  const path = id ? `/profiles/${encodeURIComponent(id)}` : '/profiles';
  const { profile } = await request(path, { ...options, method: id ? 'PUT' : 'POST', body });
  if (!profile?.id) throw new Error('Invalid profile response');
  return profile;
}

export async function readCloudLooks(options) {
  const looks = [];
  const limit = 100;
  for (let offset = 0; ; offset += limit) {
    const page = await request(`/looks?limit=${limit}&offset=${offset}`, options);
    if (!Array.isArray(page.looks) || !Number.isInteger(page.total)) throw new Error('Invalid looks response');
    looks.push(...page.looks);
    if (offset + page.looks.length >= page.total || page.looks.length < limit) return looks;
  }
}

export async function createCloudLook(body, options) {
  const { look } = await request('/looks', { ...options, method: 'POST', body });
  if (!look?.id) throw new Error('Invalid saved look response');
  return look;
}

export async function deleteCloudLook(id, options) {
  try {
    await request(`/looks/${encodeURIComponent(id)}`, { ...options, method: 'DELETE' });
  } catch (error) {
    if (error.status !== 404) throw error;
  }
}
