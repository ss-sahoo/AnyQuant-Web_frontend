"use client"

// An optimisation's `overfitting` block (the engine's overfitting.json,
// AnyQuantDiracAI/simulation/overfitting.py): PBO over the candidates searched
// and the winner's deflated Sharpe. A measure it couldn't compute is null and
// its reason is in `warnings`.

const PBO_TARGET = 0.2 // pass: PBO < 0.20
const DSR_TARGET = 0.95 // pass: DSR ≥ 0.95

const isNumber = (value: any): value is number => typeof value === "number" && Number.isFinite(value)

const VERDICTS: Record<string, { label: string; style: string }> = {
  robust: { label: "Robust", style: "bg-green-500/10 text-green-400 border-green-500/40" },
  overfit: { label: "Overfit", style: "bg-red-500/10 text-red-400 border-red-500/40" },
  insufficient_data: { label: "Insufficient data", style: "bg-gray-800 text-gray-400 border-gray-700" },
}

function Badge({ label, style }: { label: string; style: string }) {
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-widest border ${style}`}>
      {label}
    </span>
  )
}

function Measure({ name, value, target, pass, hint }: {
  name: string
  value: any
  target: string
  pass: boolean | null
  hint: string
}) {
  return (
    <div className="bg-[#141721] rounded-lg p-4" title={hint}>
      <p className="text-gray-400 text-sm">{name}</p>
      <div className="flex items-center gap-3 mt-1">
        <span className="text-white font-semibold font-mono">{isNumber(value) ? value.toFixed(3) : "—"}</span>
        {pass === null
          ? <Badge label="n/a" style="bg-gray-800 text-gray-400 border-gray-700" />
          : pass
            ? <Badge label="Pass" style="bg-green-500/10 text-green-400 border-green-500/40" />
            : <Badge label="Fail" style="bg-red-500/10 text-red-400 border-red-500/40" />}
      </div>
      <p className="text-gray-500 text-[11px] mt-1">Target {target}</p>
    </div>
  )
}

export function OverfittingPanel({ overfitting }: { overfitting: any }) {
  if (!overfitting || typeof overfitting !== "object") return null
  const { pbo, dsr } = overfitting
  const verdict = VERDICTS[overfitting.verdict] ?? {
    label: String(overfitting.verdict ?? "—"),
    style: "bg-gray-800 text-gray-400 border-gray-700",
  }
  const warnings: string[] = Array.isArray(overfitting.warnings) ? overfitting.warnings : []

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <h3 className="text-xs font-black text-gray-500 uppercase tracking-[0.4em]">Overfitting</h3>
        <Badge {...verdict} />
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Measure
          name="PBO (probability of backtest overfitting)"
          value={pbo}
          target="< 0.20"
          pass={isNumber(pbo) ? pbo < PBO_TARGET : null}
          hint="How often the in-sample winner ranks below median out of sample"
        />
        <Measure
          name="DSR (deflated Sharpe ratio)"
          value={dsr}
          target="≥ 0.95"
          pass={isNumber(dsr) ? dsr >= DSR_TARGET : null}
          hint="Confidence the winner's Sharpe beats the best of N lucky trials"
        />
        <div className="bg-[#141721] rounded-lg p-4">
          <p className="text-gray-400 text-sm">Candidates</p>
          <p className="text-white font-semibold font-mono mt-1">
            {isNumber(overfitting.n_trials) ? overfitting.n_trials.toLocaleString() : "—"}
          </p>
          {isNumber(overfitting.n_periods) && (
            <p className="text-gray-500 text-[11px] mt-1">{overfitting.n_periods.toLocaleString()} daily returns</p>
          )}
        </div>
      </div>
      {warnings.length > 0 && (
        <div className="space-y-2">
          {warnings.map((warning, idx) => (
            <div
              key={idx}
              className="rounded-md border border-yellow-600/40 bg-yellow-500/10 px-4 py-3 text-[11px] font-semibold text-yellow-400"
            >
              {warning}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
