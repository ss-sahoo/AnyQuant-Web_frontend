const DEFAULT_PRODUCTION_API_URL = "https://api.anyquant.co.uk"

/**
 * Backend origin prefixed to every `/api/`, `/media/` and `/static/` path.
 *
 * Uses `NEXT_PUBLIC_API_URL` when set (with any trailing slash stripped);
 * in production builds without an explicit override, defaults to `https://api.anyquant.co.uk`.
 */
export function getApiBase(): string {
  const configured = process.env.NEXT_PUBLIC_API_URL?.trim()
  if (configured) {
    return configured.replace(/\/+$/, "")
  }
  return process.env.NODE_ENV === "production" ? DEFAULT_PRODUCTION_API_URL : ""
}

/**
 * Resolve a backend-relative URL (such as `/media/...` or `/api/...`) against `getApiBase()`.
 * Preserves already-absolute URLs (`http://`, `https://`, `data:`, `blob:`).
 */
export function resolveBackendUrl(url: string | null | undefined): string | null {
  if (!url) return null
  if (
    url.startsWith("http://") ||
    url.startsWith("https://") ||
    url.startsWith("data:") ||
    url.startsWith("blob:")
  ) {
    return url
  }
  const base = getApiBase()
  return `${base}${url.startsWith("/") ? url : `/${url}`}`
}
