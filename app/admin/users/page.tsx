import type { Metadata } from "next"
import { AdminUsageMonitor } from "@/components/admin/admin-usage-monitor"

export const metadata: Metadata = { title: "User Quotas & Runs" }

export default function AdminUsersPage() {
  return <AdminUsageMonitor />
}
