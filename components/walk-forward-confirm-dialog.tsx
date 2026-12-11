"use client"

import React from "react"
import { AlertTriangle, X } from "lucide-react"
import { formatDuration } from "@/lib/run-cost-timing"

/** Payload returned by POST /api/walk-forward-estimate/ and 409 confirmation responses. */
export interface WalkForwardEstimate {
  requires_confirmation?: boolean
  warning?: string | null
  limit_seconds?: number | null
  stops_at_seconds?: number | null
  folds?: number | null
  evaluations_per_fold?: number | null
  backtests?: number | null
  bars?: number | null
  estimated_seconds?: number | null
}

const formatCount = (value: number | null | undefined) =>
  typeof value === "number" && Number.isFinite(value) ? value.toLocaleString() : "-"

const formatSeconds = (value: number | null | undefined) =>
  typeof value === "number" && Number.isFinite(value) ? formatDuration(value) : "-"

/** Compact grid of walk-forward size and runtime estimate fields. */
export function WalkForwardEstimateDetails({ estimate }: { estimate: WalkForwardEstimate }) {
  return (
    <div className="bg-[#141721] rounded-lg p-4 space-y-2 text-sm">
      <div className="text-xs font-semibold uppercase tracking-wider text-gray-400 mb-1">
        Walk-Forward Estimate
      </div>
      <div className="grid grid-cols-2 gap-x-4 gap-y-2">
        <div className="flex justify-between">
          <span className="text-gray-400">Bars:</span>
          <span className="text-white font-semibold">{formatCount(estimate.bars)}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-gray-400">Folds:</span>
          <span className="text-white font-semibold">{formatCount(estimate.folds)}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-gray-400">Evals / fold:</span>
          <span className="text-white font-semibold">{formatCount(estimate.evaluations_per_fold)}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-gray-400">Backtests:</span>
          <span className="text-white font-semibold">{formatCount(estimate.backtests)}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-gray-400">Estimated time:</span>
          <span className="text-white font-semibold">{formatSeconds(estimate.estimated_seconds)}</span>
        </div>
        {estimate.limit_seconds != null && (
          <div className="flex justify-between">
            <span className="text-gray-400">Time limit:</span>
            <span className="text-white font-semibold">{formatSeconds(estimate.limit_seconds)}</span>
          </div>
        )}
        {estimate.stops_at_seconds != null && (
          <div className="flex justify-between col-span-2">
            <span className="text-gray-400">Stops at:</span>
            <span className="text-white font-semibold">{formatSeconds(estimate.stops_at_seconds)}</span>
          </div>
        )}
      </div>
    </div>
  )
}

interface WalkForwardConfirmDialogProps {
  isOpen: boolean
  errorMessage: string
  estimate?: WalkForwardEstimate | null
  isSubmitting?: boolean
  onCancel: () => void
  onConfirm: () => void
}

/**
 * Confirmation dialog shown when a walk-forward start route returns 409
 * `{ requires_confirmation: true, error, estimate, run_id }`.
 */
export function WalkForwardConfirmDialog({
  isOpen,
  errorMessage,
  estimate,
  isSubmitting = false,
  onCancel,
  onConfirm,
}: WalkForwardConfirmDialogProps) {
  if (!isOpen) return null

  return (
    <div className="fixed inset-0 bg-black bg-opacity-60 flex items-center justify-center z-50 p-4">
      <div className="bg-[#1A1D2D] rounded-lg shadow-lg w-full max-w-md p-6 border border-gray-700">
        <div className="flex justify-between items-center mb-4">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-5 h-5 text-yellow-400 shrink-0" />
            <h2 className="text-xl font-bold text-white">Confirm Long Walk-Forward Run</h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={isSubmitting}
            className="text-gray-400 hover:text-white disabled:opacity-50"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-4">
          <div className="bg-yellow-900/50 border border-yellow-600 rounded-lg p-3">
            <p className="text-yellow-100 text-sm whitespace-pre-line">{errorMessage}</p>
          </div>

          {estimate && <WalkForwardEstimateDetails estimate={estimate} />}

          <div className="flex gap-3 pt-1">
            <button
              type="button"
              onClick={onCancel}
              disabled={isSubmitting}
              className="flex-1 py-2 px-4 bg-gray-600 text-white rounded-md hover:bg-gray-700 transition-colors disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={onConfirm}
              disabled={isSubmitting}
              className="flex-1 py-2 px-4 bg-[#85e1fe] text-black rounded-md hover:bg-[#6bcae2] transition-colors font-semibold disabled:opacity-50"
            >
              {isSubmitting ? "Starting..." : "Confirm & Start"}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
