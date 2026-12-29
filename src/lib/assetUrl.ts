/// <reference types="vite/client" />

/**
 * Resolves a `public/` root-relative asset path against Vite's `BASE_URL`
 * so the app works identically at `/` (localhost/custom domain) and `/<repo>/` (GitHub Pages).
 */
export function pubUrl(path: string): string {
  if (!path || /^(?:https?:|data:|blob:|mailto:)/i.test(path)) return path;
  const base = import.meta.env.BASE_URL || '/';
  const cleanBase = base.endsWith('/') ? base : `${base}/`;
  const cleanPath = path.startsWith('/') ? path.slice(1) : path;
  return `${cleanBase}${cleanPath}`;
}
