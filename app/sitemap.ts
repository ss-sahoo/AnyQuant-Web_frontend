import type { MetadataRoute } from "next"
import { getSiteUrl } from "@/lib/site-url"

// Served at /sitemap.xml for Google Search Console. Lists only pages a signed-out
// visitor can open; everything else needs a login, and /platform-admin is staff-only.
// Paths end in "/" because next.config.mjs sets trailingSlash.
const PUBLIC_PATHS = ["/auth/", "/auth/forgot-password/"]

export default function sitemap(): MetadataRoute.Sitemap {
  const base = getSiteUrl()
  return PUBLIC_PATHS.map((path) => ({
    url: `${base}${path}`,
    changeFrequency: "monthly",
    priority: path === "/auth/" ? 1 : 0.5,
  }))
}
