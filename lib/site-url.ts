const DEFAULT_SITE_URL = "https://app.anyquant.co.uk"

/** This app's public origin, for the sitemap and robots.txt. `NEXT_PUBLIC_SITE_URL` overrides it. */
export function getSiteUrl(): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim()
  return (configured || DEFAULT_SITE_URL).replace(/\/+$/, "")
}
