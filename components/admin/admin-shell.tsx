"use client"

import type React from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { LayoutDashboard, Settings2, Users, ShieldAlert } from "lucide-react"
import AuthGuard from "@/hooks/useAuthGuard"
import { Sidebar } from "@/components/sidebar"
import { MobileSidebar } from "@/components/mobile-sidebar"
import { usePlatformSettings } from "@/lib/platform-settings"
import { cn } from "@/lib/utils"

const NAV = [
  { href: "/platform-admin/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/platform-admin/settings/", label: "Settings", icon: Settings2 },
  { href: "/platform-admin/users/", label: "Users & Runs", icon: Users },
]

/**
 * Frame for every admin page: login, the staff check, sidebars and the admin tabs.
 * The staff check only hides the UI; the backend refuses admin routes to non-staff.
 */
export function AdminShell({ children }: { children: React.ReactNode }) {
  return (
    <AuthGuard>
      <AdminFrame>{children}</AdminFrame>
    </AuthGuard>
  )
}

function AdminFrame({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || ""
  // `is_admin` is the backend's `is_staff`; a failed request reads as not admin.
  const { settings, loaded } = usePlatformSettings()
  const access = !loaded ? "checking" : settings.is_admin ? "allowed" : "denied"

  return (
    <div className="flex min-h-screen bg-[#121420] text-white">
      <div className="hidden md:block">
        <Sidebar currentPage="admin" />
      </div>
      <MobileSidebar currentPage="admin" />

      <main className="flex-1 p-4 md:p-8 w-full md:ml-16">
        <div className="max-w-7xl mx-auto">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6 mt-12 md:mt-0">
            <div>
              <p className="text-xs uppercase tracking-widest text-[#6BCAE2] mb-1">Admin</p>
              <h1 className="text-2xl md:text-3xl font-normal">Platform control</h1>
            </div>
            <nav className="flex gap-1 bg-[#1a1d2e] border border-gray-800 rounded-full p-1 self-start md:self-auto">
              {NAV.map(({ href, label, icon: Icon }) => {
                const active = href === "/platform-admin/" ? pathname === "/platform-admin/" || pathname === "/platform-admin" : pathname.startsWith(href.slice(0, -1))
                return (
                  <Link
                    key={href}
                    href={href}
                    className={cn(
                      "flex items-center gap-2 rounded-full px-4 py-2 text-sm transition-colors",
                      active ? "bg-[#6BCAE2] text-black" : "text-gray-300 hover:text-white hover:bg-white/5",
                    )}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{label}</span>
                  </Link>
                )
              })}
            </nav>
          </div>

          {access === "checking" && <div className="py-24 text-center text-gray-400">Checking access…</div>}
          {access === "denied" && (
            <div className="py-24 flex flex-col items-center text-center gap-3">
              <ShieldAlert className="w-10 h-10 text-red-400" />
              <h2 className="text-xl">Admin access required</h2>
              <p className="text-gray-400 text-sm max-w-md">
                Your account is not a staff account. Ask an administrator to set it as staff.
              </p>
              <Link href="/home" className="text-[#6BCAE2] text-sm hover:text-[#5AB9D1]">
                Back to home
              </Link>
            </div>
          )}
          {access === "allowed" && children}
        </div>
      </main>
    </div>
  )
}
