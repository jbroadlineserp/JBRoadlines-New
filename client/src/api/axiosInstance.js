import axios from 'axios';
import toast from 'react-hot-toast';

// ── Token key (must match AuthContext) ───────────────────────────────────────
const TOKEN_KEY = 'jb_token';

// ── Helper: detect localhost / private-network addresses ─────────────────────
const isLocalAddress = (url) => {
  if (!url) return false;
  // Match localhost, 127.x.x.x, 192.168.x.x, 10.x.x.x, 172.16-31.x.x
  return /localhost|127\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+/.test(url);
};

const RENDER_API_URL = 'https://jbroadlines.onrender.com/api/v1';

// Vite dev proxies /api — always use relative path (works on mobile LAN too)
export const getApiBaseURL = () => {
  if (import.meta.env.DEV) return '/api/v1';

  if (typeof window === 'undefined') return RENDER_API_URL;

  const host = window.location.hostname;
  const isLocalClient = host === 'localhost' || host === '127.0.0.1';
  const envUrl = (import.meta.env.VITE_API_URL || '').trim();

  // In production on remote hosts (e.g. Vercel), never fall back to relative /api/v1 or localhost
  if (!isLocalClient && (!envUrl || isLocalAddress(envUrl))) {
    return RENDER_API_URL;
  }

  if (!envUrl) return '/api/v1';

  // Fix any typos like /api/v or /api/v/
  if (envUrl === '/api/v' || envUrl === '/api/v/') return '/api/v1';
  if (envUrl.endsWith('/api/v')) return `${envUrl.slice(0, -6)}/api/v1`;
  if (envUrl.endsWith('/api/v/')) return `${envUrl.slice(0, -7)}/api/v1`;

  if (envUrl.endsWith('/v1')) return envUrl;
  if (envUrl.endsWith('/api/')) return `${envUrl}v1`;
  if (envUrl.endsWith('/api')) return `${envUrl}/v1`;
  return envUrl;
};

// ── Axios Instance ────────────────────────────────────────────────────────────
const api = axios.create({
  baseURL: '/api/v1',
  timeout: 60000, // 60s — Render free tier needs ~30-50s to cold-start
  headers: {
    'Content-Type': 'application/json',
  },
  withCredentials: true,
});

// ── Request Interceptor: Auto-attach Bearer token ────────────────────────────
api.interceptors.request.use(
  (config) => {
    config.baseURL = getApiBaseURL();
    const token = localStorage.getItem(TOKEN_KEY);
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// ── Toast deduplication: prevent spam of identical error messages ─────────────
const toastDebounceMap = new Map();
const showToast = (msg, duration = 4000) => {
  if (toastDebounceMap.has(msg)) return;
  toastDebounceMap.set(msg, true);
  toast.error(msg);
  setTimeout(() => toastDebounceMap.delete(msg), duration);
};

const shouldShowNetworkToast = (error) => {
  if (error.code === 'ERR_CANCELED' || error.name === 'CanceledError') return false;

  const url = error.config?.url || '';
  if (url.includes('/auth/me') || url.includes('/auth/logout')) return false;
  if (error.config?.__silentNetwork) return false;

  return true;
};

// ── Auto-retry once on timeout / network error (handles Render cold-start) ───
const isRetryable = (error) => {
  if (error.name === 'CanceledError' || error.code === 'ERR_CANCELED') return false;
  if (!error.config) return false;
  if (error.config.__retried) return false;
  const code = error.code;
  return code === 'ECONNABORTED' || code === 'ERR_NETWORK' || !error.response;
};

// ── Response Interceptor: Global error handling ──────────────────────────────
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    // Retry once on cold-start timeout / network error
    if (isRetryable(error)) {
      error.config.__retried = true;
      try {
        return await api.request(error.config);
      } catch (retryErr) {
        // fall through to normal error handling below
      }
    }

    const { response } = error;
    const url = error.config?.url || '';
    const isLogout = url.includes('/auth/logout');

    if (isLogout) {
      return Promise.reject(error);
    }

    if (!response) {
      if (shouldShowNetworkToast(error)) {
        showToast('Network error. Please check your connection.', 6000);
      }
      return Promise.reject(error);
    }

    const { status, data } = response;
    const isPublicAuth = /\/auth\/(login|register|forgotpassword|resetpassword)/.test(url);

    // ── Session expired → clear token & redirect ────────────────────────────
    if (status === 401 && !isPublicAuth) {
      const msg = data?.message || 'Session expired. Please log in again.';
      if (!window.__auth401debounce__) {
        window.__auth401debounce__ = true;
        showToast(msg);
        localStorage.removeItem(TOKEN_KEY);
        setTimeout(() => {
          window.__auth401debounce__ = false;
          if (!window.location.pathname.startsWith('/login')) {
            window.location.href = '/login';
          }
        }, 1500);
      }
    }

    if (status === 403) {
      showToast(data?.message || 'You do not have permission.');
    }

    if (status === 404 && !error.config?.__silentNetwork) {
      const method = error.config?.method?.toLowerCase();
      if (method && method !== 'get') {
        showToast(data?.message || 'Resource not found.');
      }
    }

    if (status === 429) {
      showToast('Too many requests. Please slow down.');
    }

    if (status >= 500) {
      showToast('Server error. Please try again later.');
    }

    return Promise.reject(error);
  }
);

export default api;
