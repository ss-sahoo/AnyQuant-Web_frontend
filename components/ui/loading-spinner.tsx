"use client"

import { createPortal } from "react-dom"

const HEAD_COLOR = "#12c6fb"
// Clockwise from the top: invisible, then light cyan, then the solid head, so
// the arc's tail fades out behind the head as it spins.
const ARC_GRADIENT = `conic-gradient(from 0deg, rgba(133, 225, 254, 0) 0deg, rgba(133, 225, 254, 0.35) 140deg, ${HEAD_COLOR} 360deg)`
const THICKNESS_RATIO = 0.18

interface LoadingSpinnerProps {
  size?: number
  className?: string
}

/** Spinning cyan ring whose arc fades from a rounded solid head to nothing. */
export function LoadingSpinner({ size = 48, className = "" }: LoadingSpinnerProps) {
  const thickness = Math.max(3, Math.round(size * THICKNESS_RATIO))
  const ringMask = `radial-gradient(farthest-side, transparent calc(100% - ${thickness}px), #000 calc(100% - ${thickness}px))`

  return (
    <div className={`relative animate-spin ${className}`} style={{ width: size, height: size }} aria-hidden="true">
      <div
        className="absolute inset-0 rounded-full"
        style={{ background: ARC_GRADIENT, WebkitMask: ringMask, mask: ringMask }}
      />
      {/* Sits on the seam at the top, rounding off the arc's solid end. */}
      <div
        className="absolute top-0 rounded-full"
        style={{ width: thickness, height: thickness, left: `calc(50% - ${thickness / 2}px)`, background: HEAD_COLOR }}
      />
    </div>
  )
}

interface LoadingOverlayProps {
  message: string
}

/**
 * Full-screen spinner that blocks clicks while something slow finishes.
 * Portalled to <body> so a transformed ancestor cannot trap its fixed position.
 */
export function LoadingOverlay({ message }: LoadingOverlayProps) {
  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex flex-col items-center justify-center gap-4 bg-black/60 backdrop-blur-[1px]"
      role="status"
      aria-live="polite"
    >
      <LoadingSpinner size={56} />
      <p className="text-[10px] font-black uppercase tracking-[0.3em] text-gray-200">{message}</p>
    </div>,
    document.body,
  )
}
