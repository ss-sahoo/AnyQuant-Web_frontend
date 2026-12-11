"use client"

import {
  MARKET_GENERATORS,
  MARKET_GENERATOR_LABELS,
  type MarketGeneratorName,
  type MarketInputs,
} from "@/lib/market-spec"

// The synthetic market both market-simulation runs use (lib/market-spec.ts).

const inputClass = "bg-[#141721] text-white rounded-md px-3 py-2 focus:outline-none disabled:opacity-50"
const labelClass = "flex flex-col text-xs text-gray-400 gap-1"
const checkClass = "flex items-center gap-2 text-xs text-gray-400 py-2"

type TextKey = {
  [K in keyof MarketInputs]: MarketInputs[K] extends string ? K : never
}[keyof MarketInputs]

export function MarketSection({ inputs, onChange, error, disabled }: {
  inputs: MarketInputs
  onChange: (key: keyof MarketInputs, value: string | boolean) => void
  error?: string
  disabled?: boolean
}) {
  // placeholder = the engine's default for a blank field
  const field = (key: TextKey, label: string, placeholder: string, step = "any") => (
    <label key={key} className={labelClass}>
      {label}
      <input
        type="number"
        step={step}
        value={inputs[key] as string}
        placeholder={placeholder}
        onChange={(e) => onChange(key, e.target.value)}
        disabled={disabled}
        className={inputClass}
      />
    </label>
  )
  const check = (key: "gaps" | "jumps" | "news" | "valid_paths", label: string, title?: string) => (
    <label className={checkClass} title={title}>
      <input
        type="checkbox"
        checked={inputs[key]}
        onChange={(e) => onChange(key, e.target.checked)}
        disabled={disabled}
      />
      {label}
    </label>
  )

  return (
    <div className="mt-6">
      <h3 className="text-white text-base font-medium mb-1">Market</h3>
      <p className="text-gray-400 text-xs mb-3">
        The synthetic market both runs below simulate. Blank fields use the engine&apos;s default (shown greyed).
      </p>

      <div className="grid grid-cols-2 md:grid-cols-5 gap-3 items-end">
        <label className={labelClass}>
          Generator
          <select
            value={inputs.generator}
            onChange={(e) => onChange("generator", e.target.value as MarketGeneratorName)}
            disabled={disabled}
            className={inputClass}
          >
            {MARKET_GENERATORS.map((name) => (
              <option key={name} value={name}>{MARKET_GENERATOR_LABELS[name]}</option>
            ))}
          </select>
        </label>

        {inputs.generator === "day_bootstrap" && field("block_days", "Block days (≥ 1)", "5")}
        {inputs.generator === "stress" && (
          <>
            {field("hurst", "Hurst (0–1)", "none")}
            {field("vol_scale", "Vol scale (> 0)", "1")}
          </>
        )}
        {inputs.generator === "drift" && (
          <>
            <label className={labelClass}>
              Kind
              <select
                value={inputs.drift_kind}
                onChange={(e) => onChange("drift_kind", e.target.value)}
                disabled={disabled}
                className={inputClass}
              >
                <option value="trend">Trend</option>
                <option value="range">Range</option>
              </select>
            </label>
            {field("annual_drift", "Annual drift (0.2 = +20%/yr)", "0")}
            {inputs.drift_kind === "range" && field("ou_half_life_bars", "OU half-life, bars (required)", "", "1")}
          </>
        )}
        {inputs.generator === "ms_garch" && field("k_regimes", "Regimes (≥ 2)", "2", "1")}
      </div>

      <div className="mt-3 space-y-2">
        <p className="text-xs text-gray-500">Overlays, applied in this order to every path</p>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3 items-end">
          {check("gaps", "Gaps", "Re-inserts the history's gaps after missing time")}
        </div>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3 items-end">
          {check("jumps", "Jumps", "Merton jumps fitted from large moves")}
          {inputs.jumps && field("threshold_sigma", "Threshold σ (> 0)", "4")}
        </div>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3 items-end">
          {check("news", "News", "Random news events: a jump plus a decaying volatility spike")}
          {inputs.news && (
            <>
              {field("rate_per_week", "Events / week", "2")}
              {field("vol_multiplier", "Vol multiplier", "3")}
              {field("decay_bars", "Decay, bars", "2h of bars", "1")}
              {field("jump_std", "Jump std", "0.003")}
            </>
          )}
        </div>
        {check("valid_paths", "Valid paths only", "Keeps generating until every path passes the validation checks; can return fewer paths than requested")}
      </div>

      {error && <p className="text-red-400 text-xs mt-2">{error}</p>}
    </div>
  )
}
