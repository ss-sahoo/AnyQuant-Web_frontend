import type { MetadataRoute } from "next"
import { getSiteUrl } from "@/lib/site-url"

// Served at /robots.txt. Crawlers may read the sign-in pages; signed-in and admin
// pages are disallowed (admin pages also send noindex from app/platform-admin/layout.tsx).
export default function robots(): MetadataRoute.Robots {
  const base = getSiteUrl()
  return {
    rules: {
      userAgent: "*",
      allow: ["/auth/"],
      disallow: [
        "/platform-admin/",
        "/home/",
        "/dashboard/",
        "/profile/",
        "/strategy-builder/",
        "/strategy-testing/",
        "/backtest-results/",
        "/custom-backtest-results/",
        "/optimization-results/",
        "/walk-forward-results/",
      ],
    },
    sitemap: `${base}/sitemap.xml`,
    host: base,
  }
}
