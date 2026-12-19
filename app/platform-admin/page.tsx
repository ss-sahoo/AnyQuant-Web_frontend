import type { Metadata } from "next"
import { AdminDashboard } from "@/components/admin/admin-dashboard"

// The layout's title template skips a page in its own segment, so spell it out.
export const metadata: Metadata = { title: { absolute: "Dashboard | AnyQuant Admin" } }

export default function AdminDashboardPage() {
  return <AdminDashboard />
}
