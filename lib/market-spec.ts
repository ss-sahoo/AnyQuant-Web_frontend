// The synthetic market a Simulation Check or robust optimisation runs on: the
// multipart `market` field (a JSON string). Mirrors the engine's
// parse_market_spec (AnyQuantDiracAI/simulation/generators.py); a spec it
// refuses is a 400 before anything runs. A blank option is left out, so the
// engine's default applies.

export const MARKET_GENERATORS = ["garch", "day_bootstrap", "stress", "drift", "ms_garch"] as const
export type MarketGeneratorName = (typeof MARKET_GENERATORS)[number]

export const MARKET_GENERATOR_LABELS: Record<MarketGeneratorName, string> = {
  garch: "GARCH (default)",
  day_bootstrap: "Day bootstrap",
  stress: "Stress",
  drift: "Drift (trend / range)",
  ms_garch: "Markov-switching GARCH",
}

export interface MarketOverlay {
  type: "gaps" | "jumps" | "news"
  [option: string]: string | number
}

export interface MarketSpec {
  generator: { name: MarketGeneratorName; [option: string]: string | number }
  overlays: MarketOverlay[]
  valid_paths: boolean
}

/** The form's raw inputs, as typed. */
export interface MarketInputs {
  generator: MarketGeneratorName
  block_days: string
  hurst: string
  vol_scale: string
  drift_kind: "trend" | "range"
  annual_drift: string
  ou_half_life_bars: string
  k_regimes: string
  gaps: boolean
  jumps: boolean
  threshold_sigma: string
  news: boolean
  rate_per_week: string
  vol_multiplier: string
  decay_bars: string
  jump_std: string
  valid_paths: boolean
}

// Placeholders show the engine's defaults; the fields start blank.
export const MARKET_DEFAULT_INPUTS: MarketInputs = {
  generator: "garch",
  block_days: "",
  hurst: "",
  vol_scale: "",
  drift_kind: "trend",
  annual_drift: "",
  ou_half_life_bars: "",
  k_regimes: "",
  gaps: false,
  jumps: false,
  threshold_sigma: "",
  news: false,
  rate_per_week: "",
  vol_multiplier: "",
  decay_bars: "",
  jump_std: "",
  valid_paths: false,
}

const isInteger = (raw: string) => /^-?\d+$/.test(raw.trim())

/** `{ market }` when every typed option is valid, else `{ error }` naming the first bad one. */
export function parseMarketInputs(
  inputs: MarketInputs,
): { market: MarketSpec; error?: undefined } | { market?: undefined; error: string } {
  const generator: MarketSpec["generator"] = { name: inputs.generator }
  // Each check returns an error, or sets the option when the field isn't blank.
  const num = (key: keyof MarketInputs, label: string, ok: (n: number) => boolean, rule: string,
    target: Record<string, string | number>, integer = false): string | null => {
    const raw = String(inputs[key]).trim()
    if (raw === "") return null
    const n = Number(raw)
    if (!Number.isFinite(n) || (integer && !isInteger(raw)) || !ok(n)) return `${label} must be ${rule}`
    target[key] = n
    return null
  }

  let error: string | null = null
  switch (inputs.generator) {
    case "day_bootstrap":
      error = num("block_days", "Block days", (n) => n >= 1, "a number of at least 1", generator)
      break
    case "stress":
      error = num("hurst", "Hurst", (n) => n > 0 && n < 1, "between 0 and 1 (exclusive)", generator)
        ?? num("vol_scale", "Vol scale", (n) => n > 0, "a number above 0", generator)
      break
    case "drift":
      generator.kind = inputs.drift_kind
      error = num("annual_drift", "Annual drift", (n) => n > -1, "a number above -1 (-100%/yr)", generator)
      // The engine requires a half-life for range and refuses one for trend.
      if (!error && inputs.drift_kind === "range") {
        if (inputs.ou_half_life_bars.trim() === "") return { error: "OU half-life (bars) is required for a range market" }
        error = num("ou_half_life_bars", "OU half-life", (n) => n > 0, "a whole number of bars above 0", generator, true)
      }
      break
    case "ms_garch":
      error = num("k_regimes", "Regimes", (n) => n >= 2, "a whole number of at least 2", generator, true)
      break
  }
  if (error) return { error }

  const overlays: MarketOverlay[] = []
  if (inputs.gaps) overlays.push({ type: "gaps" })
  if (inputs.jumps) {
    const jumps: MarketOverlay = { type: "jumps" }
    error = num("threshold_sigma", "Jump threshold (σ)", (n) => n > 0, "a number above 0", jumps)
    if (error) return { error }
    overlays.push(jumps)
  }
  if (inputs.news) {
    const news: MarketOverlay = { type: "news" }
    error = num("rate_per_week", "News events per week", (n) => n >= 0, "a number of at least 0", news)
      ?? num("vol_multiplier", "News vol multiplier", (n) => n > 0, "a number above 0", news)
      ?? num("decay_bars", "News decay (bars)", (n) => n >= 1, "a whole number of at least 1", news, true)
      ?? num("jump_std", "News jump std", (n) => n >= 0, "a number of at least 0", news)
    if (error) return { error }
    overlays.push(news)
  }

  return { market: { generator, overlays, valid_paths: inputs.valid_paths } }
}

/** "stress (hurst 0.7, vol_scale 1.5)" for a result's `generator` (an object or a bare name). */
export function describeGenerator(generator: any): string {
  if (!generator) return "garch"
  if (typeof generator === "string") return generator
  const { name, ...options } = generator
  const parts = Object.entries(options).map(([k, v]) => `${k} ${v}`)
  return `${name ?? "garch"}${parts.length ? ` (${parts.join(", ")})` : ""}`
}

/** "gaps, jumps (threshold_sigma 4)" for a result's `overlays`, or "None". */
export function describeOverlays(overlays: any): string {
  if (!Array.isArray(overlays) || overlays.length === 0) return "None"
  return overlays
    .map((o: any) => {
      if (typeof o === "string") return o
      const { type, ...options } = o || {}
      const parts = Object.entries(options).map(([k, v]) => `${k} ${v}`)
      return `${type}${parts.length ? ` (${parts.join(", ")})` : ""}`
    })
    .join(", ")
}
