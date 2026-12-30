"use client"

import type React from "react"

import { useRef, useState, useEffect } from "react"
import { useRouter } from "next/navigation"
import { Sidebar } from "@/components/sidebar"
import { MobileSidebar } from "@/components/mobile-sidebar"
import {
  fetchStatementDetail,
  runBacktest,
  runBacktestWithMetaAPI,
  runOptimisation,
  updateStrategyTradingType,
  editStrategy,
  saveOptimisationInput,
  getOptimisationStatus,
  getOptimizationResults,
  getOptimizationResultDetail,
  deleteOptimizationResult,
  getStrategyOptimizationResults,
  runWalkForwardOptimisation,
  getWalkForwardEstimate,
  getWalkForwardOptimizationResults,
  getWalkForwardOptimizationResultDetail,
  deleteWalkForwardOptimizationResult,
  getStrategyWalkForwardOptimizationResults,
  // New optimization droplets API functions
  getOptimizationCosts,
  createOptimizationJob,
  getOptimizationJob,
  cancelOptimizationJob,
  getWalkForwardDropletResults,
  listStrategyWalkForwardJobs,
  getSymbolTimeframes,
  getAllBrokerSymbols,
  findSymbolsWithTimeframe,
  // Cancel API functions
  cancelBacktest,
  cancelOptimisationRun,
  pollJobStatus,
  // Custom strategy API
  getCustomStrategy,
  runCustomStrategyOptimisation,
  // Backtest result API
  getBacktestResultDetail,
  getStrategyBacktestResults,
  deleteBacktestResult,
  // Optimisation artefact download helpers
  listOptimizationFiles,
  downloadOptimizationFile,
  downloadOptimizationZip,
  // Market simulation (V1)
  runSimulation,
  getSimulationStatus,
  cancelSimulation,
  getSimulationResult,
  // Market simulation V2 (robust optimisation)
  runRobustOptimisation,
} from "../AllApiCalls" // Import new functions
import { X, ArrowLeft, Layout, Maximize2 } from "lucide-react"
import AuthGuard from "@/hooks/useAuthGuard"
import { extractErrorMessage, formatErrorForDisplay } from "@/lib/error-utils"
import { validateStrategyStatement } from "@/lib/indicator-contract"
import {
  matchesTimeframe as matchesTimeframeShared,
  resolveTimeframeFiles,
  timeframeToMinutes,
} from "@/lib/timeframe-match"
import { mergeOptimisationForm } from "@/lib/optimisation-form-merge"
import { findMissingOptimisationRanges, formatMissingRangeMessage } from "@/lib/optimisation-range-validation"
import { formatOptimizationNumber, formatOptimizationPercent, formatOptimizationValue } from "@/lib/optimization-formatting"
import { detectStrategyType, resolveCustomStrategyId } from "@/lib/builder-mode"
import { resolveBackendUrl } from "@/lib/api-base"
import { StrategyTab } from "@/components/strategy-tab"
import { BacktestTab } from "@/components/backtest-tab"
import { OptimisationTab } from "@/components/optimisation-tab"
import { PropertiesTab, type PendingParameterCopy } from "@/components/properties-tab"
import { CopyToDefaultsButton } from "@/components/copy-to-defaults-button"
import {
  ROBUST_SCORE_COLUMNS,
  STANDARD_STAT_COLUMNS,
  applyParameterSetToForm,
  devModeBacktestParams,
  extractParameterSet,
  isResultForAnotherStrategy,
  type ParameterSet,
} from "@/lib/apply-optimised-parameters"
import type { AppliedEdits } from "@/lib/optimisation-form-persistence"
import {
  collectCustomComponentRows,
  buildCustomStrategyRows,
  mergeOptimisationRows,
} from "@/lib/custom-component-params-sync"
import { normalizeTimeframe, normalizeStatementTimeframes } from "@/lib/custom-component-schema"
import { volumeDeltaLowerTimeframes } from "@/lib/volume-delta"
import {
  type DataBinding,
  dataMappingTimeframes,
  defaultDataMapping,
  loadDataMapping,
  normalizeDataMapping,
  variablesForTimeframe,
} from "@/lib/dev-data-mapping"
import { AdvancedSettingsModalContent } from "@/components/advanced-settings-modal-content"
import { PreviousOptimisationView } from '@/components/PreviousOptimisationView'
import { OptimisationHistoryList } from '@/components/OptimisationHistoryList'
import { OptimisationProgressPanel } from '@/components/optimisation-progress-panel'
import { WalkForwardOptimizationResults } from '@/components/walk-forward-optimization-results'
import { WalkForwardOptimisationView } from "@/components/walk-forward-optimization-results-view";
import { TradesSummary } from "@/components/trades-summary";
import { MetaAPIConfig, type MetaAPIConfig as MetaAPIConfigType } from "@/components/metaapi-config";
// New optimization droplets components
import { OptimizationCostDialog } from "@/components/optimization-cost-dialog"
import { WalkForwardConfirmDialog, type WalkForwardEstimate } from "@/components/walk-forward-confirm-dialog"
import { OptimizationErrorDisplay } from "@/components/optimization-error-display"
// Backtest history components
import { BacktestHistoryList } from "@/components/BacktestHistoryList"
import { BacktestSummaryStats } from "@/components/backtest-summary-stats"
// MetaAPI debugging
import { MetaAPIDebugModal } from "@/components/metaapi-debug-modal"
// Custom strategy backtest results
import { CustomStrategyBacktestResults } from "@/components/custom-strategy-backtest-results"
import { RunCostSummary } from "@/components/run-cost-summary"
import { RobustOptimisationView, SimulationResultsView } from "@/components/simulation-results-view"
import { executionBlocker, usePlatformSettings } from "@/lib/platform-settings"
import { OverfittingPanel } from "@/components/overfitting-panel"
import { SimulationHistoryList } from "@/components/simulation-history-list"
import { WalkForwardResultsView } from "@/components/walk-forward-results-view"
import { runCostTimingFromJob, runCostTimingFromLocal } from "@/lib/run-cost-timing"
import { LoadingSpinner } from "@/components/ui/loading-spinner"

/* ------------------------------------------------------------------ *
 * In-flight optimisation handoff
 *
 * The run_id of a legacy (in-page) optimisation used to live only in a ref,
 * so navigating away orphaned the run: it kept going on the backend but the
 * UI had no way back to it. Persisting it lets the page re-attach its poller
 * on return and pick the progress readout back up.
 * ------------------------------------------------------------------ */
const ACTIVE_OPTIMISATION_KEY = 'anyquant_active_optimisation'

type ActiveOptimisationRecord = {
  runId: string
  // 'robust': a Market Simulation V2 cloud job, followed by its run_id.
  kind: 'regular' | 'walk_forward' | 'robust'
  strategyId: string | null
  startedAt: number
}

const rememberActiveOptimisation = (record: Omit<ActiveOptimisationRecord, 'startedAt'>) => {
  try {
    localStorage.setItem(
      ACTIVE_OPTIMISATION_KEY,
      JSON.stringify({ ...record, startedAt: Date.now() } satisfies ActiveOptimisationRecord),
    )
  } catch {
    // Private mode / storage full — resumability is a convenience, not a
    // requirement, so a failure here must never break the run itself.
  }
}

const readActiveOptimisation = (): ActiveOptimisationRecord | null => {
  try {
    const raw = localStorage.getItem(ACTIVE_OPTIMISATION_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!parsed?.runId) return null
    // Anything older than 24h is stale — the backend job store will have
    // dropped it long before this.
    if (parsed.startedAt && Date.now() - parsed.startedAt > 24 * 60 * 60 * 1000) return null
    return parsed
  } catch {
    return null
  }
}

/** The Properties tab's saved rows, or null before any strategy loaded a form. */
const readStoredOptimisationForm = (): any => {
  try {
    const raw = localStorage.getItem("optimisation_form")
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

const forgetActiveOptimisation = () => {
  try {
    localStorage.removeItem(ACTIVE_OPTIMISATION_KEY)
  } catch {
    /* nothing to clean up */
  }
}

// Engine statistics POST /api/custom-strategies/optimise/ takes by name as
// `maximise`. Any other label goes through the route's older keys.
const DEV_MODE_OPTIMISATION_OBJECTIVES = [
  'Equity Final [$]', 'Return [%]', 'Return (Ann.) [%]', 'Sharpe Ratio',
  'Sortino Ratio', 'Calmar Ratio', 'Win Rate [%]', 'Profit Factor', '# Trades',
  'Max. Drawdown [%]', 'SQN', 'Expectancy [%]',
]

// Every optimisation runs the genetic algorithm, spelled as the backend expects.
const OPTIMISATION_ALGORITHM = 'Genetic Algorithm'

// Why a backtest of a copied optimisation set can differ from its row. The
// optimiser's backtests close each trade before the next (exclusive_orders);
// a plain backtest doesn't.
const OPTIMISATION_COPY_NOTE =
  'The optimiser runs one trade at a time, so a strategy that allows several open trades ' +
  '(MTOOTAAT, max trades above 1) can backtest differently from its row, as can a backtest ' +
  'over other dates or data.'

// Reusable "Coming Soon" placeholder for tabs that don't yet have content.
function ComingSoonPanel({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div className="w-full min-h-[400px] flex flex-col items-center justify-center px-6 py-16">
      <div className="px-5 py-2 rounded-full border border-[#85e1fe]/40 bg-[#85e1fe]/10 text-[#85e1fe] text-[10px] font-black uppercase tracking-[0.5em]">
        Coming Soon
      </div>
      <div className="mt-6 text-gray-300 text-sm font-black uppercase tracking-[0.4em]">{title}</div>
      {subtitle && (
        <div className="mt-3 max-w-md text-center text-gray-400 text-[11px] font-medium tracking-wide">
          {subtitle}
        </div>
      )}
    </div>
  )
}

/** The `YYYY.MM.DD` the date-range input and picker exchange. */
function formatDateDots(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0")
  const day = String(date.getDate()).padStart(2, "0")
  return `${date.getFullYear()}.${month}.${day}`
}

/**
 * The last three months, ending today. Built from local date parts rather than
 * toISOString(), which would shift the day for users behind UTC.
 */
function defaultDateRange(): string {
  const end = new Date()
  const start = new Date(end)
  start.setMonth(start.getMonth() - 3)
  return `${formatDateDots(start)} - ${formatDateDots(end)}`
}

/**
 * "2026.04.30 - 2026.07.30" → ISO bounds for the API. All-or-nothing: the
 * backend 400s on a lone bound or a non-ISO value, so a range we can't parse
 * cleanly is sent as nothing at all rather than half a window.
 */
function toIsoDateRange(dateRange: string): { start_date: string; end_date: string } | null {
  const [start, end] = String(dateRange || "")
    .split(" - ")
    .map((part) => part.trim().replace(/\./g, "-"))
  const iso = /^\d{4}-\d{2}-\d{2}$/
  if (!iso.test(start ?? "") || !iso.test(end ?? "")) return null
  return { start_date: start, end_date: end }
}

// Leverage ratios the Leverage dropdown lists; anything else is "Custom...".
const LEVERAGE_PRESET_RATIOS = [1, 2, 5, 10, 20, 25, 30, 50, 75, 100, 200, 500]

// Rounded margins the old margin -> leverage table recognised for 1:30 and 1:75.
const LEGACY_ROUNDED_MARGINS = new Map([[0.033, 30], [0.013, 75]])

/**
 * The Leverage dropdown state for a saved TradingType margin. Margins are
 * saved as 1/ratio (getLeverageMargin), so 1:30 comes back as 0.0333…, which
 * the old exact-match table missed and showed as 1:1. A ratio the dropdown
 * doesn't list was typed into "Custom...", and is restored there — falling
 * back to 1:1 made the next save overwrite it.
 */
function leverageFromMargin(margin: number): { leverage: string; customLeverage: string } {
  const value = Number(margin)
  const ratio = LEGACY_ROUNDED_MARGINS.get(value) ?? 1 / value
  if (!Number.isFinite(ratio) || ratio < 1) return { leverage: "1:1", customLeverage: "" }
  const whole = Math.round(ratio)
  if (Math.abs(ratio - whole) < 1e-6 && LEVERAGE_PRESET_RATIOS.includes(whole)) {
    return { leverage: `1:${whole}`, customLeverage: "" }
  }
  return { leverage: "custom", customLeverage: `1:${whole}` }
}

/**
 * What saving the Backtest tab writes for a Developer-Mode strategy: the
 * settings the tab edits, plus the data binding. The rest of the tester's
 * strategy object is not settings — /api/strategies/<id>/edit/ would write its
 * placeholder `instrument` over the real one and resend the code it loaded.
 */
const DEV_MODE_SAVED_SETTINGS = [
  "TradingType",
  "date_range",
  "TradingSession",
  "entry_at",
  "exit_at",
  "execution_timeframe",
  "data_mapping",
  "timeframes_required",
] as const

/**
 * What the run actually covered vs what was asked for. A MetaAPI fetch can fall
 * short — broker history, the page ceiling or a timeout all truncate a wide
 * range — and the run still proceeds on whatever arrived, so staying silent
 * would let a partial window read as a full one.
 *
 * Uploaded CSVs are exempt: the backend deliberately ignores the date pickers
 * for a file and runs it in full, so the file's own range is the answer, not a
 * shortfall. Comparing it against the picker's default flagged every upload
 * whose data predates the last few months as truncated, which it never was.
 */
function coverageShortfallMessage(
  job: any,
  payload: any,
  requested: { start_date: string; end_date: string } | null,
): string | null {
  if (payload?.metadata?.data_source === "file_upload") return null

  const window = job?.requested_window
  const askedStart = String(window?.start ?? window?.start_date ?? requested?.start_date ?? "").slice(0, 10)
  const askedEnd = String(window?.end ?? window?.end_date ?? requested?.end_date ?? "").slice(0, 10)
  if (!askedStart || !askedEnd) return null

  // MetaAPI runs report per-timeframe coverage; dev-mode reports one window.
  const coverage = job?.data_coverage
  const spans: { label: string; start: string; end: string }[] =
    coverage && typeof coverage === "object"
      ? Object.entries(coverage).map(([tf, span]: [string, any]) => ({
        label: tf,
        start: String(span?.start ?? "").slice(0, 10),
        end: String(span?.end ?? "").slice(0, 10),
      }))
      : [{
        label: "",
        start: String(payload?.metadata?.start_date ?? "").slice(0, 10),
        end: String(payload?.metadata?.end_date ?? "").slice(0, 10),
      }]

  const short = spans.filter((s) => s.start && s.end && (s.start > askedStart || s.end < askedEnd))
  if (short.length === 0) return null

  const detail = short.map((s) => `${s.label ? `${s.label}: ` : ""}${s.start} → ${s.end}`).join("; ")
  return `Only ${detail} was available — short of the requested ${askedStart} → ${askedEnd}. Results cover the shorter window.`
}

interface TradeRow {
  side: 'Buy' | 'Sell' | null
  entryTime: string | null
  exitTime: string | null
  size: number | null
  entryPrice: number | null
  exitPrice: number | null
  pnl: number | null
  returnPct: number | null
  balance: number | null
}

const finiteOrNull = (v: any): number | null => {
  const n = typeof v === 'number' ? v : v == null ? NaN : Number(v)
  return Number.isFinite(n) ? n : null
}

/**
 * `trades_data` is the engine's round-trip sheet: one row per closed trade, in
 * close order, with EntryTime/ExitTime/EntryPrice/ExitPrice/PnL and the
 * direction carried by the sign of Size (negative = short), exactly as
 * compute_stats splits longs from shorts. There is no Type or Balance column —
 * the table used to read those as if this were a broker deal list, so they were
 * always N/A and the exit side of every trade was never shown (ANY-364).
 *
 * Dev-mode results saved before 2026-08-14 hold the executor's raw lowercase
 * dicts instead (`side`, `entry_time`, and a `return_pct` that is already a
 * percent), and are still reachable from Backtest History.
 *
 * Balance is rebuilt from the run's final equity: every trade is closed by the
 * end of a run, so final equity minus the sum of PnL is the starting cash, and
 * the running sum in close order is the balance after each trade.
 */
function toTradeRows(trades: any[], finalEquity: any): TradeRow[] {
  const rows: TradeRow[] = trades.map((t) => {
    const legacy = t.EntryTime === undefined && t.entry_time !== undefined
    const size = finiteOrNull(legacy ? t.size : t.Size)
    const side = legacy
      ? (String(t.side ?? '').toLowerCase() === 'sell' ? 'Sell' : t.side ? 'Buy' : null)
      : size == null || size === 0 ? null : size < 0 ? 'Sell' : 'Buy'
    const returnPct = finiteOrNull(legacy ? t.return_pct : t.ReturnPct)
    return {
      side,
      entryTime: (legacy ? t.entry_time : t.EntryTime) ?? null,
      exitTime: (legacy ? t.exit_time : t.ExitTime) ?? null,
      size: size == null ? null : Math.abs(size),
      entryPrice: finiteOrNull(legacy ? t.entry_price : t.EntryPrice),
      exitPrice: finiteOrNull(legacy ? t.exit_price : t.ExitPrice),
      pnl: finiteOrNull(legacy ? t.pnl : t.PnL),
      returnPct: returnPct == null ? null : legacy ? returnPct : returnPct * 100,
      balance: null,
    }
  })

  const final = finiteOrNull(finalEquity)
  if (final != null && rows.every((r) => r.pnl != null)) {
    let balance = final - rows.reduce((sum, r) => sum + (r.pnl as number), 0)
    for (const r of rows) {
      balance += r.pnl as number
      r.balance = balance
    }
  }
  return rows
}

export default function StrategyTestingPage() {
  const router = useRouter()
  const [activeTab, setActiveTab] = useState("strategy")
  const [showIframe, setShowIframe] = useState(false) // This state is not used in the provided code, keeping it for consistency.

  const [selectedStrategy, setSelectedStrategy] = useState("xauscalper.py")
  // MetaAPI Configuration states (replacing file upload states)
  const [metaAPIConfig, setMetaAPIConfig] = useState<MetaAPIConfigType | null>(null)
  const [useMetaAPI, setUseMetaAPI] = useState(true) // Toggle between MetaAPI and file upload
  // Legacy file upload states (kept for backward compatibility)
  const [uploadedFiles, setUploadedFiles] = useState<string[]>([])
  const [fileObjects, setFileObjects] = useState<Record<string, File>>({})
  // Bar cadence in minutes measured from each uploaded CSV, keyed by filename.
  // Used only to cross-check an explicit slot assignment and warn on mismatch —
  // never to reassign, since raw MT4/MT5 exports don't cadence-detect reliably.
  const [fileTimeframeMinutes, setFileTimeframeMinutes] = useState<Record<string, number>>({})
  // CSVs still being read for their cadence; a large file takes seconds.
  const [readingFiles, setReadingFiles] = useState<string[]>([])
  // Explicit binding of a required timeframe slot to the file the user dropped
  // into it: timeframe -> filename. This is the source of truth for which file
  // is submitted under which slot; it removes the old upload-order guessing.
  const [slotFiles, setSlotFiles] = useState<Record<string, string>>({})
  // Which slot's upload control is currently open, so the shared hidden <input>
  // knows where a picked file belongs.
  const [activeUploadSlot, setActiveUploadSlot] = useState<string | null>(null)
  // Non-null while a blocking "upload failed" dialog is shown. Successful
  // uploads no longer pop a dialog — they're conveyed by toast + the slot state.
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [currentFile, setCurrentFile] = useState("")
  const [inputFile, setInputFile] = useState<File | null>(null)
  const [plotHtml, setPlotHtml] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [isLoading2, setIsLoading2] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  // The waiting backtest's place in line; null when none waits. A run whose candles
  // are still being fetched waits without a place.
  const [backtestQueue, setBacktestQueue] = useState<{ position: number | null; length: number } | null>(null)

  // Abort controllers for cancellation
  const backtestAbortRef = useRef<AbortController | null>(null)
  const optimisationAbortRef = useRef<AbortController | null>(null)
  const walkForwardAbortRef = useRef<AbortController | null>(null)

  // run_id refs for server-side cancellation
  const backtestRunIdRef = useRef<string | null>(null)
  // Raised by every start and cancel, so a run cancelled before its start reply
  // came back can tell that it is no longer the one on screen.
  const backtestAttemptRef = useRef(0)
  const optimisationRunIdRef = useRef<string | null>(null)
  const optimisationJobAttemptRef = useRef(0)
  const walkForwardRunIdRef = useRef<string | null>(null)

  // poller stop refs
  const backtestPollerRef = useRef<(() => void) | null>(null)
  const optimisationPollerRef = useRef<(() => void) | null>(null)
  const walkForwardPollerRef = useRef<(() => void) | null>(null)

  const [isDragging, setIsDragging] = useState(false)

  const [strID, setStrID] = useState<string | null>(null)
  const [strategy, setStrategy] = useState<string | null>(null)
  const [strategy_id, setStrategyId] = useState<string | null>(null)

  // API call related states (some are not used in the provided code, keeping for consistency)
  const [side, setSide] = useState("buy")
  const [saveResult, setSaveResult] = useState("true")
  const [nTradeMax, setNTradeMax] = useState(2)

  const [lot, setLot] = useState("mini")
  const [parsedStatement, setParsedStatement] = useState<any>(null)
  // Drives which backtest settings the tab offers: the Developer-Mode engine
  // honours a different subset from the visual pipeline.
  const isDevModeStrategy = detectStrategyType(parsedStatement) === "dev_mode"
  // An optimised parameter set copied into the Properties tab. It stays here,
  // not in the stored form, until Save Properties: a Developer-Mode strategy's
  // stored form is what its backtests read.
  const [pendingParameterCopy, setPendingParameterCopy] = useState<PendingParameterCopy | null>(null)
  // PropertiesTab reads its rows on mount only; bumping this remounts it.
  const [propertiesFormVersion, setPropertiesFormVersion] = useState(0)

  // Add a state for tracking if the chart is expanded
  const [isChartExpanded, setIsChartExpanded] = useState(false)

  const [isLimitationsCollapsed, setIsLimitationsCollapsed] = useState(true)

  // Add a new state variable for showing/hiding the Advanced Settings modal:
  const [showAdvancedSettingsModal, setShowAdvancedSettingsModal] = useState(false)

  // Add state variables for the Advanced Settings form values:
  const [populationSize, setPopulationSize] = useState("500")
  const [generations, setGenerations] = useState("100")
  const [mutationRate, setMutationRate] = useState("0.2")
  const [tournamentSize, setTournamentSize] = useState("5")

  // Add new state variables for trading modes
  const [selectedTradingMode, setSelectedTradingMode] = useState("CLOSE & OPEN")
  const [maxTrades, setMaxTrades] = useState("1")

  // Add state variables for TradingType configuration
  const [commission, setCommission] = useState(0.00007)
  const [assetType, setAssetType] = useState("gold")
  const [positionSize, setPositionSize] = useState("1") // Default value is 1

  // New states for OptimisationTab
  const [selectedMaximiseOption, setSelectedMaximiseOption] = useState<string>("")
  const selectedAlgorithm = OPTIMISATION_ALGORITHM
  // Footer run buttons: Run Optimisation walks forward when checked; Run Market-Sim runs V2 when checked.
  const [walkForwardEnabled, setWalkForwardEnabled] = useState(false)
  const [marketSimV2Enabled, setMarketSimV2Enabled] = useState(false)
  // Admin-set platform settings (../AnyQuant/docs/admin-settings.md); the backend enforces the same.
  const { settings: platformSettings } = usePlatformSettings()

  // Add new states for optimisation result and heatmap
  const [optimisationResult, setOptimisationResult] = useState<any>(null)
  // A walk-forward run shown in the Results / Graph / Summary tabs, in place of
  // a regular one. Opening either kind closes the other.
  const [walkForwardResult, setWalkForwardResult] = useState<any>(null)
  useEffect(() => {
    if (optimisationResult) setWalkForwardResult(null)
  }, [optimisationResult])
  // A market simulation report shown in the Results / Graph tabs, likewise in
  // place of either kind of optimisation.
  const [simulationResult, setSimulationResult] = useState<any>(null)
  useEffect(() => {
    if (optimisationResult || walkForwardResult) setSimulationResult(null)
  }, [optimisationResult, walkForwardResult])
  const [isSimulationRunning, setIsSimulationRunning] = useState(false)
  const [showSimulationCostDialog, setShowSimulationCostDialog] = useState(false)
  const [simulationProgress, setSimulationProgress] = useState<any>(null)
  // The run being polled. Polling stops as soon as this no longer matches,
  // so a cancel or a newer run silences a request already in flight.
  const simulationRunIdRef = useRef<string | null>(null)
  const simulationPollerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [plotHeatmapHtml, setPlotHeatmapHtml] = useState<string | null>(null)
  const [showOptimisationResults, setShowOptimisationResults] = useState(false)

  // Add new state variables for optimization results management
  const [optimizationResults, setOptimizationResults] = useState<any[]>([])
  const [currentOptimizationId, setCurrentOptimizationId] = useState<string | null>(null)
  const [optimizationStatus, setOptimizationStatus] = useState<string>("")
  const [optimisationMessage, setOptimisationMessage] = useState<string>("")
  const [optimisationStdout, setOptimisationStdout] = useState<string>("")
  const [optimisationStderr, setOptimisationStderr] = useState<string>("")
  const [optimizationTaskId, setOptimizationTaskId] = useState<string | null>(null)
  const [showOptimizationHistory, setShowOptimizationHistory] = useState(false)
  const [selectedOptimizationResult, setSelectedOptimizationResult] = useState<any>(null)

  // Add polling interval for optimization status
  const [statusPollingInterval, setStatusPollingInterval] = useState<NodeJS.Timeout | null>(null)

  // Add state for top-level optimisation tab and selected result
  const [optimisationTab, setOptimisationTab] = useState<'chart' | 'chart_data' | 'trades' | 'summary' | 'results' | 'graph'>('results');
  const [selectedOptimisationRow, setSelectedOptimisationRow] = useState<any>(null);
  const [optimisationRowsPage, setOptimisationRowsPage] = useState(1);

  // Real optimisation progress, as reported by GET /api/job-status/<run_id>/.
  // null until the first heartbeat lands.
  const [optimisationProgress, setOptimisationProgress] = useState<any>(null);
  const [optimisationStale, setOptimisationStale] = useState(false);
  const [walkForwardProgress, setWalkForwardProgress] = useState<any>(null);
  const [walkForwardStale, setWalkForwardStale] = useState(false);

  // Downloadable artefacts for the run currently shown in the Results tab
  const [optimisationFiles, setOptimisationFiles] = useState<any[]>([]);
  const [optimisationFilesError, setOptimisationFilesError] = useState<string | null>(null);
  const [pendingOptimisationDownload, setPendingOptimisationDownload] = useState<string | null>(null);

  // job-status heartbeat handlers. `progress` is absent on older backends, in
  // which case these keep the state null and the bar falls back to a crawl.
  const captureOptimisationProgress = (payload: any) => {
    setOptimisationProgress(payload?.progress ?? null);
    setOptimisationStale(Boolean(payload?.stale));
  };
  const captureWalkForwardProgress = (payload: any) => {
    setWalkForwardProgress(payload?.progress ?? null);
    setWalkForwardStale(Boolean(payload?.stale));
  };

  const [showPreviousOptimisationView, setShowPreviousOptimisationView] = useState(false);


  // Walk Forward Optimization states
  const [isLoading3, setIsLoading3] = useState(false);
  const [walkForwardOptimizationResults, setWalkForwardOptimizationResults] = useState<any[]>([]);
  const [showWalkForwardOptimizationResults, setShowWalkForwardOptimizationResults] = useState(false);
  const [selectedWalkForwardResult, setSelectedWalkForwardResult] = useState<any>(null);
  const [walkForwardDetailResult, setWalkForwardDetailResult] = useState<any>(null);

  // Add trades summary states
  const [showTradesSummary, setShowTradesSummary] = useState(false);
  const [tradesData, setTradesData] = useState({
    tradesCsv: '',
    tradesCsvFilename: '',
    tradesCsvDownloadUrl: '',
    stdout: '',
    stderr: ''
  });

  // Add backtest history states
  const [showBacktestHistory, setShowBacktestHistory] = useState(false);

  // MetaAPI Debug Modal states
  const [showMetaAPIDebugModal, setShowMetaAPIDebugModal] = useState(false);
  const [metaAPIError, setMetaAPIError] = useState<any>(null);

  // Custom strategy backtest results state
  const [showCustomStrategyBacktestResults, setShowCustomStrategyBacktestResults] = useState(false);
  const [customStrategyBacktestResult, setCustomStrategyBacktestResult] = useState<any>(null);

  // Add progress bar states
  const [progress, setProgress] = useState(0); // For backtest
  const [progress2, setProgress2] = useState(0); // For optimisation
  const [progress3, setProgress3] = useState(0); // For walk forward optimisation

  // Timezone state (moved from TradingSessionModal to Strategy tab)
  const [timezone, setTimezone] = useState<string>("UTC")

  // Add backtest detail state for showing results in the same page
  const [backtestDetail, setBacktestDetail] = useState<any>(null)
  const [backtestResultTab, setBacktestResultTab] = useState<'chart' | 'chart_data' | 'trades' | 'summary' | 'results' | 'graph'>('trades')
  const [iframeLoadedResult, setIframeLoadedResult] = useState(false)
  const [isPlotExpandedResult, setIsPlotExpandedResult] = useState(false)

  // Pagination state for chart data and trades tables
  const CHART_DATA_PAGE_SIZE = 100
  const TRADES_PAGE_SIZE = 100
  const OPTIMISATION_ROWS_PAGE_SIZE = 100
  const [chartDataPage, setChartDataPage] = useState(1)
  const [tradesPage, setTradesPage] = useState(1)
  useEffect(() => {
    setChartDataPage(1)
    setTradesPage(1)
  }, [backtestDetail])

  // Resizable upper results panel — drag handle between results and config.
  // While dragging we render a full-viewport overlay so the iframe-based chart
  // can't swallow mousemove/mouseup events (which would otherwise leave the
  // resize stuck on after the user releases the mouse over the chart).
  const [topPaneHeight, setTopPaneHeight] = useState<number>(670)
  const [isResizingPane, setIsResizingPane] = useState(false)
  useEffect(() => {
    if (!isResizingPane) return
    let rafId = 0
    let pendingY: number | null = null
    const apply = () => {
      rafId = 0
      if (pendingY == null) return
      const min = 160
      const max = Math.max(min, window.innerHeight - 220)
      setTopPaneHeight(Math.min(Math.max(pendingY, min), max))
      pendingY = null
    }
    const onMove = (e: MouseEvent) => {
      pendingY = e.clientY
      if (!rafId) rafId = window.requestAnimationFrame(apply)
    }
    const onUp = () => setIsResizingPane(false)
    window.addEventListener("mousemove", onMove)
    window.addEventListener("mouseup", onUp)
    const prevUserSelect = document.body.style.userSelect
    document.body.style.userSelect = "none"
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId)
      window.removeEventListener("mousemove", onMove)
      window.removeEventListener("mouseup", onUp)
      document.body.style.userSelect = prevUserSelect
    }
  }, [isResizingPane])

  // Locate the MT5-style extended stats object across the shapes the backend may
  // return it in (top-level, nested under result/data, or serialized as a JSON string).
  const extractSummaryStats = (obj: any): Record<string, unknown> | null => {
    if (!obj || typeof obj !== "object") return null
    const candidates = [
      obj.summary_stats,
      obj.summaryStats,
      obj.result?.summary_stats,
      obj.result?.summaryStats,
      obj.data?.summary_stats,
      obj.data?.summaryStats,
      obj.statistics?.summary_stats,
      obj.metrics?.summary_stats,
    ]
    for (let candidate of candidates) {
      if (candidate == null) continue
      if (typeof candidate === "string") {
        try { candidate = JSON.parse(candidate) } catch { continue }
      }
      if (candidate && typeof candidate === "object" && !Array.isArray(candidate) && Object.keys(candidate).length > 0) {
        return candidate as Record<string, unknown>
      }
    }
    return null
  }

  // Normalize raw API response to handle different field naming conventions
  const normalizeBacktestResult = (raw: any): any => {
    const pick = (...keys: string[]) => {
      const rawKeys = Object.keys(raw)
      for (const key of keys) {
        if (raw[key] != null) return raw[key]
        const foundKey = rawKeys.find(rk => rk.toLowerCase() === key.toLowerCase())
        if (foundKey && raw[foundKey] != null) return raw[foundKey]
      }
      return undefined
    }

    // The engine reports its full metric set only inside summary_stats, keyed
    // by _stats.py's display labels and stringified. The no-code detail
    // endpoint mirrors ~30 of them into snake_case columns; a dev-mode run
    // carries only seven scalars at the top level, so without reading through
    // to summary_stats most of the Summary tab renders N/A.
    const stats = extractSummaryStats(raw)
    const statText = (...labels: string[]): string | undefined => {
      if (!stats) return undefined
      for (const label of labels) {
        const v = (stats as any)[label]
        if (v == null) continue
        const s = String(v).trim()
        if (!s || ['nan', 'null', 'none'].includes(s.toLowerCase())) continue
        return s
      }
      return undefined
    }
    // The Summary tab calls .toFixed() on these, so a stat has to arrive as a
    // real number or not at all — the values are strings, some with units.
    const statNum = (...labels: string[]): number | undefined => {
      const s = statText(...labels)
      if (s == null) return undefined
      const n = Number(s.replace(/[$,%\s]/g, ''))
      return Number.isFinite(n) ? n : undefined
    }

    return {
      ...raw,
      id: raw.id ?? raw.backtest_result_id,
      strategy_statement_name: raw.strategy_statement_name ?? raw.name ?? raw._strategy ?? 'Unknown Strategy',
      chart_data: raw.chart_data ?? null,
      trades_data: raw.trades_data ?? [],
      plot_html: raw.plot_html ?? '',
      summary_stats: stats,
      final_equity: pick('final_equity', 'equity_final', 'balance') ?? statNum('Equity Final [$]'),
      return_percent: pick('return_percent', 'return_pct', 'total_return', 'return') ?? statNum('Return [%]'),
      return_ann_percent: pick('return_ann_percent', 'return_ann', 'annual_return', 'return_ann_percent_value') ?? statNum('Return (Ann.) [%]'),
      win_rate_percent: (() => {
        const v = pick('win_rate_percent', 'win_rate', 'win_rate_pct')
        // summary_stats is already a percentage, so it skips the fraction
        // heuristic below.
        if (v == null) return statNum('Win Rate [%]')
        return (v > 0 && v <= 1) ? v * 100 : v
      })(),
      max_drawdown_percent: pick('max_drawdown_percent', 'max_drawdown', 'max_drawdown_pct') ?? statNum('Max. Drawdown [%]'),
      avg_drawdown_percent: pick('avg_drawdown_percent', 'avg_drawdown', 'avg_drawdown_pct') ?? statNum('Avg. Drawdown [%]'),
      max_drawdown_duration: pick('max_drawdown_duration') ?? statText('Max. Drawdown Duration'),
      avg_drawdown_duration: pick('avg_drawdown_duration') ?? statText('Avg. Drawdown Duration'),
      sharpe_ratio: pick('sharpe_ratio', 'sharpe') ?? statNum('Sharpe Ratio'),
      sortino_ratio: pick('sortino_ratio', 'sortino') ?? statNum('Sortino Ratio'),
      calmar_ratio: pick('calmar_ratio', 'calmar') ?? statNum('Calmar Ratio'),
      num_trades: pick('num_trades', 'total_trades', 'trades_count') ?? statNum('# Trades', 'Total Trades'),
      best_trade_percent: pick('best_trade_percent', 'best_trade', 'best_trade_pct') ?? statNum('Best Trade [%]'),
      worst_trade_percent: pick('worst_trade_percent', 'worst_trade', 'worst_trade_pct') ?? statNum('Worst Trade [%]'),
      exposure_time_percent: pick('exposure_time_percent', 'exposure_time', 'exposure') ?? statNum('Exposure Time [%]'),
      equity_peak: pick('equity_peak', 'peak_equity', 'peak') ?? statNum('Equity Peak [$]'),
      buy_hold_return_percent: pick('buy_hold_return_percent', 'buy_hold_return') ?? statNum('Buy & Hold Return [%]'),
      volatility_ann_percent: pick('volatility_ann_percent', 'volatility_ann', 'volatility') ?? statNum('Volatility (Ann.) [%]'),
      avg_trade_percent: pick('avg_trade_percent', 'avg_trade', 'avg_trade_pct') ?? statNum('Avg. Trade [%]'),
      max_trade_duration: pick('max_trade_duration') ?? statText('Max. Trade Duration'),
      avg_trade_duration: pick('avg_trade_duration') ?? statText('Avg. Trade Duration'),
      profit_factor: pick('profit_factor') ?? statNum('Profit Factor'),
      expectancy_percent: pick('expectancy_percent', 'expectancy') ?? statNum('Expectancy [%]'),
      sqn: pick('sqn', 'SQN') ?? statNum('SQN'),
      data_source: raw.data_source ?? '',
      symbol: raw.symbol ?? '',
      data_start_date: raw.data_start_date || statText('Start') || '',
      data_end_date: raw.data_end_date || statText('End') || '',
      status: raw.status ?? 'completed',
      error_message: raw.error_message ?? null,
    }
  }

  // Bumped whenever a strategy loads, the user opens a backtest or a run starts,
  // so the auto-loaded latest result never lands on top of something newer.
  const backtestShownRef = useRef(0)

  // `quiet`: the latest result, loaded when the strategy opens. No spinner,
  // toast or tab switch, and dropped if anything else was shown meanwhile.
  const loadBacktestResult = async (
    backtestId: string,
    fallbackResult: any = null,
    { quiet = false }: { quiet?: boolean } = {},
  ) => {
    const token = quiet ? backtestShownRef.current : ++backtestShownRef.current
    try {
      if (!quiet) setIsLoading(true)
      const raw = await getBacktestResultDetail(backtestId)
      if (quiet && token !== backtestShownRef.current) return
      const normalized = normalizeBacktestResult(raw)
      // The detail endpoint can return a sparse record (missing summary_stats and
      // several scalar metrics). Fill any gaps from the richer backtest run response,
      // without overwriting values the detail endpoint did provide.
      if (fallbackResult) {
        const fb = normalizeBacktestResult(fallbackResult)
        for (const key of Object.keys(fb)) {
          if (normalized[key] == null && fb[key] != null) normalized[key] = fb[key]
        }
      }
      if (!normalized.summary_stats) {
        console.warn("[summary_stats] missing after merge. Detail keys:", Object.keys(raw || {}))
      }
      setBacktestDetail(normalized)
      if (!quiet) setBacktestResultTab('chart')
      if (normalized.plot_html) {
        setPlotHtml(normalized.plot_html)
      }
      if (quiet) return
      setActiveTab('backtest')
      showToast("Backtest details loaded successfully", 'success')
    } catch (err: any) {
      if (quiet) console.warn("Could not auto-load the latest backtest:", err)
      else showToast("Failed to load backtest results: " + err.message, 'error')
    } finally {
      if (!quiet) setIsLoading(false)
    }
  }

  const formatDateForResult = (dateString: string) => {
    // toLocaleDateString doesn't throw on an unparseable date, it renders the
    // literal "Invalid Date" — so a missing value has to be caught up front.
    if (!dateString) return 'N/A'
    try {
      const parsed = new Date(dateString)
      if (Number.isNaN(parsed.getTime())) return String(dateString)
      return parsed.toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      })
    } catch (e) {
      return dateString
    }
  }

  const formatDurationForResult = (startDate: string, endDate: string) => {
    try {
      const start = new Date(startDate)
      const end = new Date(endDate)
      const diffTime = Math.abs(end.getTime() - start.getTime())
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24))
      const diffHours = Math.floor((diffTime % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60))
      return `${diffDays} days ${diffHours.toString().padStart(2, '0')}:00:00`
    } catch (e) {
      return 'N/A'
    }
  }

  // Lightweight numeric formatter for the summary rows: tolerates strings, null and NaN.
  const fmtStat = (v: any, digits = 2, suffix = ""): string =>
    v == null || v === "" || Number.isNaN(Number(v)) ? "N/A" : `${Number(v).toFixed(digits)}${suffix}`

  // Helper function to map MetaAPI symbols to Backtest instruments
  const mapSymbolToInstrument = (symbol: string): string | null => {
    const symbolUpper = symbol.toUpperCase().replace(/\./g, '') // Remove dots like in XAUUSD.a

    // Map to the exact instrument names in the instruments list
    if (symbolUpper.includes('XAUUSD') || symbolUpper.includes('GOLD')) return 'XAUUSD'
    if (symbolUpper.includes('GBPUSD')) return 'GBP/USD'
    if (symbolUpper.includes('USDJPY')) return 'USD/JPY'
    if (symbolUpper.includes('USDCHF')) return 'USD/CHF'
    if (symbolUpper.includes('FTSE') || symbolUpper.includes('UK100')) return 'FTSE100'
    if (symbolUpper.includes('US30') || symbolUpper.includes('DJ30') || symbolUpper.includes('DJIA')) return 'US30'
    if (symbolUpper.includes('NAS100') || symbolUpper.includes('NASDAQ')) return 'NASDAQ'

    return null
  }

  // Animate progress bar for backtest
  useEffect(() => {
    let interval: NodeJS.Timeout | null = null;
    if (isLoading) {
      setProgress(0);
      interval = setInterval(() => {
        setProgress((prev) => {
          if (prev < 95) return prev + Math.random() * 5 + 1; // Animate up to 95%
          return prev;
        });
      }, 120);
    } else if (!isLoading && progress > 0) {
      setProgress(100);
      setTimeout(() => setProgress(0), 500);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [isLoading]);

  // Load last backtest result on mount
  useEffect(() => {
    let isCancelled = false

    if (strategy_id) {
      // Reset result states when switching strategies to avoid showing stale data
      setBacktestDetail(null)
      setPlotHtml(null)
      setOptimisationResult(null)
      setWalkForwardResult(null)
      setPendingParameterCopy(null)
      setSimulationResult(null)
      stopSimulationPolling()
      setShowOptimisationResults(false)
      setPlotHeatmapHtml(null)
      setWalkForwardOptimizationResults([])
      setWalkForwardDetailResult(null)
      setShowWalkForwardOptimizationResults(false)
      setBacktestResultTab('trades')
      setOptimisationTab('trades')
      setOptimisationStdout("")
      setOptimisationStderr("")
      setTradesData({
        tradesCsv: '',
        tradesCsvFilename: '',
        tradesCsvDownloadUrl: '',
        stdout: '',
        stderr: ''
      })

      // Set before strategy_id changes, so it describes this id. No-code and
      // Developer-Mode ids collide; the history endpoints need telling which.
      const isCustomStrategy = localStorage.getItem("is_custom_strategy") === "true"

      // Load the latest backtest, as the history list shows it: "running"
      // placeholder rows are hidden there, and only a finished run has a
      // result to show.
      backtestShownRef.current++
      getStrategyBacktestResults(strategy_id, { page: 1, page_size: 10, is_custom_strategy: isCustomStrategy })
        .then((response: any) => {
          if (isCancelled || backtestRunIdRef.current) return
          const rows = (Array.isArray(response) ? response : (response?.results || []))
            .filter((row: any) => String(row.status || '').toLowerCase() !== 'running')
          const latest = rows[0]
          if (!latest || String(latest.status || '').toLowerCase() !== 'completed') return
          console.log("🚀 Auto-loading latest backtest result:", latest.id)
          loadBacktestResult(String(latest.id), null, { quiet: true })
        })
        .catch(err => console.error("Error fetching initial backtest results:", err))

      // The latest optimisation is not auto-loaded: its results show only
      // once the user opens a run from the history list or a run finishes.
    }

    return () => {
      isCancelled = true
    }
  }, [strategy_id])

  /**
   * Re-attach to a run that was still going when the user navigated away.
   * The run_id was persisted at start, so the poller (and with it the progress
   * panel) can pick up exactly where it left off instead of the run being
   * orphaned until it happens to finish.
   */
  useEffect(() => {
    if (!strategy_id) return
    const record = readActiveOptimisation()
    if (!record?.runId) return
    // Only resume a run belonging to the strategy currently open.
    if (record.strategyId && String(record.strategyId) !== String(strategy_id)) return
    // Already watching something — either a run the user just started, or a
    // resume from an earlier pass of this effect. Checking the poller refs
    // rather than a "did we try" flag keeps this correct under StrictMode's
    // mount/unmount/mount, which tears the first poller down.
    if (optimisationPollerRef.current || walkForwardPollerRef.current) return

    console.log("🔄 Resuming in-flight optimisation:", record)
    showToast("Reconnected to an optimisation already in progress", 'success')
    if (record.kind === 'walk_forward') {
      resumeWalkForwardRun(record.runId)
    } else if (record.kind === 'robust') {
      followRobustOptimisationRun(record.runId, { resumed: true })
    } else {
      resumeOptimisationRun(record.runId)
    }
  }, [strategy_id])

  // Tear down any live poller on unmount. Without this the 3s job-status
  // interval keeps firing against a component that no longer exists.
  useEffect(() => {
    return () => {
      backtestPollerRef.current?.()
      optimisationPollerRef.current?.()
      walkForwardPollerRef.current?.()
      backtestPollerRef.current = null
      optimisationPollerRef.current = null
      walkForwardPollerRef.current = null
    }
  }, [])

  // Optimisation progress bar.
  //
  // Driven by the real `percent` from GET /api/job-status/<run_id>/ as soon as
  // one arrives. Before the first heartbeat there is nothing to report, so a
  // slow indeterminate crawl runs to show the request is alive — it stops the
  // moment real data lands rather than racing ahead of it.
  useEffect(() => {
    if (!isLoading2) {
      if (progress2 > 0) {
        setProgress2(100);
        const settle = setTimeout(() => setProgress2(0), 500);
        return () => clearTimeout(settle);
      }
      return;
    }

    const percent = optimisationProgress?.percent;
    if (typeof percent === 'number' && Number.isFinite(percent)) {
      setProgress2(Math.max(0, Math.min(100, percent)));
      return;
    }

    // Pre-first-heartbeat only: creep to 20% over ~10s and stop there.
    const crawl = setInterval(() => {
      setProgress2((prev) => (prev < 20 ? prev + 0.25 : prev));
    }, 120);
    return () => clearInterval(crawl);
  }, [isLoading2, optimisationProgress]);

  // Walk-forward progress bar. Same contract — the backend may or may not
  // report `progress` for this path, so it degrades to the crawl when absent.
  useEffect(() => {
    if (!isLoading3) {
      if (progress3 > 0) {
        setProgress3(100);
        const settle = setTimeout(() => setProgress3(0), 500);
        return () => clearTimeout(settle);
      }
      return;
    }

    const percent = walkForwardProgress?.percent;
    if (typeof percent === 'number' && Number.isFinite(percent)) {
      setProgress3(Math.max(0, Math.min(100, percent)));
      return;
    }

    const crawl = setInterval(() => {
      setProgress3((prev) => (prev < 20 ? prev + 0.25 : prev));
    }, 120);
    return () => clearInterval(crawl);
  }, [isLoading3, walkForwardProgress]);

  // Clear stale progress when a new run starts
  useEffect(() => {
    if (isLoading2) {
      setProgress2(0);
      setOptimisationProgress(null);
      setOptimisationStale(false);
    }
  }, [isLoading2]);

  useEffect(() => {
    if (isLoading3) {
      setProgress3(0);
      setWalkForwardProgress(null);
      setWalkForwardStale(false);
    }
  }, [isLoading3]);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const savedStrategy = localStorage.getItem("savedStrategy")
      setStrID(savedStrategy)
      setStrategy(savedStrategy)

      const id = localStorage.getItem("strategy_id")
      setStrategyId(id)

      if (savedStrategy) {
        try {
          // Migrated on read — strategies saved before the `min` fix carry
          // `15m`, which the engine rejects and MetaAPI reads as 1d.
          const parsed = normalizeStatementTimeframes(JSON.parse(savedStrategy))
          console.log("🔍 DEBUG: Loaded strategy from localStorage:", parsed)
          console.log("🔍 DEBUG: TradingSession in loaded strategy:", parsed.TradingSession)
          setParsedStatement(parsed)

          // Load timezone from TradingSession if available
          if (parsed.TradingSession?.Timezone) {
            setTimezone(parsed.TradingSession.Timezone)
          }

          // Load date range if available
          if (parsed.date_range) {
            setDateRange(parsed.date_range)
          }

          // Load TradingType settings from the strategy
          if (parsed && parsed.TradingType) {
            console.log("🔍 Loading TradingType settings from strategy:", parsed.TradingType)
            setSelectedTradingMode(parsed.TradingType.NewTrade || "MTOOTAAT")
            setMaxTrades(parsed.TradingType.nTrade_max?.toString() || "1")
            setAccountDeposit(parsed.TradingType.cash?.toString() || "100000")
            setLot(parsed.TradingType.lot || "mini")

            // Load additional TradingType configuration values
            // Use dynamic commission from the strategy or default
            const currentCommission = parsed.TradingType.commission || 0.00007
            console.log("🔍 Commission update check:", { currentCommission })
            setCommission(currentCommission)
            setAssetType(parsed.TradingType.asset_type || "gold")
            setPositionSize(parsed.TradingType.position_size?.toString() || "1")

            // Update the parsed statement with the dynamic commission value
            const updatedStatement = {
              ...parsed,
              TradingType: {
                ...parsed.TradingType,
                commission: Number.parseFloat(currentCommission),
                asset_type: parsed.TradingType.asset_type || "gold",
                position_size: parsed.TradingType.position_size || 1
              }
            }
            setParsedStatement(updatedStatement)
            localStorage.setItem("savedStrategy", JSON.stringify(updatedStatement))
            console.log("🔍 Updated parsed statement with correct commission:", updatedStatement.TradingType)

            // Calculate leverage from margin
            if (parsed.TradingType.margin) {
              const restored = leverageFromMargin(parsed.TradingType.margin)
              setLeverage(restored.leverage)
              setCustomLeverage(restored.customLeverage)
            }
          }
        } catch (err) {
          console.error("Error parsing saved strategy:", err)
        }
      }

      // Initialize optimisation settings from localStorage
      const optimisationFormString = localStorage.getItem("optimisation_form")
      if (optimisationFormString) {
        try {
          const optimisationForm = JSON.parse(optimisationFormString)

          // Add null checks and fallback values
          const maximiseOpts = optimisationForm.maximise_options || []
          const algorithmDefaults = optimisationForm.algorithm_defaults || {}

          if (maximiseOpts.length > 0) {
            setSelectedMaximiseOption(maximiseOpts[0] || "")
          }
          setPopulationSize(algorithmDefaults.population_size?.toString() || "100")
          setGenerations(algorithmDefaults.generations?.toString() || "50")
          setMutationRate(algorithmDefaults.mutation_rate?.toString() || "0.1")
          setTournamentSize(algorithmDefaults.tournament_size?.toString() || "3")
        } catch (error) {
          console.error("Error parsing optimisation_form from localStorage:", error)
          // Set default values if parsing fails
          setSelectedMaximiseOption("Return [%]")
          setPopulationSize("100")
          setGenerations("50")
          setMutationRate("0.1")
          setTournamentSize("3")
        }
      } else {
        // Set default values if no optimisation_form exists
        setSelectedMaximiseOption("Return [%]")
        setPopulationSize("100")
        setGenerations("50")
        setMutationRate("0.1")
        setTournamentSize("3")
      }
    }
  }, [])

  useEffect(() => {
    const checkQueryParams = async () => {
      if (typeof window !== "undefined") {
        const urlParams = new URLSearchParams(window.location.search)
        let id = urlParams.get("id")
        const isCustomStrategy = urlParams.get("custom") === "true"

        if (!id) {
          try {
            id = localStorage.getItem("strategy_id")
          } catch { }
        }

        if (id) {
          try {
            let strategyData

            if (isCustomStrategy) {
              // Fetch custom strategy from CustomComponent model
              const customStrategy = await getCustomStrategy(Number(id))
              console.log("🔍 Loaded custom strategy:", customStrategy)

              // Backtest settings saved on the strategy, under the keys a
              // no-code statement uses (TradingType, date_range, ...). Every
              // dev-mode run starts from them and the statement posted with the
              // run overrides them, so this object has to start from them too.
              const savedSettings =
                customStrategy.settings && typeof customStrategy.settings === "object"
                  ? customStrategy.settings
                  : {}

              // Which data variable the code reads each timeframe from.
              // Developer Mode keeps the mapping on this device only, so that
              // copy is the freshest; the one saved with the backtest settings
              // covers another device, and a strategy saved before the mapping
              // existed falls back to the single `data` series the template uses.
              const savedMapping = normalizeDataMapping(savedSettings.data_mapping)
              const customDataMapping =
                loadDataMapping(customStrategy.id) ??
                (savedMapping.length > 0 ? savedMapping : defaultDataMapping())

              // Transform custom strategy data to match expected format
              strategyData = {
                id: customStrategy.id,
                name: customStrategy.name,
                code: customStrategy.code,
                compiled_code: customStrategy.compiled_code,
                parameters: customStrategy.parameters,
                status: customStrategy.status,
                type: "custom_strategy",
                // No `side` or `saveresult` placeholders: the backend reads both
                // off the statement. `side` is a direction filter, so "buy"
                // dropped every short the code takes, and `saveresult` names the
                // CSV folder, which defaults to the strategy's name.
                strategy: [], // Custom strategies don't use the visual builder format
                instrument: customStrategy.instrument || savedSettings.instrument || "XAUUSD",
                // Defaults for backtesting, under whatever the strategy has saved
                TradingType: {
                  NewTrade: "MTOOTAAT",
                  commission: 0.00007,
                  margin: 1,
                  lot: "mini",
                  cash: 100000,
                  nTrade_max: 1,
                  ...(savedSettings.TradingType || {}),
                },
                // The rest of what the Backtest tab shows, as saved.
                ...Object.fromEntries(
                  ["date_range", "TradingSession", "entry_at", "exit_at", "execution_timeframe"]
                    .filter((key) => savedSettings[key] != null && savedSettings[key] !== "")
                    .map((key) => [key, savedSettings[key]]),
                ),
                // Mark as custom strategy for backtest handling
                is_custom_strategy: true,
                custom_strategy_id: customStrategy.id,
                data_mapping: customDataMapping,
                // Code strategies declare no timeframes on their statements, so
                // the mapping is what tells the tester which files to ask for.
                timeframes_required: dataMappingTimeframes(customDataMapping),
              }
            } else {
              // Fetch regular strategy
              strategyData = await fetchStatementDetail(id)

              // Backend may strip entry_at/exit_at/execution_timeframe; rehydrate from per-strategy fallback.
              try {
                const sid = String(id)
                const raw = localStorage.getItem(`trade_timing_${sid}`)
                if (raw && strategyData && strategyData.entry_at == null && strategyData.exit_at == null) {
                  const parsed = JSON.parse(raw)
                  const e = parsed?.entry_at
                  const x = parsed?.exit_at
                  if ((e === "bar close" || e === "tick") && (x === "bar close" || x === "tick")) {
                    strategyData = {
                      ...strategyData,
                      entry_at: e,
                      exit_at: x,
                      ...((e === "tick" || x === "tick") && parsed.execution_timeframe
                        ? { execution_timeframe: parsed.execution_timeframe }
                        : {}),
                    }
                  }
                }
              } catch { }
            }

            // Store the fetched data in localStorage
            localStorage.setItem("savedStrategy", JSON.stringify(strategyData))
            // Ensure the id is persisted for future back/forward flows
            localStorage.setItem("strategy_id", String(id))
            if (isCustomStrategy) {
              localStorage.setItem("is_custom_strategy", "true")
            } else {
              localStorage.removeItem("is_custom_strategy")
            }

            // Inject user-defined custom-component parameter rows into the
            // optimisation_form so they appear in the Strategy-Tester
            // Properties tab. The backend only knows about built-in
            // indicators; everything the user defines in Developer Mode has
            // to be surfaced from the frontend.
            try {
              const customRows = isCustomStrategy
                ? buildCustomStrategyRows(strategyData)
                : await collectCustomComponentRows(strategyData)

              if (customRows.length > 0) {
                const baseForm = strategyData.optimisation_form || {
                  parameters: [],
                  // The backend sends Developer Mode strategies no form, so no objectives either.
                  maximise_options: isCustomStrategy ? DEV_MODE_OPTIMISATION_OBJECTIVES : [],
                  algorithm_options: [],
                  default_algorithm: "",
                  algorithm_defaults: { population_size: 100, generations: 50, mutation_rate: 0.1, tournament_size: 3 },
                  simple_constraints: [],
                  Constraints: [],
                }
                baseForm.parameters = mergeOptimisationRows(baseForm.parameters, customRows)
                strategyData.optimisation_form = baseForm
              }
            } catch (err) {
              console.warn("Failed to inject custom-component params into properties form:", err)
            }

            // Check if timeframes_required exists in the response and store it
            if (strategyData.timeframes_required) {
              localStorage.setItem("timeframes_required", JSON.stringify(strategyData.timeframes_required))
              setRequiredTimeframes(strategyData.timeframes_required)
            }
            if (strategyData.optimisation_form) {
              // Merge per-param so the user's edited start/step/stop survive a
              // reload — the backend reconstruction doesn't carry edits for
              // `optimise: false` params, which would otherwise be clobbered.
              let savedForm: any = null
              try {
                const raw = localStorage.getItem("optimisation_form")
                if (raw) savedForm = JSON.parse(raw)
              } catch { savedForm = null }
              const merged = mergeOptimisationForm(strategyData.optimisation_form, savedForm)
              strategyData.optimisation_form = merged
              localStorage.setItem("optimisation_form", JSON.stringify(merged))
              const optimisationForm = merged

              // Add null checks and fallback values
              const maximiseOpts = optimisationForm.maximise_options || []
              const algorithmDefaults = optimisationForm.algorithm_defaults || {}

              if (maximiseOpts.length > 0) {
                setSelectedMaximiseOption(maximiseOpts[0] || "")
              }
              setPopulationSize(algorithmDefaults.population_size?.toString() || "100")
              setGenerations(algorithmDefaults.generations?.toString() || "50")
              setMutationRate(algorithmDefaults.mutation_rate?.toString() || "0.1")
              setTournamentSize(algorithmDefaults.tournament_size?.toString() || "3")
            }
            if (strategyData.id) {
              const resolvedId = String(strategyData.id)
              localStorage.setItem("strategy_id", resolvedId)
              setStrategyId(resolvedId)
            } else if (id) {
              const resolvedId = String(id)
              localStorage.setItem("strategy_id", resolvedId)
              setStrategyId(resolvedId)
            }

            // Update component state. Migrated on read — see normalizeTimeframe().
            strategyData = normalizeStatementTimeframes(strategyData)
            setStrID(JSON.stringify(strategyData))
            setStrategy(JSON.stringify(strategyData))
            setParsedStatement(strategyData)

            // A code strategy's Trading Configuration fields are sent flat on
            // every run, over the statement, so the form must show this
            // strategy's settings. The mount-time read came from localStorage,
            // which Developer Mode does not write before opening the tester, so
            // it still holds whichever strategy was tested last.
            if (isCustomStrategy) {
              const tradingType = strategyData.TradingType || {}
              setSelectedTradingMode(tradingType.NewTrade || "MTOOTAAT")
              setMaxTrades(tradingType.nTrade_max?.toString() || "1")
              setAccountDeposit(tradingType.cash?.toString() || "100000")
              setLot(tradingType.lot || "mini")
              setCommission(tradingType.commission || 0.00007)
              setAssetType(tradingType.asset_type || "gold")
              setPositionSize(tradingType.position_size?.toString() || "1")
              if (tradingType.margin) {
                const restored = leverageFromMargin(tradingType.margin)
                setLeverage(restored.leverage)
                setCustomLeverage(restored.customLeverage)
              }
              if (strategyData.TradingSession?.Timezone) setTimezone(strategyData.TradingSession.Timezone)
            }

            // Load date range if available
            if (strategyData.date_range) {
              setDateRange(strategyData.date_range)
            }

            // Extract trading symbol from strategy name
            if (strategyData.name) {
              // Extract symbol from strategy name (e.g., "Strategyname" -> "XAUUSD")
              let symbol = "XAUUSD" // Default symbol

              // Try to extract symbol from strategy name
              const name = strategyData.name.toLowerCase()
              if (name.includes("xau") || name.includes("gold")) {
                symbol = "XAUUSD"
              } else if (name.includes("eur")) {
                symbol = "EURUSD"
              } else if (name.includes("gbp")) {
                symbol = "GBPUSD"
              } else if (name.includes("jpy")) {
                symbol = "USDJPY"
              } else if (name.includes("btc") || name.includes("bitcoin")) {
                symbol = "BTCUSD"
              } else if (name.includes("eth") || name.includes("ethereum")) {
                symbol = "ETHUSD"
              }

              console.log("🔍 Extracted trading symbol from strategy name:", strategyData.name, "->", symbol)

              // Update MetaAPI config with the extracted symbol
              const updatedConfig = {
                token: process.env.NEXT_PUBLIC_METAAPI_ACCESS_TOKEN || "",
                accountId: process.env.NEXT_PUBLIC_METAAPI_ACCOUNT_ID || "",
                symbol: symbol
              }
              setMetaAPIConfig(updatedConfig)

              // Auto-select the corresponding instrument in Backtest tab
              const mappedInstrument = mapSymbolToInstrument(symbol)
              if (mappedInstrument) {
                setSelectedInstruments([mappedInstrument])
              }
            }

            if (strategyData.optimisation_form) {
              // Same per-param merge as above — this branch runs in the
              // symbol-extraction follow-up after the main payload write, and
              // would otherwise re-clobber the merged form we just stored.
              let savedForm: any = null
              try {
                const raw = localStorage.getItem("optimisation_form")
                if (raw) savedForm = JSON.parse(raw)
              } catch { savedForm = null }
              const merged = mergeOptimisationForm(strategyData.optimisation_form, savedForm)
              strategyData.optimisation_form = merged
              localStorage.setItem("optimisation_form", JSON.stringify(merged))
              const optimisationForm = merged
              setSelectedMaximiseOption(optimisationForm.maximise_options[0] || "")
              setPopulationSize(optimisationForm.algorithm_defaults.population_size.toString())
              setGenerations(optimisationForm.algorithm_defaults.generations.toString())
              setMutationRate(optimisationForm.algorithm_defaults.mutation_rate.toString())
              setTournamentSize(optimisationForm.algorithm_defaults.tournament_size.toString())
            }
          } catch (error: any) {
            alert("Failed to fetch strategy details: " + error.message)
          }
        }
      }
    }

    checkQueryParams()
  }, [])

  // Add this function to handle expanding/collapsing the chart
  const toggleChartExpansion = () => {
    setIsChartExpanded(!isChartExpanded)
  }

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    setIsDragging(true)
  }

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    setIsDragging(false)
  }

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    setIsDragging(false)

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const file = e.dataTransfer.files[0]
      handleFile(file)
    }
  }

  // Simple toast notification system.
  // Toasts sit above the fixed 90px action footer (z-[100]) — anything lower or
  // closer to the bottom edge renders behind the Run Backtest bar and is
  // unreadable. They stack in a shared container so several warnings from one
  // run don't pile up on top of each other.
  const showToast = (message: string, type: 'success' | 'error' | 'warning' = 'success') => {
    let stack = document.getElementById('aq-toast-stack');
    if (!stack) {
      stack = document.createElement('div');
      stack.id = 'aq-toast-stack';
      stack.className =
        'fixed bottom-[106px] left-1/2 transform -translate-x-1/2 z-[300] w-[min(90vw,560px)] flex flex-col-reverse items-center gap-2 pointer-events-none';
      document.body.appendChild(stack);
    }
    const container = stack;

    let bgColor = 'bg-[#85e1fe]';
    if (type === 'error') bgColor = 'bg-red-600';
    if (type === 'warning') bgColor = 'bg-yellow-500';

    const toast = document.createElement('div');
    toast.className = `max-w-full px-5 py-3 rounded shadow-lg text-black text-sm leading-snug text-center whitespace-pre-wrap break-words ${bgColor}`;
    toast.textContent = message;
    container.appendChild(toast);

    // Coverage/validation warnings run long; 3s isn't enough to read a sentence.
    const duration = Math.min(12000, 3000 + message.length * 45);
    setTimeout(() => {
      toast.remove();
      if (!container.childElementCount) container.remove();
    }, duration);
  };

  // Parse one CSV cell into epoch seconds. Handles unix seconds, unix
  // milliseconds, and the datetime strings broker exports use
  // ("2024-07-19 10:00:00", "2024.07.19 10:00"). Returns null if it isn't a time.
  const parseTimestampCell = (raw: string): number | null => {
    const val = raw.trim().replace(/^"|"$/g, "")
    if (!val) return null

    if (/^\d+$/.test(val)) {
      const n = parseInt(val, 10)
      if (n > 1e12) return Math.round(n / 1000) // milliseconds
      if (n > 1e9) return n // seconds
      return null
    }

    // MT4/MT5 write "YYYY.MM.DD"; Date.parse only understands dashes/slashes.
    const iso = val.replace(/^(\d{4})\.(\d{2})\.(\d{2})/, "$1-$2-$3").replace(" ", "T")
    const ms = Date.parse(iso)
    return Number.isNaN(ms) ? null : Math.round(ms / 1000)
  }

  // Helper function to detect timeframe from CSV timestamps.
  // Handles the shapes broker exports actually ship:
  //   - normal CSV with a time/datetime/unix header column
  //   - MT5: TAB-separated, "<DATE> <TIME>" header tokens, dot-dated
  //   - MT4: comma-separated, NO header, "2024.07.19,10:00,O,H,L,C,V"
  const detectTimeframeFromTimestamps = (csvContent: string): { detected: boolean; timeframeMinutes: number; timeframeLabel: string; matchesRequired: boolean } => {
    const lines = csvContent.split(/\r?\n/).filter((l) => l.trim() !== '')
    if (lines.length < 3) {
      return { detected: false, timeframeMinutes: 0, timeframeLabel: '', matchesRequired: false }
    }

    // Sniff the delimiter: MT5 uses tabs, MT4/most use commas, some EU exports
    // use semicolons. Pick whichever splits the first line into the most fields.
    const delimiter = [',', '\t', ';']
      .map((d) => ({ d, n: lines[0].split(d).length }))
      .reduce((best, c) => (c.n > best.n ? c : best), { d: ',', n: 0 }).d

    const rows = lines.map((l) => l.split(delimiter))

    // Normalise the first row so header tokens like "<DATE>" read as "date".
    const header = rows[0].map((c) => c.trim().toLowerCase().replace(/^[<"]+|[">]+$/g, ''))
    const HEADER_WORDS = ['time', 'timestamp', 'datetime', 'date', 'unix', 'epoch',
      'open', 'high', 'low', 'close', 'volume', 'tickvol', 'vol', 'spread']
    const hasHeader = header.some((h) => HEADER_WORDS.includes(h))

    // Resolve which column(s) carry the timestamp.
    //   dateIdx + timeIdx : combine two columns ("2024.07.19" + "10:00:00")
    //   singleIdx         : one column holds the whole stamp (datetime or unix)
    let dateIdx = -1
    let timeIdx = -1
    let singleIdx = -1

    if (hasHeader) {
      dateIdx = header.findIndex((h) => h === 'date')
      timeIdx = header.findIndex((h) => h === 'time')
      singleIdx = header.findIndex((h) => h === 'datetime' || h === 'timestamp' || h === 'unix' || h === 'epoch')
      if (dateIdx >= 0 && timeIdx >= 0) {
        singleIdx = -1 // prefer combining the split columns
      } else if (singleIdx < 0) {
        // A lone "time" (or "date") column here holds the full stamp.
        if (timeIdx >= 0) { singleIdx = timeIdx; timeIdx = -1 }
        else if (dateIdx >= 0) { singleIdx = dateIdx; dateIdx = -1 }
        else { singleIdx = 0 } // unknown headers: assume the first column
      }
    } else {
      // Headerless MT4 export: infer date/time columns positionally from the
      // first data row, and count that row as data (there is no header to skip).
      const first = rows[0]
      dateIdx = first.findIndex((c) => /^\d{4}[.\-/]\d{2}[.\-/]\d{2}$/.test(c.trim()))
      timeIdx = first.findIndex((c) => /^\d{1,2}:\d{2}(:\d{2})?$/.test(c.trim()))
      if (dateIdx < 0 || timeIdx < 0) {
        dateIdx = -1
        timeIdx = -1
        singleIdx = 0 // a single datetime or unix column
      }
    }

    const dataStart = hasHeader ? 1 : 0
    console.log("🔍 Timestamp columns:", { delimiter: JSON.stringify(delimiter), hasHeader, dateIdx, timeIdx, singleIdx })

    // Sample a window of rows — enough to survive a session/weekend gap.
    const timestamps: number[] = []
    for (let i = dataStart; i < Math.min(dataStart + 50, rows.length); i++) {
      const row = rows[i]
      if (!row) continue
      let cell: string | undefined
      if (dateIdx >= 0 && timeIdx >= 0) {
        const d = row[dateIdx]?.trim()
        const t = row[timeIdx]?.trim()
        if (!d) continue
        cell = t ? `${d} ${t}` : d
      } else if (singleIdx >= 0) {
        cell = row[singleIdx]
      }
      if (!cell) continue
      const timestamp = parseTimestampCell(cell)
      if (timestamp !== null) timestamps.push(timestamp)
    }

    console.log("🔍 Extracted timestamps:", timestamps)

    if (timestamps.length < 2) {
      return { detected: false, timeframeMinutes: 0, timeframeLabel: '', matchesRequired: false }
    }

    // Calculate differences between consecutive timestamps
    const differences: number[] = []
    for (let i = 1; i < timestamps.length; i++) {
      differences.push(timestamps[i] - timestamps[i - 1])
    }

    // Median, not mean: one weekend or session gap drags an average far past
    // the real bar size, which would mislabel the file's timeframe.
    const positive = differences.filter((d) => d > 0).sort((a, b) => a - b)
    if (positive.length === 0) {
      return { detected: false, timeframeMinutes: 0, timeframeLabel: '', matchesRequired: false }
    }
    const timeframeSeconds = positive[Math.floor(positive.length / 2)]
    const timeframeMinutes = Math.round(timeframeSeconds / 60)

    console.log("🔍 Timestamp differences (seconds):", differences)
    console.log("🔍 Median difference:", timeframeSeconds, "seconds =", timeframeMinutes, "minutes")

    if (timeframeMinutes <= 0) {
      return { detected: false, timeframeMinutes: 0, timeframeLabel: '', matchesRequired: false }
    }

    // Convert minutes to human-readable label
    let timeframeLabel = ''
    if (timeframeMinutes >= 1440) {
      timeframeLabel = `${Math.round(timeframeMinutes / 1440)}d`
    } else if (timeframeMinutes >= 60) {
      timeframeLabel = `${Math.round(timeframeMinutes / 60)}h`
    } else {
      timeframeLabel = `${timeframeMinutes}min`
    }

    console.log("🔍 Detected timeframe:", timeframeLabel, `(${timeframeMinutes} minutes)`)

    // Check if detected timeframe matches any required timeframe. Uses the
    // shared parser rather than a hardcoded table, which silently failed for
    // any timeframe not in the list (6min, 36min, 2min, ...).
    const matchesRequired = requiredTimeframes.some(tf => {
      const requiredMinutes = timeframeToMinutes(tf)
      if (requiredMinutes) {
        // Allow some tolerance (±5% or ±1 minute for small timeframes)
        const tolerance = Math.max(1, requiredMinutes * 0.05)
        const matches = Math.abs(timeframeMinutes - requiredMinutes) <= tolerance
        if (matches) {
          console.log(`✅ Timeframe ${timeframeLabel} matches required ${tf}`)
        }
        return matches
      }
      return false
    })

    return {
      detected: true,
      timeframeMinutes,
      timeframeLabel,
      matchesRequired
    }
  }

  // Helper function to check CSV columns for timeframe patterns (legacy fallback)
  const checkCsvColumnsForTimeframe = (csvContent: string): boolean => {
    // Get the first line (headers)
    const firstLine = csvContent.split('\n')[0]
    if (!firstLine) return false

    const columns = firstLine.toLowerCase().split(',').map(col => col.trim())
    console.log("🔍 CSV columns found:", columns)

    // Pattern to match timeframe columns like open_45min, close_30min, high_1h, etc.
    const timeframeColumnPattern = /^(open|close|high|low|volume|datetime|date|time)_\d+(min|h|d|w)?$/i

    // Also check for any column containing timeframe patterns
    const hasTimeframeColumn = columns.some(col => {
      if (timeframeColumnPattern.test(col)) {
        console.log("✅ Found timeframe column:", col)
        return true
      }

      const generalTimeframePattern = /_\d+(min|h|d|w)$/i
      if (generalTimeframePattern.test(col)) {
        console.log("✅ Found column with timeframe suffix:", col)
        return true
      }

      return false
    })

    return hasTimeframeColumn
  }

  // `targetSlot` is the required-timeframe slot the file was dropped into. When
  // present, the file is bound to that slot explicitly (the source of truth for
  // submission) and its cadence is only cross-checked against the slot, warning
  // on a mismatch rather than moving the file.
  const handleFile = (file: File, targetSlot?: string) => {
    // Only allow .py and .csv files. Update here if you want to support more types.
    const fileExtension = file.name.split(".").pop()?.toLowerCase()
    if (fileExtension === "py" || fileExtension === "csv") {
      setInputFile(file)
      setCurrentFile(file.name)
      setUploadedFiles((prev) => (prev.includes(file.name) ? prev : [...prev, file.name]))

      // Store the actual File object
      setFileObjects((prev) => ({
        ...prev,
        [file.name]: file,
      }))

      // Bind this file to the slot it was dropped into, replacing whatever was
      // there. Re-uploading the same file into a second slot moves it.
      if (targetSlot) {
        setSlotFiles((prev) => {
          const next: Record<string, string> = {}
          for (const [tf, fname] of Object.entries(prev)) {
            if (tf !== targetSlot && fname !== file.name) next[tf] = fname
          }
          next[targetSlot] = file.name
          return next
        })
      }

      // For CSV files, check timestamps to detect timeframe
      if (fileExtension === "csv") {
        const reader = new FileReader()
        reader.onload = (e) => {
          const content = e.target?.result as string
          if (content) {
            // Detect bar cadence from the file's own timestamps.
            const timestampResult = detectTimeframeFromTimestamps(content)

            // Remember the measured cadence for the slot cross-check display.
            if (timestampResult.detected && timestampResult.timeframeMinutes > 0) {
              setFileTimeframeMinutes((prev) => ({
                ...prev,
                [file.name]: timestampResult.timeframeMinutes,
              }))
            }

            // With an explicit slot, the user's choice wins. Cadence only
            // confirms or warns — it never reassigns.
            if (targetSlot) {
              const target = timeframeToMinutes(targetSlot)
              if (
                timestampResult.detected &&
                target != null &&
                Math.abs(timestampResult.timeframeMinutes - target) > Math.max(1, target * 0.05)
              ) {
                showToast(
                  `Heads up: this file looks like ${timestampResult.timeframeLabel} data but you placed it in the ${targetSlot} slot. Submitting as ${targetSlot} — replace it if that's wrong.`,
                  'warning',
                )
              } else if (timestampResult.detected) {
                showToast(`${targetSlot} file added (verified ${timestampResult.timeframeLabel} data).`, 'success')
              } else {
                // Couldn't read cadence (e.g. tab-separated MT5 export). Accept
                // the user's assignment; we can't contradict it.
                showToast(`${targetSlot} file added. Couldn't auto-verify cadence — trusting your slot choice.`, 'success')
              }
              return
            }

            // No explicit slot (legacy path): fall back to the old best-effort
            // messaging based on cadence / filename.
            const hasValidTimeframeColumn = checkCsvColumnsForTimeframe(content)
            const matchesFilename = requiredTimeframes.some(timeframe =>
              matchesTimeframe(file.name, timeframe)
            )
            if (timestampResult.detected && timestampResult.matchesRequired) {
              showToast(`File uploaded successfully! Detected ${timestampResult.timeframeLabel} timeframe data.`, 'success')
            } else if (timestampResult.detected && !timestampResult.matchesRequired) {
              showToast(`File contains ${timestampResult.timeframeLabel} data but required timeframes are: ${requiredTimeframes.join(', ')}. You may get incorrect results.`, 'warning')
            } else if (hasValidTimeframeColumn || matchesFilename) {
              showToast(`File uploaded successfully! Valid timeframe pattern found.`, 'success')
            } else {
              showToast(`File uploaded but couldn't detect timeframe. Required: ${requiredTimeframes.join(', ')}. You may get incorrect results.`, 'warning')
            }
          }
        }
        reader.onerror = () => {
          // The browser couldn't read the file at all — a real upload failure.
          // Undo the optimistic add so no broken file is left bound to a slot,
          // then surface the blocking error dialog.
          setUploadedFiles((prev) => prev.filter((f) => f !== file.name))
          setFileObjects((prev) => {
            const next = { ...prev }
            delete next[file.name]
            return next
          })
          setSlotFiles((prev) =>
            Object.fromEntries(Object.entries(prev).filter(([, f]) => f !== file.name)),
          )
          setFileTimeframeMinutes((prev) => {
            const next = { ...prev }
            delete next[file.name]
            return next
          })
          setUploadError(`Could not read "${file.name}". Please try uploading it again.`)
        }
        reader.onloadend = () => setReadingFiles((prev) => prev.filter((f) => f !== file.name))
        setReadingFiles((prev) => (prev.includes(file.name) ? prev : [...prev, file.name]))
        reader.readAsText(file)
      } else {
        // For .py files, just accept them
        showToast(`Python file uploaded successfully!`, 'success')
      }
    } else {
      setUploadError("Only .py and .csv files are supported.")
    }
  }

  const handleTabChange = (tab: string) => {
    // Keep the top result tab consistent when the user moves between bottom
    // tabs. Without this, switching from backtest↔optimisation visually
    // resets the highlighted top tab because each mode tracks its own
    // sub-state.
    if (tab === 'optimisation' && activeTab !== 'optimisation') {
      setOptimisationTab(backtestResultTab)
    } else if (tab !== 'optimisation' && activeTab === 'optimisation') {
      setBacktestResultTab(optimisationTab)
    }
    setActiveTab(tab)
  }

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (file) {
      setInputFile(file)
      handleFile(file, activeUploadSlot ?? undefined)
    }
    setActiveUploadSlot(null)
    // Allow re-picking the same filename into another slot.
    event.target.value = ""
  }

  // Open the shared file picker for a specific timeframe slot.
  const handleSlotUploadClick = (timeframe: string) => {
    setActiveUploadSlot(timeframe)
    fileInputRef.current?.click()
  }

  // Drop a file directly onto a timeframe slot.
  const handleSlotDrop = (e: React.DragEvent<HTMLDivElement>, timeframe: string) => {
    e.preventDefault()
    const file = e.dataTransfer.files?.[0]
    if (file) handleFile(file, timeframe)
  }

  // Clear a timeframe slot: unbind it and drop the file if nothing else uses it.
  const handleClearSlot = (timeframe: string) => {
    const filename = slotFiles[timeframe]
    setSlotFiles((prev) => {
      const next = { ...prev }
      delete next[timeframe]
      return next
    })
    // Only remove the underlying file if no other slot still references it.
    if (filename && !Object.entries(slotFiles).some(([tf, f]) => tf !== timeframe && f === filename)) {
      handleDeleteFile(filename)
    }
  }

  const [requiredTimeframes, setRequiredTimeframes] = useState<string[]>([])

  useEffect(() => {
    // Migrated on read: strategies saved before the `min` fix still hold `15m`,
    // which the engine rejects and MetaAPI silently reads as 1d.
    const tf: string[] = (JSON.parse(localStorage.getItem("timeframes_required") || "[]") as string[])
      .map(normalizeTimeframe)
    // Tick-level entry or exit needs a finer-timeframe dataset (execution_timeframe).
    const usesTick =
      parsedStatement?.entry_at === "tick" || parsedStatement?.exit_at === "tick"
    const execTf =
      usesTick && typeof parsedStatement?.execution_timeframe === "string"
        ? parsedStatement.execution_timeframe.trim()
        : ""
    const merged = execTf && !tf.includes(execTf) ? [...tf, execTf] : tf
    // Volume Delta / CVD read volume from their lower timeframe, which the
    // backend's timeframes_required doesn't list yet.
    for (const lowerTf of volumeDeltaLowerTimeframes(parsedStatement).map(normalizeTimeframe)) {
      if (!merged.includes(lowerTf)) merged.push(lowerTf)
    }
    setRequiredTimeframes(merged)
  }, [parsedStatement])

  // Helper function to match timeframes with filenames. Delegates to the
  // shared canonical-minute matcher so finer timeframes (e.g. "6min" vs
  // "EURUSD_M6.csv") match across naming conventions.
  const matchesTimeframe = matchesTimeframeShared

  // Build the timeframe -> File map submitted to the backend.
  //
  // Source of truth is the explicit slot binding the user made in the upload UI
  // (slotFiles). Any slot left unbound falls back to the content/filename/order
  // resolver over the still-unclaimed files, so a partially-filled form or a
  // legacy flow still produces a best-effort mapping.
  const buildTimeframeFiles = (): Record<string, File> => {
    const files: Record<string, File> = {}
    const usedFilenames = new Set<string>()

    for (const tf of requiredTimeframes) {
      const filename = slotFiles[tf]
      if (filename && fileObjects[filename]) {
        files[tf] = fileObjects[filename]
        usedFilenames.add(filename)
      }
    }

    const unresolved = requiredTimeframes.filter((tf) => !files[tf])
    if (unresolved.length > 0) {
      const remaining = uploadedFiles.filter((f) => !usedFilenames.has(f))
      const { files: fallback, guessed } = resolveTimeframeFiles(
        unresolved,
        remaining,
        fileObjects,
        fileTimeframeMinutes,
      )
      Object.assign(files, fallback)
      if (guessed.length > 1) {
        showToast(
          `Couldn't tell which file belongs to ${guessed.join(", ")} — assigning by upload order. Upload a file into each slot to be sure.`,
          'warning',
        )
      }
    }

    console.log(
      "📁 Timeframe slot assignment:",
      Object.fromEntries(Object.entries(files).map(([tf, f]) => [tf, f.name])),
    )

    return files
  }

  // Per-slot view model for the upload UI: the file bound to each required
  // timeframe and whether its measured cadence agrees with that slot. For a
  // code strategy each slot also names the variables it feeds, so the user can
  // see which dataset in their code they are filling.
  const dataMapping: DataBinding[] = normalizeDataMapping(parsedStatement?.data_mapping)
  const slotAssignments = requiredTimeframes.map((timeframe) => {
    const filename = slotFiles[timeframe]
    const detectedMinutes = filename ? fileTimeframeMinutes[filename] : undefined
    const target = timeframeToMinutes(timeframe)
    // undefined = couldn't measure (accept silently); true/false = match result.
    const cadenceOk =
      filename == null || detectedMinutes == null || target == null
        ? undefined
        : Math.abs(detectedMinutes - target) <= Math.max(1, target * 0.05)
    return {
      timeframe,
      filename,
      detectedMinutes,
      cadenceOk,
      reading: filename != null && readingFiles.includes(filename),
      variables: variablesForTimeframe(dataMapping, timeframe),
    }
  })

  // Updated handleRunBacktest function to support both MetaAPI and file upload
  const handleRunBacktest = async () => {
    if (!parsedStatement) {
      showToast("Strategy statement is missing or not parsed!", 'error')
      return
    }

    // Check requirements based on selected method
    if (!useMetaAPI && requiredTimeframes.length > uploadedFiles.length) {
      showToast("Not enough files uploaded for the required timeframes", 'error')
      return
    }

    // Prove every indicator block conforms to the engine's contract before the
    // backend ever sees it — catches engine-invalid names/params (e.g. an
    // ma_type the dropdown shouldn't have offered) with a precise message
    // instead of a cryptic backend failure. No-op for custom strategies, which
    // carry no inp1/inp2 condition blocks.
    try {
      validateStrategyStatement(parsedStatement)
    } catch (e: any) {
      showToast(e?.message || "Strategy has an invalid indicator block", 'error')
      return
    }

    const attempt = ++backtestAttemptRef.current
    const isCurrent = () => backtestAttemptRef.current === attempt
    try {
      setIsLoading(true)
      backtestShownRef.current++

      // One endpoint, one flow. All three strategy kinds go to
      // POST /api/run-backtest/, which always answers 202 { run_id } and
      // delivers the run through job-status; the dev-mode-only synchronous
      // /api/custom-strategies/backtest/ path is gone.
      const strategyType = detectStrategyType(parsedStatement)
      const customStrategyIdForRun = resolveCustomStrategyId(parsedStatement)
      const isoRange = toIsoDateRange(dateRange)

      // Which data variable each uploaded file lands in. Declared in the
      // Developer Mode editor; meaningless for a no-code statement, whose
      // conditions carry their own timeframes.
      const devDataMapping =
        strategyType === "dev_mode" ? normalizeDataMapping(parsedStatement?.data_mapping) : []

      // Execution settings the Developer-Mode engine honours — see devModeTradingType.
      const devTradingType = strategyType === "dev_mode" ? devModeTradingType() : null

      // The Properties tab's Value column. A code strategy has no statement to
      // carry its parameter values, so they go as `params`, as saved there.
      const devParams = strategyType === "dev_mode"
        ? devModeBacktestParams(readStoredOptimisationForm(), customStrategyIdForRun)
        : {}

      let startData: any
      if (useMetaAPI) {
        const symbol = metaAPIConfig?.symbol || "XAUUSD"
        const token = process.env.NEXT_PUBLIC_METAAPI_ACCESS_TOKEN || ""
        const accountId = process.env.NEXT_PUBLIC_METAAPI_ACCOUNT_ID || ""

        console.log("🔍 Using trading symbol for MetaAPI backtest:", symbol)

        if (!token || !accountId) {
          throw new Error("MetaAPI credentials not configured. Please check environment variables.")
        }

        startData = await runBacktestWithMetaAPI(parsedStatement, token, accountId, symbol, null as any, {
          strategy_type: strategyType,
          custom_strategy_id: customStrategyIdForRun,
          code: parsedStatement?.code || parsedStatement?.compiled_code || null,
          // Spread, not two fields: toIsoDateRange returns null unless both
          // bounds parse, and a lone bound is a 400.
          ...(isoRange ?? {}),
          generate_plot: true,
          trading_type: devTradingType,
          data_mapping: devDataMapping.length > 0 ? devDataMapping : null,
          params: devParams,
        })
      } else {
        startData = await (runBacktest as any)({
          statement: parsedStatement,
          code: parsedStatement?.code || parsedStatement?.compiled_code || null,
          files: buildTimeframeFiles(),
          strategy_type: strategyType,
          custom_strategy_id: customStrategyIdForRun,
          // Dev-mode slices the uploaded file to this window; for no-code CSV
          // the backend ignores dates, so sending them would imply a guarantee
          // that isn't there.
          ...(strategyType === "dev_mode" && isoRange ? isoRange : {}),
          generate_plot: true,
          trading_type: devTradingType,
          data_mapping: devDataMapping.length > 0 ? devDataMapping : null,
          params: devParams,
        })
      }

      console.log("Backtest started:", startData)
      // The backend echoes its own classification. Disagreement means our
      // detector is wrong and the run is not what the user thinks it is.
      if (startData?.strategy_type && startData.strategy_type !== strategyType) {
        console.warn(
          `strategy_type mismatch — declared '${strategyType}', backend ran '${startData.strategy_type}'`,
          startData?.components,
        )
      }

      if (!startData?.run_id) {
        throw new Error(startData?.error || "Backtest did not start — no run_id returned.")
      }

      if (!isCurrent()) {
        // Cancelled before the server had named the run, so the stop is sent now.
        cancelBacktest(startData.run_id)
          .catch((e) => console.error("❌ cancel-backtest failed:", e))
        return
      }

      backtestRunIdRef.current = startData.run_id
      const showQueuePlace = (job: any) => {
        // A poll still in flight when its run was cancelled must not label the next run.
        if (!isCurrent()) return
        setBacktestQueue(job?.status === 'queued' ? { position: job.queue_position ?? null, length: job.queue_length } : null)
      }
      showQueuePlace(startData)
      const { promise, stop } = (pollJobStatus as any)(startData.run_id, { intervalMs: 3000, onStatus: showQueuePlace })
      backtestPollerRef.current = stop
      let job: any
      try {
        job = await promise
      } catch (e: any) {
        if (e?.message === 'cancelled') return // user cancelled — stop processing
        throw e
      }
      backtestPollerRef.current = null

      // job-status nests the run body under `result`.
      const result: any = job?.result ?? job

      const shortfall = coverageShortfallMessage(job, result, isoRange)
      if (shortfall) showToast(shortfall, 'warning')

      const resultWarnings = result?.warnings || job?.warnings
      if (Array.isArray(resultWarnings) && resultWarnings.length > 0) {
        resultWarnings.forEach((w: string) => showToast(w, 'warning'))
      }

      if (result?.plot_html) setPlotHtml(result.plot_html)

      if (strategyType === "dev_mode") {
        // No backtest_result_id to re-fetch for dev-mode: the polled body is
        // the whole result, shown in-page and cached for the results page.
        const normalizedResult = {
          message: result.message || "Custom strategy backtest completed.",
          custom_strategy_id: result.custom_strategy_id || customStrategyIdForRun,
          custom_strategy_name: result.custom_strategy_name || parsedStatement?.name || "Custom Strategy",
          data_source: result.data_source || result.metadata?.data_source || "custom",
          symbol: result.symbol || result.metadata?.symbol || metaAPIConfig?.symbol || "XAUUSD",
          initial_equity: result.initial_equity || Number(accountDeposit.replace(/,/g, "")) || 10000,
          final_equity: result.final_equity || 0,
          return_percent: result.return_percent ?? result.total_return ?? 0,
          num_trades: result.num_trades || 0,
          win_rate_percent: result.win_rate_percent ?? result.win_rate ?? 0,
          max_drawdown_percent: result.max_drawdown_percent ?? result.max_drawdown ?? 0,
          sharpe_ratio: result.sharpe_ratio || 0,
          equity_curve: result.equity_curve || [],
          trades: result.trades || [],
          statistics: result.statistics || {
            win_rate: result.win_rate ?? result.win_rate_percent ?? 0,
            max_drawdown: result.max_drawdown ?? result.max_drawdown_percent ?? 0,
            sharpe_ratio: result.sharpe_ratio || 0,
            total_trades: result.num_trades || 0,
            total_return: result.total_return ?? result.return_percent ?? 0,
            profit_factor: result.profit_factor || 0
          },
          indicators: result.indicators || {},
          plot_html: result.plot_html || null,
          csv_url: result.csv_url || null,
          summary_stats: extractSummaryStats(result),
          metadata: result.metadata || {},
          warnings: result.warnings || job?.warnings || []
        }

        // The copy /custom-backtest-results reads. plot_html inlines every bar,
        // trade and indicator, so a long run can still overflow the quota; that
        // must not stop the result showing here.
        try {
          sessionStorage.setItem('customBacktestResult', JSON.stringify(normalizedResult))
        } catch (e) {
          console.warn("Couldn't cache the custom backtest result for /custom-backtest-results:", e)
        }
        setBacktestDetail(normalizeBacktestResult({
          ...normalizedResult,
          // The two arrays the Data and Trades tables read. They come straight
          // off the polled body and are deliberately not in the cached copy
          // above — together they're ~3 MB and would blow sessionStorage's
          // quota, which throws and would abort this handler.
          chart_data: result.chart_data ?? null,
          trades_data: result.trades_data ?? [],
        }))
        setBacktestResultTab('chart_data')
        showToast("Custom strategy backtest completed!", 'success')
      } else {
        const resultId = result?.backtest_result_id || result?.backtest_id || job?.backtest_result_id
        if (resultId) {
          showToast("Backtest completed!", 'success')
          loadBacktestResult(resultId, result)
        } else if (result?.trades_csv) {
          showToast("Backtest completed but no result ID returned.", 'warning')
        } else if (!result?.plot_html) {
          showToast("Backtest completed but no data returned", 'error')
        }
      }
    } catch (error: any) {
      console.error("Backtest Error:", error)
      if (!isCurrent()) return // its user had already cancelled it

      // Check if this is a MetaAPI-related error
      const errorMessage = error.message || "Unknown error"
      const isMetaAPIError = useMetaAPI && metaAPIConfig && (
        errorMessage.toLowerCase().includes("symbol") ||
        errorMessage.toLowerCase().includes("timeframe") ||
        errorMessage.toLowerCase().includes("metaapi") ||
        errorMessage.toLowerCase().includes("candles") ||
        errorMessage.toLowerCase().includes("broker")
      )

      if (isMetaAPIError) {
        // Extract required timeframes from the strategy
        const requiredTimeframes = parsedStatement?.strategy
          ?.filter((step: any) => step.function && step.vars && step.vars.timeframe)
          .map((step: any) => step.vars.timeframe) || []

        // Show detailed MetaAPI debug modal
        setMetaAPIError({
          message: errorMessage,
          details: error,
          symbol: metaAPIConfig?.symbol || parsedStatement?.instrument,
          timeframes: requiredTimeframes,
        })
        setShowMetaAPIDebugModal(true)
      } else {
        // Show normal error toast for non-MetaAPI errors
        showToast("Backtest Error: " + errorMessage, 'error')
      }
    } finally {
      if (isCurrent()) {
        setIsLoading(false)
        setBacktestQueue(null)
        backtestRunIdRef.current = null
      }
    }
  }

  const cancelBacktestRun = () => {
    backtestAttemptRef.current++
    backtestPollerRef.current?.()
    backtestPollerRef.current = null
    const runId = backtestRunIdRef.current
    backtestRunIdRef.current = null
    if (runId) {
      cancelBacktest(runId as any)
        .then((r) => console.log("✅ cancel-backtest:", r))
        .catch((e) => console.error("❌ cancel-backtest failed:", e))
    }
    setIsLoading(false)
    setBacktestQueue(null)
    showToast("Backtest cancelled", 'warning')
  }

  // Map the UI maximise label (e.g. "Return (Ann.) [%]", "Sharpe_Ratio") to the
  // custom-strategy optimiser's `maximise`. An engine statistic it takes by name
  // goes as is: folded into the route's keys, "Return (Ann.) [%]" became
  // total_return and optimised Return [%] instead.
  const mapMaximiseToCustomObjective = (label: string): string => {
    if (DEV_MODE_OPTIMISATION_OBJECTIVES.includes(label)) return label
    const l = (label || "").toLowerCase()
    if (l.includes("sharpe")) return "sharpe_ratio"
    if (l.includes("win")) return "win_rate"
    if (l.includes("profit factor") || l.includes("profit_factor")) return "profit_factor"
    if (l.includes("drawdown")) return "max_drawdown"
    if (l.includes("trade")) return "num_trades"
    if (l.includes("equity")) return "final_equity"
    if (l.includes("return")) return "total_return"
    return "final_equity"
  }

  // Adapt the custom optimiser's result rows ({ params, final_equity, ...,
  // metrics }) to the backtesting.py-style keys renderResultsTable expects.
  // `metrics` is every statistic the row was recorded with, by engine name —
  // including the objective when it is none of the seven flat keys (SQN,
  // Sortino, Calmar, Return (Ann.), Expectancy). param_<name> entries feed the
  // "Inputs" column.
  const adaptCustomOptimisationRows = (rows: any[]): any[] => {
    if (!Array.isArray(rows)) return []
    return rows.map((r: any) => {
      const out: Record<string, any> = {
        ...(r.metrics || {}),
        'Equity Final [$]': r.final_equity,
        'Return [%]': r.total_return,
        '# Trades': r.num_trades,
        'Win Rate [%]': r.win_rate,
        'Max. Drawdown [%]': r.max_drawdown,
        'Sharpe Ratio': r.sharpe_ratio,
        'Profit Factor': r.profit_factor,
      }
      for (const [k, v] of Object.entries(r.params || {})) {
        out[`param_${k}`] = v
      }
      return out
    })
  }

  // Guard every optimisation entry point: a row flagged Optimise but missing
  // start/stop/step reaches the backend without bounds and comes back with
  // that parameter never optimised, so prompt for the values instead of
  // running. `rows` narrows the check to a subset of the form (custom
  // strategies validate only their own rows); omit it to check the whole form.
  const hasCompleteOptimisationRanges = (rows?: any[]): boolean => {
    let form: any = rows ?? null
    if (!form) {
      try {
        const raw = localStorage.getItem("optimisation_form")
        form = raw ? JSON.parse(raw) : null
      } catch {
        form = null
      }
    }
    const missing = findMissingOptimisationRanges(form)
    if (missing.length === 0) return true
    showToast(formatMissingRangeMessage(missing), 'error')
    return false
  }

  // Optimisation for Developer-Mode (custom Python) strategies. Talks to the
  // dedicated POST /api/custom-strategies/optimise/ endpoint — the visual
  // pipeline (run-optimisation + strategies/<pk>/edit) is keyed to the
  // strategy-builder JSON and cannot apply here. The backend runs the same
  // optimiser as a no-code run, with the tab's algorithm, hyper-parameters and
  // objective. Ranges come from the Properties tab via the localStorage
  // optimisation_form (they're never persisted server-side for custom
  // strategies; the endpoint takes them per-request).
  const handleCustomStrategyOptimisation = async () => {
    const customStrategyId = parsedStatement?.custom_strategy_id || parsedStatement?.id
    if (!customStrategyId) {
      showToast("Custom strategy id is missing — reload the strategy and try again.", 'error')
      return
    }

    // Collect the rows the Properties tab synthesised/edited for this strategy.
    let formParams: any[] = []
    try {
      const raw = localStorage.getItem("optimisation_form")
      if (raw) formParams = JSON.parse(raw).parameters || []
    } catch { formParams = [] }
    const strategyRows = formParams.filter(
      (p: any) => typeof p?.encoding === "string" && p.encoding.startsWith("custom:strategy:")
    )
    if (strategyRows.length === 0) {
      showToast("No parameters found for this strategy. Open the Properties tab first.", 'error')
      return
    }

    const parameters = strategyRows.map((p: any) => {
      const hasRange = Array.isArray(p.range) && p.range.length === 2
      if (p.optimise && hasRange) {
        return {
          name: p.name,
          optimise: true,
          start: Number(p.range[0]),
          step: Number(p.step) || 1,
          stop: Number(p.range[1]),
        }
      }
      return { name: p.name, optimise: false, value: Number(p.default) }
    })

    if (!parameters.some((p: any) => p.optimise)) {
      showToast("Mark at least one parameter as Optimise in the Properties tab.", 'error')
      return
    }

    if (!hasCompleteOptimisationRanges(strategyRows)) return

    // Same check as the other optimisation paths: without MetaAPI the run's
    // market data is the uploaded CSVs, one per timeframe.
    if (!useMetaAPI && requiredTimeframes.length > uploadedFiles.length) {
      showToast("Not enough files uploaded for the required timeframes", 'error')
      return
    }

    try {
      setIsLoading2(true)

      const symbol = metaAPIConfig?.symbol || "XAUUSD"
      const token = process.env.NEXT_PUBLIC_METAAPI_ACCESS_TOKEN || ""
      const accountId = process.env.NEXT_PUBLIC_METAAPI_ACCOUNT_ID || ""
      // Which data variable each file fills, as a dev-mode backtest sends it.
      const devDataMapping = normalizeDataMapping(parsedStatement?.data_mapping)

      const startData = await runCustomStrategyOptimisation({
        strategy_id: Number(customStrategyId),
        parameters,
        maximise: mapMaximiseToCustomObjective(selectedMaximiseOption),
        algorithm: selectedAlgorithm,
        algorithm_params: {
          population_size: Number(populationSize),
          generations: Number(generations),
          mutation_rate: Number(mutationRate),
          tournament_size: Number(tournamentSize),
        },
        symbol,
        initial_equity: Number(accountDeposit.replace(/,/g, "")) || 10000,
        data_mapping: devDataMapping.length > 0 ? devDataMapping : null,
        ...(useMetaAPI
          ? (token && accountId ? { metaapi_token: token, metaapi_account_id: accountId } : {})
          : { files: buildTimeframeFiles() }),
      })

      console.log("✅ Custom strategy optimisation started:", startData)

      let polledResult: any = startData
      if (startData?.run_id) {
        optimisationRunIdRef.current = startData.run_id
        rememberActiveOptimisation({ runId: startData.run_id, kind: 'regular', strategyId: strategy_id })
        const { promise, stop } = (pollJobStatus as any)(startData.run_id, { intervalMs: 3000, onStatus: captureOptimisationProgress })
        optimisationPollerRef.current = stop
        try {
          const polled = await promise
          polledResult = polled?.result ?? polled
        } catch (e: any) {
          if (e?.message === 'cancelled') return
          throw e
        }
        optimisationPollerRef.current = null
      }

      // The run is saved as an OptimizationResult (`optimization_id`), which
      // the history list opens. The polled payload is shown as it is: its rows
      // are ranked best first, in the shape adaptCustomOptimisationRows reads.
      const adapted = adaptCustomOptimisationRows(polledResult?.results)
      // The polled payload has the run's duration but not its start; this
      // browser recorded that when it launched the run.
      const launchedAt = readActiveOptimisation()?.startedAt
      setOptimisationResult({
        ...normalizeOptimisationResult({
          ...polledResult,
          table: adapted,
          // Don't let raw rows shadow the adapted table in previewRows. The
          // first two would outrank `table`; neither is sent for dev mode today.
          optimisation_results: undefined,
          full_optimization_results: undefined,
          results: undefined,
        }),
        runTiming: runCostTimingFromLocal({
          status: 'completed',
          optimization_date: launchedAt ? new Date(launchedAt).toISOString() : null,
          elapsed_seconds: polledResult?.elapsed_seconds,
        }),
      })
      const runWarnings = polledResult?.warnings
      if (Array.isArray(runWarnings)) {
        runWarnings.forEach((w: string) => showToast(w, 'warning'))
      }
      setOptimisationMessage(
        polledResult?.partial
          ? "Time budget hit — showing partial ranked results."
          : `Evaluated ${polledResult?.n_evaluated ?? adapted.length} combinations` +
            (polledResult?.elapsed_seconds != null ? ` in ${polledResult.elapsed_seconds}s.` : ".")
      )
      setActiveTab("optimisation")
      setShowOptimisationResults(true)
      setOptimisationTab('results')
      forgetActiveOptimisation()
      showToast("Optimisation completed!", 'success')
    } catch (error: any) {
      console.error("Custom strategy optimisation failed:", error)
      // 'cancelled' also fires when the page unmounts mid-run; in that case the
      // record must survive so the run can be resumed on return.
      if (error?.message !== 'cancelled') forgetActiveOptimisation()
      showToast(formatErrorForDisplay(error) || "Custom strategy optimisation failed", 'error')
    } finally {
      setIsLoading2(false)
      optimisationRunIdRef.current = null
      optimisationPollerRef.current = null
    }
  }

  /**
   * Apply a finished optimisation payload to the page. Extracted from
   * handleOptimisation so a run resumed after navigation lands in exactly the
   * same state as one watched start to finish.
   */
  const applyOptimisationResult = (result: any, startData?: any) => {
    console.log("Full optimization response:", result)

    // Unwrap polled result — pollJobStatus resolves with { status, result: {...} }
    const polledResult = result?.result ?? result

    // Capture optional message/stdout/stderr from response
    setOptimisationMessage(polledResult?.message || result?.message || "")
    setOptimisationStdout(polledResult?.stdout || result?.stdout || "")
    setOptimisationStderr(polledResult?.stderr || result?.stderr || "")

    if (!polledResult) {
      showToast("No optimisation result received", 'error')
      return
    }

    // /api/optimization-results/<int:pk>/ only accepts an integer id, so a
    // UUID run_id here always 404s and silently falls back to the polled
    // payload. Prefer the DB row id; keep run_id as the last resort.
    const runId = polledResult?.optimization_id || result?.optimization_id ||
      polledResult?.id || result?.id ||
      result?.run_id || startData?.run_id || polledResult?.run_id || result?.runId;

    // Add a small delay and a retry mechanism to ensure backend has finished processing
    const fetchWithRetry = async (retryCount = 0) => {
      try {
        console.log(`🔄 Fetching full optimization detail (Attempt ${retryCount + 1}) for ID:`, runId);
        const fullDetail = await getOptimizationResultDetail(runId);

        // Verify if the result is actually "full" (has table or preview rows)
        const hasTableData = fullDetail?.optimisation_preview?.length > 0 ||
          fullDetail?.full_optimization_results?.length > 0 ||
          fullDetail?.table?.length > 0 ||
          fullDetail?.results?.length > 0;

        if (hasTableData || retryCount >= 3) {
          console.log("✅ Successfully fetched full optimization data");
          setOptimisationResult(normalizeOptimisationResult(fullDetail));
          if (fullDetail.heatmap_plot_html) {
            setPlotHeatmapHtml(fullDetail.heatmap_plot_html);
          }
        } else {
          console.log("⏳ Data not yet available, retrying in 2s...");
          setTimeout(() => fetchWithRetry(retryCount + 1), 2000);
        }
      } catch (fetchErr) {
        console.error("❌ Failed to fetch full detail, using polled result:", fetchErr);
        setOptimisationResult(normalizeOptimisationResult(polledResult));
      }
    };

    if (runId) {
      // Start the fetch process after a small initial delay
      setTimeout(() => fetchWithRetry(0), 1000);
    } else {
      setOptimisationResult(normalizeOptimisationResult(polledResult));
    }

    setActiveTab("optimisation");
    setShowOptimisationResults(true);
    setOptimisationTab('results');
    setOptimizationResults(prev => Array.isArray(prev) ? [...prev, polledResult] : [polledResult])
    if (polledResult.heatmap_plot_html) {
      setPlotHeatmapHtml(polledResult.heatmap_plot_html)
    } else {
      setPlotHeatmapHtml(null)
    }
    if (polledResult.trades_plot_html) {
      setPlotHtml(polledResult.trades_plot_html)
    }
    setOptimizationStatus("completed")
    setCurrentOptimizationId(result?.optimization_id || polledResult?.optimization_id || null)
  }

  /**
   * Re-attach to a regular optimisation that is still running on the backend
   * after the user navigated away and came back.
   */
  const resumeOptimisationRun = async (runId: string) => {
    setIsLoading2(true)
    setActiveTab("optimisation")
    setOptimisationTab('results')
    optimisationRunIdRef.current = runId

    const { promise, stop } = (pollJobStatus as any)(runId, {
      intervalMs: 3000,
      onStatus: captureOptimisationProgress,
    })
    optimisationPollerRef.current = stop

    try {
      const result = await promise
      optimisationPollerRef.current = null
      showToast("Optimisation finished while you were away", 'success')
      applyOptimisationResult(result, { run_id: runId })
      forgetActiveOptimisation()
    } catch (e: any) {
      optimisationPollerRef.current = null
      // Unmount also cancels — keep the record so it can be resumed again.
      if (e?.message === 'cancelled') return
      forgetActiveOptimisation()
      // Expired job-store entry, or the run failed while we were away.
      console.warn("Could not resume optimisation run:", e)
      showToast(
        e?.message === 'Not Found'
          ? "That optimisation is no longer being tracked by the server"
          : `Optimisation ended: ${e?.message || 'unknown error'}`,
        'warning',
      )
    } finally {
      setIsLoading2(false)
      optimisationRunIdRef.current = null
    }
  }

  /**
   * Same, for a walk-forward run. Deliberately does not auto-navigate to the
   * results page — the user came back here, so surface the outcome in place
   * and let them open it from the history list.
   */
  const resumeWalkForwardRun = async (runId: string) => {
    setIsLoading3(true)
    setActiveTab("optimisation")
    setOptimisationTab('results')
    walkForwardRunIdRef.current = runId

    const { promise, stop } = (pollJobStatus as any)(runId, {
      intervalMs: 3000,
      onStatus: captureWalkForwardProgress,
    })
    walkForwardPollerRef.current = stop

    try {
      await promise
      walkForwardPollerRef.current = null
      showToast("Walk forward optimisation finished while you were away", 'success')
      forgetActiveOptimisation()
    } catch (e: any) {
      walkForwardPollerRef.current = null
      // Unmount also cancels — keep the record so it can be resumed again.
      if (e?.message === 'cancelled') return
      forgetActiveOptimisation()
      console.warn("Could not resume walk forward run:", e)
      if (await showFailedWalkForwardPollResult(e)) return
      showToast(
        e?.message === 'Not Found'
          ? "That walk forward run is no longer being tracked by the server"
          : `Walk forward ended: ${e?.message || 'unknown error'}`,
        'warning',
      )
    } finally {
      setIsLoading3(false)
      walkForwardRunIdRef.current = null
    }
  }

  const handleOptimisation = async (wait = false) => {
    if (!parsedStatement) {
      showToast("Strategy statement is missing or not parsed!", 'error')
      return
    }

    // Developer-Mode strategies use their own optimisation endpoint.
    const isCustomStrategyOpt = parsedStatement?.is_custom_strategy ||
      localStorage.getItem("is_custom_strategy") === "true"
    if (isCustomStrategyOpt) {
      await handleCustomStrategyOptimisation()
      return
    }

    if (!hasCompleteOptimisationRanges()) return

    // Only check for files if NOT using MetaAPI
    if (!useMetaAPI && requiredTimeframes.length > uploadedFiles.length) {
      showToast("Not enough files uploaded for the required timeframes", 'error')
      return
    }

    try {
      setIsLoading2(true)
      let timeframeFiles: Record<string, File> = {}

      // Only process files if NOT using MetaAPI
      if (!useMetaAPI) {
        timeframeFiles = buildTimeframeFiles()
      }

      // Get optimisation form from localStorage to extract Parameters and Constraints
      const optimisationFormString = localStorage.getItem("optimisation_form")
      let parametersObject: Record<string, any> = {}
      let constraintsArray: string[] = []

      if (optimisationFormString) {
        try {
          const optimisationForm = JSON.parse(optimisationFormString)
          parametersObject = optimisationForm.Parameters || {}
          constraintsArray = optimisationForm.Constraints || []
        } catch (error) {
          console.error("Error parsing optimisation_form from localStorage:", error)
        }
      }

      // Construct Hyper-parameters from state
      const hyperParameters = {
        population_size: Number(populationSize),
        generations: Number(generations),
        mutation_rate: Number(mutationRate),
        tournament_size: Number(tournamentSize),
      }

      // Construct Misc object
      const misc = {
        Algorithm: selectedAlgorithm,
        Maximise: selectedMaximiseOption,
        "Hyper-parameters": hyperParameters,
      }

      // Construct optimiser_parameters structure
      const optimiserParameters = {
        Parameters: parametersObject,
        Misc: misc,
        Constraints: constraintsArray,
      }

      // Merge both structures into statement for the API call
      const optimisationStatement = {
        ...parsedStatement,
        optimisation_misc: misc,
        optimiser_parameters: optimiserParameters,
      }

      let result: any

      let startData: any = null;
      // Use MetaAPI or file upload based on the mode
      if (useMetaAPI) {
        const symbol = metaAPIConfig?.symbol || "XAUUSD"
        const token = process.env.NEXT_PUBLIC_METAAPI_ACCESS_TOKEN || ""
        const accountId = process.env.NEXT_PUBLIC_METAAPI_ACCOUNT_ID || ""

        console.log("🔍 Using trading symbol for MetaAPI optimization:", symbol)
        if (!token || !accountId) {
          throw new Error("MetaAPI credentials not configured. Please check environment variables.")
        }

        startData = await (runOptimisation as any)({
          statement: optimisationStatement,
          strategy_statement_id: strategy_id ? strategy_id : null,
          wait,
          metaapi_token: token,
          metaapi_account_id: accountId,
          symbol: symbol,
        })

        if (startData?.run_id && startData?.status === 'started') {
          optimisationRunIdRef.current = startData.run_id
          rememberActiveOptimisation({ runId: startData.run_id, kind: 'regular', strategyId: strategy_id })
          console.log("✅ Stored optimisation run_id for cancel:", startData.run_id)
          const { promise, stop } = (pollJobStatus as any)(startData.run_id, { intervalMs: 3000, onStatus: captureOptimisationProgress })
          optimisationPollerRef.current = stop
          try {
            result = await promise
          } catch (e: any) {
            if (e?.message === 'cancelled') return
            throw e
          }
          optimisationPollerRef.current = null
        } else {
          result = startData
        }
      } else {
        startData = await (runOptimisation as any)({
          statement: optimisationStatement,
          files: timeframeFiles,
          strategy_statement_id: strategy_id ? strategy_id : null,
          wait,
        })

        if (startData?.run_id && startData?.status === 'started') {
          optimisationRunIdRef.current = startData.run_id
          rememberActiveOptimisation({ runId: startData.run_id, kind: 'regular', strategyId: strategy_id })
          console.log("✅ Stored optimisation run_id for cancel:", startData.run_id)
          const { promise, stop } = (pollJobStatus as any)(startData.run_id, { intervalMs: 3000, onStatus: captureOptimisationProgress })
          optimisationPollerRef.current = stop
          try {
            result = await promise
          } catch (e: any) {
            if (e?.message === 'cancelled') return
            throw e
          }
          optimisationPollerRef.current = null
        } else {
          result = startData
        }
      }

      applyOptimisationResult(result, startData)
      forgetActiveOptimisation()
      return
    } catch (error: any) {
      console.error("Optimisation Error:", error)
      // 'cancelled' also fires when the page unmounts mid-run; in that case the
      // record must survive so the run can be resumed on return.
      if (error?.message !== 'cancelled') forgetActiveOptimisation()

      // Check if this is a MetaAPI-related error
      const errorMessage = error.message || "Unknown error"
      const isMetaAPIError = useMetaAPI && metaAPIConfig && (
        errorMessage.toLowerCase().includes("symbol") ||
        errorMessage.toLowerCase().includes("timeframe") ||
        errorMessage.toLowerCase().includes("metaapi") ||
        errorMessage.toLowerCase().includes("candles") ||
        errorMessage.toLowerCase().includes("broker")
      )

      if (isMetaAPIError) {
        // Extract required timeframes from the strategy
        const requiredTimeframes = parsedStatement?.strategy
          ?.filter((step: any) => step.function && step.vars && step.vars.timeframe)
          .map((step: any) => step.vars.timeframe) || []

        // Show detailed MetaAPI debug modal
        setMetaAPIError({
          message: errorMessage,
          details: error,
          symbol: metaAPIConfig?.symbol || parsedStatement?.instrument,
          timeframes: requiredTimeframes,
        })
        setShowMetaAPIDebugModal(true)
      } else {
        // Show normal error toast for non-MetaAPI errors
        showToast("Optimisation Error: " + errorMessage, 'error')
      }
    } finally {
      setIsLoading2(false)
      optimisationRunIdRef.current = null
    }
  }

  const cancelOptimisation = () => {
    optimisationJobAttemptRef.current++
    optimisationPollerRef.current?.()
    optimisationPollerRef.current = null
    const runId = optimisationRunIdRef.current
    optimisationRunIdRef.current = null
    forgetActiveOptimisation()
    if (runId) {
      cancelOptimisationRun(runId as any)
        .then((r) => console.log("✅ cancel-optimisation:", r))
        .catch((e) => console.error("❌ cancel-optimisation failed:", e))
    }
    setIsLoading2(false)
    setIsCreatingOptimizationJob(false)
    showToast("Optimisation cancelled", 'warning')
  }

  const showFailedWalkForwardPollResult = async (err: any): Promise<boolean> => {
    const payload = err?.data
    if (!payload || String(payload.status || '').toLowerCase() !== 'failed') return false
    const hasPartial = Boolean(payload.search_result && typeof payload.search_result === 'object')
    const isUnconfirmed =
      typeof payload.error_message === 'string' &&
      payload.error_message.startsWith('No results could be confirmed')
    if (!hasPartial && !isUnconfirmed) return false

    const optimizationId = payload.walkforward_optimization_id || payload.optimization_id
    if (optimizationId) {
      try {
        const detail = await getWalkForwardOptimizationResultDetail(Number(optimizationId))
        showWalkForwardResult({
          ...payload,
          ...detail,
          search_result: detail?.search_result ?? payload.search_result ?? null,
          error_message: detail?.error_message || payload.error_message,
        })
        return true
      } catch {
        // Fall back to the polled payload if the detail row wasn't saved or failed to load.
      }
    }
    showWalkForwardResult(payload)
    return true
  }

  const readWalkForwardSettingsAndForm = () => {
    const walkForwardSettingsString = localStorage.getItem("walk_forward_settings")
    let walkForwardSettings = {
      warmup_bars: 15,
      lookback_bars: 1000,
      validation_bars: 200,
      anchor: true,
    }
    if (walkForwardSettingsString) {
      try {
        walkForwardSettings = JSON.parse(walkForwardSettingsString)
      } catch (error) {
        console.error("Error parsing walk forward settings:", error)
      }
    }

    const optimisationFormString = localStorage.getItem("optimisation_form")
    let parametersObject: Record<string, any> = {}
    let constraintsArray: string[] = []
    let storedOptimisationForm: any = null
    if (optimisationFormString) {
      try {
        const optimisationForm = JSON.parse(optimisationFormString)
        storedOptimisationForm = optimisationForm
        parametersObject = optimisationForm.Parameters || {}
        constraintsArray = optimisationForm.Constraints || []
      } catch (error) {
        console.error("Error parsing optimisation_form from localStorage:", error)
      }
    }

    const hyperParameters = {
      population_size: Number(populationSize),
      generations: Number(generations),
      mutation_rate: Number(mutationRate),
      tournament_size: Number(tournamentSize),
    }

    const misc = {
      Algorithm: selectedAlgorithm,
      Maximise: selectedMaximiseOption,
      "Hyper-parameters": hyperParameters,
    }

    const optimiserParameters = {
      Parameters: parametersObject,
      Misc: misc,
      Constraints: constraintsArray,
    }

    return {
      walkForwardSettings,
      storedOptimisationForm,
      parametersObject,
      hyperParameters,
      misc,
      optimiserParameters,
    }
  }

  const fetchWalkForwardEstimateForDialog = async (): Promise<WalkForwardEstimate | null> => {
    if (!parsedStatement) return null
    const {
      walkForwardSettings,
      storedOptimisationForm,
      hyperParameters,
      misc,
      optimiserParameters,
    } = readWalkForwardSettingsAndForm()

    const params: any = {
      walk_forward_settings: walkForwardSettings,
      execution: 'cloud',
    }

    const isCustomStrategyRun = Boolean(
      parsedStatement?.is_custom_strategy ||
      localStorage.getItem("is_custom_strategy") === "true"
    )
    const customStrategyId = parsedStatement?.custom_strategy_id || parsedStatement?.id || strategy_id

    if (isCustomStrategyRun) {
      params.strategy_type = "dev_mode"
      params.custom_strategy_id = Number(customStrategyId)
      params.statement = parsedStatement
      params.trading_type = devModeTradingType()
      params.data_mapping = normalizeDataMapping(parsedStatement?.data_mapping)
      const isoRange = toIsoDateRange(dateRange)
      if (isoRange) Object.assign(params, isoRange)
    } else {
      params.statement = {
        ...parsedStatement,
        optimisation_misc: misc,
        optimiser_parameters: optimiserParameters,
      }
      if (strategy_id && !isNaN(Number(strategy_id))) {
        params.strategy_statement_id = Number(strategy_id)
      }
    }

    if (storedOptimisationForm) {
      params.optimisation_form = optimisationFormPayload(
        storedOptimisationForm,
        isCustomStrategyRun,
        hyperParameters,
      )
    }

    if (useMetaAPI) {
      const symbol = metaAPIConfig?.symbol || "XAUUSD"
      const token = process.env.NEXT_PUBLIC_METAAPI_ACCESS_TOKEN || ""
      const accountId = process.env.NEXT_PUBLIC_METAAPI_ACCOUNT_ID || ""
      if (!token || !accountId) return null
      params.metaapi_token = token
      params.metaapi_account_id = accountId
      params.symbol = symbol
    } else {
      const timeframeFiles = buildTimeframeFiles()
      if (!timeframeFiles || Object.keys(timeframeFiles).length === 0) return null
      params.files = timeframeFiles
    }

    return getWalkForwardEstimate(params)
  }

  const submitLocalWalkForward = async (apiParams: any) => {
    // A cancel also fires when the page unmounts mid-run. In that case the
    // persisted run record must survive so the run can be resumed on return;
    // every other exit path clears it in the finally below.
    let wasCancelled = false

    try {
      setIsLoading3(true)
      const startData = await runWalkForwardOptimisation(apiParams)

      let result: any
      if (startData?.run_id && startData?.status === 'started') {
        walkForwardRunIdRef.current = startData.run_id
        rememberActiveOptimisation({ runId: startData.run_id, kind: 'walk_forward', strategyId: strategy_id })
        console.log("✅ Stored walk forward run_id for cancel:", startData.run_id)
        const { promise, stop } = (pollJobStatus as any)(startData.run_id, { intervalMs: 3000, onStatus: captureWalkForwardProgress })
        walkForwardPollerRef.current = stop
        try {
          result = await promise
        } catch (e: any) {
          if (e?.message === 'cancelled') {
            wasCancelled = true
            return
          }
          throw e
        }
        walkForwardPollerRef.current = null
      } else {
        result = startData
      }

      console.log("Walk Forward optimization response:", result)
      console.log("Result status:", result?.status)
      console.log("Result message:", result?.message)

      // Unwrap polled result — pollJobStatus resolves with { status, result: {...} }
      const resultData = result?.result ?? result;

      console.log("🔍 DEBUG: Full result data:", resultData);
      console.log("🔍 DEBUG: Available fields:", Object.keys(resultData || {}));

      if (resultData) {
        // Shown in the Optimisation section's Results / Graph / Summary tabs,
        // as a regular run is. The saved row is the full result; the polled
        // payload is the fallback when the run reports no row id.
        const optimizationId = resultData.walkforward_optimization_id || resultData.optimization_id
        if (optimizationId) {
          await loadWalkForwardResult(optimizationId)
        } else {
          showWalkForwardResult(resultData)
        }
        return
      }

      console.log("No result data found");
    } catch (error: any) {
      if (error?.status === 409 && error?.requires_confirmation) {
        setLongRunConfirm({
          message: error.message,
          estimate: error.estimate ?? null,
          onConfirm: async () => {
            setLongRunConfirm(null)
            await submitLocalWalkForward({
              ...apiParams,
              confirm_long_run: true,
              run_id: error.run_id,
            })
          },
        })
        return
      }

      console.error("Walk Forward Optimisation Error:", error)

      if (await showFailedWalkForwardPollResult(error)) {
        showToast("Walk Forward Optimisation failed: " + (error.message || "Unknown error"), 'error')
        return
      }

      // Check if this is a MetaAPI-related error
      const errorMessage = error.message || "Unknown error"
      const isMetaAPIError = useMetaAPI && metaAPIConfig && (
        errorMessage.toLowerCase().includes("symbol") ||
        errorMessage.toLowerCase().includes("timeframe") ||
        errorMessage.toLowerCase().includes("metaapi") ||
        errorMessage.toLowerCase().includes("candles") ||
        errorMessage.toLowerCase().includes("broker")
      )

      if (isMetaAPIError) {
        // Extract required timeframes from the strategy
        const requiredTimeframes = parsedStatement?.strategy
          ?.filter((step: any) => step.function && step.vars && step.vars.timeframe)
          .map((step: any) => step.vars.timeframe) || []

        // Show detailed MetaAPI debug modal
        setMetaAPIError({
          message: errorMessage,
          details: error,
          symbol: metaAPIConfig?.symbol || parsedStatement?.instrument,
          timeframes: requiredTimeframes,
        })
        setShowMetaAPIDebugModal(true)
      } else {
        // Show normal error toast for non-MetaAPI errors
        showToast("Walk Forward Optimisation Error: " + errorMessage, 'error')
      }
    } finally {
      setIsLoading3(false)
      walkForwardRunIdRef.current = null
      if (!wasCancelled) forgetActiveOptimisation()
    }
  }

  const handleWalkForwardOptimisation = async (wait = false) => {
    if (!parsedStatement) {
      showToast("Strategy statement is missing or not parsed!", 'error')
      return
    }

    if (!hasCompleteOptimisationRanges()) return

    // Only check for files if NOT using MetaAPI
    if (!useMetaAPI && requiredTimeframes.length > uploadedFiles.length) {
      showToast("Not enough files uploaded for the required timeframes", 'error')
      return
    }

    let timeframeFiles: Record<string, File> = {}
    if (!useMetaAPI) {
      timeframeFiles = buildTimeframeFiles()
    }

    const {
      walkForwardSettings,
      storedOptimisationForm,
      hyperParameters,
      misc,
      optimiserParameters,
    } = readWalkForwardSettingsAndForm()

    const walkForwardStatement = {
      ...parsedStatement,
      optimisation_misc: misc,
      optimiser_parameters: optimiserParameters,
    }

    const apiParams: any = {
      statement: walkForwardStatement,
      walk_forward_setting: walkForwardSettings, // Pass as separate parameter
      wait,
    }

    if (isDevModeStrategy) {
      // A dev-mode id is a custom component's, a separate sequence that
      // collides with no-code statement ids, so it is never sent as
      // strategy_statement_id. The rest is what a dev-mode cloud job sends.
      apiParams.strategy_type = "dev_mode"
      apiParams.custom_strategy_id = Number(parsedStatement?.custom_strategy_id || parsedStatement?.id || strategy_id)
      if (storedOptimisationForm) {
        apiParams.optimisation_form = optimisationFormPayload(storedOptimisationForm, true, hyperParameters)
      }
      apiParams.trading_type = devModeTradingType()
      apiParams.data_mapping = normalizeDataMapping(parsedStatement?.data_mapping)
      const isoRange = toIsoDateRange(dateRange)
      if (isoRange) Object.assign(apiParams, isoRange)
    } else if (strategy_id && !isNaN(Number(strategy_id))) {
      apiParams.strategy_statement_id = Number(strategy_id)
    }

    if (useMetaAPI) {
      const symbol = metaAPIConfig?.symbol || "XAUUSD"
      const token = process.env.NEXT_PUBLIC_METAAPI_ACCESS_TOKEN || ""
      const accountId = process.env.NEXT_PUBLIC_METAAPI_ACCOUNT_ID || ""

      console.log("🔍 Using trading symbol for MetaAPI walk forward optimization:", symbol)
      console.log("🔍 MetaAPI Token available:", !!token)
      console.log("🔍 MetaAPI Account ID available:", !!accountId)

      if (!token || !accountId) {
        showToast("MetaAPI credentials not configured. Please check environment variables.", 'error')
        return
      }

      apiParams.metaapi_token = token
      apiParams.metaapi_account_id = accountId
      apiParams.symbol = symbol
    } else {
      apiParams.files = timeframeFiles
    }

    await submitLocalWalkForward(apiParams)
  }

  const cancelWalkForward = () => {
    walkForwardPollerRef.current?.()
    walkForwardPollerRef.current = null
    const runId = walkForwardRunIdRef.current
    walkForwardRunIdRef.current = null
    forgetActiveOptimisation()
    if (runId) {
      cancelOptimisationRun(runId as any)
        .then((r) => console.log("✅ cancel-walk-forward:", r))
        .catch((e) => console.error("❌ cancel-walk-forward failed:", e))
    }
    setIsLoading3(false)
    showToast("Walk Forward Optimisation cancelled", 'warning')
  }

  // The id the simulation routes take: a dev-mode strategy's is its custom
  // component's, a sequence that collides with no-code statement ids.
  const simulationStrategyType: "no_code" | "dev_mode" = isDevModeStrategy ? "dev_mode" : "no_code"
  const simulationStrategyId = isDevModeStrategy
    ? Number(parsedStatement?.custom_strategy_id || parsedStatement?.id || strategy_id)
    : Number(strategy_id)

  const stopSimulationPolling = () => {
    if (simulationPollerRef.current) clearTimeout(simulationPollerRef.current)
    simulationPollerRef.current = null
    simulationRunIdRef.current = null
    setIsSimulationRunning(false)
  }

  useEffect(() => () => {
    if (simulationPollerRef.current) clearTimeout(simulationPollerRef.current)
  }, [])

  /** Show a market simulation report in the Optimisation section's Results / Graph tabs. */
  const openSimulationResult = async (simulationId: number | string) => {
    try {
      const detail = await getSimulationResult(simulationId as any)
      setOptimisationResult(null)
      setWalkForwardResult(null)
      setSimulationResult(detail)
      setActiveTab("optimisation")
      setOptimisationTab('results')
    } catch (err: any) {
      console.error('Failed to load market simulation result:', err)
      showToast(err?.message || 'Failed to load market simulation result', 'error')
    }
  }

  const SIMULATION_POLL_MS = 2500
  // Consecutive failed status polls tolerated before giving up, so one
  // network blip doesn't abandon a run that takes minutes.
  const SIMULATION_POLL_RETRIES = 3

  const pollSimulation = (runId: string) => {
    let failures = 0
    const tick = async () => {
      if (simulationRunIdRef.current !== runId) return
      try {
        const status = await getSimulationStatus(runId as any)
        if (simulationRunIdRef.current !== runId) return
        failures = 0
        if (status?.progress) setSimulationProgress(status.progress)
        const state = String(status?.status || '').toLowerCase()
        if (!['completed', 'failed', 'cancelled'].includes(state)) {
          simulationPollerRef.current = setTimeout(tick, SIMULATION_POLL_MS)
          return
        }
        stopSimulationPolling()
        if (state === 'completed' && status.simulation_id != null) {
          await openSimulationResult(status.simulation_id)
        } else if (state === 'failed') {
          // Data problems (e.g. too short a history) surface here, not as a 400.
          showToast(status?.error || 'Market simulation failed', 'error')
        } else if (state === 'cancelled') {
          showToast('Market simulation was cancelled', 'warning')
        }
      } catch (err: any) {
        if (simulationRunIdRef.current !== runId) return
        failures += 1
        if (failures <= SIMULATION_POLL_RETRIES && err?.message !== 'Not Found') {
          simulationPollerRef.current = setTimeout(tick, SIMULATION_POLL_MS)
          return
        }
        console.error('Market simulation status polling failed:', err)
        stopSimulationPolling()
        showToast(err?.message === 'Not Found'
          ? 'This market simulation run could not be found'
          : err?.message || 'Lost track of the market simulation', 'error')
      }
    }
    simulationPollerRef.current = setTimeout(tick, SIMULATION_POLL_MS)
  }

  const followSimulationRun = (runId: string) => {
    if (simulationPollerRef.current) clearTimeout(simulationPollerRef.current)
    simulationRunIdRef.current = runId
    setSimulationProgress(null)
    setIsSimulationRunning(true)
    setActiveTab("optimisation")
    setOptimisationTab('results')
    pollSimulation(runId)
  }

  // A dev-mode simulation's `statement`: settings overrides, layered on the
  // saved settings as a dev-mode backtest does. The code itself always comes
  // from the saved strategy. Shared by V1 and V2.
  const devModeSimulationOverrides = () => {
    const overrides: Record<string, any> = {}
    for (const key of [...DEV_MODE_SAVED_SETTINGS, "side"]) {
      if (parsedStatement?.[key] != null) overrides[key] = parsedStatement[key]
    }
    const mapping = normalizeDataMapping(parsedStatement?.data_mapping)
    if (mapping.length > 0) overrides.data_mapping = mapping
    return overrides
  }

  const handleRunMarketSimulation = () => {
    if (!parsedStatement) {
      showToast("Strategy statement is missing or not parsed!", 'error')
      return
    }
    if (isSimulationRunning) return
    // The backend rejects these up front; synthetic markets have no ticks.
    if (parsedStatement.entry_at === "tick" || parsedStatement.exit_at === "tick") {
      showToast("Market simulation needs bar-close execution: synthetic markets have no ticks", 'error')
      return
    }
    if (!Number.isFinite(simulationStrategyId) || simulationStrategyId <= 0) {
      showToast("Save the strategy before running a market simulation", 'error')
      return
    }
    if (!useMetaAPI && requiredTimeframes.length > uploadedFiles.length) {
      showToast("Not enough files uploaded for the required timeframes", 'error')
      return
    }
    // Checked before the cost dialog, as for a droplet optimisation: the run is
    // billed, so a request the backend would reject never gets that far.
    setShowSimulationCostDialog(true)
  }

  const handleSimulationCostConfirmation = async () => {
    setShowSimulationCostDialog(false)
    if (!parsedStatement || isSimulationRunning) return

    try {
      // Paths, seed and market are left out: the backend applies the platform's settings.
      const params: any = { strategy_type: simulationStrategyType }
      if (isDevModeStrategy) {
        params.custom_strategy_id = simulationStrategyId
        params.statement = devModeSimulationOverrides()
      } else {
        params.strategy_statement_id = simulationStrategyId
        // Carries unsaved edits; overrides the saved statement.
        params.statement = parsedStatement
      }

      if (useMetaAPI) {
        const token = process.env.NEXT_PUBLIC_METAAPI_ACCESS_TOKEN || ""
        const accountId = process.env.NEXT_PUBLIC_METAAPI_ACCOUNT_ID || ""
        if (!token || !accountId) {
          throw new Error("MetaAPI credentials not configured. Please check environment variables.")
        }
        params.metaapi_token = token
        params.metaapi_account_id = accountId
        params.symbol = metaAPIConfig?.symbol || "XAUUSD"
        const isoRange = toIsoDateRange(dateRange)
        if (isoRange) Object.assign(params, isoRange)
      } else {
        // Uploaded files are simulated in full; the date range doesn't apply.
        params.files = buildTimeframeFiles()
      }

      const start = await runSimulation(params)
      if (!start?.run_id) throw new Error("The backend did not return a run id")
      followSimulationRun(start.run_id)
    } catch (error: any) {
      console.error("Market simulation error:", error)
      const message = error?.message === "Not Found"
        ? "Strategy not found, or it isn't yours"
        : error?.message || "Unknown error"
      showToast("Market Simulation Error: " + message, 'error')
    }
  }

  const cancelMarketSimulation = () => {
    const runId = simulationRunIdRef.current
    stopSimulationPolling()
    if (runId) {
      cancelSimulation(runId as any)
        .then((r: any) => console.log("✅ cancel-simulation:", r))
        .catch((e: any) => console.error("❌ cancel-simulation failed:", e))
    }
    showToast("Market simulation cancelled", 'warning')
  }

  // -------------------------------------------------------------------------
  // Market Simulation V2 (robust optimisation). Always a cloud job. It runs as
  // an optimisation: job-status polling through pollJobStatus, cancel through
  // cancelOptimisation, the same run refs, progress panel and resume record,
  // and the finished job opens like a cloud run from history.
  // -------------------------------------------------------------------------

  const [showRobustCostDialog, setShowRobustCostDialog] = useState(false)
  // isLoading2 is shared with the other optimisations; this says the run is V2.
  const [isRobustRunActive, setIsRobustRunActive] = useState(false)

  /** Why V2 can't run now, or null. Mirrors the backend's 400s, so nothing billed starts. */
  const robustOptimisationBlocker = (): string | null => {
    if (!parsedStatement) return "Strategy statement is missing or not parsed!"
    if (isOptimisationRunActive || isLoading3) return "Another optimisation is running. Wait for it or cancel it first."
    if (parsedStatement.entry_at === "tick" || parsedStatement.exit_at === "tick") {
      return "Robust optimisation needs bar-close execution: synthetic markets have no ticks"
    }
    if (detectStrategyType(parsedStatement) === "hybrid") {
      return "This strategy uses Developer-Mode components, which market simulation doesn't support yet"
    }
    if (!Number.isFinite(simulationStrategyId) || simulationStrategyId <= 0) {
      return "Save the strategy before running a robust optimisation"
    }
    if (isDevModeStrategy) {
      const devStatus = parsedStatement?.status
      if (typeof devStatus === "string" && !["compiled", "active"].includes(devStatus)) {
        return `Compile and save the strategy in Developer Mode first (status: ${devStatus})`
      }
      // Synthetic paths are made on the primary series (the row named `data`,
      // else the first) and can't be rebuilt finer.
      const mapping = normalizeDataMapping(parsedStatement?.data_mapping)
      const primary = mapping.find((row) => row.name === "data") ?? mapping[0]
      const primaryMinutes = primary ? timeframeToMinutes(primary.timeframe) : null
      const finer = primaryMinutes == null ? undefined : mapping.find((row) => {
        const minutes = timeframeToMinutes(row.timeframe)
        return minutes != null && minutes < primaryMinutes
      })
      if (primary && finer) {
        return `Series '${finer.name}' is on ${finer.timeframe}, finer than the primary ${primary.timeframe} series: synthetic markets can't be rebuilt at a finer timeframe`
      }
    }
    const form = readStoredOptimisationForm()
    const rows: any[] = Array.isArray(form?.parameters) ? form.parameters : []
    const searchRows = isDevModeStrategy
      ? rows.filter((p: any) => typeof p?.encoding === "string" && p.encoding.startsWith(`custom:strategy:${simulationStrategyId}:`))
      : rows
    if (!searchRows.some((p: any) => p?.optimise)) {
      return "Mark at least one parameter as Optimise in the Properties tab"
    }
    if (!useMetaAPI && requiredTimeframes.length > uploadedFiles.length) {
      return "Not enough files uploaded for the required timeframes"
    }
    return null
  }

  const handleRunRobustOptimisation = () => {
    const blocker = robustOptimisationBlocker()
    if (blocker) {
      showToast(blocker, 'error')
      return
    }
    // Incomplete ranges toast their own message.
    const form = readStoredOptimisationForm()
    const rows: any[] = Array.isArray(form?.parameters) ? form.parameters : []
    const checkedRows = isDevModeStrategy
      ? rows.filter((p: any) => typeof p?.encoding === "string" && p.encoding.startsWith(`custom:strategy:${simulationStrategyId}:`))
      : undefined
    if (!hasCompleteOptimisationRanges(checkedRows)) return
    setShowRobustCostDialog(true)
  }

  /** Footer Run Market-Sim: V1 checks one parameter set; V2 (checkbox) optimises on synthetic paths. */
  const handleRunMarketSim = () => {
    // Both always run on a droplet (runSimulation / runRobustOptimisation send execution "cloud").
    const disabled = marketSimV2Enabled
      ? executionBlocker(platformSettings, "robust.execution", "cloud", "Market-Sim V2")
      : executionBlocker(platformSettings, "simulation.execution", "cloud", "Market-Sim")
    if (disabled) {
      showToast(disabled, 'error')
      return
    }
    if (marketSimV2Enabled) handleRunRobustOptimisation()
    else handleRunMarketSimulation()
  }

  /** Show a finished cloud optimisation job in the Results tab, as history opens one. */
  const showCloudOptimisationJob = (job: any) => {
    setOptimisationResult({
      ...normalizeOptimisationResult(job.results),
      job_id: job.id,
      runTiming: runCostTimingFromJob(job),
    })
    setShowOptimisationResults(true)
    setOptimisationTab('results')
  }

  /**
   * Follow a V2 run to its end through job-status, then open its job. Used on
   * start and to re-attach after navigation (`resumed`).
   */
  const followRobustOptimisationRun = async (runId: string, { resumed = false } = {}) => {
    setIsLoading2(true)
    setIsRobustRunActive(true)
    setActiveTab("optimisation")
    setOptimisationTab('results')
    optimisationRunIdRef.current = runId
    if (!resumed) rememberActiveOptimisation({ runId, kind: 'robust', strategyId: strategy_id })

    // The cloud results page polls a droplet job every 5s; so does this.
    const { promise, stop } = (pollJobStatus as any)(runId, {
      intervalMs: 5000,
      onStatus: captureOptimisationProgress,
    })
    optimisationPollerRef.current = stop

    try {
      const data = await promise
      optimisationPollerRef.current = null
      forgetActiveOptimisation()
      // The job record carries the cost and timing the poll leaves out.
      let job: any = null
      if (data?.job_id != null) {
        try {
          job = await getOptimizationJob(data.job_id)
        } catch (err) {
          console.warn("Could not load the robust optimisation job record:", err)
        }
      }
      showCloudOptimisationJob(job?.results ? job : { ...data, id: data?.job_id ?? null })
      const runWarnings = (job?.results ?? data?.results)?.warnings
      if (Array.isArray(runWarnings) && runWarnings.length > 0) {
        showToast(`Robust optimisation completed with ${runWarnings.length} warning${runWarnings.length === 1 ? '' : 's'}: see the Results tab`, 'warning')
      } else {
        showToast(resumed ? "Robust optimisation finished while you were away" : "Robust optimisation completed!", 'success')
      }
    } catch (e: any) {
      optimisationPollerRef.current = null
      // A user cancel already cleared the record; an unmount keeps it to resume.
      if (e?.message === 'cancelled') return
      forgetActiveOptimisation()
      console.error("Robust optimisation failed:", e)
      showToast(
        e?.message === 'Not Found'
          ? "That robust optimisation is no longer being tracked by the server"
          : `Robust optimisation ended: ${e?.message || 'unknown error'}`,
        'error',
      )
    } finally {
      setIsLoading2(false)
      setIsRobustRunActive(false)
      if (optimisationRunIdRef.current === runId) optimisationRunIdRef.current = null
    }
  }

  const handleRobustCostConfirmation = async () => {
    setShowRobustCostDialog(false)
    // Re-checked: state may have changed while the dialog was open.
    const blocker = robustOptimisationBlocker()
    if (blocker) {
      showToast(blocker, 'error')
      return
    }

    try {
      const hyperParameters = {
        population_size: Number(populationSize),
        generations: Number(generations),
        mutation_rate: Number(mutationRate),
        tournament_size: Number(tournamentSize),
      }
      const storedForm = readStoredOptimisationForm()
      const params: any = {
        // Alpha, paths, seed, time budget and market are left out: the backend
        // applies the platform's settings.
        strategy_type: simulationStrategyType,
        // The search, as a GA cloud job sends it.
        optimisation_form: storedForm ? optimisationFormPayload(storedForm, isDevModeStrategy, hyperParameters) : null,
      }
      if (isDevModeStrategy) {
        params.custom_strategy_id = simulationStrategyId
        params.statement = devModeSimulationOverrides()
        params.params = devModeBacktestParams(storedForm, resolveCustomStrategyId(parsedStatement) ?? simulationStrategyId)
      } else {
        // No statement: the droplet reads the saved strategy.
        params.strategy_statement_id = simulationStrategyId
      }

      if (useMetaAPI) {
        const token = process.env.NEXT_PUBLIC_METAAPI_ACCESS_TOKEN || ""
        const accountId = process.env.NEXT_PUBLIC_METAAPI_ACCOUNT_ID || ""
        if (!token || !accountId) {
          throw new Error("MetaAPI credentials not configured. Please check environment variables.")
        }
        params.metaapi_token = token
        params.metaapi_account_id = accountId
        params.symbol = metaAPIConfig?.symbol || "XAUUSD"
        const isoRange = toIsoDateRange(dateRange)
        if (isoRange) Object.assign(params, isoRange)
      } else {
        params.files = buildTimeframeFiles()
      }

      const start = await runRobustOptimisation(params)
      if (!start?.run_id) throw new Error("The backend did not return a run id")
      followRobustOptimisationRun(start.run_id)
    } catch (error: any) {
      console.error("Robust optimisation error:", error)
      const message = error?.message === "Not Found"
        ? "Strategy not found, or it isn't yours"
        : error?.message || "Unknown error"
      showToast("Robust Optimisation Error: " + message, 'error')
    }
  }

  // Add function to start status polling
  const startStatusPolling = (optimizationId: string) => {
    // Prevent multiple intervals
    if (statusPollingInterval) {
      clearInterval(statusPollingInterval);
      setStatusPollingInterval(null);
    }

    let stopped = false;
    const isFinalStatus = (status: string) => ["completed", "SUCCESS", "FAILED", "ERROR"].includes((status || "").toUpperCase());
    const interval = setInterval(async () => {
      if (stopped) return;
      try {
        const statusResult = await getOptimisationStatus(optimizationId);
        setOptimizationStatus(statusResult.status);
        // Update optional message/stdout/stderr when present during polling
        if (statusResult?.message) setOptimisationMessage(statusResult.message);
        if (statusResult?.stdout) setOptimisationStdout(statusResult.stdout);
        if (statusResult?.stderr) setOptimisationStderr(statusResult.stderr);
        if (isFinalStatus(statusResult.status)) {
          stopped = true;
          clearInterval(interval);
          setStatusPollingInterval(null);

          if (statusResult.result) {
            setOptimisationResult(normalizeOptimisationResult(statusResult.result));
            setOptimizationResults(prev => Array.isArray(prev) ? [...prev, statusResult.result] : [statusResult.result]);
            setShowPreviousOptimisationView(true);
          }
          // Optionally handle failed/error status
        }
      } catch (error) {
        stopped = true;
        clearInterval(interval);
        setStatusPollingInterval(null);
        console.error("Error polling optimization status:", error);
      }
    }, 5000);

    setStatusPollingInterval(interval);
  };

  // Add function to load optimization results
  const loadOptimizationResults = async () => {
    if (!strategy_id) return

    try {
      const results = await getStrategyOptimizationResults(strategy_id, {
        page: 1,
        page_size: 50,
        is_custom_strategy: parsedStatement?.is_custom_strategy ||
          localStorage.getItem("is_custom_strategy") === "true",
      })
      setOptimizationResults(results.results || [])

    } catch (error) {
      showToast("Error loading optimization results", 'error')
      console.error("Error loading optimization results:", error)
    }
  }

  // Add function to view optimization result details
  const viewOptimizationResult = async (optimizationId: string) => {
    try {
      const result = await getOptimizationResultDetail(optimizationId)
      setSelectedOptimizationResult(result)
      setShowOptimizationHistory(true)
      showToast("Optimization result loaded", 'success')
    } catch (error) {
      showToast("Failed to load optimization result details", 'error')
      console.error("Error loading optimization result details:", error)
    }
  }

  // Add function to delete optimization result
  const deleteOptimizationResultHandler = async (optimizationId: string) => {
    if (!confirm("Are you sure you want to delete this optimization result?")) {
      return
    }

    try {
      await deleteOptimizationResult(optimizationId)
      await loadOptimizationResults()
      showToast("Optimization result deleted successfully", 'success')
    } catch (error) {
      showToast("Failed to delete optimization result", 'error')
      console.error("Error deleting optimization result:", error)
    }
  }

  // Load optimization results when component mounts
  useEffect(() => {
    if (strategy_id) {
      loadOptimizationResults()
      loadWalkForwardOptimizationResults()
    }
  }, [strategy_id])

  // Add function to load walk forward optimization results
  const loadWalkForwardOptimizationResults = async () => {
    if (!strategy_id) return

    try {
      const results = await getStrategyWalkForwardOptimizationResults(strategy_id, {
        page: 1,
        page_size: 50,
        is_custom_strategy: parsedStatement?.is_custom_strategy ||
          localStorage.getItem("is_custom_strategy") === "true",
      })
      setWalkForwardOptimizationResults(results.results || [])

    } catch (error) {
      showToast("Error loading walk forward optimization results", 'error')
      console.error("Error loading walk forward optimization results:", error)
    }
  }

  /**
   * Show a walk-forward run in the Optimisation section's Results / Graph /
   * Summary tabs, as a regular run is shown. `throughDroplet` says the id is a
   * cloud job's: the two are numbered independently.
   */
  const showWalkForwardResult = (detail: any) => {
    setOptimisationResult(null)
    setWalkForwardResult(detail)
    setActiveTab("optimisation")
    setShowOptimisationResults(true)
    setOptimisationTab('results')
  }

  const loadWalkForwardResult = async (id: number | string, { throughDroplet = false } = {}) => {
    try {
      showWalkForwardResult(await getWalkForwardOptimizationResultDetail(Number(id), { throughDroplet }))
    } catch (err: any) {
      console.error('Failed to load walk forward result:', err)
      showToast(err?.message || 'Failed to load walk forward result', 'error')
    }
  }

  // Add function to view walk forward optimization result details
  const viewWalkForwardOptimizationResult = async (optimizationId: number) => {
    try {
      setShowWalkForwardOptimizationResults(false)
      await loadWalkForwardResult(optimizationId)
    } catch (error) {
      console.error("Error in viewWalkForwardOptimizationResult:", error)
      showToast("Failed to load walk forward optimization result details", 'error')
      console.error("Error loading walk forward optimization result details:", error)
    }
  }

  // Add function to delete walk forward optimization result
  const deleteWalkForwardOptimizationResultHandler = async (optimizationId: number) => {
    if (!confirm("Are you sure you want to delete this walk forward optimization result?")) {
      return
    }

    try {
      await deleteWalkForwardOptimizationResult(optimizationId)
      await loadWalkForwardOptimizationResults()
      showToast("Walk forward optimization result deleted successfully", 'success')
    } catch (error) {
      showToast("Failed to delete walk forward optimization result", 'error')
      console.error("Error deleting walk forward optimization result:", error)
    }
  }

  // Cleanup polling intervals on unmount
  useEffect(() => {
    return () => {
      if (statusPollingInterval) {
        clearInterval(statusPollingInterval)
      }
    }
  }, [statusPollingInterval])

  const handleClick = () => {
    fileInputRef.current?.click()
  }

  const handleDeleteFile = (fileName: string) => {
    setUploadedFiles(uploadedFiles.filter((file) => file !== fileName))

    // Also remove from fileObjects
    const newFileObjects = { ...fileObjects }
    delete newFileObjects[fileName]
    setFileObjects(newFileObjects)

    setFileTimeframeMinutes((prev) => {
      const next = { ...prev }
      delete next[fileName]
      return next
    })

    // Unbind any slot that pointed at this file.
    setSlotFiles((prev) => {
      const next: Record<string, string> = {}
      for (const [tf, fname] of Object.entries(prev)) {
        if (fname !== fileName) next[tf] = fname
      }
      return next
    })

    if (currentFile === fileName) {
      setCurrentFile("")
      setInputFile(null)
    }
  }

  // MetaAPI Configuration Handlers
  const handleMetaAPIConfigChange = (config: MetaAPIConfigType) => {
    setMetaAPIConfig(config)

    // Auto-select the corresponding instrument in Backtest tab
    if (config.symbol) {
      const mappedInstrument = mapSymbolToInstrument(config.symbol)
      if (mappedInstrument && !selectedInstruments.includes(mappedInstrument)) {
        setSelectedInstruments([mappedInstrument])
      }
    }
  }

  // Empty until the mount effect below fills it in — this page is statically
  // prerendered, so computing "today" during render would bake the build date
  // into the HTML and mismatch on hydration.
  const [dateRange, setDateRange] = useState("")

  // Default the backtest window to the last three months, matching the date
  // picker's "3 months" preset. The functional update is what makes this safe
  // to declare after the loaders above: it yields to a date_range they already
  // restored instead of overwriting it.
  useEffect(() => {
    setDateRange((current) => current || defaultDateRange())
  }, [])

  const [selectedInstruments, setSelectedInstruments] = useState<string[]>(["XAUUSD"])
  const [accountDeposit, setAccountDeposit] = useState("1,000")
  const [currency, setCurrency] = useState("USD")
  const [leverage, setLeverage] = useState("1:1")
  const [customLeverage, setCustomLeverage] = useState("")

  // Handle account deposit change
  const handleAccountDepositChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value
    setAccountDeposit(value)
  }

  // Get margin value from leverage string
  const getLeverageMargin = (leverageStr: string): number => {
    // Handle custom leverage
    if (leverageStr === "custom" && customLeverage.trim()) {
      leverageStr = customLeverage.trim()
    }

    const ratio = Number.parseInt(leverageStr.split(":")[1])
    // For 1:1 leverage, margin should be 1.0 (100%)
    // For 1:2 leverage, margin should be 0.5 (50%)
    // For 1:10 leverage, margin should be 0.1 (10%)
    return ratio ? 1.0 / ratio : 0.09 // Default to 0.09 if parsing fails
  }

  // Execution settings the Developer-Mode engine honours, sent flat on a
  // dev-mode run or cloud job so the form's values apply without a save; they
  // override the statement's TradingType. The visual pipeline carries these
  // inside the statement's TradingType instead, so sending them flat would
  // duplicate — hence dev_mode only. Commission is the only execution cost:
  // the backend dropped dev-mode slippage.
  const devModeTradingType = () => {
    const cash = Number.parseFloat(accountDeposit.replace(/,/g, ""))
    return {
      commission,
      lot_type: lot,
      position_size: Number(positionSize) || 1,
      asset_type: assetType,
      margin: getLeverageMargin(leverage),
      ...(Number.isFinite(cash) && cash > 0 ? { initial_equity: cash } : {}),
      new_trade_policy: selectedTradingMode,
      // Same rule as the saved TradingType: a trade cap only for MTOOTAAT.
      ...(selectedTradingMode === "MTOOTAAT" ? { n_trade_max: Number.parseInt(maxTrades) || 1 } : {}),
    }
  }

  // The search the user configured, in the shape /api/optimisation/save/
  // takes; the backend turns it into the run's optimiser statement. A dev-mode
  // run searches only its own parameters (the rows the Properties tab
  // synthesised for this strategy), as the local run does.
  const optimisationFormPayload = (storedForm: any, devMode: boolean, hyperParameters: Record<string, number>) => {
    const rows = Array.isArray(storedForm?.parameters) ? storedForm.parameters : []
    return {
      ...storedForm,
      parameters: devMode
        ? rows.filter((p: any) =>
            typeof p?.encoding === "string" && p.encoding.startsWith("custom:strategy:"))
        : rows,
      selected_algorithm: selectedAlgorithm,
      selected_maximise: selectedMaximiseOption,
      algorithm_params: hyperParameters,
    }
  }

  // Handle leverage change from dropdown
  const handleLeverageChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const selectedValue = e.target.value
    if (selectedValue === "custom") {
      // Keep the dropdown on "custom" and don't change the leverage state
      setLeverage("custom")
    } else {
      // Set the predefined leverage value
      setLeverage(selectedValue)
      setCustomLeverage("") // Clear custom input
    }
  }

  // Handle custom leverage input
  const handleCustomLeverageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value
    console.log("🔍 Custom leverage input:", value)
    setCustomLeverage(value)
    // Don't update the main leverage state here - keep it as "custom"
    // The actual leverage value will be used from customLeverage when needed
  }

  const instruments = ["XAUUSD", "USD/JPY", "GBP/USD", "USD/CHF", "FTSE100", "US30", "NASDAQ"]

  const toggleInstrument = (instrument: string) => {
    // Only allow one instrument selection at a time
    setSelectedInstruments([instrument])
  }

  // Auto-select instrument when MetaAPI config changes
  useEffect(() => {
    if (metaAPIConfig?.symbol) {
      const mappedInstrument = mapSymbolToInstrument(metaAPIConfig.symbol)
      if (mappedInstrument) {
        // Always update to match current MetaAPI symbol
        setSelectedInstruments([mappedInstrument])
      }
    }
  }, [metaAPIConfig])  // Watch entire config object, not just symbol

  // Function to save backtest settings via API
  const saveBacktestSettings = async () => {
    try {
      if (!strategy_id) {
        alert("No strategy ID found")
        return
      }

      setIsSaving(true)

      // Extract numeric value for API call
      const cash = Number.parseFloat(accountDeposit.replace(/,/g, ""))
      // Use custom leverage if available, otherwise use the selected leverage
      const actualLeverage = (leverage === "custom" && customLeverage.trim()) ? customLeverage.trim() : leverage
      const leverageMargin = getLeverageMargin(actualLeverage)

      console.log("🔍 Saving leverage settings:", {
        leverage,
        customLeverage,
        actualLeverage,
        leverageMargin
      })

      // Create the data object with trading mode consideration
      // Use dynamic commission from the form
      const tradingtype: any = {
        margin: leverageMargin,
        lot: lot,
        cash: cash,
        commission: commission, // Use dynamic commission from form
        NewTrade: selectedTradingMode, // Add the selected trading mode
        asset_type: assetType, // Add the asset type
        position_size: Number.parseFloat(positionSize) || 1, // Add position size with default value of 1
      }

      console.log("🔍 Commission being sent to API:", {
        commission,
        commissionState: commission,
        parsedStatementCommission: parsedStatement?.TradingType?.commission
      })

      // Only add nTrade_max for MTOOTAAT mode
      if (selectedTradingMode === "MTOOTAAT") {
        tradingtype.nTrade_max = Number.parseInt(maxTrades)
      }

      // Get TradingSession from parsedStatement if it exists
      const tradingSession = parsedStatement?.TradingSession || null

      console.log("🔍 DEBUG: TradingSession being sent to API:", tradingSession)
      console.log("🔍 DEBUG: parsedStatement:", parsedStatement)
      console.log("🔍 DEBUG: parsedStatement.TradingSession:", parsedStatement?.TradingSession)

      // Use editStrategy to update the complete strategy including TradingSession
      const updatedStrategyData = {
        ...parsedStatement,
        TradingType: {
          ...parsedStatement.TradingType,
          ...tradingtype,
          lot: lot,
          commission: commission,
          asset_type: assetType,
          position_size: Number.parseFloat(positionSize) || 1,
        },
        // Add date range
        date_range: dateRange,
        // Preserve TradingSession if it exists
        ...(parsedStatement.TradingSession && { TradingSession: parsedStatement.TradingSession }),
        // Preserve trade execution timing (backend may ignore these fields; included for forward-compat)
        ...(parsedStatement.entry_at ? { entry_at: parsedStatement.entry_at } : {}),
        ...(parsedStatement.exit_at ? { exit_at: parsedStatement.exit_at } : {}),
        ...((parsedStatement.entry_at === "tick" || parsedStatement.exit_at === "tick") &&
          parsedStatement.execution_timeframe
          ? { execution_timeframe: parsedStatement.execution_timeframe }
          : {}),
      }

      // Developer-Mode strategy: /edit/ writes the settings onto its
      // CustomComponent and answers with that record ("type": "developer"),
      // not a statement. Taking the response as the strategy dropped
      // is_custom_strategy / custom_strategy_id / data_mapping, so the next run
      // went out as no_code and failed. Send only the settings, flagged as
      // dev-mode, and keep the tester's own object.
      const isCustomStrategyRun = parsedStatement?.is_custom_strategy ||
        localStorage.getItem("is_custom_strategy") === "true"
      if (isCustomStrategyRun) {
        const settingsBody: Record<string, any> = {
          is_custom_strategy: true,
          custom_strategy_id: Number(parsedStatement?.custom_strategy_id || strategy_id),
        }
        for (const key of DEV_MODE_SAVED_SETTINGS) {
          const value = (updatedStrategyData as any)[key]
          if (value != null) settingsBody[key] = value
        }
        await editStrategy(strategy_id, settingsBody)
        setParsedStatement(updatedStrategyData)
        localStorage.setItem("savedStrategy", JSON.stringify(updatedStrategyData))
        showToast("Backtest settings saved successfully!", 'success')
        return
      }

      console.log("🔍 DEBUG: updatedStrategyData being sent to editStrategy:", updatedStrategyData)
      console.log("🔍 DEBUG: TradingSession in updatedStrategyData:", updatedStrategyData.TradingSession)

      const result = await editStrategy(strategy_id, updatedStrategyData)

      // Update the local strategy object with the response from the API
      if (result) {
        // Preserve fields the API doesn't round-trip (TradingSession + execution-timing fields)
        const finalResult: any = {
          ...result,
          TradingSession: updatedStrategyData.TradingSession,
        }
        if (updatedStrategyData.entry_at) finalResult.entry_at = updatedStrategyData.entry_at
        if (updatedStrategyData.exit_at) finalResult.exit_at = updatedStrategyData.exit_at
        const usesTick =
          updatedStrategyData.entry_at === "tick" || updatedStrategyData.exit_at === "tick"
        if (usesTick && (updatedStrategyData as any).execution_timeframe) {
          finalResult.execution_timeframe = (updatedStrategyData as any).execution_timeframe
        }

        setParsedStatement(finalResult)
        localStorage.setItem("savedStrategy", JSON.stringify(finalResult))

        // Persist the per-strategy fallback so reload paths can rehydrate even if backend strips it
        try {
          const sid = result.id ? String(result.id) : String(strategy_id)
          if (sid && finalResult.entry_at && finalResult.exit_at) {
            const fallback: any = {
              entry_at: finalResult.entry_at,
              exit_at: finalResult.exit_at,
            }
            if (
              (finalResult.entry_at === "tick" || finalResult.exit_at === "tick") &&
              finalResult.execution_timeframe
            ) {
              fallback.execution_timeframe = finalResult.execution_timeframe
            }
            localStorage.setItem(`trade_timing_${sid}`, JSON.stringify(fallback))
          }
        } catch { }

        // Update strategy_id if it changed
        if (result.id && result.id.toString() !== strategy_id) {
          setStrategyId(result.id.toString())
          localStorage.setItem("strategy_id", result.id.toString())
          console.log("🔍 Strategy ID updated from", strategy_id, "to", result.id)
        }

        console.log("🔍 Updated strategy from API:", result)
        console.log("🔍 TradingSession preserved locally:", finalResult.TradingSession)
        showToast("Backtest settings saved successfully!", 'success')
      }
    } catch (error) {
      console.error("Error saving backtest settings:", error)
      alert("Failed to save backtest settings")
    } finally {
      setIsSaving(false)
    }
  }

  const handleSaveAdvancedSettings = async () => {
    try {
      if (!parsedStatement) {
        showToast("Strategy statement is missing!", 'error')
        return
      }

      // Get current optimisation form from localStorage
      const currentOptimisationFormString = localStorage.getItem("optimisation_form")
      let currentOptimisationForm = currentOptimisationFormString
        ? JSON.parse(currentOptimisationFormString)
        : {
          parameters: [],
          maximise_options: [],
          algorithm_options: [],
          default_algorithm: "",
          algorithm_defaults: {
            population_size: 100,
            generations: 50,
            mutation_rate: 0.1,
            tournament_size: 3,
          },
        }

      // Transform parameters array to Parameters object format for the API
      const parametersObject: Record<string, any> = {}
      if (currentOptimisationForm.parameters && Array.isArray(currentOptimisationForm.parameters)) {
        currentOptimisationForm.parameters.forEach((param: any) => {
          if (param.optimise && param.encoding) {
            parametersObject[param.encoding] = {
              value: param.default, // Changed from 'default' to 'value' for backend compatibility
              ...(param.range && { range: param.range }),
              ...(param.step && { step: param.step }),
              type: param.type,
            }
          }
        })
      }

      // Update the algorithm defaults with the new values from advanced settings
      currentOptimisationForm.algorithm_defaults = {
        population_size: Number(populationSize),
        generations: Number(generations),
        mutation_rate: Number(mutationRate),
        tournament_size: Number(tournamentSize),
      }

      // Add the transformed Parameters object
      currentOptimisationForm.Parameters = parametersObject

      // Save to localStorage first
      localStorage.setItem("optimisation_form", JSON.stringify(currentOptimisationForm))

      // Call the API to save the updated settings
      await saveOptimisationInput(parsedStatement, currentOptimisationForm)

      showToast("Advanced settings saved successfully!", 'success')
      setShowAdvancedSettingsModal(false)
    } catch (error: any) {
      console.error("Error saving advanced settings:", error)
      showToast("Failed to save advanced settings: " + (error.message || "Unknown error"), 'error')
    }
  }

  // When optimisation results load, set the first row as selected by default
  // and rewind the results table to page 1.
  useEffect(() => {
    const rows = optimisationResult?.rows ?? [];
    setOptimisationRowsPage(1);
    if (rows.length > 0) {
      setSelectedOptimisationRow(rows[0]);
    }
  }, [optimisationResult]);

  // Helper function to generate convergence plot HTML
  const generateConvergencePlotHTML = (convergenceData: any[]) => {
    if (!convergenceData || convergenceData.length === 0) return null;

    // Extract generations and equity values
    const generations = convergenceData.map((d, idx) => d.generation ?? idx);
    const equityValues = convergenceData.map(d => d['Equity Final [$]']);

    const plotlyData = JSON.stringify([{
      x: generations,
      y: equityValues,
      type: 'scatter',
      mode: 'lines+markers',
      marker: { color: '#85e1fe' },
      line: { color: '#85e1fe', width: 2 },
      name: 'Equity Final'
    }]);

    const layout = JSON.stringify({
      title: 'Convergence Plot',
      xaxis: { title: 'Generation', gridcolor: '#333' },
      yaxis: { title: 'Equity Final [$]', gridcolor: '#333' },
      paper_bgcolor: '#0e1018',
      plot_bgcolor: '#0e1018',
      font: { color: '#fff' }
    });

    return `
        <!DOCTYPE html>
        <html>
        <head>
          <script src="https://cdn.plot.ly/plotly-latest.min.js"></script>
        </head>
        <body style="margin:0;">
          <div id="plot" style="width:100%;height:100%;"></div>
          <script>
            Plotly.newPlot('plot', ${plotlyData}, ${layout}, {responsive: true});
          </script>
        </body>
        </html>
      `;
  };

  // Helper function to generate heatmap plot HTML
  const generateHeatmapPlotHTML = (heatmapData: any[]) => {
    if (!heatmapData || heatmapData.length === 0) return null;

    // Extract unique parameter values and create a matrix
    const param1Key = Object.keys(heatmapData[0]).find(k => k !== 'Equity Final [$]' && k !== 'Return [%]');
    const param2Key = Object.keys(heatmapData[0]).find(k => k !== 'Equity Final [$]' && k !== 'Return [%]' && k !== param1Key);

    if (!param1Key || !param2Key) {
      // If we can't find two parameters, create a simple scatter plot
      const x = heatmapData.map((d, idx) => idx);
      const y = heatmapData.map(d => d['Equity Final [$]']);

      const plotlyData = JSON.stringify([{
        x: x,
        y: y,
        mode: 'markers',
        type: 'scatter',
        marker: {
          color: y,
          colorscale: 'Viridis',
          showscale: true,
          size: 10
        },
        name: 'Equity Final'
      }]);

      const layout = JSON.stringify({
        title: 'Optimization Results',
        xaxis: { title: 'Index', gridcolor: '#333' },
        yaxis: { title: 'Equity Final [$]', gridcolor: '#333' },
        paper_bgcolor: '#0e1018',
        plot_bgcolor: '#0e1018',
        font: { color: '#fff' }
      });

      return `
          <!DOCTYPE html>
          <html>
          <head>
            <script src="https://cdn.plot.ly/plotly-latest.min.js"></script>
          </head>
          <body style="margin:0;">
            <div id="plot" style="width:100%;height:100%;"></div>
            <script>
              Plotly.newPlot('plot', ${plotlyData}, ${layout}, {responsive: true});
            </script>
          </body>
          </html>
        `;
    }

    const x = heatmapData.map(d => d[param1Key]);
    const y = heatmapData.map(d => d[param2Key]);
    const z = heatmapData.map(d => d['Equity Final [$]']);

    const plotlyData = JSON.stringify([{
      x: x,
      y: y,
      mode: 'markers',
      type: 'scatter',
      marker: {
        color: z,
        colorscale: 'Viridis',
        showscale: true,
        size: 12,
        colorbar: { title: 'Equity Final [$]' }
      },
      text: z.map((val: number) => `$${val.toFixed(2)}`),
      hovertemplate: `${param1Key}: %{x}<br>${param2Key}: %{y}<br>Equity: %{text}<extra></extra>`
    }]);

    const layout = JSON.stringify({
      title: 'Parameter Optimization Heatmap',
      xaxis: { title: param1Key, gridcolor: '#333' },
      yaxis: { title: param2Key, gridcolor: '#333' },
      paper_bgcolor: '#0e1018',
      plot_bgcolor: '#0e1018',
      font: { color: '#fff' }
    });

    return `
        <!DOCTYPE html>
        <html>
        <head>
          <script src="https://cdn.plot.ly/plotly-latest.min.js"></script>
        </head>
        <body style="margin:0;">
          <div id="plot" style="width:100%;height:100%;"></div>
          <script>
            Plotly.newPlot('plot', ${plotlyData}, ${layout}, {responsive: true});
          </script>
        </body>
        </html>
      `;
  };

  // Optimization Droplets states
  const [showCostDialog, setShowCostDialog] = useState(false)
  const [optimizationType, setOptimizationType] = useState<'regular' | 'walk_forward'>('regular')
  const [isCreatingOptimizationJob, setIsCreatingOptimizationJob] = useState(false)
  const [longRunConfirm, setLongRunConfirm] = useState<{
    message: string
    estimate: WalkForwardEstimate | null
    onConfirm: () => Promise<void>
  } | null>(null)
  const [isConfirmingLongRun, setIsConfirmingLongRun] = useState(false)
  const [dropletJobId, setDropletJobId] = useState<number | null>(null)
  const [dropletJobStatus, setDropletJobStatus] = useState<string>("")
  const [dropletJobResults, setDropletJobResults] = useState<any>(null)
  const [isPollingActive, setIsPollingActive] = useState(false)
  const isPollingRequestPendingRef = useRef(false)
  const hasFinalStatusRef = useRef(false)
  const dropletPollTimeoutRef = useRef<NodeJS.Timeout | null>(null)


  // New Optimization Droplets Flow Functions

  /**
   * Poll droplet job status (for droplet-based optimizations)
   */
  const startDropletJobPolling = async (jobId: number) => {
    // Prevent multiple polling instances for the same job
    if (isPollingActive && dropletJobId === jobId) {
      console.log(`⚠️ Polling already active for job ${jobId} - skipping`)
      return
    }

    // Don't start polling if we've already reached a final status
    if (hasFinalStatusRef.current) {
      console.log(`⚠️ Job ${jobId} already reached final status - skipping polling`)
      return
    }

    // Clear any existing polling
    if (dropletPollTimeoutRef.current) {
      clearTimeout(dropletPollTimeoutRef.current)
      dropletPollTimeoutRef.current = null
    }

    const isFinalStatus = (status: string) =>
      ["Completed", "Failed", "Cancelled", "completed", "failed", "cancelled"].includes(status)

    // Reset final status flag for new polling session
    hasFinalStatusRef.current = false

    // Check initial status before starting polling
    try {
      isPollingRequestPendingRef.current = true
      const initialJobData = await getOptimizationJob(jobId)
      isPollingRequestPendingRef.current = false
      console.log(`📊 Droplet Job ${jobId} Initial Check: ${initialJobData.status}`)

      setDropletJobStatus(initialJobData.status)

      // If job is already in a final state, don't start polling
      if (isFinalStatus(initialJobData.status)) {
        console.log(`✅ Job ${jobId} already ${initialJobData.status} - skipping polling`)
        hasFinalStatusRef.current = true
        setDropletJobResults(initialJobData)
        setIsPollingActive(false)

        if (initialJobData.status === 'Completed' || initialJobData.status === 'completed') {
          console.log('✅ Droplet job already completed:', initialJobData)
          // Droplet runs belong in the Results/Graph/Summary tabs like every
          // other producer, walk-forward included.
          if (optimizationType === 'walk_forward') {
            loadWalkForwardResult(initialJobData.id ?? jobId, { throughDroplet: true })
          }
          if (optimizationType === 'regular') {
            setOptimisationResult({
              ...normalizeOptimisationResult(initialJobData.results),
              runTiming: runCostTimingFromJob(initialJobData),
            })
            setShowOptimisationResults(true)
            setOptimisationTab('results')
          }
          // Don't show toast if we're just loading existing results
          // showToast('Optimization already completed!', 'success')
        } else if (initialJobData.status === 'Failed' || initialJobData.status === 'failed') {
          const errorMsg = formatErrorForDisplay(initialJobData.error_message || initialJobData, 'Unknown error')
          showToast(`Optimization failed: ${errorMsg}`, 'error')
        }
        return // Exit early - no need to poll
      }
    } catch (error) {
      isPollingRequestPendingRef.current = false
      console.error('Error checking initial job status:', error)
      // Continue with polling even if initial check fails
    }

    // Start polling only if job is not in final state
    setIsPollingActive(true)
    let stopped = false

    // A minute between polls is far too coarse to drive a progress readout.
    // Poll every 10s while the run is young, then back off to 60s once it is
    // clearly a long job so a multi-hour run isn't hammering the API.
    const POLL_FAST_MS = 10000
    const POLL_SLOW_MS = 60000
    const BACKOFF_AFTER_MS = 10 * 60 * 1000
    const pollingStartedAt = Date.now()

    const nextDelay = () =>
      Date.now() - pollingStartedAt >= BACKOFF_AFTER_MS ? POLL_SLOW_MS : POLL_FAST_MS

    const stopPolling = () => {
      stopped = true
      if (dropletPollTimeoutRef.current) clearTimeout(dropletPollTimeoutRef.current)
      dropletPollTimeoutRef.current = null
      setIsPollingActive(false)
    }

    // The live handle lives in a ref, not state: this reschedules on every
    // tick, and writing that to state would re-fire the cleanup effect below
    // (tearing down isPollingActive) once per poll.
    const scheduleNext = () => {
      if (stopped) return
      dropletPollTimeoutRef.current = setTimeout(poll, nextDelay())
    }

    const poll = async () => {
      // Early exit if polling has been stopped
      if (stopped) {
        console.log(`🛑 Polling stopped for job ${jobId}`)
        return
      }

      // Skip this polling cycle if previous request is still pending
      if (isPollingRequestPendingRef.current) {
        console.log(`⏳ Skipping poll for job ${jobId} - previous request still pending`)
        scheduleNext()
        return
      }

      try {
        isPollingRequestPendingRef.current = true
        const jobData = await getOptimizationJob(jobId)
        isPollingRequestPendingRef.current = false
        console.log(`📊 Droplet Job ${jobId}: ${jobData.status} (Runtime: ${jobData.runtime_minutes} min)`)

        setDropletJobStatus(jobData.status)
        setOptimisationProgress(jobData.progress ?? null)
        setOptimisationStale(Boolean(jobData.stale))

        // Check if job has reached a final state
        if (isFinalStatus(jobData.status)) {
          console.log(`🛑 Job ${jobId} reached final status: ${jobData.status} - stopping polling`)

          // Set all flags to stop polling completely
          hasFinalStatusRef.current = true
          stopPolling()
          isPollingRequestPendingRef.current = false

          if (jobData.status === 'Completed' || jobData.status === 'completed') {
            console.log('✅ Droplet job completed successfully:', jobData)
            setDropletJobResults(jobData)  // Store entire job data, not just results

            // Droplet runs belong in the Results/Graph/Summary tabs like every
            // other producer, walk-forward included.
            if (optimizationType === 'walk_forward') {
              loadWalkForwardResult(jobData.id ?? jobId, { throughDroplet: true })
            }
            if (optimizationType === 'regular') {
              setOptimisationResult({
                ...normalizeOptimisationResult(jobData.results),
                runTiming: runCostTimingFromJob(jobData),
              })
              setShowOptimisationResults(true)
              setOptimisationTab('results')
            }

            // Show results for walk forward optimization
            if (optimizationType === 'walk_forward') {
              console.log('📊 Walk Forward Results:')
              console.log(`   Strategy: ${jobData.strategy_name}`)
              console.log(`   Runtime: ${jobData.runtime_minutes} minutes`)
              console.log(`   Z-Statistic: ${jobData.results?.z_statistic?.toFixed(4)}`)
              console.log(`   P-Value: ${jobData.results?.p_value?.toFixed(4)}`)
              console.log(`   Decision: ${jobData.results?.hypothesis_decision}`)
              console.log(`   Avg Validation Return: ${jobData.results?.avg_validation_return?.toFixed(2)}%`)

              // Log plot files if available
              if (jobData.results?.plot_files) {
                console.log('📈 Plot Files:')
                Object.entries(jobData.results.plot_files).forEach(([type, info]: [string, any]) => {
                  console.log(`   ${type}: ${info.filename} (${(info.size / 1024 / 1024).toFixed(2)} MB)`)
                })
              }

              // Log cost information
              console.log('💰 Cost Information:')
              console.log(`   Estimated: $${jobData.estimated_cost}`)
              console.log(`   Actual: $${jobData.actual_cost}`)
              console.log(`   Droplet Size: ${jobData.droplet_size}`)

              // The verdict reads the sign of z: p < 0.05 alone can be a
              // strategy that reliably loses.
              const decision = jobData.results?.hypothesis_decision || 'Completed'
              const isProfitable = /significantly profitable/i.test(decision)

              showToast(
                `Walk Forward Optimization completed! ${decision}`,
                isProfitable ? 'success' : 'warning'
              )
            } else {
              showToast('Optimization completed successfully!', 'success')
            }
          } else if (jobData.status === 'Failed' || jobData.status === 'failed') {
            const errorMsg = formatErrorForDisplay(jobData.error_message || jobData, 'Unknown error')
            console.log(`❌ Droplet job failed:`, errorMsg)
            showToast(`Optimization failed: ${errorMsg}`, 'error')
          } else if (jobData.status === 'Cancelled' || jobData.status === 'cancelled') {
            console.log(`⚠️ Droplet job cancelled`)
            showToast('Optimization job was cancelled', 'warning')
          }

          // Ensure polling has fully stopped
          console.log(`✅ Polling cleanup complete for job ${jobId}`)
          return // Exit the poll callback after final status
        }

        scheduleNext()
      } catch (error) {
        isPollingRequestPendingRef.current = false
        console.error(`❌ Error polling droplet job status for job ${jobId}:`, error)

        // Stop polling on error to prevent infinite error loops
        stopPolling()

        console.log(`🛑 Polling stopped due to error for job ${jobId}`)
      }
    }

    scheduleNext()
  }

  /**
   * Step 1: Handle optimization with droplets - show cost dialog
   */
  const handleOptimizationWithDroplets = async (type: 'regular' | 'walk_forward') => {
    const disabled = type === 'walk_forward'
      ? executionBlocker(platformSettings, "walk_forward.execution", "cloud", "Walk-forward optimisation")
      : executionBlocker(platformSettings, "optimisation.execution", "cloud", "Optimisation")
    if (disabled) {
      showToast(disabled, 'error')
      return
    }
    // Check before the cost dialog — a droplet run is billed, so an incomplete
    // search space should never get as far as the confirmation prompt.
    if (!hasCompleteOptimisationRanges()) return
    setOptimizationType(type)
    setShowCostDialog(true)
  }

  // Cleanup droplet polling timer on unmount only (the poller self-schedules
  // with setTimeout so the cadence can change between ticks)
  useEffect(() => {
    return () => {
      if (dropletPollTimeoutRef.current) {
        clearTimeout(dropletPollTimeoutRef.current)
        dropletPollTimeoutRef.current = null
        isPollingRequestPendingRef.current = false
        hasFinalStatusRef.current = false
      }
    }
  }, [])

  /**
   * Open walk forward plot in new tab or display in iframe
   */
  const openWalkForwardPlot = (plotUrl: string, plotType: string) => {
    const resolvedUrl = resolveBackendUrl(plotUrl) || plotUrl
    console.log(`Opening ${plotType} plot: ${resolvedUrl}`)
    window.open(resolvedUrl, '_blank')
  }

  /**
   * View walk forward droplet results
   */
  const viewWalkForwardDropletResults = async (jobId: number) => {
    try {
      const jobData = await getWalkForwardDropletResults(jobId)
      console.log('📊 Walk Forward Droplet Results:', jobData)

      setDropletJobResults(jobData.results)

      // Display results summary
      if (jobData.results) {
        console.log('📈 Results Summary:')
        console.log(`   Status: ${jobData.status}`)
        console.log(`   Runtime: ${jobData.runtime_minutes} minutes`)
        console.log(`   Z-Statistic: ${jobData.results.z_statistic?.toFixed(4)}`)
        console.log(`   P-Value: ${jobData.results.p_value?.toFixed(4)}`)
        console.log(`   Decision: ${jobData.results.hypothesis_decision}`)
        console.log(`   Avg Validation Return: ${jobData.results.avg_validation_return?.toFixed(2)}%`)

        // Display plot URLs
        if (jobData.results.plot_urls) {
          console.log('📈 Available Plots:')
          Object.entries(jobData.results.plot_urls).forEach(([type, url]: [string, any]) => {
            console.log(`   ${type}: ${url}`)
          })
        }

        showToast('Walk forward results loaded successfully!', 'success')
      }
    } catch (error: any) {
      console.error('Error fetching walk forward droplet results:', error)
      showToast(`Failed to load results: ${error.message}`, 'error')
    }
  }

  // Cancel came before the reply gave the job's id. The job runs on a paid droplet,
  // so say so when it could not be stopped.
  const cancelLateOptimizationJob = async (runId?: string) => {
    if (!runId) return
    const result = await cancelOptimisationRun(runId).catch(() => null)
    if (result?.status !== 'cancelled') {
      showToast("The optimisation could not be cancelled and may still be running", 'error')
    }
  }

  const submitOptimizationJob = async (apiParams: any) => {
    const attempt = ++optimisationJobAttemptRef.current
    const isCurrent = () => optimisationJobAttemptRef.current === attempt
    try {
      setIsCreatingOptimizationJob(true)

      console.log("📤 Final API params being sent:", {
        ...apiParams,
        files: apiParams.files ? Object.keys(apiParams.files) : undefined,
        metaapi_token: apiParams.metaapi_token ? '***' : undefined
      })

      const jobResult = await createOptimizationJob(apiParams)
      console.log("Optimization job created:", jobResult)

      // Backend returns { status: 'creating', run_id: 'droplet_272_xxx' }
      // The run_id is the job identifier
      const runId = jobResult.run_id
      if (!isCurrent()) {
        await cancelLateOptimizationJob(runId)
        return
      }
      const jobId = jobResult.job_id || jobResult.id // Try multiple fields

      if (!runId) {
        throw new Error("No run_id returned from optimization job creation")
      }

      // Use run_id as the job identifier if job_id is not available
      const jobIdentifier = jobId || runId

      setDropletJobId(jobId || null)
      setDropletJobStatus(jobResult.status || 'creating')
      // Store run_id for cancel
      optimisationRunIdRef.current = runId

      showToast(`Optimization job created! Redirecting to results page...`, 'success')

      // Redirect immediately to optimization results page
      // The results page will handle polling and showing progress
      // Use run_id as the job identifier in the URL
      setTimeout(() => {
        router.push(`/optimization-results?job_id=${jobIdentifier}&type=droplet`)
      }, 500)
    } catch (error: any) {
      if (!isCurrent()) return // its user had already cancelled it
      if (error?.status === 409 && error?.requires_confirmation) {
        setLongRunConfirm({
          message: error.message,
          estimate: error.estimate ?? null,
          onConfirm: async () => {
            setLongRunConfirm(null)
            await submitOptimizationJob({
              ...apiParams,
              confirm_long_run: true,
              run_id: error.run_id,
            })
          },
        })
        return
      }

      console.error("Error creating optimization job:", error)

      // Error Handling: 403, 400, 409 (without requires_confirmation), 500, Network errors
      // usefetch.js already redirects on 401; this branch handles 403 and any legacy 401 strings.
      if (error.message.includes('401') || error.message.includes('403') || error.message === 'Unauthorized') {
        showToast("Authentication failed. Please login again.", 'error')
        // Redirect to login
        router.push('/auth')
      } else if (error.status === 409) {
        showToast(error.message || "Run ID already in use", 'error')
      } else if (error.status === 400 || error.message.includes('400')) {
        // Check if this is a MetaAPI-related error
        const errorMessage = error.message || "Unknown error"
        const isMetaAPIError = useMetaAPI && metaAPIConfig && (
          errorMessage.toLowerCase().includes("symbol") ||
          errorMessage.toLowerCase().includes("timeframe") ||
          errorMessage.toLowerCase().includes("metaapi") ||
          errorMessage.toLowerCase().includes("candles") ||
          errorMessage.toLowerCase().includes("broker")
        )

        if (isMetaAPIError) {
          // Extract required timeframes from the strategy
          const requiredTimeframes = parsedStatement?.strategy
            ?.filter((step: any) => step.function && step.vars && step.vars.timeframe)
            .map((step: any) => step.vars.timeframe) || []

          // Show detailed MetaAPI debug modal
          setMetaAPIError({
            message: errorMessage,
            details: error,
            symbol: metaAPIConfig?.symbol || parsedStatement?.instrument,
            timeframes: requiredTimeframes,
          })
          setShowMetaAPIDebugModal(true)
        } else {
          showToast("Invalid parameters: " + errorMessage, 'error')
        }
      } else if (error.message.includes('500')) {
        showToast("Server error. Please try again later.", 'error')
      } else {
        // Check if this is a MetaAPI-related error for connection failures
        const errorMessage = error.message || "Unknown error"
        const isMetaAPIError = useMetaAPI && metaAPIConfig && (
          errorMessage.toLowerCase().includes("symbol") ||
          errorMessage.toLowerCase().includes("timeframe") ||
          errorMessage.toLowerCase().includes("metaapi") ||
          errorMessage.toLowerCase().includes("candles") ||
          errorMessage.toLowerCase().includes("broker")
        )

        if (isMetaAPIError) {
          // Extract required timeframes from the strategy
          const requiredTimeframes = parsedStatement?.strategy
            ?.filter((step: any) => step.function && step.vars && step.vars.timeframe)
            .map((step: any) => step.vars.timeframe) || []

          // Show detailed MetaAPI debug modal
          setMetaAPIError({
            message: errorMessage,
            details: error,
            symbol: metaAPIConfig?.symbol || parsedStatement?.instrument,
            timeframes: requiredTimeframes,
          })
          setShowMetaAPIDebugModal(true)
        } else {
          showToast("Connection failed: " + errorMessage, 'error')
        }
      }
    } finally {
      if (isCurrent()) {
        setIsCreatingOptimizationJob(false)
        setIsLoading2(false)
        optimisationRunIdRef.current = null
      }
    }
  }

  /**
   * Step 2 & 3: Handle cost confirmation and create optimization job
   */
  const handleCostConfirmation = async () => {
    setShowCostDialog(false)

    if (!parsedStatement) {
      showToast("Strategy statement is missing or not parsed!", 'error')
      return
    }

    // Only check for files if NOT using MetaAPI
    if (!useMetaAPI && requiredTimeframes.length > uploadedFiles.length) {
      showToast("Not enough files uploaded for the required timeframes", 'error')
      return
    }

    try {
      // Prepare files only if NOT using MetaAPI
      let timeframeFiles: Record<string, File> = {}

      if (!useMetaAPI) {
        timeframeFiles = buildTimeframeFiles()
      }

      // Get optimisation form settings
      const {
        walkForwardSettings,
        storedOptimisationForm,
        parametersObject,
        hyperParameters,
      } = readWalkForwardSettingsAndForm()

      if (storedOptimisationForm) {
        console.log("🔍 Optimisation form loaded from localStorage:", storedOptimisationForm)
        console.log("🔍 Parameters object:", parametersObject)
        console.log("🔍 Parameters keys:", Object.keys(parametersObject))

        if (Object.keys(parametersObject).length === 0) {
          console.warn("⚠️ WARNING: Parameters object is empty! User needs to configure optimization parameters in Advanced Settings.")
          showToast("No optimization parameters configured. Please set parameters in Advanced Settings.", 'warning')
        }
      } else {
        console.warn("⚠️ WARNING: No optimisation_form found in localStorage!")
        showToast("Optimization settings not found. Please configure parameters in Advanced Settings.", 'warning')
      }

      // Validate strategy_id is available
      if (!strategy_id || isNaN(Number(strategy_id))) {
        throw new Error("Strategy ID is required to create an optimization job")
      }

      // Developer-Mode strategies are custom components, whose ids are a separate
      // sequence from no-code strategies' and collide with them — say which this is.
      const isCustomStrategyRun = parsedStatement?.is_custom_strategy ||
        localStorage.getItem("is_custom_strategy") === "true"
      const customStrategyId = parsedStatement?.custom_strategy_id || parsedStatement?.id || strategy_id

      // Prepare API call parameters
      // ❌ DO NOT send statement - backend fetches from database!
      const apiParams: any = {
        strategy_statement_id: Number(isCustomStrategyRun ? customStrategyId : strategy_id), // ✅ REQUIRED - backend fetches strategy from DB
        type: optimizationType, // ✅ REQUIRED - 'regular' or 'walk_forward'
      }
      if (isCustomStrategyRun) {
        apiParams.custom_strategy_id = Number(customStrategyId)
        // The run's backtest settings and data binding, sent the way a
        // dev-mode backtest sends them. Without them the droplet only gets
        // what is saved on the strategy.
        apiParams.statement = parsedStatement
        apiParams.trading_type = devModeTradingType()
        apiParams.data_mapping = normalizeDataMapping(parsedStatement?.data_mapping)
        const isoRange = toIsoDateRange(dateRange)
        if (isoRange) Object.assign(apiParams, isoRange)
      }

      // Without it a cloud run searched a built-in stop-loss/take-profit default.
      if (storedOptimisationForm) {
        apiParams.optimisation_form = optimisationFormPayload(
          storedOptimisationForm, Boolean(isCustomStrategyRun), hyperParameters)
      }

      // Add walk forward settings if needed
      if (optimizationType === 'walk_forward') {
        // Backend expects 'walk_forward_settings' (plural)
        apiParams.walk_forward_settings = walkForwardSettings
        console.log("🔍 Walk forward settings for droplet:", walkForwardSettings)
      }

      // Use MetaAPI or file upload based on the mode
      if (useMetaAPI) {
        // Use MetaAPI for optimization job
        const symbol = metaAPIConfig?.symbol || "XAUUSD"
        const token = process.env.NEXT_PUBLIC_METAAPI_ACCESS_TOKEN || ""
        const accountId = process.env.NEXT_PUBLIC_METAAPI_ACCOUNT_ID || ""

        console.log("🔍 Using trading symbol for MetaAPI optimization job:", symbol)
        console.log("🔍 MetaAPI Token available:", !!token)
        console.log("🔍 MetaAPI Account ID available:", !!accountId)

        if (!token || !accountId) {
          throw new Error("MetaAPI credentials not configured. Please check environment variables.")
        }

        apiParams.metaapi_token = token
        apiParams.metaapi_account_id = accountId
        apiParams.symbol = symbol
      } else {
        // Use file upload for optimization job
        apiParams.files = timeframeFiles

        // Add CSV file explicitly (use the first uploaded file)
        const firstFile = Object.values(timeframeFiles)[0]
        if (firstFile) {
          apiParams.csvFile = firstFile
        }
      }

      // Step 3: Create optimization job
      await submitOptimizationJob(apiParams)
    } catch (error: any) {
      console.error("Error preparing optimization job:", error)
      showToast(error?.message || "Failed to prepare optimization job", 'error')
    }
  }

  /**
   * Four producers feed `optimisationResult`, each with its own shape:
   *   - local Celery return          -> rows under `optimisation_results`
   *   - getOptimizationResultDetail  -> `full_optimization_results`
   *   - droplet job.results          -> `full_optimization_results` + `optimisation_preview`
   *   - custom-strategy adapter      -> `table`
   *
   * Collapse them to one shape so the Results and Graph tabs don't each have
   * to re-derive the fallback chain. The raw payload is spread through so the
   * Summary tab and history views keep reading the fields they always did.
   *
   * Note the row precedence: full results outrank `optimisation_preview`,
   * which for droplet runs is truncated to 20 rows and used to shadow the
   * complete table. `optimisation_results` was missing from the old chain
   * entirely, which is why a successful local run rendered an empty table.
   */
  const normalizeOptimisationResult = (raw: any): any => {
    if (!raw) return null
    // job-status nests the run body under `result`; only unwrap a real object.
    const src = raw.result && typeof raw.result === 'object' && !Array.isArray(raw.result)
      ? raw.result
      : raw

    const firstArray = (container: any, keys: string[]): any[] | null => {
      if (!container || typeof container !== 'object') return null
      for (const key of keys) {
        const value = container[key]
        if (Array.isArray(value) && value.length > 0) return value
      }
      return null
    }

    const ROW_KEYS = [
      'optimisation_results',
      'full_optimization_results',
      'table',
      'optimisation_preview',
      'convergence_data',
      'results',
      'data',
    ]

    const rows =
      firstArray(src, ROW_KEYS) ||
      firstArray(src?.result, ROW_KEYS) ||
      firstArray(src?.results, ROW_KEYS) ||
      []

    const convergenceRows = firstArray(src, ['convergence_data']) || rows

    // generateHeatmapPlotHTML() picks the first two non-metric keys as its
    // axes. Handed a raw stats row that would be "Start" vs "End", so project
    // the rows down to their parameter columns plus the two scored metrics.
    const heatmapRows = firstArray(src, ['optimization_heatmap_data']) || (() => {
      const paramKeys = rows.length
        ? Object.keys(rows[0]).filter((key) => !STANDARD_STAT_COLUMNS.has(key) && !ROBUST_SCORE_COLUMNS.includes(key))
        : []
      if (paramKeys.length === 0) return []
      return rows.map((row: any) => {
        const projected: any = {}
        for (const key of paramKeys) projected[key] = row[key]
        projected['Equity Final [$]'] = row['Equity Final [$]']
        projected['Return [%]'] = row['Return [%]']
        return projected
      })
    })()

    // Backend-rendered scatter. Key naming drifted across producers, so fall
    // back to the first HTML blob in plots_html rather than guessing further.
    const plotsHtml = src?.plots_html || {}
    const scatterHtml =
      src?.heatmap_plot_html ||
      plotsHtml['optimise_plot.html'] ||
      plotsHtml['optimisation_plot.html'] ||
      Object.values(plotsHtml).find((value: any) => typeof value === 'string' && value.includes('<')) ||
      null

    const tradesPlotHtml = src?.trades_plot_html || plotsHtml['trades_plot.html'] || null

    const bestStats = {
      optimised_parameters: src?.optimised_parameters ?? null,
      optimised_parameter_txt: src?.optimised_parameter_txt ?? null,
      final_equity: src?.final_equity ?? null,
      num_trades: src?.num_trades ?? null,
      sharpe_ratio: src?.sharpe_ratio ?? null,
      sortino_ratio: src?.sortino_ratio ?? null,
      calmar_ratio: src?.calmar_ratio ?? null,
      time_taken: src?.optimised_parameters?.['Time taken'] ?? src?.time_taken ?? null,
    }

    return { ...src, rows, convergenceRows, heatmapRows, scatterHtml, tradesPlotHtml, bestStats }
  }

  // Optimisation preview rows (lifted so the same table can render under both
  // the Optimisation and Backtest "Results" tabs).
  const previewRows: any[] = optimisationResult?.rows ?? []

  // A run is "active" for either the legacy in-page path or a droplet job
  const isOptimisationRunActive = isLoading2 || isCreatingOptimizationJob || isPollingActive

  // Job reference the download routes key off. Numeric ids are preferred; a
  // run_id string is accepted by the run_id-tolerant routes.
  const optimisationDownloadRef: any = (() => {
    const candidates = [
      optimisationResult?.job_id,
      optimisationResult?.optimization_job_id,
      optimisationResult?.optimization_id,
      optimisationResult?.id,
      dropletJobId,
      currentOptimizationId,
    ]
    const numeric = candidates.find((value) => value != null && /^\d+$/.test(String(value)))
    if (numeric != null) return numeric
    return candidates.find((value) => value != null && value !== '') ?? null
  })()

  useEffect(() => {
    if (!optimisationDownloadRef) {
      setOptimisationFiles([])
      setOptimisationFilesError(null)
      return
    }

    let isCancelled = false
    listOptimizationFiles(optimisationDownloadRef)
      .then((files: any[]) => {
        if (isCancelled) return
        setOptimisationFiles(files)
        setOptimisationFilesError(null)
      })
      .catch((err: any) => {
        if (isCancelled) return
        console.warn('Could not list optimisation files:', err)
        setOptimisationFiles([])
        setOptimisationFilesError(err?.message || 'Downloadable files unavailable')
      })

    return () => {
      isCancelled = true
    }
  }, [optimisationDownloadRef])

  const handleOptimisationFileDownload = async (path: string) => {
    setPendingOptimisationDownload(path)
    try {
      await downloadOptimizationFile(optimisationDownloadRef, path)
    } catch (err: any) {
      console.error('Download failed:', err)
      showToast(err?.message || 'Failed to download file', 'error')
    } finally {
      setPendingOptimisationDownload(null)
    }
  }

  const handleOptimisationZipDownload = async () => {
    try {
      await downloadOptimizationZip(optimisationDownloadRef)
      showToast('Download started!', 'success')
    } catch (err: any) {
      console.error('Download failed:', err)
      showToast(err?.message || 'Failed to download results archive', 'error')
    }
  }

  // The loaded strategy's id in the sequence its results name it by.
  const loadedStrategyId = isDevModeStrategy
    ? (resolveCustomStrategyId(parsedStatement) ?? strategy_id)
    : (parsedStatement?.id ?? strategy_id)

  /**
   * Why `set` can't be copied into the Properties tab, or null if it can.
   * `owner` is the result the set came from.
   */
  const parameterCopyBlocker = (set: ParameterSet, owner: any, form = readStoredOptimisationForm()): string | null => {
    if (!parsedStatement) return "Load a strategy first"
    if (isResultForAnotherStrategy(owner, { id: loadedStrategyId, devMode: isDevModeStrategy })) {
      return "These results belong to a different strategy than the one loaded"
    }
    if (!form) return "The Properties tab has no parameters for this strategy yet"
    const { applied } = applyParameterSetToForm(form, set, { devMode: isDevModeStrategy, statement: parsedStatement })
    return applied.length === 0 ? "None of these parameters matches a row in the Properties tab" : null
  }

  // Fills the Properties tab's Value column from `set` and opens the tab.
  // Nothing is saved: the user reviews the values, then Save Properties.
  const copyParameterSetToProperties = (set: ParameterSet, label: string, note: string) => {
    const form = readStoredOptimisationForm()
    if (!form) {
      showToast("The Properties tab has no parameters for this strategy yet", 'error')
      return
    }
    const { form: copied, applied, skipped, outOfRange } = applyParameterSetToForm(form, set, {
      devMode: isDevModeStrategy,
      statement: parsedStatement,
    })
    if (applied.length === 0) {
      showToast("None of these parameters matches a row in the Properties tab", 'error')
      return
    }
    setPendingParameterCopy({ form: copied, label, encodings: applied, note })
    setPropertiesFormVersion((v) => v + 1)
    handleTabChange("properties")
    const lines = [
      `${applied.length} parameter${applied.length === 1 ? '' : 's'} copied, ${skipped.length} skipped`,
      ...skipped.map((s) => `Skipped ${s.key}: ${s.reason}`),
      ...outOfRange.map((s) => `${s.key}: ${s.reason}. Widen the range or untick Optimise before saving.`),
    ]
    showToast(lines.join('\n'), skipped.length || outOfRange.length ? 'warning' : 'success')
  }

  // Save Properties PATCHed these roots of the strategy. Run Backtest sends
  // parsedStatement, so it takes them too, as the other save paths do.
  const handlePropertiesSaved = (savedRoots: AppliedEdits) => {
    setPendingParameterCopy(null)
    if (Object.keys(savedRoots).length === 0) return
    const updated = { ...parsedStatement, ...savedRoots }
    setParsedStatement(updated)
    localStorage.setItem("savedStrategy", JSON.stringify(updated))
  }

  /**
   * The winning set of an optimisation. A no-code run's rows are its population
   * in generation order, not ranked (backend task2.py), so the first row is not
   * the best; the run names its winner in optimised_parameters, which a history
   * detail spells optimized_parameters. Failing that, Developer-Mode rows come
   * ranked best first, and otherwise the backend's own pick is the row with the
   * highest objective.
   */
  const bestOptimisationSet = (result: any): ParameterSet => {
    const named = extractParameterSet(result?.optimised_parameters ?? result?.optimized_parameters)
    if (Object.keys(named).length > 0) return named
    const rows: any[] = result?.rows ?? []
    if (rows.length === 0 || isDevModeStrategy) return extractParameterSet(rows[0])
    const objective = typeof result?.objective === 'string' && rows.some((row) => typeof row?.[result.objective] === 'number')
      ? result.objective
      : 'Equity Final [$]'
    let best = rows[0]
    for (const row of rows) {
      if (typeof row?.[objective] === 'number' && !(best?.[objective] >= row[objective])) best = row
    }
    return extractParameterSet(best)
  }

  const renderResultsTable = (rows: any[]) => {
    if (!rows || rows.length === 0) {
      return (
        <div className="flex flex-col items-center justify-center min-h-[300px] py-10">
          <div className="text-gray-400 text-[10px] font-black uppercase tracking-[0.5em]">No optimisation results</div>
          <div className="text-gray-400 text-xs font-bold mt-4 uppercase tracking-[0.3em]">Run an optimisation to populate this table</div>
        </div>
      )
    }
    // A missing value is a bare "-", without its unit. A Bayesian run reports
    // only the objective, so most of its cells are null.
    const fmt = (v: any, prefix = '', suffix = '', key = '') => {
      if (v === undefined || v === null || v === '') return '-'
      const formatted = formatOptimizationValue(v, key)
      return `${prefix}${formatted}${suffix}`
    }

    // A GA of population 100 x 50 generations is 5000 rows; paginate rather
    // than committing all of them to one <table>.
    const totalRows = rows.length
    const totalPages = Math.max(1, Math.ceil(totalRows / OPTIMISATION_ROWS_PAGE_SIZE))
    const currentPage = Math.min(optimisationRowsPage, totalPages)
    const startIdx = (currentPage - 1) * OPTIMISATION_ROWS_PAGE_SIZE
    const endIdx = Math.min(startIdx + OPTIMISATION_ROWS_PAGE_SIZE, totalRows)
    const pageRows = rows.slice(startIdx, endIdx)

    // Read once for every row's copy button.
    const copyForm = readStoredOptimisationForm()
    const bestSet = bestOptimisationSet(optimisationResult)
    // A robust (V2) search's rows also carry its synthetic-market scores.
    const robustColumns = ROBUST_SCORE_COLUMNS.filter((key) => rows.some((row: any) => row && key in row))
    const robustCell = (v: any, key: string) => {
      if (typeof v !== 'number' || !Number.isFinite(v)) return '—'
      return key === 'Synthetic Profitable [%]' ? `${formatOptimizationValue(v, key)}%` : formatOptimizationValue(v, key)
    }

    return (
      <>
      <div className="flex flex-wrap items-center gap-4 mb-2">
        <CopyToDefaultsButton
          label="Copy best set to defaults"
          title="Copy the winning parameter set to the Properties tab's Value column"
          onCopy={() => copyParameterSetToProperties(bestSet, 'the best set of this optimisation', OPTIMISATION_COPY_NOTE)}
          disabledReason={parameterCopyBlocker(bestSet, optimisationResult, copyForm)}
        />
        <span className="text-[10px] text-gray-400 max-w-3xl">{OPTIMISATION_COPY_NOTE}</span>
      </div>
      <table className="min-w-full text-[10px] border-separate border-spacing-y-2">
        <thead>
          <tr className="bg-[#000] text-gray-400 font-black uppercase tracking-widest">
            <th className="px-4 py-3 text-left">Pass</th>
            <th className="px-4 py-3 text-left">Start</th>
            <th className="px-4 py-3 text-left">End</th>
            <th className="px-4 py-3 text-left">Duration</th>
            {robustColumns.map((key) => (
              <th key={key} className="px-4 py-3 text-left text-amber-300 whitespace-nowrap">{key}</th>
            ))}
            <th className="px-4 py-3 text-left">Equity Final [$]</th>
            <th className="px-4 py-3 text-left">Equity Peak [$]</th>
            <th className="px-4 py-3 text-left">Return [%]</th>
            <th className="px-4 py-3 text-left">Return (Ann.) [%]</th>
            <th className="px-4 py-3 text-left">Profit Factor</th>
            <th className="px-4 py-3 text-left">Drawdown %</th>
            <th className="px-4 py-3 text-left">Sharpe</th>
            <th className="px-4 py-3 text-left">Sortino</th>
            <th className="px-4 py-3 text-left">Calmar</th>
            <th className="px-4 py-3 text-left">SQN</th>
            <th className="px-4 py-3 text-left">Win Rate [%]</th>
            <th className="px-4 py-3 text-left">Best Trade [%]</th>
            <th className="px-4 py-3 text-left">Worst Trade [%]</th>
            <th className="px-4 py-3 text-left">Avg. Trade [%]</th>
            <th className="px-4 py-3 text-left">Expectancy [%]</th>
            <th className="px-4 py-3 text-left"># Trades</th>
            <th className="px-4 py-3 text-left">Exposure [%]</th>
            <th className="px-4 py-3 text-left">Generation</th>
            <th className="px-4 py-3 text-left">Inputs</th>
            <th className="sticky right-0 z-10 bg-[#000] border-l border-gray-800 px-4 py-3 text-left">Copy</th>
          </tr>
        </thead>
        <tbody>
          {pageRows.map((row: any, idx: number) => (
            <tr
              key={startIdx + idx}
              className={`bg-[#080A10] text-[#85e1fe] cursor-pointer hover:bg-[#121420] border-l-2 ${selectedOptimisationRow === row ? 'border-[#85e1fe] bg-[#121420]' : 'border-transparent'}`}
              onClick={() => { setSelectedOptimisationRow(row); setOptimisationTab('summary'); }}
            >
              <td className="px-4 py-3 font-black">
                {/* Keyboard way into the row: Enter and Space fire a click, which bubbles to the row's handler. */}
                <button type="button" aria-label={`Open report for result ${startIdx + idx + 1}`} className="underline underline-offset-4">
                  {startIdx + idx + 1}
                </button>
              </td>
              <td className="px-4 py-3 font-mono text-white whitespace-nowrap">{fmt(row['Start'], '', '', 'Start')}</td>
              <td className="px-4 py-3 font-mono text-white whitespace-nowrap">{fmt(row['End'], '', '', 'End')}</td>
              <td className="px-4 py-3 font-mono text-white whitespace-nowrap">{fmt(row['Duration'], '', '', 'Duration')}</td>
              {robustColumns.map((key) => (
                <td key={key} className="px-4 py-3 font-mono text-amber-200">{robustCell(row[key], key)}</td>
              ))}
              <td className="px-4 py-3 font-mono text-white">{fmt(row['Equity Final [$]'], '$', '', 'Equity Final [$]')}</td>
              <td className="px-4 py-3 font-mono text-white">{fmt(row['Equity Peak [$]'], '$', '', 'Equity Peak [$]')}</td>
              <td className="px-4 py-3 font-mono">{fmt(row['Return [%]'], '', '%', 'Return [%]')}</td>
              <td className="px-4 py-3 font-mono">{fmt(row['Return (Ann.) [%]'], '', '%', 'Return (Ann.) [%]')}</td>
              <td className="px-4 py-3 font-mono">{fmt(row['Profit Factor'], '', '', 'Profit Factor')}</td>
              <td className="px-4 py-3 font-mono text-red-500">{fmt(row['Max. Drawdown [%]'], '', '%', 'Max. Drawdown [%]')}</td>
              <td className="px-4 py-3 font-mono text-white">{fmt(row['Sharpe Ratio'], '', '', 'Sharpe Ratio')}</td>
              <td className="px-4 py-3 font-mono text-white">{fmt(row['Sortino Ratio'], '', '', 'Sortino Ratio')}</td>
              <td className="px-4 py-3 font-mono text-white">{fmt(row['Calmar Ratio'], '', '', 'Calmar Ratio')}</td>
              <td className="px-4 py-3 font-mono text-white">{fmt(row['SQN'], '', '', 'SQN')}</td>
              <td className="px-4 py-3 font-mono text-white">{fmt(row['Win Rate [%]'], '', '%', 'Win Rate [%]')}</td>
              <td className="px-4 py-3 font-mono text-green-400">{fmt(row['Best Trade [%]'], '', '%', 'Best Trade [%]')}</td>
              <td className="px-4 py-3 font-mono text-red-400">{fmt(row['Worst Trade [%]'], '', '%', 'Worst Trade [%]')}</td>
              <td className="px-4 py-3 font-mono text-white">{fmt(row['Avg. Trade [%]'], '', '%', 'Avg. Trade [%]')}</td>
              <td className="px-4 py-3 font-mono text-white">{fmt(row['Expectancy [%]'], '', '%', 'Expectancy [%]')}</td>
              <td className="px-4 py-3 font-mono text-white">{fmt(row['# Trades'], '', '', '# Trades')}</td>
              <td className="px-4 py-3 font-mono text-white">{fmt(row['Exposure Time [%]'], '', '%', 'Exposure Time [%]')}</td>
              <td className="px-4 py-3 font-mono text-white">{fmt(row['generation'], '', '', 'generation')}</td>
              <td className="px-4 py-3 max-w-[250px] truncate text-gray-400" title={JSON.stringify(row)}>
                {Object.entries(row)
                  .filter(([k]) => k.startsWith('param_'))
                  .map(([k, v]) => `${k}: ${formatOptimizationValue(v, k)}`)
                  .join(', ') || Object.keys(row)
                    .filter(key => !STANDARD_STAT_COLUMNS.has(key) && !ROBUST_SCORE_COLUMNS.includes(key))
                    .map(key => `${key}=${formatOptimizationValue(row[key], key)}`)
                    .join(', ')}
              </td>
              {/* Pinned, so the copy button shows without scrolling the wide table. */}
              <td className="sticky right-0 z-10 bg-inherit border-l border-gray-800 px-4 py-3 text-right">
                <div className="flex items-center justify-end gap-2">
                  {(() => {
                    const pass = startIdx + idx + 1
                    const set = extractParameterSet(row)
                    return (
                      <CopyToDefaultsButton
                        label="Copy"
                        title={`Copy pass #${pass} to the Properties tab's Value column`}
                        onCopy={() => copyParameterSetToProperties(set, `optimisation pass #${pass}`, OPTIMISATION_COPY_NOTE)}
                        disabledReason={parameterCopyBlocker(set, optimisationResult, copyForm)}
                      />
                    )
                  })()}
                  <button className="text-gray-400 hover:text-white transition-colors">
                    <Maximize2 className="w-3 h-3" />
                  </button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="flex items-center justify-between mt-3 text-[10px] font-black uppercase tracking-widest">
        <span className="text-gray-400">
          Showing {startIdx + 1}–{endIdx} of {totalRows}
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setOptimisationRowsPage((p) => Math.max(1, p - 1))}
            disabled={currentPage === 1}
            className="px-3 py-1.5 rounded-full bg-[#141721] hover:bg-[#1f2335] border border-gray-700 text-gray-300 tracking-widest transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            Prev
          </button>
          <span className="text-gray-400">
            Page {currentPage} of {totalPages}
          </span>
          <button
            type="button"
            onClick={() => setOptimisationRowsPage((p) => Math.min(totalPages, p + 1))}
            disabled={currentPage === totalPages}
            className="px-3 py-1.5 rounded-full bg-[#141721] hover:bg-[#1f2335] border border-gray-700 text-gray-300 tracking-widest transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            Next
          </button>
        </div>
      </div>
      </>
    )
  }

  /**
   * Optimisation visuals for the Graph tab: backend scatter first, then the
   * locally-rendered convergence and parameter heatmap plots.
   */
  const renderOptimisationGraphs = () => {
    const scatterHtml = optimisationResult?.scatterHtml || plotHeatmapHtml
    const convergenceHtml = generateConvergencePlotHTML(optimisationResult?.convergenceRows || [])
    const heatmapHtml = generateHeatmapPlotHTML(optimisationResult?.heatmapRows || [])

    if (!scatterHtml && !convergenceHtml && !heatmapHtml) {
      return (
        <div className="flex flex-col items-center justify-center min-h-[400px] py-10">
          <div className="text-gray-400 text-[10px] font-black uppercase tracking-[0.5em]">No plots for this run</div>
          <div className="text-gray-400 text-xs font-bold mt-4 uppercase tracking-[0.3em]">
            This optimisation produced no plot data
          </div>
        </div>
      )
    }

    const frame = (title: string, html: string, height: string) => (
      <div className="space-y-4">
        <h3 className="text-[10px] font-black text-gray-400 uppercase tracking-[0.4em]">{title}</h3>
        <div className="w-full bg-[#000] border border-gray-900 rounded-lg overflow-hidden">
          <iframe
            title={title}
            className="w-full"
            style={{ height, border: 'none', backgroundColor: '#0e1018' }}
            srcDoc={html}
          />
        </div>
      </div>
    )

    return (
      <div className="p-6 space-y-10">
        {scatterHtml && frame('Scatter Plot', scatterHtml, '450px')}
        {convergenceHtml && frame('Convergence Plot', convergenceHtml, '400px')}
        {heatmapHtml && frame('Parameter Optimisation Heatmap', heatmapHtml, '400px')}
      </div>
    )
  }

  /**
   * Compact download bar so the run's artefacts are reachable without leaving
   * the page. Sourced from /api/optimization-files/, which only advertises
   * files the download route can actually serve.
   */
  const renderOptimisationDownloads = () => {
    // Nothing to offer: stay quiet rather than showing an empty/failed bar.
    if (!optimisationDownloadRef || optimisationFiles.length === 0) return null

    return (
      <div className="flex flex-wrap items-center gap-2 pb-6 border-b border-gray-900">
        <span className="text-[9px] font-black text-gray-400 uppercase tracking-[0.4em] mr-2">Files</span>
        {optimisationFiles.map((file: any) => (
          <button
            key={file.path}
            type="button"
            onClick={() => handleOptimisationFileDownload(file.path)}
            disabled={pendingOptimisationDownload === file.path}
            className="px-3 py-1.5 rounded-full bg-[#141721] hover:bg-[#1f2335] border border-gray-700 text-gray-300 text-[10px] font-semibold transition-colors disabled:opacity-40"
            title={file.path}
          >
            {pendingOptimisationDownload === file.path ? 'Downloading…' : file.name}
          </button>
        ))}
        <button
          type="button"
          onClick={handleOptimisationZipDownload}
          className="px-3 py-1.5 rounded-full bg-[#85e1fe] text-black text-[10px] font-black uppercase tracking-widest hover:bg-[#6bcae2] transition-colors"
        >
          Download all (ZIP)
        </button>
      </div>
    )
  }

  // Estimated/actual cost, total time and start of the loaded optimisation.
  // Cloud loads attach the job's timing; a local result row carries its own.
  const renderRunCostSummary = () => optimisationResult
    ? <RunCostSummary timing={optimisationResult.runTiming ?? runCostTimingFromLocal(optimisationResult)} />
    : null

  /**
   * Optimisation history for this strategy, shown under the Results tab the
   * same way backtest history sits under Trades. Covers both regular and
   * walk-forward runs; the list labels which is which. Market simulations
   * follow in their own list, since they live on their own endpoint.
   */
  const renderOptimisationHistory = () => (
    <>
    <div>
      <h3 className="text-xs font-black text-gray-400 mb-6 uppercase tracking-[0.4em]">Optimisation History</h3>
      {strategy_id ? (
        <OptimisationHistoryList
          strategyId={strategy_id}
          isCustomStrategy={isDevModeStrategy}
          onSelect={async (id) => {
            try {
              const detail = await getOptimizationResultDetail(id as any)
              setOptimisationResult(normalizeOptimisationResult(detail))
              setShowOptimisationResults(true)
              setOptimisationTab('results')
            } catch (err: any) {
              console.error('Failed to load optimisation result:', err)
              showToast(err?.message || 'Failed to load optimisation result', 'error')
            }
          }}
          onSelectCloudRun={async (jobId) => {
            // A finished cloud run opens here in the Results tab, like a local
            // one. `job_id` keeps the file downloads on this job. A V2 (robust)
            // job opens the same way; its `results.simulation` adds its panels.
            try {
              showCloudOptimisationJob(await getOptimizationJob(jobId as any))
            } catch (err: any) {
              console.error('Failed to load cloud optimisation result:', err)
              showToast(err?.message || 'Failed to load optimisation result', 'error')
            }
          }}
          onSelectWalkForward={(id, throughDroplet) => loadWalkForwardResult(id, { throughDroplet })}
          onSelectRunning={() => {
            setActiveTab("optimisation")
            setOptimisationTab('results')
            if (isOptimisationRunActive || isLoading3) {
              showToast("This run is in progress — see the panel above", 'success')
              return
            }
            // Not currently attached: re-attach if we still hold the run_id.
            const record = readActiveOptimisation()
            if (record?.runId && !optimisationPollerRef.current && !walkForwardPollerRef.current) {
              if (record.kind === 'walk_forward') {
                resumeWalkForwardRun(record.runId)
              } else if (record.kind === 'robust') {
                followRobustOptimisationRun(record.runId, { resumed: true })
              } else {
                resumeOptimisationRun(record.runId)
              }
            } else {
              showToast(
                "This run started elsewhere — its progress can't be followed from this browser",
                'warning',
              )
            }
          }}
          // Refetch whenever a run starts or ends, so a row stops saying
          // "running" as soon as it completes, fails or is cancelled.
          refreshToken={`${isLoading2}-${isLoading3}-${isPollingActive}`}
          activeRun={
            isLoading3
              ? { kind: 'walk_forward' as const }
              : isOptimisationRunActive
                ? { kind: 'regular' as const }
                : null
          }
          isInline={true}
        />
      ) : (
        <p className="text-gray-400 text-[10px] font-black uppercase tracking-widest">
          Save the strategy to view its optimisation history.
        </p>
      )}
    </div>
    {strategy_id && (
      <SimulationHistoryList
        strategyId={simulationStrategyId}
        strategyType={simulationStrategyType}
        onSelect={openSimulationResult}
        onSelectRunning={(runId) => {
          if (isSimulationRunning) {
            showToast("This market simulation is in progress — see the panel above", 'success')
            return
          }
          // A run started earlier (or in another tab): follow it from here.
          if (runId) followSimulationRun(runId)
        }}
        refreshToken={`${isSimulationRunning}`}
        onDeleted={(id) => {
          if (simulationResult?.id === id) setSimulationResult(null)
        }}
      />
    )}
    </>
  )


  return (
    <AuthGuard>
      {/* Transparent overlay during pane resize — keeps mousemove/mouseup
          from being captured by the chart iframe so dragging stays smooth
          and releases reliably. */}
      {isResizingPane && (
        <div
          className="fixed inset-0 z-[9999]"
          style={{ cursor: "row-resize" }}
        />
      )}
      <div className="flex min-h-screen bg-[#121420] text-white">
        <div className="hidden md:block">
          <Sidebar currentPage="home" />
        </div>

        <MobileSidebar currentPage="home" />

        <main className="flex-1 flex flex-col relative ml-[63px] min-w-0 overflow-x-hidden">
          {/* Show PreviousOptimisationView if toggled (legacy full-screen) */}
          {showPreviousOptimisationView ? (
            <PreviousOptimisationView
              optimisationResults={optimizationResults}
              onClose={() => setShowPreviousOptimisationView(false)}
              isFullScreen={true}
            />
          ) : (
            <>
              {/* Top Result Tabs - Static layout, same six tabs regardless of lower mode */}
              <div className="flex bg-[#0a0b12] border-b border-gray-800/50 sticky top-0 z-30 w-full overflow-hidden">
                <div className="grid grid-cols-6 w-full">
                  {(['chart', 'chart_data', 'trades', 'summary', 'results', 'graph'] as const).map(tab => {
                    const active = activeTab === 'optimisation' ? optimisationTab === tab : backtestResultTab === tab
                    return (
                      <button
                        key={tab}
                        className={`py-4 text-center text-[9px] font-black uppercase tracking-[0.2em] transition-all border-b-2 ${active
                          ? 'text-[#85e1fe] bg-[#121420] border-[#85e1fe]'
                          : 'text-gray-400 hover:text-white hover:bg-[#121420] border-transparent'
                          }`}
                        onClick={() => {
                          if (activeTab === 'optimisation') {
                            setOptimisationTab(tab);
                          } else {
                            setBacktestResultTab(tab);
                          }
                        }}
                      >
                        {tab === 'chart_data' ? 'Data' : tab}
                      </button>
                    )
                  })}
                </div>
              </div>
              {/* Result Content Area - Resizable via drag handle below */}
              <div
                className="overflow-y-auto bg-[#000000] border-b border-gray-800/10"
                style={{ height: topPaneHeight }}
              >
                {activeTab === 'optimisation' ? (
                  <div className="w-full min-h-full flex flex-col">
                    {/* Live progress for the run in flight, above the results */}
                    {isOptimisationRunActive && (
                      <div className="px-6 pt-6">
                        {/* A V2 droplet sits in preparing_data for 5 to 8 min while it
                            boots, and can report stale meanwhile; that's expected. */}
                        <OptimisationProgressPanel
                          progress={optimisationProgress}
                          stale={optimisationStale && !(isRobustRunActive && optimisationProgress?.phase === 'preparing_data')}
                          percent={progress2}
                          label={isRobustRunActive ? "Robust optimisation (V2) in progress" : "Optimisation in progress"}
                          onCancel={cancelOptimisation}
                          hint={isRobustRunActive && optimisationProgress?.phase === 'preparing_data'
                            ? 'Starting a cloud server (about 5 to 8 min)…'
                            : null}
                        />
                      </div>
                    )}
                    {isLoading3 && (
                      <div className="px-6 pt-6">
                        <OptimisationProgressPanel
                          progress={walkForwardProgress}
                          stale={walkForwardStale}
                          percent={progress3}
                          label="Walk forward in progress"
                          onCancel={cancelWalkForward}
                        />
                      </div>
                    )}
                    {isSimulationRunning && (
                      <div className="px-6 pt-6">
                        {/* The droplet sits in preparing_data for 5 to 8 min while it
                            boots, and can report stale meanwhile; that's expected. */}
                        <OptimisationProgressPanel
                          progress={simulationProgress}
                          stale={Boolean(simulationProgress?.stale) && simulationProgress?.phase !== 'preparing_data'}
                          percent={Number(simulationProgress?.percent) || 0}
                          label="Market simulation in progress"
                          onCancel={cancelMarketSimulation}
                          hint={simulationProgress?.phase === 'preparing_data'
                            ? 'Starting a cloud server (about 5 to 8 min)…'
                            : null}
                        />
                      </div>
                    )}
                    {(() => {
                      if (simulationResult) {
                        const section = optimisationTab === 'graph' ? 'graph'
                          : optimisationTab === 'results' ? 'results'
                          : null
                        return (
                          <div className="p-6 bg-[#000] text-white space-y-12">
                            {optimisationTab === 'results' && renderOptimisationHistory()}
                            {section === null ? (
                              <div className="min-h-[300px] flex items-center justify-center text-gray-400 text-[10px] font-black uppercase tracking-[0.4em] text-center">
                                Market simulation results are in the Results and Graph tabs
                              </div>
                            ) : (
                              <div>
                                {section === 'results' && (
                                  <h3 className="text-xs font-black text-gray-400 uppercase tracking-[0.4em] mb-8">
                                    Current Results: Market Simulation
                                  </h3>
                                )}
                                <SimulationResultsView result={simulationResult} section={section} />
                              </div>
                            )}
                          </div>
                        );
                      }
                      if (walkForwardResult) {
                        // One view for all three tabs, so its plots and the
                        // cloud job's files load once rather than per tab.
                        const section = optimisationTab === 'graph' ? 'graph'
                          : optimisationTab === 'summary' ? 'report'
                          : optimisationTab === 'results' ? 'results'
                          : null
                        return (
                          <div className="p-6 bg-[#000] text-white space-y-12">
                            {optimisationTab === 'results' && renderOptimisationHistory()}
                            {section === null && (
                              <ComingSoonPanel title={optimisationTab === 'chart' ? 'Chart' : 'Data'} />
                            )}
                            <div className={section === null ? 'hidden' : ''}>
                              {optimisationTab === 'results' && (
                                <h3 className="text-xs font-black text-gray-400 uppercase tracking-[0.4em] mb-8">
                                  Current Results: Walk Forward
                                </h3>
                              )}
                              <WalkForwardResultsView
                                result={walkForwardResult}
                                section={section ?? 'results'}
                                onCopyParameters={copyParameterSetToProperties}
                                copyBlocker={(set) => parameterCopyBlocker(set, walkForwardResult)}
                              />
                            </div>
                          </div>
                        );
                      }
                      if (!optimisationResult) {
                        // History is worth showing before any run has loaded —
                        // it's how the user gets back to an earlier result.
                        if (optimisationTab === 'results') {
                          return (
                            <div className="p-6 bg-[#000] text-white space-y-12">
                              {renderOptimisationHistory()}
                            </div>
                          );
                        }
                        if (isOptimisationRunActive || isLoading3) return null;
                        return (
                          <div className="flex-1 bg-[#0a0b12] flex flex-col items-center justify-center min-h-[400px]">
                            <div className="text-gray-400 text-[10px] font-black uppercase tracking-[0.5em]">No optimization data</div>
                            <div className="text-gray-400 text-xs font-bold mt-4 uppercase tracking-[0.3em]">Configure and run optimization below</div>
                          </div>
                        );
                      }

                      // 2. Tab rendering
                      return (
                        <div className="p-6 bg-[#000] text-white">
                          {/* Save Button */}
                          <div className="flex justify-end mb-6">
                            <button
                              onClick={() => setShowOptimisationResults(false)}
                              className="bg-[#85e1fe] text-black px-4 py-1.5 rounded-md hover:bg-[#6bcae2] font-black uppercase tracking-widest text-[10px] shadow-[0_0_15px_rgba(133,225,254,0.3)] transition-all"
                            >
                              Save results of optimisation
                            </button>
                          </div>

                          {/* Error Box Suppression */}
                          {(() => {
                            const isFatalError = (msg: string) => {
                              if (!msg) return false;
                              const nonFatalKeywords = ['UserWarning', 'Available cash', 'leverage', 'enough for this trade', 'No optimization results found for this generation'];
                              return !nonFatalKeywords.some(kw => msg.includes(kw));
                            };
                            const hasOutput = (optimisationStdout && optimisationStdout.length > 0) || isFatalError(optimisationMessage) || isFatalError(optimisationStderr);
                            const isCompleted = optimizationStatus === "completed";
                            if (!previewRows.length && !isCompleted && hasOutput) {
                              return (
                                <OptimizationErrorDisplay
                                  message={optimisationMessage}
                                  stdout={optimisationStdout}
                                  stderr={optimisationStderr}
                                  className="mb-8"
                                />
                              );
                            }
                            return null;
                          })()}

                          {/* Sub-Tabs Grid */}
                          {optimisationTab === 'results' && (
                            <div className="space-y-12">
                              {renderOptimisationHistory()}
                              <div className="space-y-8">
                                <h3 className="text-xs font-black text-gray-400 uppercase tracking-[0.4em]">
                                  Current Results{optimisationResult?.simulation ? ': Robust Optimisation (Market Simulation V2)' : ''}
                                </h3>
                                {renderRunCostSummary()}
                                {renderOptimisationDownloads()}
                                {optimisationResult?.simulation && (
                                  <RobustOptimisationView
                                    simulation={optimisationResult.simulation}
                                    warnings={optimisationResult.warnings}
                                    section="results"
                                  />
                                )}
                                <OverfittingPanel overfitting={optimisationResult?.overfitting} />
                                <div className="overflow-x-auto">
                                  {renderResultsTable(previewRows)}
                                </div>
                              </div>
                            </div>
                          )}

                          {optimisationTab === 'graph' && optimisationResult?.simulation && (
                            <div className="p-6">
                              <RobustOptimisationView simulation={optimisationResult.simulation} section="graph" />
                            </div>
                          )}
                          {optimisationTab === 'graph' && renderOptimisationGraphs()}

                          {(optimisationTab === 'chart' || optimisationTab === 'chart_data') && (
                            <ComingSoonPanel title={optimisationTab === 'chart' ? 'Chart' : 'Data'} />
                          )}

                          {optimisationTab === 'summary' && (() => {
                            const preview = selectedOptimisationRow || previewRows[0] || null;
                            if (preview) {
                              const pass = previewRows.indexOf(preview) + 1;
                              const previewSet = extractParameterSet(preview);
                              return (
                                <div className="space-y-12">
                                  <h3 className="text-[10px] font-black text-[#85e1fe] text-center uppercase tracking-[0.8em]">Detailed Report</h3>
                                  <div className="flex justify-center">
                                    <CopyToDefaultsButton
                                      label={pass > 0 ? `Copy pass #${pass} to defaults` : 'Copy to defaults'}
                                      title={OPTIMISATION_COPY_NOTE}
                                      onCopy={() => copyParameterSetToProperties(
                                        previewSet,
                                        pass > 0 ? `optimisation pass #${pass}` : 'the selected optimisation pass',
                                        OPTIMISATION_COPY_NOTE,
                                      )}
                                      disabledReason={parameterCopyBlocker(previewSet, optimisationResult)}
                                    />
                                  </div>
                                  <div className="grid grid-cols-1 md:grid-cols-3 gap-12">
                                    <div className="space-y-6">
                                      <h4 className="text-[9px] font-black text-gray-400 uppercase tracking-widest border-b border-gray-900 pb-2">Execution</h4>
                                      {[
                                        ['Start', preview['Start']],
                                        ['End', preview['End']],
                                        ['Duration', preview['Duration']],
                                        ['Exposure %', preview['Exposure Time [%]']],
                                        ['Equity Final', preview['Equity Final [$]']],
                                        ['Equity Peak', preview['Equity Peak [$]']],
                                      ].map(([l, v]) => (
                                        <div key={l} className="flex justify-between text-[11px] border-b border-gray-900/50 py-1">
                                          <span className="text-gray-400 font-medium">{l}</span>
                                          <span className="text-white font-mono">{formatOptimizationValue(v, l)}</span>
                                        </div>
                                      ))}
                                    </div>
                                    <div className="space-y-6">
                                      <h4 className="text-[9px] font-black text-gray-400 uppercase tracking-widest border-b border-gray-900 pb-2">Performance</h4>
                                      {[
                                        ['Sharpe', preview['Sharpe Ratio']],
                                        ['Sortino', preview['Sortino Ratio']],
                                        ['Max DD %', preview['Max. Drawdown [%]']],
                                        ['Return %', preview['Return [%]']],
                                        ['Profit Factor', preview['Profit Factor']],
                                        ['# Trades', preview['# Trades']],
                                      ].map(([l, v]) => (
                                        <div key={l} className="flex justify-between text-[11px] border-b border-gray-900/50 py-1">
                                          <span className="text-gray-400 font-medium">{l}</span>
                                          <span className="text-[#85e1fe] font-mono">{formatOptimizationValue(v, l)}</span>
                                        </div>
                                      ))}
                                    </div>
                                    <div className="space-y-6">
                                      <h4 className="text-[9px] font-black text-gray-400 uppercase tracking-widest border-b border-gray-900 pb-2">Trade Metrics</h4>
                                      {[
                                        ['Win Rate %', preview['Win Rate [%]']],
                                        ['Best Trade %', preview['Best Trade [%]']],
                                        ['Worst Trade %', preview['Worst Trade [%]']],
                                        ['Avg Trade %', preview['Avg. Trade [%]']],
                                        ['Expectancy %', preview['Expectancy [%]']],
                                        ['SQN', preview['SQN']],
                                      ].map(([l, v]) => (
                                        <div key={l} className="flex justify-between text-[11px] border-b border-gray-800/50 py-1">
                                          <span className="text-gray-400 font-medium">{l}</span>
                                          <span className="text-white font-mono">{formatOptimizationValue(v, l)}</span>
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                </div>
                              );
                            }
                            return (
                              <div className="text-center text-gray-400 py-10 uppercase tracking-widest text-[9px]">Select a result pass to view detailed report</div>
                            );
                          })()}

                          {optimisationTab === 'trades' && (
                            <div className="flex flex-col items-center justify-center min-h-[300px] py-10">
                              <div className="text-gray-400 text-[10px] font-black uppercase tracking-[0.5em]">No trades for an optimisation</div>
                              <div className="text-gray-400 text-xs font-bold mt-4 uppercase tracking-[0.3em]">
                                Past runs are listed under the Results tab
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                ) : backtestDetail ? (
                  <div className="w-full">
                    {/* Chart Tab — candle chart from backend (previously labeled "Graph") */}
                    {backtestResultTab === 'chart' && (
                      <div className={`w-full relative group transition-all duration-500 ${isChartExpanded ? 'fixed inset-0 z-[200] bg-black p-10 overflow-auto' : ''}`}>
                        <div className={`bg-[#000000] ${isChartExpanded ? '' : 'p-6'}`}>
                          {plotHtml ? (
                            <div className="relative">
                              <div className="absolute right-4 top-4 z-10 flex gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                                <button
                                  onClick={() => setIsChartExpanded(!isChartExpanded)}
                                  className="bg-[#1A1D2D] border border-gray-700 p-2 rounded hover:bg-gray-800 text-[#85e1fe] transition-all"
                                  title={isChartExpanded ? "Exit Full Page" : "View Full Page"}
                                >
                                  <Maximize2 className="w-4 h-4" />
                                </button>
                                <button
                                  onClick={() => {
                                    const win = window.open('', '_blank');
                                    if (win) {
                                      win.document.write(`<html><body style="margin:0;padding:0;background:#000;">${plotHtml}</body></html>`);
                                      win.document.close();
                                    }
                                  }}
                                  className="bg-[#1A1D2D] border border-gray-700 p-2 rounded hover:bg-gray-800 text-[#85e1fe] transition-all"
                                  title="Open in New Tab"
                                >
                                  <Layout className="w-4 h-4" />
                                </button>
                              </div>
                              <iframe
                                title="Equity Plot"
                                style={{ width: "100%", height: isChartExpanded ? "calc(100vh - 120px)" : "550px", border: "none", backgroundColor: "#000" }}
                                srcDoc={plotHtml}
                              />
                            </div>
                          ) : (
                            <div className="text-center text-gray-400 py-20 font-medium uppercase tracking-widest text-[10px]">Run backtest to view results</div>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Chart Data Tab */}
                    {backtestResultTab === 'chart_data' && (
                      <div className="p-6">
                        {backtestDetail.chart_data && backtestDetail.chart_data.length > 0 ? (
                          (() => {
                            const totalRows = backtestDetail.chart_data.length
                            const totalPages = Math.max(1, Math.ceil(totalRows / CHART_DATA_PAGE_SIZE))
                            const currentPage = Math.min(chartDataPage, totalPages)
                            const startIdx = (currentPage - 1) * CHART_DATA_PAGE_SIZE
                            const endIdx = Math.min(startIdx + CHART_DATA_PAGE_SIZE, totalRows)
                            const pageRows = backtestDetail.chart_data.slice(startIdx, endIdx)
                            return (
                              <>
                                <div className="bg-[#080A10] rounded-lg overflow-hidden border border-gray-800">
                                  <div className="overflow-x-auto max-h-[600px]">
                                    <table className="min-w-full text-[10px]">
                                      <thead className="bg-[#000000] text-gray-400 sticky top-0 uppercase tracking-widest font-black">
                                        <tr>
                                          <th className="px-4 py-3 text-left">#</th>
                                          {Object.keys(backtestDetail.chart_data[0]).map((col) => (
                                            <th key={col} className="px-4 py-3 text-left whitespace-nowrap">{col}</th>
                                          ))}
                                        </tr>
                                      </thead>
                                      <tbody>
                                        {pageRows.map((row: any, i: number) => (
                                          <tr key={startIdx + i} className="border-t border-gray-900 hover:bg-[#121420]">
                                            <td className="px-4 py-2 text-gray-400">{startIdx + i + 1}</td>
                                            {Object.values(row).map((val: any, j: number) => (
                                              <td key={j} className="px-4 py-2 text-white whitespace-nowrap">
                                                {typeof val === 'number' ? val.toFixed(2) : String(val)}
                                              </td>
                                            ))}
                                          </tr>
                                        ))}
                                      </tbody>
                                    </table>
                                  </div>
                                </div>
                                <div className="flex items-center justify-between mt-3 text-[10px] font-black uppercase tracking-widest">
                                  <span className="text-gray-400">
                                    Showing {startIdx + 1}–{endIdx} of {totalRows}
                                  </span>
                                  <div className="flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() => setChartDataPage((p) => Math.max(1, p - 1))}
                                      disabled={currentPage === 1}
                                      className="px-3 py-1.5 rounded-full bg-[#141721] hover:bg-[#1f2335] border border-gray-700 text-gray-300 tracking-widest transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                                    >
                                      Prev
                                    </button>
                                    <span className="text-gray-400">
                                      Page {currentPage} of {totalPages}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => setChartDataPage((p) => Math.min(totalPages, p + 1))}
                                      disabled={currentPage === totalPages}
                                      className="px-3 py-1.5 rounded-full bg-[#141721] hover:bg-[#1f2335] border border-gray-700 text-gray-300 tracking-widest transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                                    >
                                      Next
                                    </button>
                                  </div>
                                </div>
                              </>
                            )
                          })()
                        ) : (
                          <div className="text-center text-gray-400 py-20 font-bold uppercase tracking-widest text-xs">No chart data available</div>
                        )}
                      </div>
                    )}

                    {/* Trades Tab with History */}
                    {backtestResultTab === 'trades' && (
                      <div className="p-6 space-y-12">
                        {/* History Section - Only Backtest History here */}
                        <div>
                          <h3 className="text-xs font-black text-gray-400 mb-6 uppercase tracking-[0.4em]">Backtest History</h3>
                          <BacktestHistoryList
                            strategyId={strategy_id || ''}
                            isCustomStrategy={isDevModeStrategy}
                            onSelect={loadBacktestResult}
                            isInline={true}
                          />
                        </div>

                        {/* Current Results Section */}
                        <div>
                          <h3 className="text-xs font-black text-gray-400 mb-6 uppercase tracking-[0.4em]">Current Trades</h3>
                          {backtestDetail.trades_data && backtestDetail.trades_data.length > 0 ? (
                            (() => {
                              // Balance is a running sum, so it is built over every trade
                              // before paging, not per page.
                              const tradeRows = toTradeRows(backtestDetail.trades_data, backtestDetail.final_equity)
                              const totalTrades = tradeRows.length
                              const totalPages = Math.max(1, Math.ceil(totalTrades / TRADES_PAGE_SIZE))
                              const currentPage = Math.min(tradesPage, totalPages)
                              const startIdx = (currentPage - 1) * TRADES_PAGE_SIZE
                              const endIdx = Math.min(startIdx + TRADES_PAGE_SIZE, totalTrades)
                              const pageTrades = tradeRows.slice(startIdx, endIdx)
                              return (
                                <>
                                  <div className="bg-[#080A10] rounded-lg overflow-hidden border border-gray-800">
                                    <div className="overflow-x-auto max-h-[500px]">
                                      <table className="min-w-full text-[10px]">
                                        <thead className="bg-[#000000] text-gray-400 sticky top-0 uppercase tracking-widest font-black">
                                          <tr>
                                            <th className="px-4 py-3 text-left">#</th>
                                            <th className="px-4 py-3 text-left">Side</th>
                                            <th className="px-4 py-3 text-left">Entry Time</th>
                                            <th className="px-4 py-3 text-left">Exit Time</th>
                                            <th className="px-4 py-3 text-left">Size</th>
                                            <th className="px-4 py-3 text-left">Entry Price</th>
                                            <th className="px-4 py-3 text-left">Exit Price</th>
                                            <th className="px-4 py-3 text-left">Profit</th>
                                            <th className="px-4 py-3 text-left">Return</th>
                                            <th className="px-4 py-3 text-left">Balance</th>
                                          </tr>
                                        </thead>
                                        <tbody>
                                          {pageTrades.map((trade, index) => (
                                            <tr key={startIdx + index} className="border-t border-gray-900 hover:bg-[#121420]">
                                              <td className="px-4 py-3 text-white">{startIdx + index + 1}</td>
                                              <td className={`px-4 py-3 font-semibold ${trade.side === 'Sell' ? 'text-red-400' : 'text-green-400'}`}>{trade.side ?? 'N/A'}</td>
                                              <td className="px-4 py-3 text-white">{trade.entryTime ?? 'N/A'}</td>
                                              <td className="px-4 py-3 text-white">{trade.exitTime ?? 'N/A'}</td>
                                              <td className="px-4 py-3 text-white">{trade.size ?? 'N/A'}</td>
                                              <td className="px-4 py-3 text-white">{trade.entryPrice != null ? trade.entryPrice.toFixed(5) : 'N/A'}</td>
                                              <td className="px-4 py-3 text-white">{trade.exitPrice != null ? trade.exitPrice.toFixed(5) : 'N/A'}</td>
                                              <td className={`px-4 py-3 font-semibold ${(trade.pnl ?? 0) >= 0 ? 'text-green-500' : 'text-red-500'}`}>
                                                {trade.pnl != null ? `$${trade.pnl.toFixed(2)}` : 'N/A'}
                                              </td>
                                              <td className={`px-4 py-3 ${(trade.returnPct ?? 0) >= 0 ? 'text-green-500' : 'text-red-500'}`}>
                                                {trade.returnPct != null ? `${trade.returnPct.toFixed(2)}%` : 'N/A'}
                                              </td>
                                              <td className="px-4 py-3 text-white">{trade.balance != null ? `$${trade.balance.toFixed(2)}` : 'N/A'}</td>
                                            </tr>
                                          ))}
                                        </tbody>
                                      </table>
                                    </div>
                                  </div>
                                  <div className="flex items-center justify-between mt-3 text-[10px] font-black uppercase tracking-widest">
                                    <span className="text-gray-400">
                                      Showing {startIdx + 1}–{endIdx} of {totalTrades}
                                    </span>
                                    <div className="flex items-center gap-2">
                                      <button
                                        type="button"
                                        onClick={() => setTradesPage((p) => Math.max(1, p - 1))}
                                        disabled={currentPage === 1}
                                        className="px-3 py-1.5 rounded-full bg-[#141721] hover:bg-[#1f2335] border border-gray-700 text-gray-300 tracking-widest transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                                      >
                                        Prev
                                      </button>
                                      <span className="text-gray-400">
                                        Page {currentPage} of {totalPages}
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => setTradesPage((p) => Math.min(totalPages, p + 1))}
                                        disabled={currentPage === totalPages}
                                        className="px-3 py-1.5 rounded-full bg-[#141721] hover:bg-[#1f2335] border border-gray-700 text-gray-300 tracking-widest transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                                      >
                                        Next
                                      </button>
                                    </div>
                                  </div>
                                </>
                              )
                            })()
                          ) : (
                            <div className="text-center text-gray-400 py-20 font-bold uppercase tracking-widest text-xs">No trades data available</div>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Summary Tab */}
                    {backtestResultTab === 'summary' && (
                      <div className="p-6">
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
                          {/* Column 1 */}
                          <div className="space-y-4">
                            <h3 className="text-xs font-black text-gray-400 mb-4 uppercase tracking-widest">General</h3>
                            <div className="space-y-3">
                              <div className="flex justify-between border-b border-gray-900 py-2 text-[11px]">
                                <span className="text-gray-400">Start:</span>
                                <span className="text-white font-medium">{formatDateForResult(backtestDetail.data_start_date)}</span>
                              </div>
                              <div className="flex justify-between border-b border-gray-900 py-2 text-[11px]">
                                <span className="text-gray-400">End:</span>
                                <span className="text-white font-medium">{formatDateForResult(backtestDetail.data_end_date)}</span>
                              </div>
                              <div className="flex justify-between border-b border-gray-900 py-2 text-[11px]">
                                <span className="text-gray-400">Return (%):</span>
                                <span className={`font-bold ${(backtestDetail.return_percent || 0) >= 0 ? 'text-green-500' : 'text-red-500'}`}>
                                  {backtestDetail.return_percent != null ? backtestDetail.return_percent.toFixed(4) : 'N/A'}%
                                </span>
                              </div>
                              <div className="flex justify-between border-b border-gray-900 py-2 text-[11px]">
                                <span className="text-gray-400">Return (Ann.) (%):</span>
                                <span className="text-white font-medium">{fmtStat(backtestDetail.return_ann_percent, 2, '%')}</span>
                              </div>
                              <div className="flex justify-between border-b border-gray-900 py-2 text-[11px]">
                                <span className="text-gray-400">Buy &amp; Hold (%):</span>
                                <span className="text-white font-medium">{fmtStat(backtestDetail.buy_hold_return_percent, 2, '%')}</span>
                              </div>
                              <div className="flex justify-between border-b border-gray-900 py-2 text-[11px]">
                                <span className="text-gray-400">Exposure (%):</span>
                                <span className="text-white font-medium">{fmtStat(backtestDetail.exposure_time_percent, 2, '%')}</span>
                              </div>
                            </div>
                          </div>
                          {/* Column 2 */}
                          <div className="space-y-4">
                            <h3 className="text-xs font-black text-gray-400 mb-4 uppercase tracking-widest">Risk/Reward</h3>
                            <div className="space-y-3">
                              <div className="flex justify-between border-b border-gray-900 py-2 text-[11px]">
                                <span className="text-gray-400">Sharpe Ratio:</span>
                                <span className="text-white font-medium">{backtestDetail.sharpe_ratio != null ? backtestDetail.sharpe_ratio.toFixed(4) : 'N/A'}</span>
                              </div>
                              <div className="flex justify-between border-b border-gray-900 py-2 text-[11px]">
                                <span className="text-gray-400">Max DD (%):</span>
                                <span className="text-red-500 font-bold">{backtestDetail.max_drawdown_percent != null ? backtestDetail.max_drawdown_percent.toFixed(4) : 'N/A'}%</span>
                              </div>
                              <div className="flex justify-between border-b border-gray-900 py-2 text-[11px]">
                                <span className="text-gray-400">Win Rate (%):</span>
                                <span className="text-white font-medium">{backtestDetail.win_rate_percent != null ? backtestDetail.win_rate_percent.toFixed(2) : 'N/A'}%</span>
                              </div>
                              <div className="flex justify-between border-b border-gray-900 py-2 text-[11px]">
                                <span className="text-gray-400">Sortino:</span>
                                <span className="text-white font-medium">{fmtStat(backtestDetail.sortino_ratio)}</span>
                              </div>
                              <div className="flex justify-between border-b border-gray-900 py-2 text-[11px]">
                                <span className="text-gray-400">Calmar:</span>
                                <span className="text-white font-medium">{fmtStat(backtestDetail.calmar_ratio)}</span>
                              </div>
                              <div className="flex justify-between border-b border-gray-900 py-2 text-[11px]">
                                <span className="text-gray-400">Volatility (Ann.) (%):</span>
                                <span className="text-white font-medium">{fmtStat(backtestDetail.volatility_ann_percent, 2, '%')}</span>
                              </div>
                              <div className="flex justify-between border-b border-gray-900 py-2 text-[11px]">
                                <span className="text-gray-400">Profit Factor:</span>
                                <span className="text-white font-medium">{fmtStat(backtestDetail.profit_factor)}</span>
                              </div>
                              <div className="flex justify-between border-b border-gray-900 py-2 text-[11px]">
                                <span className="text-gray-400">SQN:</span>
                                <span className="text-white font-medium">{fmtStat(backtestDetail.sqn)}</span>
                              </div>
                            </div>
                          </div>
                          {/* Column 3 */}
                          <div className="space-y-4">
                            <h3 className="text-xs font-black text-gray-400 mb-4 uppercase tracking-widest">Strategy</h3>
                            <div className="space-y-3">
                              <div className="flex justify-between border-b border-gray-900 py-2 text-[11px]">
                                <span className="text-gray-400">Trades:</span>
                                <span className="text-white font-medium">{backtestDetail.num_trades ?? 'N/A'}</span>
                              </div>
                              <div className="flex justify-between border-b border-gray-900 py-2 text-[11px]">
                                <span className="text-gray-400">Final Equity:</span>
                                <span className="text-white font-medium">${backtestDetail.final_equity != null ? backtestDetail.final_equity.toFixed(2) : 'N/A'}</span>
                              </div>
                              <div className="flex justify-between border-b border-gray-900 py-2 text-[11px]">
                                <span className="text-gray-400">Equity Peak:</span>
                                <span className="text-white font-medium">${backtestDetail.equity_peak != null ? Number(backtestDetail.equity_peak).toFixed(2) : 'N/A'}</span>
                              </div>
                              <div className="flex justify-between border-b border-gray-900 py-2 text-[11px]">
                                <span className="text-gray-400">Best Trade (%):</span>
                                <span className="text-white font-medium">{fmtStat(backtestDetail.best_trade_percent, 2, '%')}</span>
                              </div>
                              <div className="flex justify-between border-b border-gray-900 py-2 text-[11px]">
                                <span className="text-gray-400">Worst Trade (%):</span>
                                <span className="text-white font-medium">{fmtStat(backtestDetail.worst_trade_percent, 2, '%')}</span>
                              </div>
                              <div className="flex justify-between border-b border-gray-900 py-2 text-[11px]">
                                <span className="text-gray-400">Avg Trade (%):</span>
                                <span className="text-white font-medium">{fmtStat(backtestDetail.avg_trade_percent, 2, '%')}</span>
                              </div>
                              <div className="flex justify-between border-b border-gray-900 py-2 text-[11px]">
                                <span className="text-gray-400">Expectancy (%):</span>
                                <span className="text-white font-medium">{fmtStat(backtestDetail.expectancy_percent, 2, '%')}</span>
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* Extended MT5-style statistics (rendered only when summary_stats is present) */}
                        <BacktestSummaryStats stats={backtestDetail.summary_stats} />
                      </div>
                    )}

                    {/* Results Tab — same optimisation results table as in optimisation mode */}
                    {backtestResultTab === 'results' && (
                      <div className="p-6 bg-[#000] text-white space-y-12">
                        {renderOptimisationHistory()}
                        {optimisationResult && (
                          <div className="space-y-8">
                            <h3 className="text-xs font-black text-gray-400 uppercase tracking-[0.4em]">Current Results</h3>
                            {renderRunCostSummary()}
                            {renderOptimisationDownloads()}
                            <div className="overflow-x-auto">
                              {renderResultsTable(previewRows)}
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Graph Tab — optimisation visuals and other unique feedback land here */}
                    {backtestResultTab === 'graph' && renderOptimisationGraphs()}
                  </div>
                ) : backtestResultTab === 'trades' ? (
                  <div className="w-full bg-[#000000] p-6">
                    <h3 className="text-xs font-black text-gray-400 mb-4 uppercase tracking-[0.4em]">Backtest History</h3>
                    {strategy_id ? (
                      <BacktestHistoryList
                        strategyId={strategy_id}
                        isCustomStrategy={isDevModeStrategy}
                        onSelect={loadBacktestResult}
                        isInline={true}
                      />
                    ) : (
                      <p className="text-gray-400 text-[10px] font-black uppercase tracking-widest">
                        Save the strategy to view its backtest history.
                      </p>
                    )}
                  </div>
                ) : backtestResultTab === 'results' || backtestResultTab === 'graph' ? (
                  // Optimisation output is independent of a backtest having run,
                  // so show it here too rather than the placeholder.
                  backtestResultTab === 'results' ? (
                    <div className="w-full p-6 bg-[#000] text-white space-y-12">
                      {renderOptimisationHistory()}
                      {optimisationResult && (
                        <div className="space-y-8">
                          <h3 className="text-xs font-black text-gray-400 uppercase tracking-[0.4em]">Current Results</h3>
                          {renderRunCostSummary()}
                          {renderOptimisationDownloads()}
                          <div className="overflow-x-auto">
                            {renderResultsTable(previewRows)}
                          </div>
                        </div>
                      )}
                    </div>
                  ) : optimisationResult ? (
                    <div className="w-full">{renderOptimisationGraphs()}</div>
                  ) : (
                    <div className="w-full h-[400px] bg-[#000000] flex items-center justify-center">
                      <p className="text-gray-400 font-black uppercase tracking-[0.3em] text-[15px]">Run an optimisation from the bottom panel to view detailed results</p>
                    </div>
                  )
                ) : (
                  <div className="w-full h-[400px] bg-[#000000] flex items-center justify-center">
                    <p className="text-gray-400 font-black uppercase tracking-[0.3em] text-[15px]">Run a backtest from the bottom panel to view detailed results</p>
                  </div>
                )}
              </div>


              {/* Drag handle to resize upper results panel */}
              <div
                role="separator"
                aria-orientation="horizontal"
                aria-label="Resize results panel"
                onMouseDown={(e) => {
                  e.preventDefault()
                  setIsResizingPane(true)
                }}
                className={`group relative h-2 w-full cursor-row-resize bg-[#0a0b12] hover:bg-[#161927] transition-colors ${isResizingPane ? "bg-[#161927]" : ""}`}
              >
                <div className={`absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 h-1 w-16 rounded-full transition-colors ${isResizingPane ? "bg-[#85e1fe]" : "bg-gray-700 group-hover:bg-[#85e1fe]"}`} />
              </div>

              {/* Bottom Navigation Tabs - Sticky above footer */}
              <div className="flex bg-[#0a0b12] border-y border-gray-800 sticky bottom-[90px] z-40 w-full overflow-hidden">
                <div className="grid grid-cols-4 w-full">
                  {["strategy", "backtest", "optimisation", "properties"].map((tab) => (
                    <button
                      key={tab}
                      className={`py-4 text-center text-[13px] font-black uppercase tracking-widest transition-all border-t-2 ${activeTab === tab ? "bg-[#121420] text-[#85e1fe] border-[#85e1fe]" : "bg-[#0a0b12] text-gray-400 hover:text-gray-300 hover:bg-[#161927] border-transparent"
                        }`}
                      onClick={() => handleTabChange(tab)}
                    >
                      {tab}
                    </button>
                  ))}
                </div>
              </div>

              {/* Content area with overflow to allow scrolling */}
              <div className="flex-1 overflow-y-auto pb-[160px] bg-[#000000]">
                {/* Back Button - Sticky */}
                {strategy_id && (
                  <div className="sticky top-4 z-50 w-fit ml-5 mt-4 md:ml-10">
                    <button
                      onClick={() => {
                        // Return to the editor the strategy belongs to (ANY-308):
                        // custom strategies reopen Developer Mode, regular
                        // strategies the no-code builder.
                        const isCustom =
                          parsedStatement?.is_custom_strategy ||
                          localStorage.getItem("is_custom_strategy") === "true"
                        if (isCustom) {
                          router.push(`/strategy-builder?mode=developer&custom=${strategy_id}`)
                        } else {
                          router.push(`/strategy-builder/${strategy_id}`)
                        }
                      }}
                      className="flex items-center gap-2 bg-[#1A1D2D] hover:bg-[#2B2E38] text-white px-4 py-2 rounded-full transition-colors border border-gray-700 shadow-lg"
                      title="Back to Strategy Editor"
                    >
                      <ArrowLeft className="w-4 h-4" />
                      <span className="hidden sm:inline">Back to Editor</span>
                    </button>
                  </div>
                )}
                {activeTab === "strategy" && (
                  <div className="p-6 space-y-6">
                    {/* Data Source Toggle */}
                    <div className="bg-black border border-gray-700 rounded-lg p-4">
                      <h3 className="text-lg font-semibold text-white mb-4">Data Source</h3>
                      <div className="flex items-center space-x-4">
                        <label className="flex items-center space-x-2 cursor-pointer">
                          <input
                            type="radio"
                            name="dataSource"
                            checked={useMetaAPI}
                            onChange={() => setUseMetaAPI(true)}
                            className="w-4 h-4 text-blue-600 bg-gray-100 border-gray-300 focus:ring-blue-500"
                          />
                          <span className="text-white">MetaAPI (Recommended)</span>
                        </label>
                        <label className="flex items-center space-x-2 cursor-pointer">
                          <input
                            type="radio"
                            name="dataSource"
                            checked={!useMetaAPI}
                            onChange={() => setUseMetaAPI(false)}
                            className="w-4 h-4 text-blue-600 bg-gray-100 border-gray-300 focus:ring-blue-500"
                          />
                          <span className="text-white">File Upload (Legacy)</span>
                        </label>
                      </div>
                      <p className="text-sm text-gray-400 mt-2">
                        {useMetaAPI
                          ? "Use MetaAPI to fetch real market data automatically"
                          : "Upload CSV files manually for backtesting"
                        }
                      </p>
                    </div>



                    {/* MetaAPI Configuration or File Upload */}
                    {useMetaAPI ? (
                      <div className="space-y-3">
                        <MetaAPIConfig
                          onConfigChange={handleMetaAPIConfigChange}
                          initialConfig={metaAPIConfig || undefined}
                        />

                        {/* Timezone Selector */}
                        <div className="bg-black border border-gray-700 rounded-lg p-4">
                          <label className="block text-white font-medium mb-2">Timezone</label>
                          <select
                            value={timezone}
                            onChange={(e) => {
                              setTimezone(e.target.value)
                              // Update TradingSession immediately when timezone changes
                              if (parsedStatement?.TradingSession) {
                                const updated = {
                                  ...parsedStatement,
                                  TradingSession: {
                                    ...parsedStatement.TradingSession,
                                    Timezone: e.target.value
                                  }
                                }
                                setParsedStatement(updated)
                                localStorage.setItem("savedStrategy", JSON.stringify(updated))
                              }
                            }}
                            className="w-full bg-gray-900 border border-gray-600 text-white rounded-md px-3 py-2 focus:outline-none focus:ring-2 focus:ring-[#85e1fe]"
                          >
                            <option value="UTC">UTC</option>
                            <option value="Europe/London">Europe/London</option>
                            <option value="America/New_York">EST (Eastern Standard Time)</option>
                            <option value="Asia/Kolkata">Asia/Kolkata</option>
                          </select>
                          <p className="text-xs text-gray-400 mt-1">
                            Select the timezone for trading session configuration
                          </p>
                        </div>

                        <div className="flex gap-3">
                        </div>
                      </div>
                    ) : (
                      <StrategyTab
                        requiredTimeframes={requiredTimeframes}
                        slotAssignments={slotAssignments}
                        fileInputRef={fileInputRef}
                        handleFileChange={handleFileChange}
                        onSlotUpload={handleSlotUploadClick}
                        onSlotDrop={handleSlotDrop}
                        onClearSlot={handleClearSlot}
                      />
                    )}
                  </div>
                )}

                {activeTab === "backtest" && (
                  <BacktestTab
                    dateRange={dateRange}
                    setDateRange={setDateRange}
                    selectedInstruments={selectedInstruments}
                    toggleInstrument={toggleInstrument}
                    instruments={instruments}
                    accountDeposit={accountDeposit}
                    handleAccountDepositChange={handleAccountDepositChange}
                    currency={currency}
                    setCurrency={setCurrency}
                    leverage={leverage}
                    handleLeverageChange={handleLeverageChange}
                    customLeverage={customLeverage}
                    handleCustomLeverageChange={handleCustomLeverageChange}
                    selectedTradingMode={selectedTradingMode}
                    setSelectedTradingMode={setSelectedTradingMode}
                    maxTrades={maxTrades}
                    setMaxTrades={setMaxTrades}
                    saveBacktestSettings={saveBacktestSettings}
                    isSaving={isSaving}
                    lot={lot}
                    setLot={setLot}
                    commission={commission}
                    setCommission={setCommission}
                    positionSize={positionSize}
                    setPositionSize={setPositionSize}
                    assetType={assetType}
                    setAssetType={setAssetType}
                    isDevMode={isDevModeStrategy}
                    showTradesSummary={showTradesSummary}
                    onShowTradesSummary={() => setShowTradesSummary(true)}
                    initialTradingSession={parsedStatement?.TradingSession}
                    timezone={timezone}
                    tradeTiming={(() => {
                      const e = parsedStatement?.entry_at
                      const x = parsedStatement?.exit_at
                      const valid = (v: any) => v === "bar close" || v === "tick"
                      if (!valid(e) || !valid(x)) return { entry_at: "bar close", exit_at: "bar close" }
                      const out: any = { entry_at: e, exit_at: x }
                      if ((e === "tick" || x === "tick") && parsedStatement?.execution_timeframe) {
                        out.execution_timeframe = parsedStatement.execution_timeframe
                      }
                      return out
                    })()}
                    onTradeTimingSave={(settings) => {
                      try {
                        const usesTick = settings.entry_at === "tick" || settings.exit_at === "tick"
                        const next: any = {
                          ...(parsedStatement || {}),
                          entry_at: settings.entry_at,
                          exit_at: settings.exit_at,
                        }
                        if (usesTick && settings.execution_timeframe) {
                          next.execution_timeframe = settings.execution_timeframe
                        } else {
                          delete next.execution_timeframe
                        }
                        setParsedStatement(next)
                        localStorage.setItem("savedStrategy", JSON.stringify(next))
                        // The per-id fallback covers no-code strategies, whose
                        // backend may strip these fields. A Developer-Mode id is
                        // from another sequence: writing it here would hand this
                        // timing to the no-code strategy with the same id.
                        if (strategy_id && !isDevModeStrategy) {
                          const fallback: any = {
                            entry_at: settings.entry_at,
                            exit_at: settings.exit_at,
                          }
                          if (usesTick && settings.execution_timeframe) {
                            fallback.execution_timeframe = settings.execution_timeframe
                          }
                          localStorage.setItem(
                            `trade_timing_${strategy_id}`,
                            JSON.stringify(fallback)
                          )
                        }
                        showToast('Trade Execution Timing saved')
                      } catch (e) {
                        console.error('Failed to save trade execution timing:', e)
                      }
                    }}
                    onTradingSessionSave={(session) => {
                      try {
                        // Ensure timezone from state is included in the session
                        const sessionWithTimezone = {
                          ...session,
                          Timezone: timezone
                        }
                        const updated = { ...(parsedStatement || {}), TradingSession: sessionWithTimezone }
                        setParsedStatement(updated)
                        localStorage.setItem("savedStrategy", JSON.stringify(updated))
                        showToast('Trading Session saved')
                      } catch (e) {
                        console.error('Failed to save TradingSession:', e)
                      }
                    }}
                  />
                )}

                {activeTab === "optimisation" && (
                  <>
                    <OptimisationTab
                      isLimitationsCollapsed={isLimitationsCollapsed}
                      setIsLimitationsCollapsed={setIsLimitationsCollapsed}
                      setShowAdvancedSettingsModal={setShowAdvancedSettingsModal}
                      populationSize={populationSize} // Pass advanced settings props
                      setPopulationSize={setPopulationSize}
                      generations={generations}
                      setGenerations={setGenerations}
                      mutationRate={mutationRate}
                      setMutationRate={setMutationRate}
                      tournamentSize={tournamentSize}
                      setTournamentSize={setTournamentSize}
                      selectedMaximiseOption={selectedMaximiseOption} // New prop
                      setSelectedMaximiseOption={setSelectedMaximiseOption} // New prop
                      saveOptimisationInput={saveOptimisationInput} // API function for saving
                      parsedStatement={parsedStatement} // Strategy statement for API calls
                      walkForwardEnabled={walkForwardEnabled}
                      setWalkForwardEnabled={setWalkForwardEnabled}
                      marketSimV2Enabled={marketSimV2Enabled}
                      setMarketSimV2Enabled={setMarketSimV2Enabled}
                    />
                  </>
                )}

                {activeTab === "properties" && (
                  <PropertiesTab
                    key={propertiesFormVersion}
                    parsedStatement={parsedStatement}
                    saveOptimisationInput={saveOptimisationInput}
                    pendingCopy={pendingParameterCopy}
                    onDiscardCopy={() => {
                      setPendingParameterCopy(null)
                      setPropertiesFormVersion((v) => v + 1)
                    }}
                    onSaved={handlePropertiesSaved}
                  />
                )}
              </div>

              {/* File Upload Success Modal */}
              {/* Blocking dialog shown ONLY on a failed/invalid upload. */}
              {uploadError && (
                <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
                  <div className="bg-[#f5f5f5] rounded-lg shadow-lg w-full max-w-md p-6">
                    <div className="flex justify-between items-center mb-4">
                      <h2 className="text-2xl font-bold text-black">Upload Error</h2>
                      <button onClick={() => setUploadError(null)} className="text-gray-500 hover:text-gray-700">
                        <X className="w-6 h-6" />
                      </button>
                    </div>

                    <div className="flex flex-col items-center py-6">
                      <div className="w-24 h-24 bg-red-500 rounded-full flex items-center justify-center mb-6">
                        <svg width="48" height="48" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                          <path
                            d="M6 18L18 6M6 6l12 12"
                            stroke="white"
                            strokeWidth="3"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                      </div>

                      <p className="text-black text-center">{uploadError}</p>
                    </div>

                    <button
                      onClick={() => setUploadError(null)}
                      className="w-full bg-[#85e1fe] hover:bg-[#6bcae2] text-black rounded-md py-2 font-medium"
                    >
                      OK
                    </button>
                  </div>
                </div>
              )}

              {/* Loading Modal */}

              {isChartExpanded && (
                <div className="fixed inset-0 bg-black bg-opacity-50 z-40" onClick={toggleChartExpansion} />
              )}

              {/* Advanced Settings Modal */}
              {showAdvancedSettingsModal && (
                <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
                  <AdvancedSettingsModalContent
                    populationSize={populationSize}
                    setPopulationSize={setPopulationSize}
                    generations={generations}
                    setGenerations={setGenerations}
                    mutationRate={mutationRate}
                    setMutationRate={setMutationRate}
                    tournamentSize={tournamentSize}
                    setTournamentSize={setTournamentSize}
                    onClose={() => setShowAdvancedSettingsModal(false)}
                    onSave={handleSaveAdvancedSettings}
                  />
                </div>
              )}

              {/* Optimization History Modal */}
              {showOptimizationHistory && (
                <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
                  <div className="bg-[#1A1D2D] rounded-lg shadow-lg w-full max-w-6xl max-h-[80vh] overflow-hidden">
                    <div className="flex justify-between items-center p-6 border-b border-gray-700">
                      <h2 className="text-2xl font-bold text-white">Optimization History</h2>
                      <button
                        onClick={() => setShowOptimizationHistory(false)}
                        className="text-gray-400 hover:text-white"
                      >
                        <X className="w-6 h-6" />
                      </button>
                    </div>

                    <div className="p-6 overflow-y-auto max-h-[60vh]">
                      {optimizationResults.length === 0 ? (
                        <div className="text-center text-gray-400 py-8">
                          No optimization results found
                        </div>
                      ) : (
                        <div className="space-y-4">
                          {optimizationResults.map((result) => (
                            <div key={result.id} className="bg-[#141721] rounded-lg p-4 border border-gray-700">
                              <div className="flex justify-between items-start mb-4">
                                <div>
                                  <h3 className="text-lg font-semibold text-white">
                                    Optimization #{result.id}
                                  </h3>
                                  <p className="text-gray-400 text-sm">
                                    Algorithm: {result.algorithm}
                                  </p>
                                  <p className="text-gray-400 text-sm">
                                    Date: {new Date(result.optimization_date).toLocaleDateString()}
                                  </p>
                                </div>
                                <div className="flex items-center gap-2">
                                  <span className={`px-3 py-1 rounded-full text-xs font-bold ${result.status === "completed" ? "bg-green-500 text-white" :
                                    result.status === "running" ? "bg-yellow-500 text-black" :
                                      result.status === "failed" ? "bg-red-500 text-white" :
                                        "bg-gray-500 text-white"
                                    }`}>
                                    {result.status}
                                  </span>
                                  <button
                                    onClick={() => deleteOptimizationResultHandler(result.id)}
                                    className="text-red-400 hover:text-red-300"
                                  >
                                    <X className="w-4 h-4" />
                                  </button>
                                </div>
                              </div>

                              {result.status === "completed" && (
                                <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-4">
                                  <div className="text-center">
                                    <p className="text-gray-400 text-sm">Final Equity</p>
                                    <p className="text-white font-semibold">
                                      ${formatOptimizationNumber(result.final_equity, 2, "N/A")}
                                    </p>
                                  </div>
                                  <div className="text-center">
                                    <p className="text-gray-400 text-sm">Return (Ann.)</p>
                                    <p className="text-white font-semibold text-lg">
                                      {formatOptimizationPercent(result.return_ann_percent, "N/A")}
                                    </p>
                                  </div>
                                  <div className="text-center">
                                    <p className="text-gray-400 text-sm">Win Rate</p>
                                    <p className="text-white font-semibold text-lg">
                                      {formatOptimizationPercent(result.win_rate_percent, "N/A")}
                                    </p>
                                  </div>
                                  <div className="text-center">
                                    <p className="text-gray-400 text-sm">Max Drawdown</p>
                                    <p className="text-white font-semibold text-lg">
                                      {formatOptimizationPercent(result.max_drawdown_percent, "N/A")}
                                    </p>
                                  </div>
                                </div>
                              )}

                              <div className="flex gap-2">
                                <button
                                  onClick={() => viewOptimizationResult(result.id)}
                                  className="bg-[#85e1fe] text-black px-4 py-2 rounded-md hover:bg-[#6bcae2] text-sm"
                                >
                                  View Details
                                </button>
                                {result.status === "completed" && (
                                  <button
                                    onClick={() => {
                                      // Load this result into the main view
                                      setOptimisationResult(normalizeOptimisationResult(result))
                                      setShowOptimisationResults(true)
                                      setShowOptimizationHistory(false)
                                    }}
                                    className="bg-gray-600 text-white px-4 py-2 rounded-md hover:bg-gray-700 text-sm"
                                  >
                                    Load Result
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Optimization Result Details Modal */}
              {selectedOptimizationResult && (
                <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
                  <div className="bg-[#1A1D2D] rounded-lg shadow-lg w-full max-w-4xl max-h-[80vh] overflow-hidden">
                    <div className="flex justify-between items-center p-6 border-b border-gray-700">
                      <h2 className="text-2xl font-bold text-white">
                        Optimization Result Details
                      </h2>
                      <button
                        onClick={() => setSelectedOptimizationResult(null)}
                        className="text-gray-400 hover:text-white"
                      >
                        <X className="w-6 h-6" />
                      </button>
                    </div>

                    <div className="p-6 overflow-y-auto max-h-[60vh]">
                      <div className="grid grid-cols-2 md:grid-cols-3 gap-6 mb-6">
                        <div className="text-center">
                          <p className="text-gray-400 text-sm">Final Equity</p>
                          <p className="text-white font-semibold text-lg">
                            ${formatOptimizationNumber(selectedOptimizationResult.final_equity, 2, "N/A")}
                          </p>
                        </div>
                        <div className="text-center">
                          <p className="text-gray-400 text-sm">Return (Ann.)</p>
                          <p className="text-white font-semibold text-lg">
                            {formatOptimizationPercent(selectedOptimizationResult.return_ann_percent, "N/A")}
                          </p>
                        </div>
                        <div className="text-center">
                          <p className="text-gray-400 text-sm">Win Rate</p>
                          <p className="text-white font-semibold text-lg">
                            {formatOptimizationPercent(selectedOptimizationResult.win_rate_percent, "N/A")}
                          </p>
                        </div>
                        <div className="text-center">
                          <p className="text-gray-400 text-sm">Max Drawdown</p>
                          <p className="text-white font-semibold text-lg">
                            {formatOptimizationPercent(selectedOptimizationResult.max_drawdown_percent, "N/A")}
                          </p>
                        </div>
                        <div className="text-center">
                          <p className="text-gray-400 text-sm">Sharpe Ratio</p>
                          <p className="text-white font-semibold text-lg">
                            {formatOptimizationNumber(selectedOptimizationResult.sharpe_ratio, 2, "N/A")}
                          </p>
                        </div>
                        <div className="text-center">
                          <p className="text-gray-400 text-sm">Number of Trades</p>
                          <p className="text-white font-semibold text-lg">
                            {formatOptimizationValue(selectedOptimizationResult.num_trades, 'num_trades', "N/A")}
                          </p>
                        </div>
                      </div>

                      {selectedOptimizationResult.optimized_parameters && (
                        <div className="mb-6">
                          <h3 className="text-lg font-semibold text-white mb-3">Optimized Parameters</h3>
                          <div className="bg-[#141721] rounded-lg p-4">
                            <pre className="text-sm text-gray-300 whitespace-pre-wrap">
                              {JSON.stringify(selectedOptimizationResult.optimized_parameters, null, 2)}
                            </pre>
                          </div>
                        </div>
                      )}

                      {selectedOptimizationResult.trades_plot_html && (
                        <div className="mb-6">
                          <h3 className="text-lg font-semibold text-white mb-3">Trades Plot</h3>
                          <iframe
                            title="Trades Plot"
                            style={{ width: "100%", height: "400px", border: "none", backgroundColor: "#f8f8f8" }}
                            srcDoc={selectedOptimizationResult.trades_plot_html}
                          />
                        </div>
                      )}

                      {selectedOptimizationResult.heatmap_plot_html && (
                        <div className="mb-6">
                          <h3 className="text-lg font-semibold text-white mb-3">Heatmap Plot</h3>
                          <iframe
                            title="Heatmap Plot"
                            style={{ width: "100%", height: "400px", border: "none", backgroundColor: "#f8f8f8" }}
                            srcDoc={selectedOptimizationResult.heatmap_plot_html}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Walk Forward Optimization Results Modal */}
              {showWalkForwardOptimizationResults && (
                <WalkForwardOptimizationResults
                  results={walkForwardOptimizationResults}
                  onClose={() => setShowWalkForwardOptimizationResults(false)}
                  onViewDetail={(result) => viewWalkForwardOptimizationResult(result.id)}
                  onDelete={(id) => deleteWalkForwardOptimizationResultHandler(id)}
                  onLoadResult={(result) => {
                    setSelectedWalkForwardResult(result);
                    setShowWalkForwardOptimizationResults(false);
                    // Optionally display result in main view
                    if (result.trades_plot_html) {
                      setPlotHtml(result.trades_plot_html);
                    }
                    if (result.heatmap_plot_html) {
                      setPlotHeatmapHtml(result.heatmap_plot_html);
                    }
                  }}
                />
              )}

              {/* Walk Forward Optimization Details Modal */}
              {walkForwardDetailResult && (
                <WalkForwardOptimisationView
                  result={walkForwardDetailResult}
                  onClose={() => setWalkForwardDetailResult(null)}
                  isFullScreen={true}
                />
              )}

              {/* Custom Strategy Backtest Results Modal */}
              {showCustomStrategyBacktestResults && customStrategyBacktestResult && (
                <CustomStrategyBacktestResults
                  result={customStrategyBacktestResult}
                  onClose={() => {
                    setShowCustomStrategyBacktestResults(false)
                    setCustomStrategyBacktestResult(null)
                  }}
                  onViewFullResults={() => {
                    setShowCustomStrategyBacktestResults(false)
                    router.push('/custom-backtest-results')
                  }}
                />
              )}

              {/* Optimization Cost Dialog */}
              <OptimizationCostDialog
                isOpen={showCostDialog}
                onClose={() => setShowCostDialog(false)}
                onConfirm={handleCostConfirmation}
                optimizationType={optimizationType}
                fetchWalkForwardEstimate={
                  optimizationType === 'walk_forward' ? fetchWalkForwardEstimateForDialog : undefined
                }
              />
              <WalkForwardConfirmDialog
                isOpen={Boolean(longRunConfirm)}
                errorMessage={longRunConfirm?.message || ""}
                estimate={longRunConfirm?.estimate ?? null}
                isSubmitting={isConfirmingLongRun}
                onCancel={() => {
                  if (!isConfirmingLongRun) setLongRunConfirm(null)
                }}
                onConfirm={async () => {
                  if (!longRunConfirm) return
                  const confirmAction = longRunConfirm.onConfirm
                  setIsConfirmingLongRun(true)
                  try {
                    await confirmAction()
                  } finally {
                    setIsConfirmingLongRun(false)
                  }
                }}
              />
              <OptimizationCostDialog
                isOpen={showRobustCostDialog}
                onClose={() => setShowRobustCostDialog(false)}
                onConfirm={handleRobustCostConfirmation}
                optimizationType="robust"
                notes={[
                  ...(isDevModeStrategy ? [] : ["Runs the saved strategy: unsaved edits are not included. Save first if you changed it."]),
                ]}
              />
              <OptimizationCostDialog
                isOpen={showSimulationCostDialog}
                onClose={() => setShowSimulationCostDialog(false)}
                onConfirm={handleSimulationCostConfirmation}
                optimizationType="simulation"
              />

              {/* Optimization Job Creation Loading Modal */}
              {isCreatingOptimizationJob && (
                <div className="fixed inset-0 bg-black bg-opacity-75 flex items-center justify-center z-50">
                  <div className="bg-[#1A1D2D] rounded-lg shadow-lg p-8 max-w-md w-full">
                    <div className="flex flex-col items-center">
                      {/* Spinner */}
                      <LoadingSpinner size={64} className="mb-6" />

                      {/* Loading Text */}
                      <h3 className="text-xl font-semibold text-white mb-2">
                        Creating Optimization Job
                      </h3>
                      <p className="text-gray-400 text-center">
                        {optimizationType === 'walk_forward'
                          ? 'Setting up walk forward optimization with droplets...'
                          : 'Setting up regular optimization with droplets...'}
                      </p>
                      <p className="text-sm text-gray-400 text-center mt-2">
                        Please wait, this may take a few moments
                      </p>
                      <button
                        onClick={cancelOptimisation}
                        className="mt-6 px-6 py-2 bg-red-600 hover:bg-red-700 text-white rounded-full font-medium transition-colors"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Backtest History Modal */}
              {showBacktestHistory && (
                <BacktestHistoryList
                  strategyId={strategy_id || ''}
                  isCustomStrategy={isDevModeStrategy}
                  onClose={() => setShowBacktestHistory(false)}
                  onSelect={loadBacktestResult}
                />
              )}

              {/* Walk Forward Droplet Results Modal */}
              {/* A walk-forward job opens in the Results / Graph / Summary tabs instead. */}
              {dropletJobResults && dropletJobResults.results && dropletJobResults.optimization_type !== 'walk_forward' && (
                <div className="fixed inset-0 bg-black bg-opacity-75 flex items-center justify-center z-50">
                  <div className="bg-[#1A1D2D] rounded-lg shadow-lg w-full max-w-5xl max-h-[90vh] overflow-hidden">
                    <div className="flex justify-between items-center p-6 border-b border-gray-700">
                      <div>
                        <h2 className="text-2xl font-bold text-white">{dropletJobResults.strategy_name}</h2>
                        <p className="text-gray-400 text-sm mt-1">{dropletJobResults.type}</p>
                      </div>
                      <button
                        onClick={() => setDropletJobResults(null)}
                        className="text-gray-400 hover:text-white"
                      >
                        <X className="w-6 h-6" />
                      </button>
                    </div>

                    <div className="p-6 overflow-y-auto max-h-[75vh]">
                      {/* Hypothesis Testing Results */}
                      <div className="mb-6">
                        <h3 className="text-lg font-semibold text-white mb-4">Hypothesis Testing</h3>
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                          <div className="bg-[#141721] rounded-lg p-4">
                            <p className="text-gray-400 text-sm">Z-Statistic</p>
                            <p className="text-white font-semibold text-lg">
                              {formatOptimizationValue(dropletJobResults.results.z_statistic, 'z_statistic')}
                            </p>
                          </div>
                          <div className="bg-[#141721] rounded-lg p-4">
                            <p className="text-gray-400 text-sm">P-Value</p>
                            <p className="text-white font-semibold text-lg">
                              {formatOptimizationValue(dropletJobResults.results.p_value, 'p_value')}
                            </p>
                          </div>
                          <div className="bg-[#141721] rounded-lg p-4">
                            <p className="text-gray-400 text-sm">Avg Validation Return</p>
                            <p className={`font-semibold text-lg ${(dropletJobResults.results.avg_validation_return || 0) > 0 ? 'text-green-500' : 'text-red-500'
                              }`}>
                              {formatOptimizationPercent(dropletJobResults.results.avg_validation_return, 'N/A')}
                            </p>
                          </div>
                          <div className="bg-[#141721] rounded-lg p-4">
                            <p className="text-gray-400 text-sm">Decision</p>
                            {/* The verdict reads the sign: significant can mean reliably losing. */}
                            <p className={`font-semibold text-sm ${/unprofitable/i.test(dropletJobResults.results.hypothesis_decision || '')
                              ? 'text-red-500'
                              : /significantly profitable/i.test(dropletJobResults.results.hypothesis_decision || '') ? 'text-green-500' : 'text-yellow-500'
                              }`}>
                              {dropletJobResults.results.hypothesis_decision || 'No decision available'}
                            </p>
                          </div>
                        </div>

                        <div className="mt-4 bg-[#141721] rounded-lg p-4">
                          <p className="text-gray-400 text-sm mb-2">Hypothesis Decision:</p>
                          <p className="text-white text-sm">
                            {dropletJobResults.results.hypothesis_decision || 'No decision available'}
                          </p>
                        </div>
                      </div>

                      {/* Plot Files Information */}
                      {dropletJobResults.results.plot_files && (
                        <div className="mb-6">
                          <h3 className="text-lg font-semibold text-white mb-4">
                            Plot Files ({Object.keys(dropletJobResults.results.plot_files).length} available)
                          </h3>
                          <div className="grid grid-cols-1 gap-3">
                            {Object.entries(dropletJobResults.results.plot_files).map(([type, info]: [string, any]) => (
                              <div
                                key={type}
                                className="bg-[#141721] rounded-lg p-4 flex justify-between items-center"
                              >
                                <div>
                                  <p className="text-white font-semibold">
                                    {type.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase())}
                                  </p>
                                  <p className="text-gray-400 text-sm">{info.filename}</p>
                                </div>
                                <div className="text-right">
                                  <p className="text-[#85e1fe] font-semibold">
                                    {(info.size / 1024 / 1024).toFixed(2)} MB
                                  </p>
                                  <p className="text-gray-400 text-xs">
                                    {info.available ? '✅ Available' : '❌ Not available'}
                                  </p>
                                </div>
                              </div>
                            ))}
                          </div>
                          <p className="text-gray-400 text-sm mt-3">
                            ℹ️ Plots were generated on the droplet. Download from output directory: {dropletJobResults.results.output_dir}
                          </p>
                        </div>
                      )}

                      {/* Walk Forward Settings */}
                      {dropletJobResults.job_parameters?.walk_forward_settings && (
                        <div className="mb-6">
                          <h3 className="text-lg font-semibold text-white mb-4">Walk Forward Settings</h3>
                          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                            <div className="bg-[#141721] rounded-lg p-4">
                              <p className="text-gray-400 text-sm">Warmup Bars</p>
                              <p className="text-white font-semibold">
                                {dropletJobResults.job_parameters.walk_forward_settings.warmup_bars}
                              </p>
                            </div>
                            <div className="bg-[#141721] rounded-lg p-4">
                              <p className="text-gray-400 text-sm">Lookback Bars</p>
                              <p className="text-white font-semibold">
                                {dropletJobResults.job_parameters.walk_forward_settings.lookback_bars}
                              </p>
                            </div>
                            <div className="bg-[#141721] rounded-lg p-4">
                              <p className="text-gray-400 text-sm">Validation Bars</p>
                              <p className="text-white font-semibold">
                                {dropletJobResults.job_parameters.walk_forward_settings.validation_bars}
                              </p>
                            </div>
                            <div className="bg-[#141721] rounded-lg p-4">
                              <p className="text-gray-400 text-sm">Anchor</p>
                              <p className="text-white font-semibold">
                                {dropletJobResults.job_parameters.walk_forward_settings.anchor ? 'Yes' : 'No'}
                              </p>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Job Information */}
                      <div className="bg-[#141721] rounded-lg p-4">
                        <h3 className="text-lg font-semibold text-white mb-3">Job Information</h3>
                        <div className="grid grid-cols-2 gap-4">
                          <div className="space-y-2 text-sm">
                            <div className="flex justify-between">
                              <span className="text-gray-400">Job ID:</span>
                              <span className="text-white font-semibold">{dropletJobResults.id}</span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-gray-400">Status:</span>
                              <span className="text-green-500 font-semibold">{dropletJobResults.status}</span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-gray-400">Runtime:</span>
                              <span className="text-white font-semibold">{formatOptimizationNumber(dropletJobResults.runtime_minutes, 2)} min</span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-gray-400">Droplet Size:</span>
                              <span className="text-white font-semibold">{dropletJobResults.droplet_size}</span>
                            </div>
                          </div>
                          <div className="space-y-2 text-sm">
                            <div className="flex justify-between">
                              <span className="text-gray-400">Estimated Cost:</span>
                              <span className="text-white font-semibold">${formatOptimizationNumber(dropletJobResults.estimated_cost, 2)}</span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-gray-400">Actual Cost:</span>
                              <span className="text-green-500 font-semibold">${formatOptimizationNumber(dropletJobResults.actual_cost, 2)}</span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-gray-400">Droplet ID:</span>
                              <span className="text-white font-semibold">{dropletJobResults.droplet_id}</span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-gray-400">Completed At:</span>
                              <span className="text-white font-semibold">
                                {new Date(dropletJobResults.completed_at).toLocaleString()}
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </main>
      </div>

      <footer className="fixed bottom-0 left-[63px] right-0 bg-[#000000] border-t border-gray-900 z-[100] h-[90px] flex items-center shadow-[0_-10px_30px_rgba(0,0,0,0.5)] px-10">
        <div className="absolute top-0 left-0 w-full h-[2px] bg-gray-900 overflow-hidden">
          {(progress > 0 || progress2 > 0 || backtestDetail || optimisationResult || dropletJobResults) && (
            <div
              className="h-full bg-[#00ff9d] shadow-[0_0_10px_rgba(0,255,157,0.8)] transition-all duration-300"
              style={{ width: `${(progress > 0 || progress2 > 0) ? Math.max(progress, progress2) : (backtestDetail || optimisationResult || dropletJobResults) ? 100 : 0}%` }}
            />
          )}
        </div>

        <div className="flex items-center gap-4 w-full">
          {/* Run Backtest - only shown outside optimisation tab */}

          <button
            onClick={isLoading ? () => cancelBacktestRun() : () => handleRunBacktest()}
            className={`flex-1 h-11 border rounded-full transition-all text-sm font-medium ${(activeTab === 'strategy' || activeTab === 'backtest') && !isLoading
              ? "border-[#85e1fe] text-[#85e1fe] bg-[#85e1fe]/10 shadow-[0_0_15px_rgba(133,225,254,0.1)]"
              : "border-white text-white hover:bg-white/10"
              } ${isLoading ? "border-red-500 text-red-500 bg-red-500/10" : ""}`}
          >
            {isLoading ? (
              <span className="flex items-center justify-center gap-2">
                <LoadingSpinner size={16} />
                Cancel Backtest
                {backtestQueue && ` (Queued${backtestQueue.position ? ` #${backtestQueue.position} of ${backtestQueue.length}` : ""})`}
              </span>
            ) : "Run Backtest"}
          </button>

          {/* Run Optimisation: a cloud job, walk-forward when the Optimisation tab's checkbox is on.
              A local run resumed after navigation (isLoading2 without V2, or isLoading3) cancels here. */}
          {(() => {
            const localRunActive = (isLoading2 && !isRobustRunActive) || isLoading3
            return (
              <button
                onClick={
                  isLoading3 ? () => cancelWalkForward()
                    : localRunActive ? () => cancelOptimisation()
                      : () => handleOptimizationWithDroplets(walkForwardEnabled ? 'walk_forward' : 'regular')
                }
                disabled={isCreatingOptimizationJob || isRobustRunActive}
                className={`flex-1 h-11 border rounded-full transition-all text-sm font-medium ${(activeTab === 'optimisation' || activeTab === 'properties') && !isCreatingOptimizationJob && !localRunActive
                  ? "border-[#85e1fe] text-[#85e1fe] bg-[#85e1fe]/10 shadow-[0_0_15px_rgba(133,225,254,0.1)]"
                  : "border-white text-white hover:bg-white/10"
                  } ${isCreatingOptimizationJob ? "border-yellow-500 text-yellow-500 bg-yellow-500/10" : ""} ${localRunActive ? "border-red-500 text-red-500 bg-red-500/10" : ""} disabled:opacity-50`}
              >
                <span className="flex items-center justify-center gap-2">
                  {(isCreatingOptimizationJob || localRunActive) && <LoadingSpinner size={16} />}
                  {isCreatingOptimizationJob ? "Creating Job..."
                    : isLoading3 ? "Cancel Walk Forward"
                      : localRunActive ? "Cancel Optimisation"
                        : walkForwardEnabled ? "Run Optimisation (Walk Forward)" : "Run Optimisation"}
                </span>
              </button>
            )
          })()}
          {/* Run Market-Sim: V1, or V2 (robust optimisation) when the Optimisation tab's checkbox is on */}
          {(() => {
            const simRunActive = isSimulationRunning || isRobustRunActive
            return (
              <button
                onClick={
                  isSimulationRunning ? () => cancelMarketSimulation()
                    : isRobustRunActive ? () => cancelOptimisation()
                      : () => handleRunMarketSim()
                }
                className={`flex-1 h-11 border rounded-full transition-all text-sm font-medium ${(activeTab === 'optimisation' || activeTab === 'properties') && !simRunActive
                  ? "border-purple-400 text-purple-400 bg-purple-400/10 shadow-[0_0_15px_rgba(192,132,252,0.1)]"
                  : "border-white text-white hover:bg-white/10"
                  } ${simRunActive ? "border-red-500 text-red-500 bg-red-500/10" : ""}`}
              >
                {isSimulationRunning ? "Cancel Market-Sim"
                  : isRobustRunActive ? "Cancel Market-Sim (V2)"
                    : marketSimV2Enabled ? "Run Market-Sim (V2)" : "Run Market-Sim"}
              </button>
            )
          })()}
        </div>
      </footer>

      {
        showMetaAPIDebugModal && metaAPIError && metaAPIConfig && (
          <MetaAPIDebugModal
            isOpen={showMetaAPIDebugModal}
            onClose={() => setShowMetaAPIDebugModal(false)}
            error={metaAPIError}
            metaAPIConfig={metaAPIConfig}
          />
        )
      }

      {
        showBacktestHistory && (
          <BacktestHistoryList
            strategyId={strategy_id || ""}
            isCustomStrategy={isDevModeStrategy}
            onClose={() => setShowBacktestHistory(false)}
            onSelect={loadBacktestResult}
          />
        )
      }
    </AuthGuard >
  )
}
