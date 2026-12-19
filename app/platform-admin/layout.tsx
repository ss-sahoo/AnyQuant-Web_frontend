import type React from "react"
import type { Metadata } from "next"
import { AdminShell } from "@/components/admin/admin-shell"

// Staff-only pages: kept out of search results (robots.ts disallows them as well).
export const metadata: Metadata = {
  title: { default: "Admin | AnyQuant", template: "%s | AnyQuant Admin" },
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
}

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <AdminShell>{children}</AdminShell>
}
