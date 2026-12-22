// Admin-set platform settings: one global set the backend applies to every run.
// Contract: ../AnyQuant/docs/admin-settings.md (registry in accountAPIs/platform_settings.py).
// The backend enforces every value; the frontend reads them only so run forms
// show the same defaults, ranges and options. Until the request returns, or if
// it fails, `settings` is empty and callers keep their built-in values.

import { useEffect, useState } from "react"
import { getPlatformSettings } from "@/app/AllApiCalls"

export type SettingKind = "value" | "number" | "choice" | "subset"

/** `{ value }`: a platform constant users never send. */
export interface ValueSetting { value: number | string | boolean }
/** `default` fills an omitted field (null: engine's own); `min`/`max` bound a sent one (null: unbounded). */
export interface NumberSetting { default: number | null; min: number | null; max: number | null; locked?: boolean }
/** Users may pick only from `allowed`; `default` fills an omitted field (null: engine's own). */
export interface ChoiceSetting { allowed: (string | boolean)[]; default: string | boolean | null }
/** Each item users send must be in `allowed`. */
export interface SubsetSetting { allowed: string[] }

export type SettingValue = ValueSetting | NumberSetting | ChoiceSetting | SubsetSetting

/** GET /api/platform-settings/: current values by key, plus whether the caller is staff. */
export interface PlatformSettings {
  is_admin: boolean
  settings: Record<string, SettingValue>
}

/** One registry entry, as GET /api/admin/platform-settings/ lists it. */
export interface SettingEntry {
  key: string
  section: string
  label: string
  kind: SettingKind
  type: "int" | "float" | "str" | "bool"
  options: (string | boolean)[] | null
  /** Hard limits for any number the admin types; a null upper limit means none. */
  bounds: [number, number | null] | null
  lockable: boolean
  help: string
  code_default: SettingValue
  value: SettingValue
  overridden: boolean
}

export interface AdminSettingsDocument {
  settings: SettingEntry[]
  updated_at: string | null
  updated_by: string | null
}

const EMPTY: PlatformSettings = { is_admin: false, settings: {} }

/** A `number` key's value, or null when the backend did not send it. */
export function numberSetting(s: PlatformSettings, key: string): NumberSetting | null {
  const v = s.settings[key] as NumberSetting | undefined
  return v && "min" in v ? v : null
}

/** A `choice` key's value, or null when the backend did not send it. */
export function choiceSetting(s: PlatformSettings, key: string): ChoiceSetting | null {
  const v = s.settings[key] as ChoiceSetting | undefined
  return v && "allowed" in v && "default" in v ? v : null
}

/** Message when an `*.execution` key does not allow `execution`, else null. */
export function executionBlocker(s: PlatformSettings, key: string, execution: "local" | "cloud", what: string): string | null {
  const choice = choiceSetting(s, key)
  if (!choice || choice.allowed.includes(execution)) return null
  return `${what} on ${execution === "cloud" ? "the cloud" : "the server"} is disabled by the administrator`
}

// One request per page load, shared by every component that asks.
let cached: PlatformSettings | null = null
let inflight: Promise<PlatformSettings> | null = null

function loadPlatformSettings(): Promise<PlatformSettings> {
  if (cached) return Promise.resolve(cached)
  if (!inflight) {
    inflight = getPlatformSettings()
      .then((raw: any) => {
        cached = {
          is_admin: raw?.is_admin === true,
          settings: raw && typeof raw.settings === "object" && raw.settings ? raw.settings : {},
        }
        return cached
      })
      // Settings only shape the forms; the backend still validates each run, so run without them.
      .catch(() => EMPTY)
      .finally(() => {
        inflight = null
      })
  }
  return inflight
}

/** Drop the cache, e.g. after an admin saves new settings. */
export function invalidatePlatformSettings() {
  cached = null
}

/** `{ settings, loaded }`; `settings.settings` is empty until the request returns. */
export function usePlatformSettings(): { settings: PlatformSettings; loaded: boolean } {
  const [settings, setSettings] = useState<PlatformSettings>(cached ?? EMPTY)
  const [loaded, setLoaded] = useState(cached != null)
  useEffect(() => {
    let alive = true
    loadPlatformSettings().then((s) => {
      if (!alive) return
      setSettings(s)
      setLoaded(true)
    })
    return () => {
      alive = false
    }
  }, [])
  return { settings, loaded }
}
