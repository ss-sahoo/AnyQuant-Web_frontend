import { Fetch } from "./usefetch"
import { getApiBase } from "../lib/api-base"

export const checkUserExists = async (userInput) => {
  try {
    const response = await Fetch(`/api/getuserfromuserinput/${userInput}`, {
      method: "GET",
    })

    if (!response.ok) {
      throw new Error("Failed to check user existence")
    }
    return response.json()
  } catch (error) {
    console.error(error)
    throw error
  }
}

// export const createAccount = async (email) => {
//   try {
//     const response = await Fetch('/api/createaccount/', {
//       method: 'POST',
//       body: JSON.stringify({ email }),
//     });

//     if (!response.ok) {
//       throw new Error('Failed to create account');
//     }
//     return response.json();
//   } catch (error) {
//     console.error(error);
//     throw error;
//   }
// };

// AllApiCalls.js

export const createAccount = async ({ username, email, password }) => {
  try {
    const response = await Fetch("/api/createaccount/", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ username, email, password }),
    })

    if (!response.ok) {
      const errData = await response.json()
      throw new Error(errData?.detail || "Failed to create account")
    }

    return response.json()
  } catch (error) {
    console.error("Create Account Error:", error)
    throw error
  }
}

export const sendOtpEmail = async (email) => {
  try {
    const response = await Fetch(`/api/sendotpemail/${email}/`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ email }),
    })

    if (!response.ok) {
      const errData = await response.json()
      throw new Error(errData?.detail || "Failed to send OTP")
    }

    return response.json()
  } catch (error) {
    console.error("Send OTP Error:", error)
    throw error
  }
}

export const verifyOtp = async ({ login_identifier, password }) => {
  try {
    const response = await Fetch(`/api/customtoken/`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ login_identifier, password }),
    })

    if (!response.ok) {
      const errData = await response.json()
      throw new Error(errData?.detail || "OTP verification failed")
    }

    return await response.json() // will return the token or response body
  } catch (error) {
    console.error("OTP Verification Error:", error)
    throw error
  }
}

export const loginUser = async ({ email, password }) => {
  try {
    const response = await Fetch("/api/customtoken/", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        login_identifier: email,
        password: password,
      }),
    })

    if (!response.ok) {
      const err = await response.json()
      throw new Error(err?.detail || "Login failed")
    }

    return await response.json() // { token: "..." }
  } catch (error) {
    console.error("Login Error:", error)
    throw error
  }
}

/**
 * Set a new password. `reset_token` is the `access` token `verifyOtp` returned: it proves
 * the caller owns the mailbox. It is passed here, not stored as the login token.
 */
export const resetPassword = async ({ login_identifier, new_password, reset_token }) => {
  const response = await Fetch("/api/resetpassword/", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${reset_token}`,
    },
    body: JSON.stringify({ login_identifier, new_password }),
  })

  if (!response.ok) {
    const err = await response.json()
    throw new Error(err?.detail || "Failed to reset password")
  }

  return response.json()
}

export const getUserProfile = async (userId) => {

  const response = await Fetch(`/api/profile/${userId}/`, {
    method: "GET",
    headers: {
      "Content-Type": "application/json",

    },
  })

  if (!response.ok) {
    throw new Error("Failed to fetch profile")
  }

  const data = await response.json()
  return data
}

export const updateUserProfile = async (userId, updatedData, profileImage = null, removeImage = false) => {
  // profileImage can be File, null, or undefined
  // removeImage flag indicates user wants to remove the existing image
  const token = localStorage.getItem("auth_token")

  // If profileImage is provided (File object) or removeImage is true, use FormData
  if (profileImage instanceof File || removeImage) {
    const formData = new FormData()

    // Add text fields
    if (updatedData.username) formData.append("username", updatedData.username)
    if (updatedData.email) formData.append("email", updatedData.email)
    if (updatedData.phoneno) formData.append("phoneno", updatedData.phoneno)

    // If removing image, send empty string or null
    // If uploading new image, send the file
    if (removeImage) {
      // Send empty string to indicate removal (backend should handle this)
      formData.append("profile_image", "")
    } else if (profileImage instanceof File) {
      formData.append("profile_image", profileImage)
    }

    const response = await Fetch(`/api/profile/${userId}/`, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${token}`,
        // Don't set Content-Type - browser will set it with boundary for FormData
      },
      body: formData,
    })

    if (!response.ok) {
      throw new Error("Failed to update profile")
    }

    return response.json()
  } else {
    // No image changes, use JSON as before
    const response = await Fetch(`/api/profile/${userId}/`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(updatedData),
    })

    if (!response.ok) {
      throw new Error("Failed to update profile")
    }

    return response.json()
  }
}

export const sendOtp = async (email) => {
  try {
    const response = await Fetch(`/api/sendotpemail/${email}/`, {
      method: "PUT",
      body: JSON.stringify({ email }),
    })

    if (!response.ok) {
      throw new Error("Failed to send OTP")
    }
    return response.json()
  } catch (error) {
    console.error(error)
    throw error
  }
}

// src/api/runBacktest.js or .ts

/**
 * Start a backtest.
 *
 * `strategy_type` is declared explicitly ("no_code" | "dev_mode" | "hybrid");
 * the backend trusts a declared value and only falls back to its own detection
 * for older clients. "dev_mode" additionally requires `custom_strategy_id`.
 *
 * All three types answer 202 `{ status, run_id, strategy_type, components }`;
 * poll GET /api/job-status/<run_id>/ for the result and cancel via
 * POST /api/cancel-backtest/.
 *
 * `start_date`/`end_date` are ISO YYYY-MM-DD and all-or-nothing — a lone bound
 * is a 400. They slice the uploaded file on the dev-mode path and are ignored
 * for no-code CSV uploads.
 *
 * `data_mapping` is dev-mode only: `[{ name, timeframe }]` declaring which data
 * variable the strategy code reads each uploaded file from. The files are
 * keyed by timeframe in this same form body, so a row binds `name` to the file
 * sent under `timeframe`. A no-code statement declares its timeframes on its
 * conditions and needs none of this.
 *
 * `params` is dev-mode only: `{ name: value }`, which the engine sets as class
 * attributes of the strategy. Sent as a JSON string, which the multipart
 * serializer decodes.
 */
export const runBacktest = async ({
  statement,
  files,
  run_id = null,
  strategy_type = null,
  custom_strategy_id = null,
  code = null,
  start_date = null,
  end_date = null,
  generate_plot = null,
  trading_type = null,
  data_mapping = null,
  params = null,
  allow_sample_data = null,
}) => {
  const formData = new FormData()

  if (statement) formData.append("statement", JSON.stringify(statement))
  if (code) formData.append("code", code)
  if (run_id) formData.append("run_id", run_id)
  if (strategy_type) formData.append("strategy_type", strategy_type)
  if (custom_strategy_id != null) formData.append("custom_strategy_id", String(custom_strategy_id))
  if (allow_sample_data != null) formData.append("allow_sample_data", String(allow_sample_data))
  if (data_mapping && data_mapping.length > 0) {
    formData.append("data_mapping", JSON.stringify(data_mapping))
  }
  if (params && Object.keys(params).length > 0) {
    formData.append("params", JSON.stringify(params))
  }
  if (start_date && end_date) {
    formData.append("start_date", start_date)
    formData.append("end_date", end_date)
  }
  if (generate_plot != null) formData.append("generate_plot", String(generate_plot))
  // Flat top-level execution settings (commission, lot_type, position_size,
  // asset_type, margin, initial_equity) — the dev-mode serializer takes them
  // individually rather than as a TradingType object.
  if (trading_type) {
    for (const [key, value] of Object.entries(trading_type)) {
      if (value != null && value !== "") formData.append(key, String(value))
    }
  }

  if (files) {
    for (const [timeframe, file] of Object.entries(files)) {
      formData.append(timeframe, file)
    }
  }

  const response = await Fetch("/api/run-backtest/", {
    method: "POST",
    body: formData,
  })

  if (!response.ok) {
    const error = await response.json()
    throw new Error(error?.error || "Failed to start backtest")
  }

  return response.json()
}

// NOTE: 'Fetch' is a custom wrapper for the browser fetch API, used for consistent error handling and headers.
// If you want to use the native fetch, replace all 'Fetch' with 'fetch'.

// Add this new function for MetaAPI integration
/**
 * See runBacktest above for the strategy_type contract and the type-dependent
 * response shape.
 *
 * @param {Object} strategy
 * @param {string} token
 * @param {string} accountId
 * @param {string} symbol
 * @param {string|null} [run_id]
 * @param {{ strategy_type?: string|null, custom_strategy_id?: number|null, code?: string|null,
 *   start_date?: string|null, end_date?: string|null,
 *   generate_plot?: boolean|null, trading_type?: Object|null,
 *   data_mapping?: Array<{name: string, timeframe: string}>|null,
 *   params?: Object|null, allow_sample_data?: boolean|null }} [options]
 */
export const runBacktestWithMetaAPI = async (
  strategy,
  token,
  accountId,
  symbol,
  run_id = null,
  {
    strategy_type = null,
    custom_strategy_id = null,
    code = null,
    start_date = null,
    end_date = null,
    generate_plot = null,
    trading_type = null,
    data_mapping = null,
    params = null,
    allow_sample_data = null,
  } = {},
) => {
  console.log('🔍 MetaAPI Debug Info:', {
    tokenLength: token?.length || 0,
    accountId: accountId,
    symbol: symbol,
    tokenPrefix: token?.substring(0, 20) + '...',
    hasToken: !!token,
    hasAccountId: !!accountId
  });

  const formData = new FormData();
  if (strategy) formData.append('statement', JSON.stringify(strategy));
  if (code) formData.append('code', code);
  formData.append('metaapi_token', token);
  formData.append('metaapi_account_id', accountId);
  formData.append('symbol', symbol);
  if (run_id) formData.append('run_id', run_id);
  if (strategy_type) formData.append('strategy_type', strategy_type);
  if (custom_strategy_id != null) formData.append('custom_strategy_id', String(custom_strategy_id));
  if (allow_sample_data != null) formData.append('allow_sample_data', String(allow_sample_data));
  // See runBacktest: dev-mode only, binds data variables to timeframes.
  if (data_mapping && data_mapping.length > 0) {
    formData.append('data_mapping', JSON.stringify(data_mapping));
  }
  // See runBacktest: dev-mode only, the strategy's parameter values.
  if (params && Object.keys(params).length > 0) {
    formData.append('params', JSON.stringify(params));
  }
  // All-or-nothing: a lone bound is a 400.
  if (start_date && end_date) {
    formData.append('start_date', start_date);
    formData.append('end_date', end_date);
  }
  if (generate_plot != null) formData.append('generate_plot', String(generate_plot));
  if (trading_type) {
    for (const [key, value] of Object.entries(trading_type)) {
      if (value != null && value !== '') formData.append(key, String(value));
    }
  }

  try {
    const response = await Fetch('/api/run-backtest/', {
      method: 'POST',
      body: formData,
    });

    if (!response.ok) {
      const error = await response.json();
      console.error('🔍 MetaAPI Backend Error:', error);
      throw new Error(error?.error || error?.message || 'Failed to start backtest with MetaAPI');
    }

    const data = await response.json();

    // If backend returned run_id immediately (async mode), return as-is for polling
    // If backend returned full result (sync mode), return as-is for direct use
    return data;
  } catch (error) {
    console.error('🔍 MetaAPI Request Error:', error);
    throw error;
  }
};

// New: Check available timeframes for a symbol via MetaAPI
export const getSymbolTimeframes = async ({ metaapi_token, metaapi_account_id, symbol }) => {
  const response = await Fetch('/api/get-symbol-timeframes/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ metaapi_token, metaapi_account_id, symbol }),
  })

  if (!response.ok) {
    const error = await response.json()
    throw new Error(error?.error || error?.message || 'Failed to check symbol timeframes')
  }
  return response.json()
}

/**
 * Validate a strategy JSON against the backend's authoritative rules. The
 * backend is the single source of truth — do not duplicate rules in JS.
 *
 * @param {object} strategy - The unified strategy payload (the same shape sent
 *   to createStatement / editStrategy).
 * @returns {Promise<{
 *   valid: boolean,
 *   errors: string[],
 *   warnings: string[],
 *   summary: null | {
 *     total_count: number,
 *     optimizable_count: number,
 *     fixed_count: number,
 *     by_category: { indicator: any[], operator: any[], threshold: any[] }
 *   }
 * }>}
 *
 * Throws on network / non-2xx errors so callers can distinguish "endpoint
 * couldn't be reached" from "endpoint replied valid=false".
 */
export const validateStrategy = async (strategy) => {
  // Endpoint accepts POST only (GET returns 405 Method Not Allowed). The
  // contract wraps the strategy JSON in a `statement` field so the engine's
  // assert_statements runs against the same payload shape it sees at init
  // time — sending the strategy as the bare body bypasses the wrapper.
  const response = await Fetch('/api/strategies/validate/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ statement: strategy }),
  })

  if (!response.ok) {
    let body
    try { body = await response.json() } catch { body = null }
    const message = body?.error || body?.detail || body?.message ||
      `Strategy validation request failed (${response.status})`
    const err = new Error(message)
    err.response = { status: response.status, data: body }
    throw err
  }
  return response.json()
}

// New: Validate a strategy against MetaAPI timeframes
export const validateStrategyMetaapi = async ({ statement, metaapi_token, metaapi_account_id, symbol }) => {
  const response = await Fetch('/api/validate-strategy-metaapi/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      statement: JSON.stringify(statement),
      metaapi_token,
      metaapi_account_id,
      symbol,
    }),
  })

  if (!response.ok) {
    const error = await response.json()
    throw new Error(error?.error || error?.message || 'Failed to validate strategy')
  }
  return response.json()
}

// New: Get all broker symbols (optionally filtered)
export const getAllBrokerSymbols = async ({ metaapi_token, metaapi_account_id, filter = undefined }) => {
  const payload = { metaapi_token, metaapi_account_id }
  if (filter) payload.filter = filter

  const response = await Fetch('/api/get-all-broker-symbols/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })

  if (!response.ok) {
    const error = await response.json()
    throw new Error(error?.error || error?.message || 'Failed to fetch broker symbols')
  }
  return response.json()
}

// New: Find symbols with available timeframe(s)
export const findSymbolsWithTimeframe = async ({ metaapi_token, metaapi_account_id, symbol, timeframes }) => {
  const response = await Fetch('/api/find-symbols-with-timeframe/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ metaapi_token, metaapi_account_id, symbol, timeframes }),
  })

  if (!response.ok) {
    const error = await response.json()
    throw new Error(error?.error || error?.message || 'Failed to find symbols with timeframe')
  }
  return response.json()
}

/**
 * Run optimisation (async or sync)
 * @param {Object} params
 * @param {Object} params.statement - The strategy statement
 * @param {Object} [params.files] - The files to upload (required if not using MetaAPI)
 * @param {string|null} [params.strategy_statement_id] - Optional strategy statement ID
 * @param {boolean} [params.wait] - If true, wait for completion and return result in response
 * @param {string|null} [params.metaapi_token] - MetaAPI token (for MetaAPI mode)
 * @param {string|null} [params.metaapi_account_id] - MetaAPI account ID (for MetaAPI mode)
 * @param {string|null} [params.symbol] - Trading symbol (for MetaAPI mode)
 */
export const runOptimisation = async ({
  statement,
  files = null,
  strategy_statement_id = null,
  wait = false,
  metaapi_token = null,
  metaapi_account_id = null,
  symbol = null,
  run_id = null,
}) => {
  // Validate input: either files OR MetaAPI credentials must be provided
  const isMetaAPIMode = metaapi_token && metaapi_account_id && symbol;
  const isFileMode = files && Object.keys(files).length > 0;

  if (!isMetaAPIMode && !isFileMode) {
    throw new Error("Either files or MetaAPI credentials (token, account_id, symbol) must be provided");
  }

  // Debug logging for MetaAPI mode
  if (isMetaAPIMode) {
    console.log('🔍 MetaAPI Optimisation Debug Info:', {
      tokenLength: metaapi_token?.length || 0,
      accountId: metaapi_account_id,
      symbol: symbol,
      tokenPrefix: metaapi_token?.substring(0, 20) + '...',
      hasToken: !!metaapi_token,
      hasAccountId: !!metaapi_account_id
    });
  }

  const formData = new FormData()

  formData.append("statement", JSON.stringify(statement))
  if (run_id) formData.append("run_id", run_id)

  if (strategy_statement_id) {
    formData.append("strategy_statement_id", strategy_statement_id)
  }

  // Attach wait if requested
  if (wait) {
    formData.append("wait", "true")
  }

  if (run_id) {
    formData.append("run_id", String(run_id))
  }
  if (confirm_long_run) {
    formData.append("confirm_long_run", "true")
  }

  // MetaAPI mode: attach MetaAPI credentials
  if (isMetaAPIMode) {
    formData.append("metaapi_token", metaapi_token)
    formData.append("metaapi_account_id", metaapi_account_id)
    formData.append("symbol", symbol)
    console.log('📡 Running optimisation with MetaAPI');
  }

  // File upload mode: attach each file using its timeframe key
  if (isFileMode) {
    for (const [timeframe, file] of Object.entries(files)) {
      formData.append(timeframe, file)
    }
    console.log('📁 Running optimisation with file upload');
  }

  try {
    const response = await Fetch("/api/run-optimisation/", {
      method: "POST",
      body: formData,
    })

    if (!response.ok) {
      const error = await response.json()
      console.error('🔍 Optimisation Backend Error:', error);
      throw new Error(error?.error || "Failed to start optimisation")
    }
    const data = await response.json();
    console.log("✅ Optimisation response:", data);
    return data;
  } catch (err) {
    console.error("❌ Optimisation request failed:", err);
    throw err;
  }
}

export const cancelBacktest = async (runId) => {
  const formData = new FormData()
  formData.append("run_id", runId)
  const authToken = typeof localStorage !== 'undefined' ? localStorage.getItem("auth_token") : null
  const headers = new Headers()
  if (authToken) headers.append("Authorization", `Bearer ${authToken}`)
  const apiBase = getApiBase()
  const response = await fetch(`${apiBase}/api/cancel-backtest/`, { method: "POST", headers, body: formData })
  console.log("📡 cancel-backtest status:", response.status)
  return response.json().catch(() => ({}))
}

export const cancelOptimisationRun = async (runId) => {
  const formData = new FormData()
  formData.append("run_id", runId)
  const authToken = typeof localStorage !== 'undefined' ? localStorage.getItem("auth_token") : null
  const headers = new Headers()
  if (authToken) headers.append("Authorization", `Bearer ${authToken}`)
  console.log("📡 cancel-optimisation →", runId)
  const apiBase = getApiBase()
  const response = await fetch(`${apiBase}/api/cancel-optimisation/`, { method: "POST", headers, body: formData })
  console.log("📡 cancel-optimisation status:", response.status)
  return response.json().catch(() => ({}))
}

// Poll job status until completed/failed/cancelled
// Returns { stop, promise }
// stop() clears the interval AND rejects the promise (call on cancel)
// promise resolves with final data or rejects on failure/cancel
export const pollJobStatus = (runId, { intervalMs = 3000, onStatus } = {}) => {
  let intervalId = null
  let rejectFn = null

  const promise = new Promise((resolve, reject) => {
    rejectFn = reject

    intervalId = setInterval(async () => {
      try {
        const response = await Fetch(`/api/job-status/${runId}/`, { method: "GET" })
        if (!response.ok) {
          clearInterval(intervalId)
          reject(new Error("Failed to poll job status"))
          return
        }
        const data = await response.json()
        if (onStatus) onStatus(data)

        if (data.status === "completed") {
          clearInterval(intervalId)
          resolve(data)
        } else if (data.status === "failed") {
          clearInterval(intervalId)
          // A cloud job reports its failure as error_message; attach the full
          // payload so walk-forward callers can still read `search_result`.
          const err = new Error(data.error || data.error_message || data.message || "Job failed")
          err.data = data
          reject(err)
        } else if (data.status === "cancelled") {
          clearInterval(intervalId)
          reject(new Error("cancelled"))
        }
      } catch (err) {
        clearInterval(intervalId)
        reject(err)
      }
    }, intervalMs)
  })

  const stop = () => {
    if (intervalId) clearInterval(intervalId)
    if (rejectFn) rejectFn(new Error("cancelled"))
  }

  return { promise, stop }
}

// ---------------------------------------------------------------------------
// Market simulation (V1): backtests the strategy on synthetic markets
// calibrated to the uploaded/MetaAPI history. POST answers 202 straight away;
// the run is followed on its own status route, not /api/job-status/.
// ---------------------------------------------------------------------------

const simulationError = async (response, fallback) => {
  const body = await response.json().catch(() => ({}))
  return new Error(body?.error || body?.detail || fallback)
}

/**
 * POST /api/run-simulation/ (multipart). One data source: `files` keyed by
 * timeframe (as a backtest sends them) or the MetaAPI fields. `statement` is
 * the full no-code statement, or the dev-mode settings overrides.
 * Resolves with { status: "started", run_id, simulation_id, execution, strategy_kind }.
 */
export const runSimulation = async ({
  strategy_type,
  strategy_statement_id = null,
  custom_strategy_id = null,
  statement = null,
  files = null,
  metaapi_token = null,
  metaapi_account_id = null,
  symbol = null,
  start_date = null,
  end_date = null,
  n_paths = null,
  seed = null,
  market = null,
}) => {
  const formData = new FormData()
  formData.append("strategy_type", strategy_type)
  // Always a droplet: up to 200 synthetic backtests slow the whole web server.
  // Hard-coded, not a parameter, because the backend runs a request without
  // this field on the web server.
  formData.append("execution", "cloud")
  if (strategy_statement_id != null) formData.append("strategy_statement_id", String(strategy_statement_id))
  if (custom_strategy_id != null) formData.append("custom_strategy_id", String(custom_strategy_id))
  if (statement) formData.append("statement", JSON.stringify(statement))
  if (metaapi_token && metaapi_account_id) {
    formData.append("metaapi_token", metaapi_token)
    formData.append("metaapi_account_id", metaapi_account_id)
    if (symbol) formData.append("symbol", symbol)
    if (start_date && end_date) {
      formData.append("start_date", start_date)
      formData.append("end_date", end_date)
    }
  }
  if (n_paths != null) formData.append("n_paths", String(n_paths))
  if (seed != null) formData.append("seed", String(seed))
  // The synthetic market (lib/market-spec.ts); a spec the engine refuses is a 400.
  if (market) formData.append("market", JSON.stringify(market))
  if (files) {
    for (const [timeframe, file] of Object.entries(files)) {
      formData.append(timeframe, file)
    }
  }

  const response = await Fetch("/api/run-simulation/", { method: "POST", body: formData })
  if (!response.ok) throw await simulationError(response, "Failed to start market simulation")
  return response.json()
}

/**
 * POST /api/run-robust-optimisation/ (multipart): Market Simulation V2. A GA /
 * grid search that ranks every candidate on the real data plus GARCH synthetic
 * paths. Data travels as runSimulation sends it. `statement` is the dev-mode
 * settings overrides only: a no-code cloud run reads the saved strategy and
 * answers 400 to a statement. `optimisation_form` is the search, in the shape
 * a GA cloud job sends.
 * Resolves with 202 { status, run_id, execution, strategy_kind, objective, simulation, poll_url };
 * poll GET /api/job-status/<run_id>/, cancel with cancelOptimisationRun.
 */
export const runRobustOptimisation = async ({
  strategy_type,
  strategy_statement_id = null,
  custom_strategy_id = null,
  statement = null,
  params = null,
  optimisation_form = null,
  files = null,
  metaapi_token = null,
  metaapi_account_id = null,
  symbol = null,
  start_date = null,
  end_date = null,
  alpha = null,
  n_paths = null,
  seed = null,
  zero_drift = null,
  time_budget_seconds = null,
  market = null,
}) => {
  const formData = new FormData()
  formData.append("strategy_type", strategy_type)
  // Always a droplet, as for runSimulation: hard-coded, not a parameter.
  formData.append("execution", "cloud")
  if (strategy_statement_id != null) formData.append("strategy_statement_id", String(strategy_statement_id))
  if (custom_strategy_id != null) formData.append("custom_strategy_id", String(custom_strategy_id))
  if (strategy_type === "dev_mode") {
    if (statement) formData.append("statement", JSON.stringify(statement))
    if (params && Object.keys(params).length > 0) formData.append("params", JSON.stringify(params))
  }
  if (optimisation_form) formData.append("optimisation_form", JSON.stringify(optimisation_form))
  if (metaapi_token && metaapi_account_id) {
    formData.append("metaapi_token", metaapi_token)
    formData.append("metaapi_account_id", metaapi_account_id)
    if (symbol) formData.append("symbol", symbol)
    if (start_date && end_date) {
      formData.append("start_date", start_date)
      formData.append("end_date", end_date)
    }
  }
  if (alpha != null) formData.append("alpha", String(alpha))
  if (n_paths != null) formData.append("n_paths", String(n_paths))
  if (seed != null) formData.append("seed", String(seed))
  if (zero_drift != null) formData.append("zero_drift", zero_drift ? "true" : "false")
  if (time_budget_seconds != null) formData.append("time_budget_seconds", String(time_budget_seconds))
  if (market) formData.append("market", JSON.stringify(market))
  if (files) {
    for (const [timeframe, file] of Object.entries(files)) {
      formData.append(timeframe, file)
    }
  }

  const response = await Fetch("/api/run-robust-optimisation/", { method: "POST", body: formData })
  if (!response.ok) throw await simulationError(response, "Failed to start robust optimisation")
  return response.json()
}

/** GET /api/simulation-status/<run_id>/: { status, simulation_id, progress, error }. */
export const getSimulationStatus = async (runId) => {
  const response = await Fetch(`/api/simulation-status/${runId}/`, { method: "GET" })
  if (!response.ok) throw await simulationError(response, "Failed to get market simulation status")
  return response.json()
}

export const cancelSimulation = async (runId) => {
  const response = await Fetch("/api/cancel-simulation/", {
    method: "POST",
    body: JSON.stringify({ run_id: runId }),
  })
  if (!response.ok) throw await simulationError(response, "Failed to cancel market simulation")
  return response.json()
}

/** GET /api/simulation-results/<simulation_id>/: the full report. */
export const getSimulationResult = async (simulationId) => {
  const response = await Fetch(`/api/simulation-results/${simulationId}/`, { method: "GET" })
  if (!response.ok) throw await simulationError(response, "Failed to get market simulation result")
  return response.json()
}

/**
 * GET /api/simulation-results/: paginated, newest first.
 * @param {{ strategy_type?: string|null, strategy_id?: string|number|null,
 *   page?: number|null, page_size?: number|null }} [params]
 */
export const listSimulationResults = async ({ strategy_type = null, strategy_id = null, page = null, page_size = null } = {}) => {
  const queryParams = new URLSearchParams()
  if (strategy_type) queryParams.append("strategy_type", strategy_type)
  if (strategy_id != null) queryParams.append("strategy_id", String(strategy_id))
  if (page) queryParams.append("page", String(page))
  if (page_size) queryParams.append("page_size", String(page_size))

  const response = await Fetch(`/api/simulation-results/?${queryParams}`, { method: "GET" })
  if (!response.ok) throw await simulationError(response, "Failed to list market simulations")
  return response.json()
}

/** DELETE answers 204 with no body. */
export const deleteSimulationResult = async (simulationId) => {
  const response = await Fetch(`/api/simulation-results/${simulationId}/delete/`, { method: "DELETE" })
  if (!response.ok) throw await simulationError(response, "Failed to delete market simulation")
}

// AllApiCalls.ts
export const createStatement = async ({ statement }) => {
  const payload = {
    ...statement,
    instrument: statement.instrument || "XAU/USD",
  }

  const response = await Fetch("/api/strategies/", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  })

  if (!response.ok) {
    const error = await response.json()
    const errorMessage = error?.error || error?.detail || JSON.stringify(error) || "Failed to create statement"
    throw new Error(errorMessage)
  }

  return response.json()
}



export const fetchStatement = async (page = 1, pageSize = 10, search = "") => {
  const accountId = localStorage.getItem("user_id")
  if (!accountId) throw new Error("Account ID not found")

  let url = `/api/strategies/?page=${page}&page_size=${pageSize}&account=${accountId}`

  // Add search parameter if provided
  if (search && search.trim()) {
    url += `&search=${encodeURIComponent(search.trim())}`
  }

  const response = await Fetch(url, {
    method: "GET",
    headers: {
      "Content-Type": "application/json",
    },
  })

  if (!response.ok) throw new Error("Failed to fetch strategies")

  const data = await response.json()

  return {
    total: data.count,
    next: data.next,
    previous: data.previous,
    strategies: data.results,
  }
}



export const fetchStatementDetail = async (id) => {
  const response = await Fetch(`/api/strategies/${id}/`, {
    method: "GET",
    headers: {
      "Content-Type": "application/json",
    },
  })

  if (!response.ok) {
    const error = await response.json()
    throw new Error(error?.detail || "Failed to fetch statement detail")
  }

  return response.json()
}

export const deleteStatement = async (statement_id) => {
  const response = await Fetch(`/api/strategies/${statement_id}/delete/`, {
    method: "DELETE",
    headers: {
      "Content-Type": "application/json",
    },
  })

  if (!response.ok) {
    const error = await response.json()
    throw new Error(error?.detail || "Failed to delete statement")
  }

  return response.json()
}
export const updateStatement = async (statement_id, updatedData) => {
  const response = await Fetch(`/api/strategies/${statement_id}/`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(updatedData),
  })

  if (!response.ok) {
    const error = await response.json()
    throw new Error(error?.detail || "Failed to update statement")
  }

  return response.json()
}



// API functions for strategy testing

/**
 * Update strategy with new parameters
 * @param {number} strategyId - The ID of the strategy to update
 * @param {number} accountId - The account ID
 * @param {string} side - The trading side (buy/sell)
 * @param {string} saveResult - Whether to save the result
 * @param {string} strID - Strategy ID
 * @param {number} nTradeMax - Maximum number of trades
 * @param {number} margin - Margin value
 * @param {string} lot - Lot size
 * @param {number} cash - Account deposit amount
 * @returns {Promise} - Promise with the API response
 */
export async function updateStrategyTradingType(id, tradingtype, tradingSession = null) {
  try {
    // Create the base trading type object
    const tradingTypeObj = {
      NewTrade: tradingtype.NewTrade,
      commission: tradingtype.commission, // Use dynamic commission from form
      margin: tradingtype.margin,
      lot: tradingtype.lot,
      cash: tradingtype.cash,
      asset_type: tradingtype.asset_type, // Add the asset type
    }

    // Only include nTrade_max if it exists in the tradingtype object
    if (tradingtype.nTrade_max !== undefined) {
      tradingTypeObj.nTrade_max = tradingtype.nTrade_max
    }

    // Create the request body
    const requestBody = {
      TradingType: tradingTypeObj,
    }

    // Add TradingSession if provided
    if (tradingSession) {
      requestBody.TradingSession = tradingSession
    }

    // Debug logging
    console.log("🔍 DEBUG: updateStrategyTradingType request body:", JSON.stringify(requestBody, null, 2))
    console.log("🔍 DEBUG: TradingSession in request body:", requestBody.TradingSession)

    const response = await Fetch(`/api/strategies/${id}/edit/`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(requestBody),
    })

    if (!response.ok) {
      throw new Error(`Failed to update tradingtype: ${response.status}`)
    }

    const responseData = await response.json()
    console.log("🔍 DEBUG: updateStrategyTradingType response:", JSON.stringify(responseData, null, 2))
    return responseData
  } catch (error) {
    console.error("Error updating tradingtype:", error)
    throw error
  }
}


/**
 * Updates a strategy with new name and instrument
 * @param {string} id - The strategy ID to update
 * @param {object} data - The data containing name and instrument
 * @returns {Promise} Promise with the updated strategy data
 */
export async function editStrategy(id, data) {
  try {
    // Debug logging
    console.log("🔍 DEBUG: editStrategy data being sent:", JSON.stringify(data, null, 2))

    const response = await Fetch(`/api/strategies/${id}/edit/`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(data),
    })

    if (!response.ok) {
      const errorData = await response.json()
      const errorMessage = errorData?.error || errorData?.detail || JSON.stringify(errorData) || "Failed to update strategy"
      throw new Error(errorMessage)
    }

    const responseData = await response.json()
    console.log("🔍 DEBUG: editStrategy response:", JSON.stringify(responseData, null, 2))
    return responseData
  } catch (error) {
    console.error("Error updating strategy:", error)
    throw error
  }
}
/**
 * Duplicate an existing strategy with a new name
 * @param {string} id - The strategy ID to duplicate
 * @param {string} newName - The new name for the duplicated strategy
 * @returns {Promise} Promise with the duplicated strategy data
 */
export async function duplicateStrategy(id, newName) {
  try {
    const response = await Fetch(`/api/strategies/${id}/duplicate/`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ name: newName }),
    })

    if (!response.ok) {
      const errorData = await response.json()
      throw new Error(errorData?.error || `Failed to duplicate strategy: ${response.status}`)
    }

    const responseData = await response.json()
    console.log("🔍 DEBUG: duplicateStrategy response:", JSON.stringify(responseData, null, 2))
    return responseData
  } catch (error) {
    console.error("Error duplicating strategy:", error)
    throw error
  }
}

export const changePassword = async (old_password, new_password, user_id) => {

  const response = await Fetch(`/api/change-password/${user_id}/`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",

    },
    body: JSON.stringify({ old_password, new_password }),
  })

  if (!response.ok) {
    throw new Error("Failed to change password")
  }

  return response.json()
}
/**
 * POST /api/delete-account/: permanently delete the signed-in account.
 * A wrong password is a 400, because `Fetch` signs the user out on any 401.
 */
export const deleteAccount = async (password) => {
  const response = await Fetch("/api/delete-account/", {
    method: "POST",
    body: JSON.stringify({ password }),
  })

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}))
    throw new Error(errorData.error || "Failed to delete account")
  }
}

export const saveOptimisationInput = async (jsonSt, ui_data) => {
  const response = await Fetch("/api/optimisation/save/", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ jsonSt, ui_data }),
  });

  if (!response.ok) {
    const errorData = await response.json();
    throw new Error(errorData.error || "Failed to save optimisation input");
  }

  return response.json();
};

// New API functions for optimization results management

export const getOptimisationStatus = async (taskId) => {
  const response = await Fetch(`/api/optimisation-status/${taskId}/`, {
    method: "GET",
    headers: {
      "Content-Type": "application/json",
    },
  });

  if (!response.ok) {
    const errorData = await response.json();
    throw new Error(errorData.error || "Failed to get optimisation status");
  }

  return response.json();
};

export const getOptimizationResults = async (params = {}) => {
  const queryParams = new URLSearchParams();

  if (params.strategy_statement_id) {
    queryParams.append('strategy_statement_id', params.strategy_statement_id);
  }
  if (params.status) {
    queryParams.append('status', params.status);
  }
  if (params.algorithm) {
    queryParams.append('algorithm', params.algorithm);
  }
  if (params.page) {
    queryParams.append('page', params.page);
  }
  if (params.page_size) {
    queryParams.append('page_size', params.page_size);
  }

  const response = await Fetch(`/api/optimization-results/?${queryParams}`, {
    method: "GET",
    headers: {
      "Content-Type": "application/json",
    },
  });

  if (!response.ok) {
    const errorData = await response.json();
    throw new Error(errorData.error || "Failed to get optimization results");
  }

  return response.json();
};

export const getOptimizationResultDetail = async (optimizationId) => {
  const response = await Fetch(`/api/optimization-results/${optimizationId}/`, {
    method: "GET",
    headers: {
      "Content-Type": "application/json",
    },
  });

  if (!response.ok) {
    const errorData = await response.json();
    throw new Error(errorData.error || "Failed to get optimization result detail");
  }

  return response.json();
};

export const deleteOptimizationResult = async (optimizationId) => {
  const response = await Fetch(`/api/optimization-results/${optimizationId}/delete/`, {
    method: "DELETE",
    headers: {
      "Content-Type": "application/json",
    },
  });

  if (!response.ok) {
    const errorData = await response.json();
    throw new Error(errorData.error || "Failed to delete optimization result");
  }

  return response.json();
};

/**
 * @param {number|string} strategyStatementId
 * @param {{ page?: number, page_size?: number, is_custom_strategy?: boolean }} [params]
 *   `is_custom_strategy`: the id is a Developer-Mode strategy's. No-code and
 *   dev-mode ids are separate sequences that collide, and without the flag the
 *   backend reads a colliding id as the no-code strategy.
 */
export const getStrategyOptimizationResults = async (strategyStatementId, params = {}) => {
  const queryParams = new URLSearchParams();

  if (params.page) {
    queryParams.append('page', params.page);
  }
  if (params.page_size) {
    queryParams.append('page_size', params.page_size);
  }
  if (params.is_custom_strategy) {
    queryParams.append('is_custom_strategy', 'true');
  }

  const response = await Fetch(`/api/strategies/${strategyStatementId}/optimization-results/?${queryParams}`, {
    method: "GET",
    headers: {
      "Content-Type": "application/json",
    },
  });

  if (!response.ok) {
    const errorData = await response.json();
    throw new Error(errorData.error || "Failed to get strategy optimization results");
  }

  return response.json();
};

/* ------------------------------------------------------------------ *
 * Optimisation output files
 *
 * Single source of truth for listing and downloading the artefacts an
 * optimisation run leaves behind. Both /optimization-results and the
 * Results tab on /strategy-testing go through these — previously each
 * page hand-rolled its own fetch/blob dance and neither checked the
 * response before saving, so a JSON error body was written to disk as
 * a .csv.
 * ------------------------------------------------------------------ */

// Download endpoints answer with JSON on some failures and plain text on
// others, so read the body once as text and only then try to parse it.
const readDownloadError = async (response, fallback) => {
  try {
    const text = await response.text();
    if (!text) return fallback;
    try {
      const parsed = JSON.parse(text);
      return parsed.error || parsed.detail || parsed.message || fallback;
    } catch {
      return text.slice(0, 200);
    }
  } catch {
    return fallback;
  }
};

// Fetch() turns a 404 into a thrown "Not Found" before the caller ever sees
// the response, which is useless in a toast. Restate it in terms of what the
// user actually asked for.
const fetchOptimizationAsset = async (url, notFoundMessage) => {
  try {
    return await Fetch(url, { method: "GET" });
  } catch (error) {
    if (error?.message === "Not Found") throw new Error(notFoundMessage);
    throw error;
  }
};

const saveBlobToDisk = (blob, filename) => {
  const url = window.URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  window.URL.revokeObjectURL(url);
  document.body.removeChild(anchor);
};

/**
 * List the optimisation artefacts the API can actually serve for a job.
 *
 * Prefer this over the raw `results_output_listing` on the result payload —
 * that is an os.listdir() of the droplet's output directory and advertises
 * plenty of files the download route will not hand back.
 *
 * @param {number|string} jobId - Optimisation job id (or run_id)
 * @returns {Promise<Array<{name: string, path: string, size: number|null}>>}
 */
export const listOptimizationFiles = async (jobId) => {
  if (jobId === null || jobId === undefined || jobId === "") return [];

  const response = await fetchOptimizationAsset(
    `/api/optimization-files/?job_id=${encodeURIComponent(jobId)}`,
    "File listing is not available for this optimisation job.",
  );

  if (!response.ok) {
    throw new Error(await readDownloadError(response, "Failed to list optimisation files"));
  }

  const data = await response.json();
  const entries = Array.isArray(data) ? data : data?.files || data?.results || [];

  return entries
    .map((entry) => {
      if (typeof entry === "string") {
        return { name: entry.split("/").pop() || entry, path: entry, size: null };
      }
      const path = entry?.path || entry?.name || entry?.filename || "";
      return {
        name: entry?.name || entry?.filename || String(path).split("/").pop() || "",
        path,
        size: entry?.size ?? null,
      };
    })
    .filter((entry) => entry.name && entry.path);
};

/**
 * Download a single optimisation artefact.
 *
 * job_id is mandatory: without it the backend falls back to the caller's most
 * recent completed job and happily serves another strategy's file.
 *
 * @param {number|string} jobId - Optimisation job id (or run_id)
 * @param {string} filename - Path/name as reported by listOptimizationFiles()
 */
export const downloadOptimizationFile = async (jobId, filename) => {
  if (!filename) throw new Error("No file specified");
  if (jobId === null || jobId === undefined || jobId === "") {
    throw new Error("Missing optimisation job id — refusing to download, the server would return another run's file.");
  }

  const params = new URLSearchParams({ path: String(filename), job_id: String(jobId) });
  const response = await fetchOptimizationAsset(
    `/api/download-optimization-file/?${params.toString()}`,
    `"${String(filename).split("/").pop()}" is no longer available on the server.`,
  );

  if (!response.ok) {
    throw new Error(await readDownloadError(response, "Failed to download file"));
  }

  saveBlobToDisk(await response.blob(), String(filename).split("/").pop() || "download");
};

/**
 * Download every artefact for a job as a single ZIP.
 *
 * @param {number|string} jobRef - Numeric job id where the payload carries one,
 *   otherwise the run_id (the route tolerates both).
 */
export const downloadOptimizationZip = async (jobRef) => {
  if (jobRef === null || jobRef === undefined || jobRef === "") {
    throw new Error("Missing optimisation job reference — cannot build the archive.");
  }

  const response = await fetchOptimizationAsset(
    `/api/optimization-results/${encodeURIComponent(jobRef)}/download/`,
    "No downloadable archive exists for this optimisation job.",
  );

  if (!response.ok) {
    throw new Error(await readDownloadError(response, "Failed to download results archive"));
  }

  saveBlobToDisk(await response.blob(), `optimization_${jobRef}_results.zip`);
};

// Walk Forward Optimization API functions

/**
 * Run walk forward optimisation (async or sync)
 * @param {Object} params
 * @param {Object} params.statement - The strategy statement
 * @param {Object} [params.files] - The files to upload (required if not using MetaAPI)
 * @param {string|null} [params.strategy_statement_id] - Optional strategy statement ID
 * @param {boolean} [params.wait] - If true, wait for completion and return result in response
 * @param {Object|null} [params.walk_forward_setting] - Walk forward optimization settings
 * @param {string|null} [params.metaapi_token] - MetaAPI token (for MetaAPI mode)
 * @param {string|null} [params.metaapi_account_id] - MetaAPI account ID (for MetaAPI mode)
 * @param {string|null} [params.symbol] - Trading symbol (for MetaAPI mode)
 * @param {string|null} [params.run_id] - Optional run_id (required when confirming a 409 long run)
 * @param {boolean} [params.confirm_long_run] - True after user confirms a 409 long-run warning
 */
export const runWalkForwardOptimisation = async ({
  statement,
  files = null,
  strategy_statement_id = null,
  wait = false,
  walk_forward_setting = null,
  metaapi_token = null,
  metaapi_account_id = null,
  symbol = null,
  // Developer-Mode only, sent the way createOptimizationJob sends them.
  strategy_type = null,
  custom_strategy_id = null,
  optimisation_form = null,
  trading_type = null,
  data_mapping = null,
  start_date = null,
  end_date = null,
  run_id = null,
  confirm_long_run = false,
}) => {
  // Validate input: either files OR MetaAPI credentials must be provided
  const isMetaAPIMode = metaapi_token && metaapi_account_id && symbol;
  const isFileMode = files && Object.keys(files).length > 0;

  if (!isMetaAPIMode && !isFileMode) {
    throw new Error("Either files or MetaAPI credentials (token, account_id, symbol) must be provided");
  }

  // Log the payload being sent
  console.log("🚀 WALK FORWARD OPTIMIZATION PAYLOAD:");
  console.log("📋 Statement:", statement);
  console.log("📁 Files:", isFileMode ? Object.keys(files) : 'N/A (using MetaAPI)');
  console.log("🆔 Strategy Statement ID:", strategy_statement_id);
  console.log("⏳ Wait:", wait);
  console.log("⚙️ Walk Forward Settings:", walk_forward_setting);

  // Debug logging for MetaAPI mode
  if (isMetaAPIMode) {
    console.log('🔍 MetaAPI Walk Forward Optimisation Debug Info:', {
      tokenLength: metaapi_token?.length || 0,
      accountId: metaapi_account_id,
      symbol: symbol,
      tokenPrefix: metaapi_token?.substring(0, 20) + '...',
      hasToken: !!metaapi_token,
      hasAccountId: !!metaapi_account_id
    });
  }

  const formData = new FormData()

  // Attach the statement JSON as a string
  formData.append("statement", JSON.stringify(statement))

  // Attach walk_forward_setting if provided
  if (walk_forward_setting) {
    formData.append("walk_forward_setting", JSON.stringify(walk_forward_setting))
  }

  // Attach strategy statement ID if provided
  if (strategy_statement_id) {
    formData.append("strategy_statement_id", strategy_statement_id)
  }

  if (strategy_type) formData.append("strategy_type", strategy_type)
  if (custom_strategy_id != null) formData.append("custom_strategy_id", String(custom_strategy_id))
  if (optimisation_form) formData.append("optimisation_form", JSON.stringify(optimisation_form))
  if (trading_type) {
    for (const [key, value] of Object.entries(trading_type)) {
      if (value != null && value !== "") formData.append(key, String(value))
    }
  }
  if (data_mapping && data_mapping.length > 0) formData.append("data_mapping", JSON.stringify(data_mapping))
  // All-or-nothing: a lone bound is a 400.
  if (start_date && end_date) {
    formData.append("start_date", start_date)
    formData.append("end_date", end_date)
  }

  // Attach wait if requested
  if (wait) {
    formData.append("wait", "true")
  }

  if (run_id) {
    formData.append("run_id", String(run_id))
  }
  if (confirm_long_run) {
    formData.append("confirm_long_run", "true")
  }

  // MetaAPI mode: attach MetaAPI credentials
  if (isMetaAPIMode) {
    formData.append("metaapi_token", metaapi_token)
    formData.append("metaapi_account_id", metaapi_account_id)
    formData.append("symbol", symbol)
    console.log('📡 Running walk forward optimisation with MetaAPI');
  }

  // File upload mode: attach each file using its timeframe key
  if (isFileMode) {
    for (const [timeframe, file] of Object.entries(files)) {
      formData.append(timeframe, file)
      console.log(`📎 Attached file: ${timeframe} -> ${file.name} (${file.size} bytes)`);
    }
    console.log('📁 Running walk forward optimisation with file upload');
  }

  // Log the FormData contents
  console.log("📦 FormData contents:");
  for (let [key, value] of formData.entries()) {
    if (typeof value === 'string') {
      console.log(`  ${key}: ${value.substring(0, 200)}${value.length > 200 ? '...' : ''}`);
    } else {
      console.log(`  ${key}: [File] ${value.name} (${value.size} bytes)`);
    }
  }

  try {
    const response = await Fetch("/api/run-walkforward-optimisation/", {
      method: "POST",
      body: formData,
    })

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}))
      console.error('🔍 Walk Forward Optimisation Backend Error:', errorData);
      const error = new Error(errorData?.error || errorData?.detail || "Failed to start walk forward optimisation")
      error.status = response.status
      if (response.status === 409 && errorData?.requires_confirmation) {
        error.requires_confirmation = true
        error.estimate = errorData.estimate ?? null
        error.run_id = errorData.run_id ?? null
      }
      throw error
    }
    const data = await response.json();
    console.log("✅ Walk Forward Optimisation response:", data);
    return data;
  } catch (err) {
    console.error("❌ Walk Forward Optimisation request failed:", err);
    throw err;
  }
};

/**
 * Estimate walk-forward runtime, folds, and any long-run warning before submit.
 * Endpoint: POST /api/walk-forward-estimate/
 * Returns { requires_confirmation, warning, limit_seconds, stops_at_seconds,
 *   folds, evaluations_per_fold, backtests, bars, estimated_seconds }.
 */
export const getWalkForwardEstimate = async ({
  statement = null,
  strategy_statement_id = null,
  strategy_type = null,
  custom_strategy_id = null,
  optimisation_form = null,
  walk_forward_settings = null,
  walk_forward_setting = null,
  trading_type = null,
  data_mapping = null,
  start_date = null,
  end_date = null,
  files = null,
  metaapi_token = null,
  metaapi_account_id = null,
  symbol = null,
  execution = null,
} = {}) => {
  const formData = new FormData();

  if (statement) formData.append("statement", JSON.stringify(statement));
  if (strategy_statement_id != null) formData.append("strategy_statement_id", String(strategy_statement_id));
  if (strategy_type) formData.append("strategy_type", strategy_type);
  if (custom_strategy_id != null) formData.append("custom_strategy_id", String(custom_strategy_id));
  if (optimisation_form) formData.append("optimisation_form", JSON.stringify(optimisation_form));

  const wfSettings = walk_forward_settings || walk_forward_setting;
  if (wfSettings) {
    const serialized = JSON.stringify(wfSettings);
    formData.append("walk_forward_settings", serialized);
    formData.append("walk_forward_setting", serialized);
  }

  if (trading_type) {
    for (const [key, value] of Object.entries(trading_type)) {
      if (value != null && value !== "") formData.append(key, String(value));
    }
  }
  if (data_mapping && data_mapping.length > 0) {
    formData.append("data_mapping", JSON.stringify(data_mapping));
  }
  if (start_date && end_date) {
    formData.append("start_date", start_date);
    formData.append("end_date", end_date);
  }
  if (execution) {
    formData.append("execution", execution);
  }

  const isMetaAPIMode = metaapi_token && metaapi_account_id && symbol;
  if (isMetaAPIMode) {
    formData.append("metaapi_token", metaapi_token);
    formData.append("metaapi_account_id", metaapi_account_id);
    formData.append("symbol", symbol);
  }

  if (files && Object.keys(files).length > 0) {
    for (const [timeframe, file] of Object.entries(files)) {
      formData.append(timeframe, file);
    }
  }

  const response = await Fetch("/api/walk-forward-estimate/", {
    method: "POST",
    body: formData,
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    const error = new Error(errorData?.error || errorData?.detail || "Failed to estimate walk-forward run");
    error.status = response.status;
    throw error;
  }

  return response.json();
};

export const getWalkForwardOptimizationResults = async (params = {}) => {
  const queryParams = new URLSearchParams();

  if (params.strategy_statement_id) {
    queryParams.append('strategy_statement_id', params.strategy_statement_id);
  }
  if (params.status) {
    queryParams.append('status', params.status);
  }
  if (params.algorithm) {
    queryParams.append('algorithm', params.algorithm);
  }
  if (params.page) {
    queryParams.append('page', params.page);
  }
  if (params.page_size) {
    queryParams.append('page_size', params.page_size);
  }

  const response = await Fetch(`/api/walkforward-optimization-results/?${queryParams}`, {
    method: "GET",
    headers: {
      "Content-Type": "application/json",
    },
  });

  if (!response.ok) {
    const errorData = await response.json();
    throw new Error(errorData.error || "Failed to get walk forward optimization results");
  }

  return response.json();
};

export const getWalkForwardOptimizationResultDetail = async (optimizationId, { throughDroplet = false } = {}) => {
  console.log("API call: getWalkForwardOptimizationResultDetail for ID:", optimizationId)

  // A cloud job and a local run are numbered independently, so an id can name
  // one of each; without `source=droplet` the backend answers with the local run.
  const query = throughDroplet ? "?source=droplet" : ""
  const response = await Fetch(`/api/walkforward-optimization-results/${optimizationId}/${query}`, {
    method: "GET",
    headers: {
      "Content-Type": "application/json",
    },
  });

  console.log("API response status:", response.status, response.ok)

  if (!response.ok) {
    const errorData = await response.json();
    console.error("API error response:", errorData)
    throw new Error(errorData.error || "Failed to get walk forward optimization result detail");
  }

  const data = await response.json();
  console.log("API response data:", data)
  return data;
};

export const deleteWalkForwardOptimizationResult = async (optimizationId) => {
  const response = await Fetch(`/api/walkforward-optimization-results/${optimizationId}/delete/`, {
    method: "DELETE",
    headers: {
      "Content-Type": "application/json",
    },
  });

  if (!response.ok) {
    const errorData = await response.json();
    throw new Error(errorData.error || "Failed to delete walk forward optimization result");
  }

  return response.json();
};

/**
 * @param {number|string} strategyStatementId
 * @param {{ page?: number, page_size?: number, is_custom_strategy?: boolean }} [params]
 *   `is_custom_strategy`: as for getStrategyOptimizationResults.
 */
export const getStrategyWalkForwardOptimizationResults = async (strategyStatementId, params = {}) => {
  const queryParams = new URLSearchParams();

  if (params.page) {
    queryParams.append('page', params.page);
  }
  if (params.page_size) {
    queryParams.append('page_size', params.page_size);
  }
  if (params.is_custom_strategy) {
    queryParams.append('is_custom_strategy', 'true');
  }

  const response = await Fetch(`/api/strategies/${strategyStatementId}/walkforward-optimization-results/?${queryParams}`, {
    method: "GET",
    headers: {
      "Content-Type": "application/json",
    },
  });

  if (!response.ok) {
    const errorData = await response.json();
    throw new Error(errorData.error || "Failed to get strategy walk forward optimization results");
  }

  return response.json();
};

// Optimization Droplets API Functions

/**
 * Step 2: Get cost estimates for optimization before starting
 * Endpoint: GET /api/optimization-costs/
 * Purpose: Show user estimated costs before starting optimization
 * Headers: Authorization: Bearer {token}
 * Response: Cost estimates for regular vs walk-forward optimization
 * `time_budget_seconds` (60–10,000) prices the `robust` quote for that budget.
 * @param {{ time_budget_seconds?: number|null }} [options]
 */
export const getOptimizationCosts = async ({ time_budget_seconds = null } = {}) => {
  const query = time_budget_seconds != null
    ? `?time_budget_seconds=${encodeURIComponent(String(time_budget_seconds))}`
    : ""
  const response = await Fetch(`/api/optimization-costs/${query}`, {
    method: "GET",
    headers: {
      "Content-Type": "application/json",
    },
  });

  if (!response.ok) {
    const errorData = await response.json();
    throw new Error(errorData.error || "Failed to get optimization costs");
  }

  return response.json();
};

/**
 * Step 3: Create optimization job (start optimization with droplet)
 * Endpoint: POST /api/optimization-jobs/create/
 * Purpose: Start the optimization process
 * Headers: Authorization: Bearer {token}, Content-Type: application/json
 * Response: Job ID, droplet ID, estimated cost
 * 
 * NOTE: Backend fetches strategy from database using strategy_statement_id, so a no-code job needs NO
 * statement. A Developer-Mode job sends one only for its backtest settings (see params.statement).
 *
 * @param {Object} params
 * @param {string} params.strategy_statement_id - REQUIRED: Strategy statement ID (backend fetches from DB)
 * @param {string} [params.type] - Type of optimization: "regular" or "walk_forward" (default: "regular")
 * @param {Object} [params.files] - The files to upload (required if not using MetaAPI)
 * @param {Object|null} [params.walk_forward_settings] - Walk forward optimization settings (for walk_forward type)
 * @param {File|null} [params.csvFile] - CSV file for the backend (optional)
 * @param {string|null} [params.metaapi_token] - MetaAPI token (for MetaAPI mode)
 * @param {string|null} [params.metaapi_account_id] - MetaAPI account ID (for MetaAPI mode)
 * @param {string|null} [params.symbol] - Trading symbol (for MetaAPI mode)
 * @param {number|null} [params.custom_strategy_id] - Developer-Mode strategy id. No-code and dev-mode
 *   ids are separate sequences that collide, so a dev-mode run has to say which it means
 * @param {Object|null} [params.optimisation_form] - The optimisation form (parameters, algorithm,
 *   objective, hyper-parameters, constraints): the search the droplet runs
 * @param {Object|null} [params.statement] - Developer-Mode only: the tester's strategy object. The
 *   droplet runs the strategy's saved backtest settings, overridden by this statement's, then by the
 *   flat fields below — the same layering as a dev-mode backtest
 * @param {Array<{name: string, timeframe: string}>|null} [params.data_mapping] - Developer-Mode only:
 *   which data variable each uploaded file fills (see runBacktest)
 * @param {Object|null} [params.trading_type] - Developer-Mode only: flat execution settings, as for runBacktest
 * @param {string|null} [params.start_date] - Developer-Mode only: window start (ISO), sent with end_date
 * @param {string|null} [params.end_date] - Developer-Mode only: window end (ISO), sent with start_date
 * @param {string|null} [params.run_id] - Optional run_id (required when confirming a 409 long run)
 * @param {boolean} [params.confirm_long_run] - True after user confirms a 409 long-run warning
 */
export const createOptimizationJob = async ({
  strategy_statement_id, // REQUIRED - backend fetches strategy from DB
  type = "regular",
  files = null,
  walk_forward_settings = null,
  csvFile = null,
  metaapi_token = null,
  metaapi_account_id = null,
  symbol = null,
  custom_strategy_id = null,
  optimisation_form = null,
  statement = null,
  data_mapping = null,
  trading_type = null,
  start_date = null,
  end_date = null,
  run_id = null,
  confirm_long_run = false,
}) => {
  // Validate required parameters
  if (!strategy_statement_id) {
    throw new Error("strategy_statement_id is required");
  }

  // Validate input: either files OR MetaAPI credentials must be provided
  const isMetaAPIMode = metaapi_token && metaapi_account_id && symbol;
  const isFileMode = files && Object.keys(files).length > 0;

  if (!isMetaAPIMode && !isFileMode) {
    throw new Error("Either files or MetaAPI credentials (token, account_id, symbol) must be provided");
  }

  // Debug logging
  console.log("🚀 OPTIMIZATION JOB PAYLOAD:");
  console.log("🆔 Strategy Statement ID:", strategy_statement_id);
  console.log("🔧 Optimization Type:", type);
  console.log("📁 Files:", isFileMode ? Object.keys(files) : 'N/A (using MetaAPI)');
  console.log("⚙️ Walk Forward Settings:", walk_forward_settings);

  // Debug logging for MetaAPI mode
  if (isMetaAPIMode) {
    console.log('🔍 MetaAPI Optimization Job Debug Info:', {
      tokenLength: metaapi_token?.length || 0,
      accountId: metaapi_account_id,
      symbol: symbol,
      tokenPrefix: metaapi_token?.substring(0, 20) + '...',
      hasToken: !!metaapi_token,
      hasAccountId: !!metaapi_account_id
    });
  }

  const formData = new FormData();

  // ❌ DO NOT send a no-code statement - backend fetches from database!
  // ✅ Send strategy_statement_id instead
  formData.append("strategy_statement_id", strategy_statement_id);

  // Attach optimization type (backend expects 'type')
  formData.append("type", type);

  if (custom_strategy_id != null) {
    formData.append("custom_strategy_id", String(custom_strategy_id));
  }
  if (optimisation_form) {
    formData.append("optimisation_form", JSON.stringify(optimisation_form));
  }

  // Developer Mode: the code is still loaded by id, but the run's backtest
  // settings and data binding travel the way a dev-mode backtest sends them.
  if (statement) {
    formData.append("statement", JSON.stringify(statement));
  }
  if (data_mapping && data_mapping.length > 0) {
    formData.append("data_mapping", JSON.stringify(data_mapping));
  }
  // All-or-nothing: a lone bound is a 400.
  if (start_date && end_date) {
    formData.append("start_date", start_date);
    formData.append("end_date", end_date);
  }
  if (trading_type) {
    for (const [key, value] of Object.entries(trading_type)) {
      if (value != null && value !== "") formData.append(key, String(value));
    }
  }

  // Attach walk forward settings if provided (backend expects 'walk_forward_settings')
  if (walk_forward_settings) {
    formData.append("walk_forward_settings", JSON.stringify(walk_forward_settings));
    console.log("📋 Walk forward settings attached:", JSON.stringify(walk_forward_settings));
  }

  if (run_id) {
    formData.append("run_id", String(run_id));
  }
  if (confirm_long_run) {
    formData.append("confirm_long_run", "true");
  }

  // MetaAPI mode: attach MetaAPI credentials
  if (isMetaAPIMode) {
    formData.append("metaapi_token", metaapi_token);
    formData.append("metaapi_account_id", metaapi_account_id);
    formData.append("symbol", symbol);
    console.log('📡 Creating optimization job with MetaAPI');
  }

  // File upload mode: attach files
  if (isFileMode) {
    // Attach each file using its timeframe key
    for (const [timeframe, file] of Object.entries(files)) {
      formData.append(timeframe, file);
    }

    // Attach the CSV file for the backend
    if (csvFile) {
      formData.append("csvFile", csvFile);
    } else {
      // Fallback: use the first file from the files object if csvFile not provided
      const fileEntries = Object.entries(files);
      if (fileEntries.length > 0) {
        const [, firstFile] = fileEntries[0];
        formData.append("csvFile", firstFile);
      }
    }
    console.log('📁 Creating optimization job with file upload');
  }

  try {
    const response = await Fetch("/api/optimization-jobs/create/", {
      method: "POST",
      body: formData,
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      console.error('🔍 Optimization Job Backend Error:', errorData);
      // A dev-mode settings check answers with field errors and no `error` key.
      const error = new Error(errorData.error || errorData.detail || JSON.stringify(errorData) || "Failed to create optimization job");
      // The message is the backend's own and carries no status, so the caller
      // could not tell a 400 from a network failure without this.
      error.status = response.status;
      if (response.status === 409 && errorData?.requires_confirmation) {
        error.requires_confirmation = true;
        error.estimate = errorData.estimate ?? null;
        error.run_id = errorData.run_id ?? null;
      }
      throw error;
    }

    const data = await response.json();
    console.log("✅ Optimization job created:", data);
    return data;
  } catch (err) {
    console.error("❌ Optimization job creation failed:", err);
    throw err;
  }
};

/**
 * Step 4: Get optimization job status and results (for polling)
 * Endpoint: GET /api/optimization-jobs/{job_id}/
 * Purpose: Check job progress every 5-10 seconds
 * Headers: Authorization: Bearer {token}
 * Status Values: creating_droplet, running, completed, failed, cancelled
 */
export const getOptimizationJob = async (jobId) => {
  const response = await Fetch(`/api/optimization-jobs/${jobId}/`, {
    method: "GET",
    headers: {
      "Content-Type": "application/json",
    },
  });

  if (!response.ok) {
    const errorData = await response.json();
    throw new Error(errorData.error || "Failed to get optimization job");
  }

  return response.json();
};

/**
 * Step 6: Cancel optimization job
 * Endpoint: POST /api/optimization-jobs/{job_id}/cancel/
 * Purpose: Allow user to cancel running optimization
 * Headers: Authorization: Bearer {token}
 * Response: Confirmation of cancellation
 */
export const cancelOptimizationJob = async (jobId) => {
  const response = await Fetch(`/api/optimization-jobs/${jobId}/cancel/`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
  });

  if (!response.ok) {
    const errorData = await response.json();
    throw new Error(errorData.error || "Failed to cancel optimization job");
  }

  return response.json();
};

/**
 * Step 7: List all optimization jobs for the user
 * Endpoint: GET /api/optimization-jobs/
 * Purpose: Show user's optimization history
 * Headers: Authorization: Bearer {token}
 * Query Params: limit=20, offset=0 (for pagination)
 */
export const listOptimizationJobs = async (params = {}) => {
  const queryParams = new URLSearchParams();

  if (params.limit) {
    queryParams.append('limit', params.limit);
  }
  if (params.offset) {
    queryParams.append('offset', params.offset);
  }
  if (params.status) {
    queryParams.append('status', params.status);
  }

  const response = await Fetch(`/api/optimization-jobs/?${queryParams}`, {
    method: "GET",
    headers: {
      "Content-Type": "application/json",
    },
  });

  if (!response.ok) {
    const errorData = await response.json();
    throw new Error(errorData.error || "Failed to list optimization jobs");
  }

  return response.json();
};

/**
 * Get Walk Forward Optimization results from droplet job
 * Endpoint: GET /api/optimization-jobs/{job_id}/
 * Purpose: Get walk forward optimization results with hypothesis testing
 * Response includes: z_statistic, p_value, hypothesis_decision, avg_validation_return, etc.
 */
export const getWalkForwardDropletResults = async (jobId) => {
  const response = await Fetch(`/api/optimization-jobs/${jobId}/`, {
    method: "GET",
    headers: {
      "Content-Type": "application/json",
    },
  });

  if (!response.ok) {
    const errorData = await response.json();
    throw new Error(errorData.error || "Failed to get walk forward optimization results");
  }

  return response.json();
};

/**
 * List all walk forward optimization jobs for a strategy (from droplets)
 * Endpoint: GET /api/strategies/{id}/walkforward-optimizations/
 * Returns: List of walk forward optimization jobs with through_droplet flag
 */
export const listStrategyWalkForwardJobs = async (strategyId) => {
  const response = await Fetch(`/api/strategies/${strategyId}/walkforward-optimizations/`, {
    method: "GET",
    headers: {
      "Content-Type": "application/json",
    },
  });

  if (!response.ok) {
    const errorData = await response.json();
    throw new Error(errorData.error || "Failed to list walk forward optimization jobs");
  }

  return response.json();
};

// Backtest Results API Functions

/**
 * Get all backtest results with optional filtering
 * @param {Object} params - Query parameters
 * @param {string} [params.strategy_statement_id] - Filter by strategy ID
 * @param {string} [params.status] - Filter by status (completed/failed)
 * @param {string} [params.data_source] - Filter by data source (metaapi/file_upload)
 * @param {number} [params.page] - Page number for pagination
 * @param {number} [params.page_size] - Results per page
 */
export const getBacktestResults = async (params = {}) => {
  const queryParams = new URLSearchParams();

  if (params.strategy_statement_id) {
    queryParams.append('strategy_statement_id', params.strategy_statement_id);
  }
  if (params.status) {
    queryParams.append('status', params.status);
  }
  if (params.data_source) {
    queryParams.append('data_source', params.data_source);
  }
  if (params.page) {
    queryParams.append('page', params.page);
  }
  if (params.page_size) {
    queryParams.append('page_size', params.page_size);
  }

  const response = await Fetch(`/api/backtest-results/?${queryParams}`, {
    method: "GET",
    headers: {
      "Content-Type": "application/json",
    },
  });

  if (!response.ok) {
    const errorData = await response.json();
    throw new Error(errorData.error || "Failed to get backtest results");
  }

  return response.json();
};

/**
 * Get backtest results for a specific strategy
 * @param {string} strategyStatementId - The strategy ID
 * @param {Object} params - Query parameters
 * @param {number} [params.page] - Page number for pagination
 * @param {number} [params.page_size] - Results per page
 */
/**
 * @param {number|string} strategyStatementId
 * @param {{ page?: number, page_size?: number, is_custom_strategy?: boolean }} [params]
 *   `is_custom_strategy`: as for getStrategyOptimizationResults. The backend
 *   does not read it yet, so a colliding id still lists the no-code strategy's runs.
 */
export const getStrategyBacktestResults = async (strategyStatementId, params = {}) => {
  const queryParams = new URLSearchParams();

  if (params.page) {
    queryParams.append('page', params.page);
  }
  if (params.page_size) {
    queryParams.append('page_size', params.page_size);
  }
  if (params.is_custom_strategy) {
    queryParams.append('is_custom_strategy', 'true');
  }

  const response = await Fetch(`/api/strategies/${strategyStatementId}/backtest-results/?${queryParams}`, {
    method: "GET",
    headers: {
      "Content-Type": "application/json",
    },
  });

  if (!response.ok) {
    const errorData = await response.json();
    throw new Error(errorData.error || "Failed to get strategy backtest results");
  }

  return response.json();
};

/**
 * Get detailed backtest result by ID
 * @param {string} backtestId - The backtest result ID
 */
export const getBacktestResultDetail = async (backtestId) => {
  const response = await Fetch(`/api/backtest-results/${backtestId}/`, {
    method: "GET",
    headers: {
      "Content-Type": "application/json",
    },
  });

  if (!response.ok) {
    const errorData = await response.json();
    throw new Error(errorData.error || "Failed to get backtest result detail");
  }

  return response.json();
};

/**
 * Delete a backtest result
 * @param {string} backtestId - The backtest result ID to delete
 */
export const deleteBacktestResult = async (backtestId) => {
  const response = await Fetch(`/api/backtest-results/${backtestId}/delete/`, {
    method: "DELETE",
    headers: {
      "Content-Type": "application/json",
    },
  });

  const text = await response.text();
  const data = text ? (() => { try { return JSON.parse(text); } catch { return null; } })() : null;

  if (!response.ok) {
    throw new Error((data && data.error) || "Failed to delete backtest result");
  }

  return data;
};

// Shortlist API Functions

/**
 * Add a strategy to shortlist
 * @param {string} strategyId - The strategy ID to add to shortlist
 */
export const addToShortlist = async (strategyId) => {
  const response = await Fetch(`/api/strategies/${strategyId}/shortlist/`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
  });

  if (!response.ok) {
    const errorData = await response.json();
    throw new Error(errorData.error || "Failed to add strategy to shortlist");
  }

  return response.json();
};

/**
 * Remove a strategy from shortlist
 * @param {string} strategyId - The strategy ID to remove from shortlist
 */
export const removeFromShortlist = async (strategyId) => {
  const response = await Fetch(`/api/strategies/${strategyId}/remove-from-shortlist/`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
  });

  if (!response.ok) {
    const errorData = await response.json();
    throw new Error(errorData.error || "Failed to remove strategy from shortlist");
  }

  return response.json();
};

/**
 * Get all shortlisted strategies with pagination
 * @param {Object} params - Query parameters
 * @param {number} [params.page] - Page number for pagination
 * @param {number} [params.page_size] - Results per page
 */
export const getShortlistedStrategies = async (params = {}) => {
  const queryParams = new URLSearchParams();

  if (params.page) {
    queryParams.append('page', params.page);
  }
  if (params.page_size) {
    queryParams.append('page_size', params.page_size);
  }

  const response = await Fetch(`/api/shortlisted-strategies/?${queryParams}`, {
    method: "GET",
    headers: {
      "Content-Type": "application/json",
    },
  });

  if (!response.ok) {
    const errorData = await response.json();
    throw new Error(errorData.error || "Failed to get shortlisted strategies");
  }

  return response.json();
};


// ============================================
// Custom Components API (Developer Mode)
// ============================================

/**
 * List all custom components owned by the authenticated user
 * @param {string} [type] - Optional filter by type: "indicator" | "behavior" | "trade_management" | "strategy"
 * @returns {Promise} Promise with array of custom components
 */
export const listCustomComponents = async (type = null) => {
  let url = "/api/custom-components/";

  // Add type filter if provided
  if (type) {
    url += `?type=${type}`;
  }

  const response = await Fetch(url, {
    method: "GET",
    headers: {
      "Content-Type": "application/json",
    },
  });

  if (!response.ok) {
    const errorData = await response.json();
    throw new Error(errorData.error || "Failed to list custom components");
  }

  return response.json();
};

/**
 * Create a new custom component
 * @param {Object} params
 * @param {string} params.name - Component name
 * @param {string} params.type - Component type: "indicator" | "behavior" | "trade_management"
 * @param {string} params.language - Programming language: "python" | "pinescript"
 * @param {string} params.code - The component code
 * @param {Object} [params.parameters] - Optional parameters object
 * @returns {Promise} Promise with created component data
 */
export const createCustomComponent = async ({ name, type, language, code, parameters = {} }) => {
  const response = await Fetch("/api/custom-components/", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ name, type, language, code, parameters }),
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    const err = new Error(errorData.error || errorData.detail || "Failed to create custom component");
    err.response = errorData;
    err.status = response.status;
    throw err;
  }

  return response.json();
};

/**
 * Get details of a specific custom component
 * @param {number} componentId - The component ID
 * @returns {Promise} Promise with component details
 */
export const getCustomComponent = async (componentId) => {
  const response = await Fetch(`/api/custom-components/${componentId}/`, {
    method: "GET",
    headers: {
      "Content-Type": "application/json",
    },
  });

  if (!response.ok) {
    const errorData = await response.json();
    throw new Error(errorData.error || "Failed to get custom component");
  }

  return response.json();
};

/**
 * Update an existing custom component
 * @param {number} componentId - The component ID
 * @param {Object} data - Updated data (code, name, parameters, etc.)
 * @returns {Promise} Promise with updated component data
 */
export const updateCustomComponent = async (componentId, data) => {
  const response = await Fetch(`/api/custom-components/${componentId}/`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(data),
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    const err = new Error(errorData.error || errorData.detail || "Failed to update custom component");
    err.response = errorData;
    err.status = response.status;
    throw err;
  }

  return response.json();
};

/**
 * Delete a custom component
 * @param {number} componentId - The component ID
 * @returns {Promise} Promise (204 No Content on success)
 */
export const deleteCustomComponent = async (componentId) => {
  const response = await Fetch(`/api/custom-components/${componentId}/`, {
    method: "DELETE",
    headers: {
      "Content-Type": "application/json",
    },
  });

  if (!response.ok && response.status !== 204) {
    const errorData = await response.json();
    throw new Error(errorData.error || "Failed to delete custom component");
  }

  return { success: true };
};

/**
 * Validate code without saving (optionally updates a component)
 * @param {Object} params
 * @param {string} params.code - The code to validate
 * @param {number} [params.component_id] - Optional component ID to update
 * @returns {Promise} Promise with validation result
 */
export const validateCustomComponentCode = async ({ code, component_id = null }) => {
  const payload = { code };
  if (component_id) {
    payload.component_id = component_id;
  }

  const response = await Fetch("/api/custom-components/validate/", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const errorData = await response.json();
    throw new Error(errorData.error || "Failed to validate code");
  }

  return response.json();
};

/**
 * Activate a compiled component for use in backtests
 * @param {number} componentId - The component ID
 * @returns {Promise} Promise with activation result
 */
export const activateCustomComponent = async (componentId) => {
  const response = await Fetch(`/api/custom-components/${componentId}/activate/`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
  });

  if (!response.ok) {
    const errorData = await response.json();
    throw new Error(errorData.error || "Failed to activate component");
  }

  return response.json();
};

// ============================================
// Custom Strategy APIs
// ============================================

/**
 * List all custom strategies owned by the authenticated user
 * @returns {Promise} Promise with array of custom strategies
 */
export const listCustomStrategies = async () => {
  const response = await Fetch("/api/custom-strategies/", {
    method: "GET",
    headers: {
      "Content-Type": "application/json",
    },
  });

  if (!response.ok) {
    const errorData = await response.json();
    throw new Error(errorData.error || "Failed to list custom strategies");
  }

  return response.json();
};

/**
 * Create a new custom strategy
 * @param {Object} params
 * @param {string} params.name - Strategy name
 * @param {string} params.code - The strategy code
 * @returns {Promise} Promise with created strategy data
 */
export const createCustomStrategy = async ({ name, code }) => {
  const response = await Fetch("/api/custom-strategies/", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ name, code }),
  });

  if (!response.ok) {
    const errorData = await response.json();
    throw new Error(errorData.error || errorData.detail || "Failed to create custom strategy");
  }

  return response.json();
};

/**
 * Get details of a specific custom strategy
 * @param {number} strategyId - The strategy ID
 * @returns {Promise} Promise with strategy details
 */
export const getCustomStrategy = async (strategyId) => {
  const response = await Fetch(`/api/custom-strategies/${strategyId}/`, {
    method: "GET",
    headers: {
      "Content-Type": "application/json",
    },
  });

  if (!response.ok) {
    const errorData = await response.json();
    throw new Error(errorData.error || "Failed to get custom strategy");
  }

  return response.json();
};

/**
 * Update an existing custom strategy
 * @param {number} strategyId - The strategy ID
 * @param {Object} data - Updated data (code, name, etc.)
 * @returns {Promise} Promise with updated strategy data
 */
export const updateCustomStrategy = async (strategyId, data) => {
  const response = await Fetch(`/api/custom-strategies/${strategyId}/`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(data),
  });

  if (!response.ok) {
    const errorData = await response.json();
    throw new Error(errorData.error || "Failed to update custom strategy");
  }

  return response.json();
};

/**
 * Delete a custom strategy
 * @param {number} strategyId - The strategy ID
 * @returns {Promise} Promise (204 No Content on success)
 */
export const deleteCustomStrategy = async (strategyId) => {
  const response = await Fetch(`/api/custom-strategies/${strategyId}/`, {
    method: "DELETE",
    headers: {
      "Content-Type": "application/json",
    },
  });

  if (!response.ok && response.status !== 204) {
    const errorData = await response.json();
    throw new Error(errorData.error || "Failed to delete custom strategy");
  }

  return { success: true };
};

/**
 * Validate custom strategy code (syntax, security, contract)
 * @param {Object} params
 * @param {string} params.code - The code to validate
 * @param {number} [params.component_id] - Optional component ID to update
 * @returns {Promise} Promise with validation result
 */
export const validateCustomStrategyCode = async ({ code, component_id = null }) => {
  const body = { code };
  if (component_id) {
    body.component_id = component_id;
  }

  const response = await Fetch("/api/custom-strategies/validate/", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const errorData = await response.json();
    throw new Error(errorData.error || "Failed to validate custom strategy code");
  }

  return response.json();
};

/**
 * Run a backtest on a custom strategy
 * @param {Object} params
 * @param {number} params.strategy_id - The strategy ID
 * @param {Object} [params.params] - Strategy parameters to override
 * @param {number} [params.initial_equity] - Initial equity for backtest
 * @param {string} [params.symbol] - Trading symbol
 * @returns {Promise} Promise with backtest results
 */
export const runCustomStrategyBacktest = async ({ strategy_id, params = {}, initial_equity = 10000, symbol = "XAUUSD" }) => {
  const response = await Fetch("/api/custom-strategies/backtest/", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ strategy_id, params, initial_equity, symbol }),
  });

  if (!response.ok) {
    const errorData = await response.json();
    throw new Error(errorData.error || "Failed to run custom strategy backtest");
  }

  return response.json();
};

/**
 * Optimise a custom (Developer Mode) strategy with the optimiser no-code
 * strategies use (the Genetic Algorithm unless `algorithm` says otherwise).
 * Returns 202 with { run_id, status, algorithm, hyper_parameters, grid_size,
 * n_evaluations_planned (null for Bayesian), sampled, poll_url }; poll
 * GET /api/job-status/<run_id>/ (pollJobStatus) until completed. Cancellable
 * via the existing cancelOptimisationRun(run_id).
 *
 * @param {Object} params
 * @param {number} params.strategy_id - The custom strategy ID
 * @param {Array}  params.parameters - Per-param spec:
 *   { name, optimise: true, start, step, stop } or { name, optimise: false, value }
 * @param {string} [params.maximise] - Objective: an engine statistic such as
 *   "Return (Ann.) [%]", or one of the route's keys final_equity | total_return |
 *   sharpe_ratio | win_rate | profit_factor | num_trades | max_drawdown
 * @param {string|null} [params.algorithm] - "Genetic Algorithm" | "Grid Search" |
 *   "Baysian Optimisation" (the backend's spelling). Omitted: the GA
 * @param {Object|null} [params.algorithm_params] - { population_size, generations,
 *   mutation_rate, tournament_size }. Omitted: a GA sized to max_evals
 * @param {number} [params.max_evals] - Search budget (backend caps at 1000): sizes a GA
 *   sent without algorithm_params; a larger grid search is a 400
 * @param {number} [params.time_budget_seconds] - Accepted for older clients; the backend
 *   now bounds a run's time itself
 * @param {string} [params.symbol]
 * @param {string} [params.timeframe]
 * @param {number} [params.initial_equity]
 * @param {number} [params.commission]
 * @param {string} [params.start_date]
 * @param {string} [params.end_date]
 * @param {Object|null} [params.files] - { timeframe: File }, one CSV per timeframe in
 *   data_mapping. Sent as multipart, the way a dev-mode backtest sends them
 * @param {Array<{name: string, timeframe: string}>|null} [params.data_mapping] - which
 *   data variable each uploaded file fills (see runBacktest)
 * @param {string} [params.metaapi_token] - With metaapi_account_id, the market data
 *   source when no files are sent. With neither, the run fails for lack of data
 * @param {string} [params.metaapi_account_id]
 * @returns {Promise} Promise with the 202 start payload
 */
export const runCustomStrategyOptimisation = async ({
  strategy_id,
  parameters,
  maximise = "final_equity",
  algorithm = null,
  algorithm_params = null,
  max_evals = 300,
  time_budget_seconds = 1200,
  symbol = "XAUUSD",
  timeframe = "1h",
  initial_equity = 10000,
  commission = 0.00007,
  start_date = null,
  end_date = null,
  files = null,
  data_mapping = null,
  metaapi_token = null,
  metaapi_account_id = null,
}) => {
  const body = {
    strategy_id,
    parameters,
    maximise,
    max_evals,
    time_budget_seconds,
    symbol,
    timeframe,
    initial_equity,
    commission,
    start_date,
    end_date,
  }
  if (algorithm) body.algorithm = algorithm
  if (algorithm_params) body.algorithm_params = algorithm_params
  if (data_mapping && data_mapping.length > 0) body.data_mapping = data_mapping
  if (metaapi_token && metaapi_account_id) {
    body.metaapi_token = metaapi_token
    body.metaapi_account_id = metaapi_account_id
  }

  // CSVs go multipart, one part per timeframe key. Every other field rides
  // along as a string; the backend decodes the JSON-valued ones.
  let request
  if (files && Object.keys(files).length > 0) {
    const formData = new FormData()
    for (const [key, value] of Object.entries(body)) {
      if (value == null) continue
      formData.append(key, typeof value === "object" ? JSON.stringify(value) : String(value))
    }
    for (const [tf, file] of Object.entries(files)) {
      formData.append(tf, file)
    }
    request = { method: "POST", body: formData }
  } else {
    request = {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    }
  }

  const response = await Fetch("/api/custom-strategies/optimise/", request)

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}))
    throw new Error(errorData.error || errorData.detail || JSON.stringify(errorData) || "Failed to start custom strategy optimisation")
  }

  return response.json()
}

/**
 * Get a starter template for writing custom strategies
 * @returns {Promise} Promise with template data
 */
export const getCustomStrategyTemplate = async () => {
  const response = await Fetch("/api/custom-strategies/template/", {
    method: "GET",
    headers: {
      "Content-Type": "application/json",
    },
  });

  if (!response.ok) {
    const errorData = await response.json();
    throw new Error(errorData.error || "Failed to get strategy template");
  }

  return response.json();
};

// ── Admin and platform settings (../AnyQuant/docs/admin-settings.md) ──────────
// Admin routes need `is_staff`; the backend answers 403 otherwise.

const adminError = async (response, fallback) => {
  const body = await response.json().catch(() => ({}))
  const error = new Error(body?.error || body?.detail || fallback)
  error.status = response.status
  // A 400 from a form route also lists each bad field: { field: [message] }.
  if (body?.errors) error.errors = body.errors
  return error
}

/** GET /api/platform-settings/: { is_admin, settings: { key: value } } for run forms. */
export const getPlatformSettings = async () => {
  const response = await Fetch("/api/platform-settings/", { method: "GET" })
  if (!response.ok) throw await adminError(response, "Failed to load platform settings")
  return response.json()
}

/** GET /api/admin/platform-settings/: { settings: [registry entry], updated_at, updated_by }. */
export const getAdminPlatformSettings = async () => {
  const response = await Fetch("/api/admin/platform-settings/", { method: "GET" })
  if (!response.ok) throw await adminError(response, "Failed to load admin settings")
  return response.json()
}

/**
 * PATCH /api/admin/platform-settings/ with only the changed keys: `{ key: partial value }`,
 * or `{ key: null }` to reset a key to its code default. All or nothing; resolves like the GET.
 * A 400 names the bad key in `error.message` ("<key>: <reason>").
 */
export const updateAdminPlatformSettings = async (changes) => {
  const response = await Fetch("/api/admin/platform-settings/", {
    method: "PATCH",
    body: JSON.stringify({ settings: changes }),
  })
  if (!response.ok) throw await adminError(response, "Failed to save admin settings")
  return response.json()
}

/**
 * POST /api/admin/users/: create an account; resolves to it (no password).
 * A 400 creates nothing; the thrown error carries `errors` ({ field: [message] }).
 */
export const createAdminUser = async (body) => {
  const response = await Fetch("/api/admin/users/", {
    method: "POST",
    body: JSON.stringify(body),
  })
  if (!response.ok) throw await adminError(response, "Failed to create account")
  return response.json()
}

/**
 * PATCH /api/admin/users/<id>/ with the changed fields (for now only `is_active`).
 * Resolves to the account in POST's shape; a 400 carries `errors` like POST.
 */
export const updateAdminUser = async (userId, changes) => {
  const response = await Fetch(`/api/admin/users/${encodeURIComponent(userId)}/`, {
    method: "PATCH",
    body: JSON.stringify(changes),
  })
  if (!response.ok) throw await adminError(response, "Failed to update account")
  return response.json()
}

/** GET /api/admin/usage/summary/?days=N: platform totals, daily series, running jobs, top users. */
export const getAdminUsageSummary = async ({ days = 30 } = {}) => {
  const response = await Fetch(`/api/admin/usage/summary/?days=${encodeURIComponent(days)}`, { method: "GET" })
  if (!response.ok) throw await adminError(response, "Failed to load usage summary")
  return response.json()
}

/**
 * GET /api/admin/usage/users/: paginated users with this month's usage.
 * `ordering` is a field name, `-` for descending (e.g. "-month_cloud_cost_usd").
 */
export const listAdminUsageUsers = async ({ search = "", ordering = "", page = 1, page_size = 25 } = {}) => {
  const queryParams = new URLSearchParams()
  if (search) queryParams.append("search", search)
  if (ordering) queryParams.append("ordering", ordering)
  queryParams.append("page", String(page))
  queryParams.append("page_size", String(page_size))
  const response = await Fetch(`/api/admin/usage/users/?${queryParams}`, { method: "GET" })
  if (!response.ok) throw await adminError(response, "Failed to load users")
  return response.json()
}

/**
 * GET /api/admin/usage/runs/: every run by every user, newest first, paginated.
 * Filters: `kind` (backtest|optimisation|walk_forward|market_sim_v1|market_sim_v2),
 * `status`, `user_id`, `search` (username, email or strategy name),
 * `date_from`/`date_to` (YYYY-MM-DD, UTC days, inclusive).
 * @param {{ kind?: string, status?: string, user_id?: number|null, search?: string,
 *   date_from?: string, date_to?: string, page?: number, page_size?: number }} [params]
 */
export const listAdminRuns = async ({
  kind = "", status = "", user_id = null, search = "", date_from = "", date_to = "", page = 1, page_size = 25,
} = {}) => {
  const queryParams = new URLSearchParams()
  if (kind) queryParams.append("kind", kind)
  if (status) queryParams.append("status", status)
  if (user_id != null) queryParams.append("user_id", String(user_id))
  if (search) queryParams.append("search", search)
  if (date_from) queryParams.append("date_from", date_from)
  if (date_to) queryParams.append("date_to", date_to)
  queryParams.append("page", String(page))
  queryParams.append("page_size", String(page_size))
  const response = await Fetch(`/api/admin/usage/runs/?${queryParams}`, { method: "GET" })
  if (!response.ok) throw await adminError(response, "Failed to load runs")
  return response.json()
}
