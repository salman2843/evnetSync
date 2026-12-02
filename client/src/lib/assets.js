import api from '../api/axios.js';

export function apiOrigin() {
  try {
    return new URL(api.defaults.baseURL).origin;
  } catch {
    // Same fallback as the Axios default, so OAuth links still work locally.
    return 'http://localhost:5000';
  }
}

// Uploaded files live on the API origin (/uploads/...) while the client runs on
// its own origin in development. Prefix relative paths so an <img> can load
// them. Absolute URLs are left untouched.
export function assetUrl(path) {
  if (!path) return '';
  if (/^(https?:)?\/\//i.test(path) || path.startsWith('data:')) return path;

  const clean = path.startsWith('/') ? path : `/${path}`;
  return `${apiOrigin()}${clean}`;
}
