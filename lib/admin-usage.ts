// Response shapes of the admin usage routes (BACKEND_PROMPT_ADMIN_ROLE.md).
// Usage comes from the backend's UsageEvent log: one row per run request it accepted.

export type UsageKind = "backtest" | "optimisation" | "walk_forward" | "market_sim_v1" | "market_sim_v2"

/** `label` names a count or column, `one` a single run. */
export const USAGE_KINDS: { key: UsageKind; label: string; one: string }[] = [
  { key: "backtest", label: "Backtests", one: "Backtest" },
  { key: "optimisation", label: "Optimisations", one: "Optimisation" },
  { key: "walk_forward", label: "Walk-forward", one: "Walk-forward" },
  { key: "market_sim_v1", label: "Market-Sim V1", one: "Market-Sim V1" },
  { key: "market_sim_v2", label: "Market-Sim V2", one: "Market-Sim V2" },
]

export type RunCounts = Record<UsageKind, number>

export interface KindBreakdown {
  total: number
  completed: number
  failed: number
  cancelled: number
  running: number
}

export interface UsageSummary {
  period: { start: string; end: string; days: number }
  users: { total: number; active: number; new: number; staff: number }
  runs: Record<UsageKind, KindBreakdown>
  cloud_cost_usd: number
  compute_seconds: number
  /** One row per calendar day (UTC) in the period, oldest first, zero-filled. */
  daily: ({ date: string; cloud_cost_usd: number } & RunCounts)[]
  running_jobs: {
    id: number
    user_id: number
    username: string
    kind: UsageKind
    execution: "local" | "cloud"
    started_at: string
  }[]
  top_users: { user_id: number; username: string; email: string; runs: number; cloud_cost_usd: number }[]
}

export interface UsageUserRow {
  id: number
  username: string
  email: string
  is_active: boolean
  is_staff: boolean
  date_joined: string
  last_activity: string | null
  /** This quota period (calendar month, UTC). */
  month_runs: RunCounts
  month_cloud_cost_usd: number
  running_cloud_jobs: number
  lifetime_runs: number
  lifetime_cloud_cost_usd: number
}

export interface UsageUsersPage {
  count: number
  quota_period: { start: string; end: string }
  results: UsageUserRow[]
}

/** One run request the backend accepted. */
export interface UsageEvent {
  id: number
  user_id: number
  username: string
  email: string
  kind: UsageKind
  execution: "local" | "cloud"
  status: string
  run_id: string | null
  strategy_type: "no_code" | "dev_mode" | null
  strategy_id: number | null
  strategy_name: string | null
  created_at: string
  finished_at: string | null
  duration_seconds: number | null
  cost_usd: number | null
  error: string | null
}

export interface UsageRunsPage {
  count: number
  results: UsageEvent[]
}
