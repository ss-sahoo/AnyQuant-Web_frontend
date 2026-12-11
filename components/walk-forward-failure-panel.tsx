"use client"

import React from "react"
import { AlertCircle, AlertTriangle } from "lucide-react"
import { formatOptimizationValue } from "@/lib/optimization-formatting"

export const isFailedWalkForward = (result: any): boolean =>
  String(result?.status || "").toLowerCase() === "failed"

export const hasSearchResult = (result: any): boolean =>
  Boolean(result?.search_result && typeof result.search_result === "object")

export const isUnconfirmedWalkForwardError = (result: any): boolean =>
  isFailedWalkForward(result) &&
  !hasSearchResult(result) &&
  typeof result?.error_message === "string" &&
  result.error_message.startsWith("No results could be confirmed")

interface WalkForwardFailurePanelProps {
  result: any
}

/**
 * Failure banner and partial in-sample `search_result` card for a failed
 * walk-forward run (from detail endpoints or local status poll).
 */
export function WalkForwardFailurePanel({ result }: WalkForwardFailurePanelProps) {
  if (!isFailedWalkForward(result)) return null

  const searchResult = hasSearchResult(result) ? result.search_result : null
  const isUnconfirmed = isUnconfirmedWalkForwardError(result)
  const errorMessage =
    (typeof result?.error_message === "string" && result.error_message.trim()) ||
    (typeof result?.error === "string" && result.error.trim()) ||
    (typeof result?.message === "string" && result.message.trim()) ||
    null

  const paramEntries =
    searchResult?.parameters && typeof searchResult.parameters === "object"
      ? Object.entries(searchResult.parameters)
      : []

  const statEntries =
    searchResult?.stats && typeof searchResult.stats === "object"
      ? Object.entries(searchResult.stats)
      : []

  const foldLabel =
    searchResult && (searchResult.fold != null || searchResult.folds != null)
      ? `fold ${searchResult.fold ?? "-"}/${searchResult.folds ?? "-"}`
      : null

  const progressLabel = searchResult
    ? searchResult.search_complete
      ? "search finished"
      : searchResult.generation != null || searchResult.generations != null
        ? `generation ${searchResult.generation ?? "-"}/${searchResult.generations ?? "-"}`
        : null
    : null

  const trainingWindow =
    searchResult && (searchResult.training_start || searchResult.training_end)
      ? `${searchResult.training_start ?? "-"}–${searchResult.training_end ?? "-"}`
      : null

  return (
    <div className="mb-8 space-y-6">
      {errorMessage && (
        <div className="rounded-lg border border-red-500/60 bg-red-950/40 p-4">
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
            <div className="space-y-1.5">
              <div className="text-sm font-semibold text-red-300">Walk-Forward Run Failed</div>
              <p className="text-sm text-red-100 whitespace-pre-line">{errorMessage}</p>
              {isUnconfirmed && (
                <p className="text-xs text-yellow-300 pt-1">
                  Please contact the site administrators if this issue persists or you need assistance with this run.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {searchResult && (
        <div className="rounded-lg border border-gray-800 bg-[#141721] p-6 space-y-6">
          {searchResult.note && (
            <div className="rounded-md border-l-4 border-amber-400 bg-amber-500/15 px-4 py-3 flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
              <div className="text-sm font-semibold text-amber-100">{searchResult.note}</div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-gray-800 pb-4">
            <div>
              <h3 className="text-lg font-semibold text-[#85e1fe]">Best In-Sample Candidate Found</h3>
              {trainingWindow && (
                <div className="text-xs text-gray-400 mt-1">
                  Training window: <span className="text-gray-200 font-mono">{trainingWindow}</span>
                </div>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {foldLabel && (
                <span className="px-2.5 py-1 rounded-full bg-gray-800 text-gray-200 font-mono border border-gray-700">
                  {foldLabel}
                </span>
              )}
              {progressLabel && (
                <span className="px-2.5 py-1 rounded-full bg-[#85e1fe]/10 text-[#85e1fe] font-mono border border-[#85e1fe]/30">
                  {progressLabel}
                </span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-[#0e1018] rounded-lg p-4 border border-gray-800">
              <div className="text-xs text-gray-400 uppercase tracking-wider mb-1">Objective</div>
              <div className="text-base font-semibold text-white">
                {searchResult.objective || "-"}
              </div>
            </div>
            <div className="bg-[#0e1018] rounded-lg p-4 border border-gray-800">
              <div className="text-xs text-gray-400 uppercase tracking-wider mb-1">Score</div>
              <div className="text-base font-semibold text-[#85e1fe] font-mono">
                {searchResult.score != null
                  ? formatOptimizationValue(searchResult.score, searchResult.objective)
                  : "-"}
              </div>
            </div>
          </div>

          {paramEntries.length > 0 && (
            <div>
              <div className="text-sm font-semibold text-white mb-2">Parameters</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                {paramEntries.map(([key, value]) => (
                  <div key={key} className="bg-[#0e1018] rounded-md px-3 py-2 border border-gray-800 flex items-center justify-between gap-2">
                    <span className="text-xs text-gray-400 truncate" title={key}>{key}</span>
                    <span className="text-xs text-white font-mono font-semibold">
                      {value == null ? "-" : String(value)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {statEntries.length > 0 && (
            <div>
              <div className="text-sm font-semibold text-white mb-2">Statistics</div>
              <div className="overflow-x-auto rounded-lg border border-gray-800">
                <table className="min-w-full text-xs">
                  <thead>
                    <tr className="bg-[#0e1018] text-gray-400 text-left border-b border-gray-800">
                      <th className="px-3 py-2 font-semibold">Metric</th>
                      <th className="px-3 py-2 font-semibold text-right">Value</th>
                    </tr>
                  </thead>
                  <tbody>
                    {statEntries.map(([key, value]) => (
                      <tr key={key} className="border-b border-gray-800/60 last:border-b-0 bg-[#141721]">
                        <td className="px-3 py-2 text-gray-300">{key}</td>
                        <td className="px-3 py-2 text-white font-mono text-right">
                          {formatOptimizationValue(value, key)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
