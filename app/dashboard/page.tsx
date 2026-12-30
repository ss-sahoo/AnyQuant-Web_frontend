import { redirect } from "next/navigation"

// The old dashboard showed only sample data. Kept so existing links open the real strategy list.
export default function DashboardPage() {
  redirect("/home")
}
