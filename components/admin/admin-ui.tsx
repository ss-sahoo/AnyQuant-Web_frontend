"use client"

import type React from "react"
import { AlertTriangle } from "lucide-react"
import { cn } from "@/lib/utils"
import type { UsageKind } from "@/lib/admin-usage"

// Categorical slots for the five run kinds on the dark surface; checked with the
// dataviz validator against #1a1d2e (all checks pass). Fixed per kind, never by rank.
export const KIND_COLORS: Record<UsageKind, string> = {
  backtest: "#338ced",
  optimisation: "#e76624",
  walk_forward: "#00a888",
  market_sim_v1: "#d28e05",
  market_sim_v2: "#e24d8b",
}

export function AdminCard({ title, action, children, className }: {
  title?: string
  action?: React.ReactNode
  children: React.ReactNode
  className?: string
}) {
  return (
    <section className={cn("bg-[#1a1d2e] border border-gray-800 rounded-xl p-5", className)}>
      {(title || action) && (
        <div className="flex items-center justify-between gap-3 mb-4">
          {title && <h2 className="text-base font-medium text-white">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  )
}

export function StatTile({ label, value, hint }: { label: string; value: React.ReactNode; hint?: React.ReactNode }) {
  return (
    <div className="bg-[#1a1d2e] border border-gray-800 rounded-xl p-4">
      <p className="text-xs text-gray-400 mb-2">{label}</p>
      <p className="text-2xl font-light text-white tabular-nums">{value}</p>
      {hint && <p className="text-xs text-gray-500 mt-1">{hint}</p>}
    </div>
  )
}

export function ErrorPanel({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="flex items-start gap-3 bg-red-500/10 border border-red-500/40 text-red-200 rounded-xl p-4 text-sm">
      <AlertTriangle className="w-5 h-5 shrink-0 text-red-400" />
      <div className="flex-1">{message}</div>
      {onRetry && (
        <button onClick={onRetry} className="text-[#6BCAE2] hover:text-[#5AB9D1] shrink-0">
          Retry
        </button>
      )}
    </div>
  )
}

export function KindSwatch({ kind }: { kind: UsageKind }) {
  return <span className="inline-block w-2.5 h-2.5 rounded-sm shrink-0" style={{ background: KIND_COLORS[kind] }} />
}

export const formatNumber = (n: number | null | undefined) =>
  n == null || !Number.isFinite(Number(n)) ? "—" : Number(n).toLocaleString()

export const formatUsd = (n: number | string | null | undefined) => {
  const v = Number(n)
  return n == null || !Number.isFinite(v) ? "—" : `$${v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

export const formatHours = (seconds: number | null | undefined) => {
  const v = Number(seconds)
  if (seconds == null || !Number.isFinite(v)) return "—"
  return v < 3600 ? `${Math.round(v / 60)}m` : `${(v / 3600).toFixed(1)}h`
}

export const formatDateTime = (iso: string | null | undefined) => {
  if (!iso) return "—"
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })
}

export const formatDate = (iso: string | null | undefined) => {
  if (!iso) return "—"
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString(undefined, { dateStyle: "medium" })
}

/** Status pill; colour plus text, never colour alone. */
export function StatusPill({ status }: { status: string }) {
  const tone: Record<string, string> = {
    completed: "bg-green-500/15 text-green-300",
    running: "bg-sky-500/15 text-sky-300",
    pending: "bg-sky-500/15 text-sky-300",
    creating_droplet: "bg-sky-500/15 text-sky-300",
    failed: "bg-red-500/15 text-red-300",
    cancelled: "bg-gray-500/20 text-gray-300",
  }
  return (
    <span className={cn("inline-block rounded-full px-2 py-0.5 text-xs", tone[status] ?? "bg-gray-500/20 text-gray-300")}>
      {status.replace(/_/g, " ")}
    </span>
  )
}
