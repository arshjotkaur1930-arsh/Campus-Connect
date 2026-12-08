const API_BASE = (window.CAMPUS_API_BASE_URL || 'http://localhost:3000/api').replace(/\/$/, '');
export function getApiToken() { try { return localStorage.getItem('campus_connect_api_token') || ''; } catch { return ''; } }
export async function backendRequest(path, options = {}) {
  const token = getApiToken();
  const response = await fetch(`${API_BASE}${path.startsWith('/') ? path : `/${path}`}`, {
    method: options.method || 'GET',
    cache: 'no-store',
    headers: { Accept: 'application/json', ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(options.headers || {}) },
    ...(options.body ? { body: JSON.stringify(options.body) } : {}),
    signal: options.signal,
  });
  if (!response.ok) { const data = await response.json().catch(() => ({})); throw new Error(data.message || `Request failed (${response.status})`); }
  if (options.download) return response.blob();
  if (response.status === 204) return null;
  return response.json();
}
export { API_BASE };
