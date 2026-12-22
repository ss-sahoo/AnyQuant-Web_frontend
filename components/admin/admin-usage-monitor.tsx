"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { ChevronLeft, ChevronRight, Search, X } from "lucide-react"
import { listAdminRuns, listAdminUsageUsers, updateAdminUser } from "@/app/AllApiCalls"
import { usePlatformSettings, type ValueSetting } from "@/lib/platform-settings"
import { USAGE_KINDS, type UsageEvent, type UsageRunsPage, type UsageUserRow, type UsageUsersPage } from "@/lib/admin-usage"
import { cn } from "@/lib/utils"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { AdminCreateUser } from "./admin-create-user"
import {
  AdminCard,
  ErrorPanel,
  KindSwatch,
  StatusPill,
  formatDate,
  formatDateTime,
  formatHours,
  formatNumber,
  formatUsd,
} from "./admin-ui"

const PAGE_SIZE = 25

const apiError = (e: any, what: string) =>
  e?.message === "Not Found" ? `The admin ${what} API is not available on this backend yet.` : e?.message || `Failed to load ${what}`

/** Debounced copy of a value, for search boxes. */
function useDebounced<T>(value: T, ms = 350): T {
  const [v, setV] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return v
}

type Tab = "users" | "runs"
type UserFilter = { id: number; label: string } | null

export function AdminUsageMonitor() {
  const [tab, setTab] = useState<Tab>("users")
  const [userFilter, setUserFilter] = useState<UserFilter>(null)

  // `?user=<id>` (dashboard links) opens that user's runs; `?tab=runs` the run list.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const id = Number(params.get("user"))
    if (Number.isInteger(id) && id > 0) {
      setUserFilter({ id, label: `User ${id}` })
      setTab("runs")
    } else if (params.get("tab") === "runs") {
      setTab("runs")
    }
  }, [])

  const showUserRuns = (u: UsageUserRow) => {
    setUserFilter({ id: u.id, label: u.username || u.email || `User ${u.id}` })
    setTab("runs")
  }

  return (
    <div className="space-y-6">
      <div className="flex gap-6 border-b border-gray-800" role="tablist">
        {([
          ["users", "Users & usage"],
          ["runs", "All runs"],
        ] as const).map(([key, label]) => (
          <button
            key={key}
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={cn(
              "pb-3 -mb-px text-sm border-b-2 transition-colors",
              tab === key ? "border-[#6BCAE2] text-white" : "border-transparent text-gray-400 hover:text-white",
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "users" ? (
        <UsersUsageTable onShowRuns={showUserRuns} />
      ) : (
        <RunsTable userFilter={userFilter} onClearUser={() => setUserFilter(null)} />
      )}
    </div>
  )
}

// ── Users & usage ────────────────────────────────────────────────────────────

function UsersUsageTable({ onShowRuns }: { onShowRuns: (u: UsageUserRow) => void }) {
  // The only per-user limit the backend has (docs/admin-settings.md, "Cloud and quotas").
  const jobsCap = usePlatformSettings().settings.settings["cloud.max_concurrent_jobs_per_user"] as ValueSetting | undefined
  const [search, setSearch] = useState("")
  const debounced = useDebounced(search)
  const [ordering, setOrdering] = useState("-month_cloud_cost_usd")
  const [page, setPage] = useState(1)
  const [data, setData] = useState<UsageUsersPage | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [creatingUser, setCreatingUser] = useState(false)
  const [updatingUserId, setUpdatingUserId] = useState<number | null>(null)
  const [updateError, setUpdateError] = useState<string | null>(null)
  // The backend refuses self-deactivation too; hiding the button saves the round trip.
  const [currentUserId, setCurrentUserId] = useState<number | null>(null)
  useEffect(() => setCurrentUserId(Number(localStorage.getItem("user_id")) || null), [])

  useEffect(() => setPage(1), [debounced, ordering])

  const load = useCallback(() => {
    setLoading(true)
    setError(null)
    listAdminUsageUsers({ search: debounced, ordering, page, page_size: PAGE_SIZE })
      .then((d: UsageUsersPage) => setData(d))
      .catch((e: any) => setError(apiError(e, "users")))
      .finally(() => setLoading(false))
  }, [debounced, ordering, page])

  useEffect(load, [load])

  const setActive = async (u: UsageUserRow, isActive: boolean) => {
    const name = u.username || u.email || `User ${u.id}`
    if (
      !isActive &&
      !window.confirm(`Deactivate ${name}? They cannot log in and are signed out on their next request. Running jobs keep running.`)
    ) {
      return
    }
    setUpdatingUserId(u.id)
    setUpdateError(null)
    try {
      await updateAdminUser(u.id, { is_active: isActive })
      load()
    } catch (e: any) {
      setUpdateError(e?.message === "Not Found" ? "The admin user update API is not available on this backend yet." : e?.message || "Failed to update account")
    } finally {
      setUpdatingUserId(null)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col md:flex-row gap-3 md:items-center justify-between">
        <SearchBox value={search} onChange={setSearch} placeholder="Search username or email" />
        <div className="flex flex-wrap gap-2">
          <Select
            value={ordering}
            onChange={setOrdering}
            options={[
              ["-month_cloud_cost_usd", "Highest spend this month"],
              ["-month_runs", "Most runs this month"],
              ["-last_activity", "Most recently active"],
              ["-date_joined", "Newest users"],
              ["username", "Username A–Z"],
            ]}
          />
          <button
            onClick={() => setCreatingUser(true)}
            className="bg-[#6BCAE2] hover:bg-[#5AB9D1] text-black rounded-full px-4 py-2 text-sm"
          >
            Create account
          </button>
        </div>
      </div>

      {data && (
        <p className="text-xs text-gray-500">
          Run counts and spend from {data.quota_period.start.slice(0, 10)} to {data.quota_period.end.slice(0, 10)} (UTC).
        </p>
      )}
      {error && <ErrorPanel message={error} onRetry={load} />}
      {updateError && <ErrorPanel message={updateError} />}

      <Dialog open={creatingUser} onOpenChange={setCreatingUser}>
        <DialogContent
          aria-describedby={undefined}
          className="max-w-2xl max-h-[90vh] overflow-y-auto border-0 bg-transparent p-0 shadow-none text-gray-400"
        >
          <DialogTitle className="sr-only">Create account</DialogTitle>
          <AdminCreateUser
            onCreated={() => {
              setCreatingUser(false)
              load()
            }}
          />
        </DialogContent>
      </Dialog>

      <AdminCard className="p-0 overflow-hidden">
        <div className={cn("overflow-x-auto transition-opacity", loading && "opacity-60")}>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-gray-400 border-b border-gray-800 bg-[#141721]">
                <th className="px-4 py-3 font-normal">User</th>
                {USAGE_KINDS.map(({ key, label }) => (
                  <th key={key} className="px-3 py-3 font-normal min-w-[110px]">
                    <span className="flex items-center gap-1.5">
                      <KindSwatch kind={key} /> {label}
                    </span>
                  </th>
                ))}
                <th className="px-3 py-3 font-normal min-w-[120px]">Cloud spend</th>
                <th className="px-3 py-3 font-normal">Cloud jobs now</th>
                <th className="px-3 py-3 font-normal">Last active</th>
                <th className="px-4 py-3 font-normal" />
              </tr>
            </thead>
            <tbody>
              {data?.results.map((u) => (
                <tr key={u.id} className="border-b border-gray-800/60 last:border-0 hover:bg-white/[0.02]">
                  <td className="px-4 py-3">
                    <span className="block truncate max-w-[200px]">{u.username || `User ${u.id}`}</span>
                    <span className="block text-xs text-gray-500 truncate max-w-[200px]">{u.email}</span>
                    <span className="flex gap-1 mt-1">
                      {u.is_staff && <Tag tone="sky">staff</Tag>}
                      {!u.is_active && <Tag tone="gray">inactive</Tag>}
                    </span>
                  </td>
                  {USAGE_KINDS.map(({ key }) => (
                    <td key={key} className="px-3 py-3">
                      <span className="tabular-nums">{formatNumber(u.month_runs?.[key] ?? 0)}</span>
                    </td>
                  ))}
                  <td className="px-3 py-3">
                    <span className="tabular-nums">{formatUsd(u.month_cloud_cost_usd ?? 0)}</span>
                  </td>
                  <td className="px-3 py-3 tabular-nums">
                    <span className={cn(jobsCap && u.running_cloud_jobs >= Number(jobsCap.value) && "text-amber-300")}>
                      {u.running_cloud_jobs}
                    </span>
                    {jobsCap && <span className="text-gray-500"> / {String(jobsCap.value)}</span>}
                  </td>
                  <td className="px-3 py-3 text-gray-300 whitespace-nowrap">{formatDate(u.last_activity)}</td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <button onClick={() => onShowRuns(u)} className="text-[#6BCAE2] hover:text-[#5AB9D1] text-xs">
                      View runs →
                    </button>
                    {u.id !== currentUserId && (
                      <button
                        onClick={() => setActive(u, !u.is_active)}
                        disabled={updatingUserId === u.id}
                        className={cn(
                          "ml-4 text-xs disabled:opacity-40",
                          u.is_active ? "text-red-400 hover:text-red-300" : "text-green-400 hover:text-green-300",
                        )}
                      >
                        {updatingUserId === u.id ? "Saving…" : u.is_active ? "Deactivate" : "Activate"}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {data && data.results.length === 0 && (
                <tr>
                  <td colSpan={USAGE_KINDS.length + 5} className="px-4 py-12 text-center text-gray-400">
                    No users match.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </AdminCard>

      {data && <Pager page={page} count={data.count} onPage={setPage} />}
    </div>
  )
}

// ── All runs ─────────────────────────────────────────────────────────────────

const STATUSES = ["running", "completed", "failed", "cancelled"]

function RunsTable({ userFilter, onClearUser }: { userFilter: UserFilter; onClearUser: () => void }) {
  const [kind, setKind] = useState("")
  const [status, setStatus] = useState("")
  const [search, setSearch] = useState("")
  const debounced = useDebounced(search)
  const [dateFrom, setDateFrom] = useState("")
  const [dateTo, setDateTo] = useState("")
  const [page, setPage] = useState(1)
  const [data, setData] = useState<UsageRunsPage | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [expanded, setExpanded] = useState<number | null>(null)
  const userId = userFilter?.id ?? null

  // Back to page 1 whenever a filter changes; skip the first render so a deep link keeps page 1 anyway.
  const first = useRef(true)
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    setPage(1)
  }, [kind, status, debounced, dateFrom, dateTo, userId])

  const load = useCallback(() => {
    setLoading(true)
    setError(null)
    listAdminRuns({
      kind,
      status,
      user_id: userId,
      search: debounced,
      date_from: dateFrom,
      date_to: dateTo,
      page,
      page_size: PAGE_SIZE,
    })
      .then((d: UsageRunsPage) => setData(d))
      .catch((e: any) => setError(apiError(e, "runs")))
      .finally(() => setLoading(false))
  }, [kind, status, userId, debounced, dateFrom, dateTo, page])

  useEffect(load, [load])

  // A deep link knows only the id; name the chip once a row shows the user.
  const userLabel =
    userFilter && data?.results[0]?.user_id === userFilter.id
      ? data.results[0].username || data.results[0].email || userFilter.label
      : userFilter?.label

  const anyFilter = kind || status || search || dateFrom || dateTo

  return (
    <div className="space-y-4">
      <div className="flex flex-col lg:flex-row gap-3 lg:items-center justify-between">
        <SearchBox value={search} onChange={setSearch} placeholder="Search user, email or strategy" />
        <div className="flex flex-wrap gap-2 items-center">
          <Select
            value={kind}
            onChange={setKind}
            options={[["", "All kinds"], ...USAGE_KINDS.map(({ key, label }) => [key, label] as [string, string])]}
          />
          <Select
            value={status}
            onChange={setStatus}
            options={[["", "All statuses"], ...STATUSES.map((s) => [s, s[0].toUpperCase() + s.slice(1)] as [string, string])]}
          />
          <DateInput label="From" value={dateFrom} onChange={setDateFrom} max={dateTo || undefined} />
          <DateInput label="To" value={dateTo} onChange={setDateTo} min={dateFrom || undefined} />
          {anyFilter && (
            <button
              onClick={() => {
                setKind("")
                setStatus("")
                setSearch("")
                setDateFrom("")
                setDateTo("")
              }}
              className="text-xs text-gray-400 hover:text-white"
            >
              Clear filters
            </button>
          )}
        </div>
      </div>

      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-gray-500">
          {data ? `${formatNumber(data.count)} runs` : "Runs"} · newest first · date filters are UTC days
        </p>
        {userFilter && (
          <span className="flex items-center gap-2 bg-[#6BCAE2]/10 border border-[#6BCAE2]/40 text-[#6BCAE2] rounded-full pl-3 pr-1 py-1 text-xs">
            Runs by {userLabel}
            <button onClick={onClearUser} aria-label="Show every user's runs" className="rounded-full p-0.5 hover:bg-white/10">
              <X className="w-3.5 h-3.5" />
            </button>
          </span>
        )}
      </div>

      {error && <ErrorPanel message={error} onRetry={load} />}

      <AdminCard className="p-0 overflow-hidden">
        <div className={cn("overflow-x-auto transition-opacity", loading && "opacity-60")}>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-gray-400 border-b border-gray-800 bg-[#141721]">
                <th className="px-4 py-3 font-normal">Started</th>
                <th className="px-3 py-3 font-normal">User</th>
                <th className="px-3 py-3 font-normal">Kind</th>
                <th className="px-3 py-3 font-normal">Strategy</th>
                <th className="px-3 py-3 font-normal">Where</th>
                <th className="px-3 py-3 font-normal">Status</th>
                <th className="px-3 py-3 font-normal text-right">Duration</th>
                <th className="px-4 py-3 font-normal text-right">Cost</th>
              </tr>
            </thead>
            <tbody>
              {data?.results.map((r) => (
                <RunRow
                  key={r.id}
                  run={r}
                  open={expanded === r.id}
                  onToggle={() => setExpanded((id) => (id === r.id ? null : r.id))}
                />
              ))}
              {data && data.results.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-gray-400">
                    No runs match.
                  </td>
                </tr>
              )}
              {!data && loading && (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-gray-400">
                    Loading runs…
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </AdminCard>

      {data && <Pager page={page} count={data.count} onPage={setPage} />}
    </div>
  )
}

function RunRow({ run, open, onToggle }: { run: UsageEvent; open: boolean; onToggle: () => void }) {
  const kindLabel = USAGE_KINDS.find((k) => k.key === run.kind)?.one ?? run.kind
  return (
    <>
      <tr
        onClick={onToggle}
        className={cn("border-b border-gray-800/60 cursor-pointer hover:bg-white/[0.02]", open && "bg-white/[0.03]")}
        aria-expanded={open}
      >
        <td className="px-4 py-3 text-gray-300 whitespace-nowrap">{formatDateTime(run.created_at)}</td>
        <td className="px-3 py-3">
          <span className="block truncate max-w-[180px]">{run.username || `User ${run.user_id}`}</span>
          <span className="block text-xs text-gray-500 truncate max-w-[180px]">{run.email}</span>
        </td>
        <td className="px-3 py-3 whitespace-nowrap">
          <span className="flex items-center gap-2">
            <KindSwatch kind={run.kind} /> {kindLabel}
          </span>
        </td>
        <td className="px-3 py-3">
          <span className="block truncate max-w-[200px]">{run.strategy_name || "—"}</span>
          {run.strategy_type && (
            <span className="block text-xs text-gray-500">{run.strategy_type === "dev_mode" ? "Developer Mode" : "No-code"}</span>
          )}
        </td>
        <td className="px-3 py-3 text-gray-300">{run.execution}</td>
        <td className="px-3 py-3"><StatusPill status={run.status} /></td>
        <td className="px-3 py-3 text-right tabular-nums text-gray-300">{formatHours(run.duration_seconds)}</td>
        <td className="px-4 py-3 text-right tabular-nums">{run.execution === "cloud" ? formatUsd(run.cost_usd) : "—"}</td>
      </tr>
      {open && (
        <tr className="border-b border-gray-800/60 bg-[#141721]">
          <td colSpan={8} className="px-4 py-3 text-xs">
            <dl className="grid sm:grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-2">
              <Detail label="Run id" value={run.run_id || "—"} mono />
              <Detail label="Strategy id" value={run.strategy_id != null ? String(run.strategy_id) : "—"} />
              <Detail label="Finished" value={formatDateTime(run.finished_at)} />
              <Detail label="User id" value={String(run.user_id)} />
            </dl>
            {run.error && (
              <p className="mt-3 text-red-300 whitespace-pre-wrap break-words">
                <span className="text-gray-400">Error: </span>
                {run.error}
              </p>
            )}
          </td>
        </tr>
      )}
    </>
  )
}

// ── Small controls ───────────────────────────────────────────────────────────

function Detail({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div>
      <dt className="text-gray-500">{label}</dt>
      <dd className={cn("text-gray-200 break-all", mono && "font-mono")}>{value}</dd>
    </div>
  )
}

function Tag({ tone, children }: { tone: "sky" | "gray"; children: string }) {
  return (
    <span className={cn("rounded-full px-2 py-0.5 text-[10px]", tone === "sky" ? "bg-sky-500/15 text-sky-300" : "bg-gray-500/20 text-gray-300")}>
      {children}
    </span>
  )
}

function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <div className="relative w-full md:w-72">
      <Search className="w-4 h-4 text-gray-500 absolute left-3 top-1/2 -translate-y-1/2" />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="w-full bg-[#1a1d2e] border border-gray-800 focus:border-[#6BCAE2] rounded-full pl-9 pr-3 py-2 text-sm text-white placeholder:text-gray-500 focus:outline-none"
      />
    </div>
  )
}

function Select({ value, onChange, options }: { value: string; onChange: (v: string) => void; options: [string, string][] }) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="bg-[#1a1d2e] border border-gray-800 focus:border-[#6BCAE2] rounded-full px-3 py-2 text-sm text-white focus:outline-none"
    >
      {options.map(([v, label]) => (
        <option key={v} value={v}>
          {label}
        </option>
      ))}
    </select>
  )
}

function DateInput({ label, value, onChange, min, max }: {
  label: string
  value: string
  onChange: (v: string) => void
  min?: string
  max?: string
}) {
  return (
    <label className="flex items-center gap-2 bg-[#1a1d2e] border border-gray-800 rounded-full px-3 py-1.5 text-xs text-gray-400">
      {label}
      <input
        type="date"
        value={value}
        min={min}
        max={max}
        onChange={(e) => onChange(e.target.value)}
        className="bg-transparent text-white text-sm focus:outline-none [color-scheme:dark]"
      />
    </label>
  )
}

function Pager({ page, count, onPage }: { page: number; count: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(count / PAGE_SIZE))
  return (
    <div className="flex items-center justify-between text-xs text-gray-400">
      <span>
        {count === 0 ? "0" : `${(page - 1) * PAGE_SIZE + 1}–${Math.min(page * PAGE_SIZE, count)}`} of {formatNumber(count)}
      </span>
      <div className="flex items-center gap-2">
        <button
          onClick={() => onPage(page - 1)}
          disabled={page <= 1}
          className="p-1.5 rounded-full border border-gray-800 hover:bg-white/5 disabled:opacity-40"
          aria-label="Previous page"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <span className="text-gray-300">
          Page {page} of {pages}
        </span>
        <button
          onClick={() => onPage(page + 1)}
          disabled={page >= pages}
          className="p-1.5 rounded-full border border-gray-800 hover:bg-white/5 disabled:opacity-40"
          aria-label="Next page"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  )
}
