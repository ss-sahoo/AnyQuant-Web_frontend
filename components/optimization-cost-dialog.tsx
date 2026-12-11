"use client"

import React, { useState, useEffect } from 'react'
import { AlertTriangle, X } from 'lucide-react'
import { getOptimizationCosts } from '@/app/AllApiCalls'
import { WalkForwardEstimateDetails, type WalkForwardEstimate } from './walk-forward-confirm-dialog'

interface OptimizationCostDialogProps {
  isOpen: boolean
  onClose: () => void
  onConfirm: () => void
  optimizationType: 'regular' | 'walk_forward' | 'simulation' | 'robust'
  /** Robust only: prices the quote for this search budget. */
  timeBudgetSeconds?: number
  /** Shown under the quote, e.g. what the run does and doesn't include. */
  notes?: string[]
  /** Walk-forward only: fetches /api/walk-forward-estimate/ before submit. */
  fetchWalkForwardEstimate?: () => Promise<WalkForwardEstimate | null>
}

interface CostInfo {
  estimated_cost: string
  estimated_time_hours: number
  droplet_size: string
  description: string
}

interface CostEstimate {
  cost_estimates: {
    regular: CostInfo
    walk_forward: CostInfo
    // Missing from backends that predate cloud market simulations.
    simulation?: CostInfo
    robust?: CostInfo
  }
  pricing_info: {
    currency: string
    billing_increment: string
    minimum_charge: string
    note: string
  }
}

export const OptimizationCostDialog: React.FC<OptimizationCostDialogProps> = ({
  isOpen,
  onClose,
  onConfirm,
  optimizationType,
  timeBudgetSeconds,
  notes,
  fetchWalkForwardEstimate,
}) => {
  const [costs, setCosts] = useState<CostEstimate | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string>('')
  const [wfEstimate, setWfEstimate] = useState<WalkForwardEstimate | null>(null)
  const [wfEstimateLoading, setWfEstimateLoading] = useState(false)

  useEffect(() => {
    if (!isOpen) return
    loadCosts()
    if (optimizationType === 'walk_forward' && fetchWalkForwardEstimate) {
      let cancelled = false
      setWfEstimate(null)
      setWfEstimateLoading(true)
      fetchWalkForwardEstimate()
        .then((est) => {
          if (!cancelled) setWfEstimate(est ?? null)
        })
        .catch((err) => {
          console.warn('Walk-forward estimate failed:', err)
          if (!cancelled) setWfEstimate(null)
        })
        .finally(() => {
          if (!cancelled) setWfEstimateLoading(false)
        })
      return () => {
        cancelled = true
      }
    } else {
      setWfEstimate(null)
      setWfEstimateLoading(false)
    }
  }, [isOpen, timeBudgetSeconds, optimizationType])

  const loadCosts = async () => {
    try {
      setLoading(true)
      setError('')
      setCosts(null)
      const costData = await getOptimizationCosts(
        optimizationType === 'robust' && timeBudgetSeconds != null
          ? { time_budget_seconds: timeBudgetSeconds }
          : undefined,
      )
      console.log(' Cost data received:', costData)
      setCosts(costData)
    } catch (err: any) {
      console.error('🔍 Error loading costs:', err)
      setError(err.message || 'Failed to load cost estimates')
    } finally {
      setLoading(false)
    }
  }

  if (!isOpen) return null

  const currentCostInfo = costs?.cost_estimates?.[optimizationType]
  const runTitle = optimizationType === 'regular' ? 'Regular Optimization'
    : optimizationType === 'walk_forward' ? 'Walk Forward Optimization'
    : optimizationType === 'robust' ? 'Robust Optimisation (Market Simulation V2)'
    : 'Market Simulation'

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
      <div className="bg-[#1A1D2D] rounded-lg shadow-lg w-full max-w-md p-6">
        <div className="flex justify-between items-center mb-4">
          <h2 className="text-2xl font-bold text-white">
            {optimizationType === 'simulation' ? 'Market Simulation Cost Estimate'
              : optimizationType === 'robust' ? 'Robust Optimisation Cost Estimate'
              : 'Optimization Cost Estimate'}
          </h2>
          <button 
            onClick={onClose}
            className="text-gray-400 hover:text-white"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        {loading && (
          <div className="text-center py-8">
            <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-[#85e1fe]"></div>
            <p className="text-gray-400 mt-2">Loading cost estimates...</p>
          </div>
        )}

        {error && (
          <div className="bg-red-900 border border-red-700 rounded-lg p-4 mb-4">
            <p className="text-red-200">{error}</p>
            <button 
              onClick={loadCosts}
              className="mt-2 text-red-300 hover:text-red-100 underline"
            >
              Try again
            </button>
          </div>
        )}

        {costs && (
          <div className="space-y-4">
            {/* Until the backend prices a run type, say so rather than leave
                the dialog without its Confirm button. */}
            {!currentCostInfo ? (
              <div className="bg-[#141721] rounded-lg p-4">
                <h3 className="text-lg font-semibold text-white mb-3">{runTitle}</h3>
                <p className="text-sm text-gray-300">
                  The server has no cost estimate for this run yet. It runs on a billed droplet.
                </p>
              </div>
            ) : (
            <div className="bg-[#141721] rounded-lg p-4">
              <h3 className="text-lg font-semibold text-white mb-3">
                {runTitle}
              </h3>
              
              <div className="space-y-3">
                <div className="flex justify-between">
                  <span className="text-gray-400">Estimated Cost:</span>
                  <span className="text-white font-semibold">
                    ${parseFloat(currentCostInfo.estimated_cost).toFixed(2)}
                  </span>
                </div>
                
                <div className="flex justify-between">
                  <span className="text-gray-400">Estimated Runtime:</span>
                  <span className="text-white font-semibold">
                    {currentCostInfo.estimated_time_hours} hours
                  </span>
                </div>
                
                <div className="flex justify-between">
                  <span className="text-gray-400">Droplet Size:</span>
                  <span className="text-white font-semibold">
                    {currentCostInfo.droplet_size}
                  </span>
                </div>
                
                {optimizationType === 'robust' && timeBudgetSeconds != null && (
                  <div className="flex justify-between">
                    <span className="text-gray-400">Time Budget:</span>
                    <span className="text-white font-semibold">
                      {timeBudgetSeconds.toLocaleString()} s
                    </span>
                  </div>
                )}

                <div className="text-sm text-gray-300 mt-2">
                  {currentCostInfo.description}
                </div>
              </div>
            </div>
            )}

            {notes && notes.length > 0 && (
              <ul className="bg-[#141721] rounded-lg p-3 space-y-1 text-sm text-gray-300 list-disc list-inside">
                {notes.map((note) => <li key={note}>{note}</li>)}
              </ul>
            )}

            {optimizationType === 'walk_forward' && wfEstimateLoading && (
              <div className="bg-[#141721] rounded-lg p-3 text-xs text-gray-400">
                Checking walk-forward runtime estimate...
              </div>
            )}

            {optimizationType === 'walk_forward' && wfEstimate && (
              <div className="space-y-3">
                <WalkForwardEstimateDetails estimate={wfEstimate} />
                {wfEstimate.warning && (
                  <div className="bg-yellow-900/60 border border-yellow-600 rounded-lg p-3 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-yellow-400 shrink-0 mt-0.5" />
                    <p className="text-yellow-100 text-sm whitespace-pre-line">{wfEstimate.warning}</p>
                  </div>
                )}
              </div>
            )}

            <div className="bg-yellow-900 border border-yellow-700 rounded-lg p-3">
              <p className="text-yellow-200 text-sm">
                <strong>Note:</strong> {costs.pricing_info.note}
              </p>
            </div>

            <div className="flex gap-3">
              <button
                onClick={onClose}
                className="flex-1 py-2 px-4 bg-gray-600 text-white rounded-md hover:bg-gray-700 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={onConfirm}
                className="flex-1 py-2 px-4 bg-[#85e1fe] text-black rounded-md hover:bg-[#6bcae2] transition-colors font-semibold"
              >
                Confirm & Start
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
