// Labels for the synthetic market a Simulation Check or robust optimisation ran on.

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
