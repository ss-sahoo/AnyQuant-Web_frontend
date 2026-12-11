/**
 * Backend origin prefixed to every `/api/`, `/media/` and `/static/` path.
 * Empty means same origin: in production nginx on app.anyquant.co.uk proxies those paths to Django.
 */
export function getApiBase(): string {
  return process.env.NEXT_PUBLIC_API_URL ?? ""
}
