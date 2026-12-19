"use client"

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import { getAdminUsageSummary } from "@/app/AllApiCalls"
import { USAGE_KINDS, type UsageSummary } from "@/lib/admin-usage"
import { cn } from "@/lib/utils"
import {
  AdminCard,
  ErrorPanel,
  KIND_COLORS,
  KindSwatch,
  StatTile,
  StatusPill,
  formatDateTime,
  formatHours,
  formatNumber,
  formatUsd,
} from "./admin-ui"

const PERIODS = [7, 30, 90] as const

const SURFACE = "#1a1d2e"
const AXIS = { stroke: "#4b5563", fontSize: 11, tick: { fill: "#9ca3af" } }

const shortDate = (iso: string) => {
  // `YYYY-MM-DD` from the backend is a UTC calendar day: format its parts, not a Date in local time.
  const [, m, d] = iso.split("-")
  return `${d}/${m}`
}

export function AdminDashboard() {
  const [days, setDays] = useState<(typeof PERIODS)[number]>(30)
  const [data, setData] = useState<UsageSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(() => {
    setLoading(true)
    setError(null)
    getAdminUsageSummary({ days })
      .then((d: UsageSummary) => setData(d))
      .catch((e: any) => setError(e?.message === "Not Found" ? "The admin usage API is not available on this backend yet." : e?.message || "Failed to load usage"))
      .finally(() => setLoading(false))
  }, [days])

  useEffect(load, [load])

  const totals = data
    ? USAGE_KINDS.reduce(
        (acc, { key }) => {
          const k = data.runs[key]
          acc.runs += k?.total ?? 0
          acc.failed += k?.failed ?? 0
          acc.running += k?.running ?? 0
          return acc
        },
        { runs: 0, failed: 0, running: 0 },
      )
    : null

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-gray-400">
          {data ? `Usage from ${data.period.start.slice(0, 10)} to ${data.period.end.slice(0, 10)} (UTC)` : "Platform usage"}
        </p>
        <div className="flex gap-1 bg-[#1a1d2e] border border-gray-800 rounded-full p-1" role="group" aria-label="Period">
          {PERIODS.map((p) => (
            <button
              key={p}
              onClick={() => setDays(p)}
              className={cn(
                "rounded-full px-3 py-1 text-xs transition-colors",
                days === p ? "bg-[#6BCAE2] text-black" : "text-gray-300 hover:text-white",
              )}
            >
              {p}d
            </button>
          ))}
        </div>
      </div>

      {error && <ErrorPanel message={error} onRetry={load} />}
      {loading && !data && <div className="py-24 text-center text-gray-400">Loading usage…</div>}

      {data && totals && (
        <div className={cn("space-y-6 transition-opacity", loading && "opacity-60")}>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
            <StatTile label="Users" value={formatNumber(data.users.total)} hint={`${formatNumber(data.users.new)} new · ${formatNumber(data.users.staff)} staff`} />
            <StatTile label="Active users" value={formatNumber(data.users.active)} hint={`ran something in ${data.period.days}d`} />
            <StatTile label="Runs" value={formatNumber(totals.runs)} hint={`${totals.runs ? Math.round((totals.failed / totals.runs) * 100) : 0}% failed`} />
            <StatTile label="Running now" value={formatNumber(data.running_jobs.length)} />
            <StatTile label="Cloud spend" value={formatUsd(data.cloud_cost_usd)} hint="droplet cost" />
            <StatTile label="Compute" value={formatHours(data.compute_seconds)} hint="run time, all kinds" />
          </div>

          <AdminCard title="Runs per day">
            <div className="flex flex-wrap gap-x-4 gap-y-1 mb-3 text-xs text-gray-300">
              {USAGE_KINDS.map(({ key, label }) => (
                <span key={key} className="flex items-center gap-1.5">
                  <KindSwatch kind={key} /> {label}
                </span>
              ))}
            </div>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.daily} margin={{ top: 4, right: 4, left: -16, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke="#2b2e38" />
                  <XAxis dataKey="date" tickFormatter={shortDate} {...AXIS} tickLine={false} minTickGap={16} />
                  <YAxis allowDecimals={false} {...AXIS} tickLine={false} axisLine={false} />
                  <Tooltip
                    cursor={{ fill: "rgba(255,255,255,0.04)" }}
                    contentStyle={{ background: "#141721", border: "1px solid #374151", borderRadius: 8, fontSize: 12 }}
                    labelStyle={{ color: "#e5e7eb" }}
                    itemStyle={{ color: "#e5e7eb" }}
                    labelFormatter={(d: string) => d}
                  />
                  {USAGE_KINDS.map(({ key, label }, i) => (
                    <Bar
                      key={key}
                      dataKey={key}
                      name={label}
                      stackId="runs"
                      fill={KIND_COLORS[key]}
                      stroke={SURFACE}
                      strokeWidth={1}
                      radius={i === USAGE_KINDS.length - 1 ? [4, 4, 0, 0] : 0}
                      maxBarSize={28}
                    />
                  ))}
                </BarChart>
              </ResponsiveContainer>
            </div>
          </AdminCard>

          <div className="grid lg:grid-cols-2 gap-6">
            <AdminCard title="Runs by kind">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-gray-400 border-b border-gray-800">
                    <th className="py-2 font-normal">Kind</th>
                    <th className="py-2 font-normal text-right">Total</th>
                    <th className="py-2 font-normal text-right">Completed</th>
                    <th className="py-2 font-normal text-right">Failed</th>
                    <th className="py-2 font-normal text-right">Cancelled</th>
                    <th className="py-2 font-normal text-right">Running</th>
                  </tr>
                </thead>
                <tbody className="tabular-nums">
                  {USAGE_KINDS.map(({ key, label }) => {
                    const k = data.runs[key]
                    return (
                      <tr key={key} className="border-b border-gray-800/60 last:border-0">
                        <td className="py-2">
                          <span className="flex items-center gap-2">
                            <KindSwatch kind={key} /> {label}
                          </span>
                        </td>
                        <td className="py-2 text-right">{formatNumber(k?.total)}</td>
                        <td className="py-2 text-right text-gray-300">{formatNumber(k?.completed)}</td>
                        <td className="py-2 text-right text-gray-300">{formatNumber(k?.failed)}</td>
                        <td className="py-2 text-right text-gray-300">{formatNumber(k?.cancelled)}</td>
                        <td className="py-2 text-right text-gray-300">{formatNumber(k?.running)}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </AdminCard>

            <AdminCard
              title="Top users by cloud spend"
              action={<Link href="/platform-admin/users/" className="text-xs text-[#6BCAE2] hover:text-[#5AB9D1]">All users →</Link>}
            >
              {data.top_users.length === 0 ? (
                <p className="text-sm text-gray-400">No runs in this period.</p>
              ) : (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs text-gray-400 border-b border-gray-800">
                      <th className="py-2 font-normal">User</th>
                      <th className="py-2 font-normal text-right">Runs</th>
                      <th className="py-2 font-normal text-right">Cloud spend</th>
                    </tr>
                  </thead>
                  <tbody className="tabular-nums">
                    {data.top_users.map((u) => (
                      <tr key={u.user_id} className="border-b border-gray-800/60 last:border-0">
                        <td className="py-2">
                          <Link href={`/platform-admin/users/?user=${u.user_id}`} className="hover:text-[#6BCAE2]">
                            <span className="block truncate max-w-[220px]">{u.username || `User ${u.user_id}`}</span>
                            <span className="block text-xs text-gray-500 truncate max-w-[220px]">{u.email}</span>
                          </Link>
                        </td>
                        <td className="py-2 text-right">{formatNumber(u.runs)}</td>
                        <td className="py-2 text-right">{formatUsd(u.cloud_cost_usd)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </AdminCard>
          </div>

          <AdminCard title="Running now">
            {data.running_jobs.length === 0 ? (
              <p className="text-sm text-gray-400">Nothing is running.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs text-gray-400 border-b border-gray-800">
                      <th className="py-2 font-normal">User</th>
                      <th className="py-2 font-normal">Kind</th>
                      <th className="py-2 font-normal">Where</th>
                      <th className="py-2 font-normal">Started</th>
                      <th className="py-2 font-normal">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.running_jobs.map((j) => (
                      <tr key={j.id} className="border-b border-gray-800/60 last:border-0">
                        <td className="py-2">
                          <Link href={`/platform-admin/users/?user=${j.user_id}`} className="hover:text-[#6BCAE2]">
                            {j.username || `User ${j.user_id}`}
                          </Link>
                        </td>
                        <td className="py-2">
                          <span className="flex items-center gap-2">
                            <KindSwatch kind={j.kind} />
                            {USAGE_KINDS.find((k) => k.key === j.kind)?.one ?? j.kind}
                          </span>
                        </td>
                        <td className="py-2 text-gray-300">{j.execution}</td>
                        <td className="py-2 text-gray-300">{formatDateTime(j.started_at)}</td>
                        <td className="py-2"><StatusPill status="running" /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </AdminCard>
        </div>
      )}
    </div>
  )
}
