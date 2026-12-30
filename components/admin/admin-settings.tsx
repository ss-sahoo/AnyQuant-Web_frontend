"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { AlertTriangle, Lock, RotateCcw, Save } from "lucide-react"
import { Toast, ToastClose, ToastDescription, ToastProvider, ToastTitle, ToastViewport } from "@/components/ui/toast"
import { getAdminPlatformSettings, updateAdminPlatformSettings } from "@/app/AllApiCalls"
import {
  invalidatePlatformSettings,
  type AdminSettingsDocument,
  type ChoiceSetting,
  type NumberSetting,
  type SettingEntry,
  type SettingValue,
  type SubsetSetting,
  type ValueSetting,
} from "@/lib/platform-settings"
import { formatDuration } from "@/lib/run-cost-timing"
import { cn } from "@/lib/utils"
import { AdminCard, ErrorPanel, formatDateTime } from "./admin-ui"

// The backend sends keys in registry order, grouped by `section`; these name the tabs.
const SECTION_LABELS: Record<string, string> = {
  time_budgets: "Time budgets",
  optimisation: "Optimisation",
  walk_forward: "Walk-forward",
  simulation: "Market-Sim V1",
  robust: "Market-Sim V2",
  backtest: "Trading",
  cloud: "Cloud",
}

const SECTION_NOTES: Record<string, string> = {
  simulation: "Market keys (seed, generator, overlays, zero drift, valid paths) apply to V1 and V2.",
  backtest: "Apply to every run of both strategy kinds: backtest, optimisation, walk-forward, V1, V2.",
}

/** A key's form state: numbers as typed, choices and subsets as picked. */
interface Draft {
  value?: string
  default?: string
  min?: string
  max?: string
  locked?: boolean
  allowed?: (string | boolean)[]
  choiceDefault?: string | boolean | null
}

/** Message shown in the centre of the page after a save attempt. */
interface Notice {
  id: number
  title: string
  description?: string
  variant?: "destructive"
}

const numToText = (v: unknown) => (v == null ? "" : String(v))

function toDraft(entry: SettingEntry, value: SettingValue): Draft {
  switch (entry.kind) {
    case "value":
      return { value: numToText((value as ValueSetting).value) }
    case "number": {
      const v = value as NumberSetting
      return { default: numToText(v.default), min: numToText(v.min), max: numToText(v.max), locked: v.locked ?? false }
    }
    case "choice": {
      const v = value as ChoiceSetting
      return { allowed: [...v.allowed], choiceDefault: v.default }
    }
    case "subset":
      return { allowed: [...(value as SubsetSetting).allowed] }
  }
}

/** Parses a typed number for `entry`; `{ error }` names what is wrong. */
function parseNumber(entry: SettingEntry, field: string, raw: string, nullable: boolean): { value: number | null; error?: string } {
  const text = raw.trim()
  if (text === "") return nullable ? { value: null } : { value: null, error: `${field} is required` }
  const n = Number(text)
  if (!Number.isFinite(n)) return { value: null, error: `${field} must be a number` }
  if (entry.type === "int" && !Number.isInteger(n)) return { value: null, error: `${field} must be a whole number` }
  if (entry.bounds) {
    const [low, high] = entry.bounds
    if (high == null && n < low) return { value: null, error: `${field} must be at least ${low}` }
    if (high != null && (n < low || n > high)) return { value: null, error: `${field} must be between ${low} and ${high}` }
  }
  return { value: n }
}

/** The full value a draft stands for, or `{ error }`; mirrors the backend's `_validate`. */
function fromDraft(entry: SettingEntry, draft: Draft): { value?: SettingValue; error?: string } {
  const codeDefault = entry.code_default as any
  // A key whose code default has a default must keep one (routes that always need a value).
  const defaultRequired = codeDefault.default != null
  if (entry.kind === "value") {
    const v = parseNumber(entry, "Value", draft.value ?? "", false)
    return v.error ? { error: v.error } : { value: { value: v.value as number } }
  }
  if (entry.kind === "number") {
    const d = parseNumber(entry, "Default", draft.default ?? "", !defaultRequired)
    const lo = parseNumber(entry, "Min", draft.min ?? "", true)
    const hi = parseNumber(entry, "Max", draft.max ?? "", true)
    const error = d.error || lo.error || hi.error
    if (error) return { error }
    if (lo.value != null && hi.value != null && lo.value > hi.value) return { error: "Min is above max" }
    if (d.value != null && ((lo.value != null && d.value < lo.value) || (hi.value != null && d.value > hi.value))) {
      return { error: "Default is outside min..max" }
    }
    if (draft.locked && d.value == null) return { error: "A locked setting needs a default" }
    const value: NumberSetting = { default: d.value, min: lo.value, max: hi.value }
    if (entry.lockable) value.locked = Boolean(draft.locked)
    return { value }
  }
  const allowed = (entry.options ?? []).filter((o) => draft.allowed?.includes(o))
  if (entry.kind === "subset") return { value: { allowed: allowed as string[] } }
  if (allowed.length === 0) return { error: "Allow at least one option" }
  const def = draft.choiceDefault ?? null
  if (def == null && defaultRequired) return { error: "Pick a default" }
  if (def != null && !allowed.includes(def)) return { error: "The default must be an allowed option" }
  return { value: { allowed, default: def } }
}

const sameValue = (a: SettingValue | undefined, b: SettingValue | undefined) => JSON.stringify(a) === JSON.stringify(b)

const optionLabel = (o: string | boolean) => (o === true ? "On" : o === false ? "Off" : o === "local" ? "Server (local)" : o === "cloud" ? "Cloud (droplet)" : o)

export function AdminSettings() {
  const [doc, setDoc] = useState<AdminSettingsDocument | null>(null)
  const [drafts, setDrafts] = useState<Record<string, Draft>>({})
  // Keys to reset to their code default on save (sent as null).
  const [resets, setResets] = useState<Set<string>>(new Set())
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [section, setSection] = useState<string>("")
  const [loadError, setLoadError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState<Notice | null>(null)

  // A new id remounts the toast, so a repeated message restarts its timer.
  const notify = (message: Omit<Notice, "id">) => setNotice({ ...message, id: Date.now() })

  const apply = (body: AdminSettingsDocument) => {
    setDoc(body)
    setDrafts(Object.fromEntries(body.settings.map((e) => [e.key, toDraft(e, e.value)])))
    setResets(new Set())
    setErrors({})
    setSection((current) => current || body.settings[0]?.section || "")
  }

  const load = useCallback(() => {
    setLoadError(null)
    getAdminPlatformSettings()
      .then(apply)
      .catch((e: any) =>
        setLoadError(e?.message === "Not Found" ? "The admin settings API is not available on this backend yet." : e?.message || "Failed to load settings"),
      )
  }, [])

  useEffect(load, [load])

  const sections = useMemo(() => {
    const order: string[] = []
    for (const e of doc?.settings ?? []) if (!order.includes(e.section)) order.push(e.section)
    return order
  }, [doc])

  /** `{ changes, errors }`: what Save would PATCH, only keys that differ from the saved value. */
  const pending = useMemo(() => {
    const changes: Record<string, SettingValue | null> = {}
    const found: Record<string, string> = {}
    for (const entry of doc?.settings ?? []) {
      if (resets.has(entry.key)) {
        changes[entry.key] = null
        continue
      }
      const draft = drafts[entry.key]
      if (!draft) continue
      const parsed = fromDraft(entry, draft)
      if (parsed.error) found[entry.key] = parsed.error
      else if (!sameValue(parsed.value, entry.value)) changes[entry.key] = parsed.value!
    }
    return { changes, errors: found }
  }, [doc, drafts, resets])

  const dirty = Object.keys(pending.changes).length > 0 || Object.keys(pending.errors).length > 0

  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener("beforeunload", warn)
    return () => window.removeEventListener("beforeunload", warn)
  }, [dirty])

  const edit = (key: string, patch: Partial<Draft>) => {
    setDrafts((d) => ({ ...d, [key]: { ...d[key], ...patch } }))
    setResets((r) => {
      if (!r.has(key)) return r
      const next = new Set(r)
      next.delete(key)
      return next
    })
    setErrors((e) => {
      if (!e[key]) return e
      const { [key]: _removed, ...rest } = e
      return rest
    })
  }

  const resetKey = (entry: SettingEntry) => {
    setErrors((e) => {
      const { [entry.key]: _removed, ...rest } = e
      return rest
    })
    // Never overridden: only undo the edits. Overridden: back to the code default, sent as null.
    if (!entry.overridden) {
      setDrafts((d) => ({ ...d, [entry.key]: toDraft(entry, entry.value) }))
      return
    }
    setDrafts((d) => ({ ...d, [entry.key]: toDraft(entry, entry.code_default) }))
    setResets((r) => new Set(r).add(entry.key))
  }

  const save = async () => {
    if (!doc) return
    if (Object.keys(pending.errors).length) {
      setErrors(pending.errors)
      const first = doc.settings.find((e) => pending.errors[e.key])
      if (first) setSection(first.section)
      notify({ title: "Fix the highlighted settings", variant: "destructive" })
      return
    }
    setSaving(true)
    try {
      apply(await updateAdminPlatformSettings(pending.changes))
      invalidatePlatformSettings()
      notify({ title: "Settings saved", description: "They apply to the next run of every user." })
    } catch (e: any) {
      // The backend rejects all or nothing, naming one key: "<key>: <reason>" or "<key>.<field> ...".
      const message: string = e?.message || "Settings not saved"
      const key = doc.settings
        .map((s) => s.key)
        .filter((k) => message.startsWith(k))
        .sort((a, b) => b.length - a.length)[0]
      if (key) {
        setErrors({ [key]: message })
        setSection(doc.settings.find((s) => s.key === key)!.section)
      }
      notify({ title: "Settings not saved", description: message, variant: "destructive" })
    } finally {
      setSaving(false)
    }
  }

  if (loadError) return <ErrorPanel message={loadError} onRetry={load} />
  if (!doc) return <div className="py-24 text-center text-gray-400">Loading settings…</div>

  const changedCount = Object.keys(pending.changes).length

  return (
    <div className="space-y-6 pb-28">
      <p className="text-sm text-gray-400">
        One set for every user, enforced by the server. Changes apply to the next run; running jobs keep their values.
        {doc.updated_at && (
          <> Last saved {formatDateTime(doc.updated_at)}{doc.updated_by ? ` by ${doc.updated_by}` : ""}.</>
        )}
      </p>

      <div className="flex flex-wrap gap-2" role="tablist">
        {sections.map((s) => {
          const keys = doc.settings.filter((e) => e.section === s).map((e) => e.key)
          const changed = keys.some((k) => k in pending.changes)
          const invalid = keys.some((k) => errors[k] || pending.errors[k])
          return (
            <button
              key={s}
              role="tab"
              aria-selected={section === s}
              onClick={() => setSection(s)}
              className={cn(
                "flex items-center gap-2 rounded-full px-4 py-2 text-sm border transition-colors",
                section === s ? "bg-[#6BCAE2] text-black border-[#6BCAE2]" : "border-gray-800 text-gray-300 hover:text-white hover:bg-white/5",
              )}
            >
              {SECTION_LABELS[s] ?? s}
              {invalid ? (
                <span className="w-1.5 h-1.5 rounded-full bg-red-400" aria-label="has errors" />
              ) : changed ? (
                <span className={cn("w-1.5 h-1.5 rounded-full", section === s ? "bg-black" : "bg-[#6BCAE2]")} aria-label="unsaved" />
              ) : null}
            </button>
          )
        })}
      </div>

      {SECTION_NOTES[section] && <p className="text-xs text-gray-400 -mt-2">{SECTION_NOTES[section]}</p>}

      {(() => {
        const cloudMaxJobHours = parsePositiveNumber(drafts["cloud.max_job_hours"]?.value)
        return (
          <div className="grid lg:grid-cols-2 gap-4">
            {doc.settings
              .filter((e) => e.section === section)
              .map((entry) => (
                <SettingCard
                  key={entry.key}
                  entry={entry}
                  draft={drafts[entry.key]}
                  cloudMaxJobHours={cloudMaxJobHours}
                  error={errors[entry.key] || pending.errors[entry.key]}
                  changed={entry.key in pending.changes}
                  resetting={resets.has(entry.key)}
                  onEdit={(patch) => edit(entry.key, patch)}
                  onReset={() => resetKey(entry)}
                />
              ))}
          </div>
        )
      })()}

      <div className="fixed bottom-0 right-0 left-0 md:left-16 bg-[#121420]/95 backdrop-blur border-t border-gray-800 z-30">
        <div className="max-w-7xl mx-auto px-4 md:px-8 py-4 flex items-center justify-between gap-3">
          <span className="text-sm text-gray-400">
            {Object.keys(pending.errors).length
              ? "Some settings are invalid"
              : changedCount
                ? `${changedCount} setting${changedCount === 1 ? "" : "s"} changed`
                : "All changes saved"}
          </span>
          <div className="flex gap-2">
            <button
              onClick={() => apply(doc)}
              disabled={!dirty || saving}
              className="border border-gray-700 text-white rounded-full px-4 py-2 text-sm hover:bg-white/5 disabled:opacity-40"
            >
              Discard
            </button>
            <button
              onClick={save}
              disabled={!dirty || saving}
              className="flex items-center gap-2 bg-[#6BCAE2] hover:bg-[#5AB9D1] text-black rounded-full px-5 py-2 text-sm disabled:opacity-40"
            >
              <Save className="w-4 h-4" /> {saving ? "Saving…" : "Save"}
            </button>
          </div>
        </div>
      </div>

      {/* Own viewport: the app-wide one sits bottom right, over Discard and Save. */}
      <ToastProvider duration={5000}>
        {notice && (
          <Toast
            key={notice.id}
            variant={notice.variant}
            onOpenChange={(open) => !open && setNotice(null)}
            // globals.css sets --background to a hex, which makes bg-background transparent; give it valid HSL here.
            className="[--background:231_25%_16%] [--foreground:0_0%_100%] [--border:217_19%_27%]"
          >
            <div className="grid gap-1">
              <ToastTitle>{notice.title}</ToastTitle>
              {notice.description && <ToastDescription>{notice.description}</ToastDescription>}
            </div>
            <ToastClose />
          </Toast>
        )}
        <ToastViewport className="inset-0 sm:inset-0 m-auto h-fit max-w-[420px]" />
      </ToastProvider>
    </div>
  )
}

function parseDurationSeconds(raw: string | undefined): number | null {
  if (!raw || !raw.trim()) return null
  const n = Number(raw)
  return Number.isFinite(n) && n >= 0 ? n : null
}

function parsePositiveNumber(raw: string | undefined): number | null {
  const n = parseDurationSeconds(raw)
  return n !== null && n > 0 ? n : null
}

function walkForwardCloudWarning(
  entry: SettingEntry,
  valueRaw: string | undefined,
  cloudMaxJobHours: number | null,
): string | null {
  if (entry.key !== "walk_forward.time_budget_seconds") return null
  const seconds = parseDurationSeconds(valueRaw)
  if (seconds === null || cloudMaxJobHours === null) return null
  // Droplets get +1800 s headroom above the walk-forward budget before cloud.max_job_hours kills them.
  if (seconds + 1800 <= cloudMaxJobHours * 3600) return null
  return `Cloud jobs are stopped after ${cloudMaxJobHours} h. Raise the cloud job age limit first.`
}

function SettingCard({ entry, draft, cloudMaxJobHours, error, changed, resetting, onEdit, onReset }: {
  entry: SettingEntry
  draft: Draft | undefined
  cloudMaxJobHours: number | null
  error?: string
  changed: boolean
  resetting: boolean
  onEdit: (patch: Partial<Draft>) => void
  onReset: () => void
}) {
  if (!draft) return null
  const cloudWarning = walkForwardCloudWarning(entry, draft.value, cloudMaxJobHours)
  return (
    <AdminCard className={cn(error && "border-red-500/60")}>
      <div className="flex items-start justify-between gap-3 mb-1">
        <div>
          <h3 className="text-sm text-white flex items-center gap-2">
            {entry.label}
            {changed && <span className="text-[#6BCAE2] text-xs">{resetting ? "reset on save" : "unsaved"}</span>}
            {!changed && entry.overridden && <span className="text-xs text-amber-300">changed by admin</span>}
          </h3>
          <p className="text-xs text-gray-400 font-mono">{entry.key}</p>
        </div>
        {(entry.overridden || changed) && !resetting && (
          <button
            onClick={onReset}
            className="flex items-center gap-1 text-xs text-gray-400 hover:text-white shrink-0"
            title="Back to the code default"
          >
            <RotateCcw className="w-3.5 h-3.5" /> {entry.overridden ? "Reset to default" : "Undo"}
          </button>
        )}
      </div>
      <p className="text-xs text-gray-400 mb-4">{entry.help}</p>

      {entry.kind === "value" && (
        <>
          <NumberInput entry={entry} label="Value" value={draft.value ?? ""} onChange={(v) => onEdit({ value: v })} />
          {entry.key.endsWith("_seconds") && (
            <p className="text-xs text-gray-400 mt-1.5">
              Duration: {formatDuration(parseDurationSeconds(draft.value))}
            </p>
          )}
          {cloudWarning && (
            <p className="text-xs text-amber-300 mt-2 flex items-start gap-1.5" role="status">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>{cloudWarning}</span>
            </p>
          )}
        </>
      )}

      {entry.kind === "number" && (
        <>
          <div className="grid grid-cols-3 gap-3">
            <NumberInput
              entry={entry}
              label="Default"
              value={draft.default ?? ""}
              placeholder={(entry.code_default as NumberSetting).default == null ? "Engine's own" : undefined}
              onChange={(v) => onEdit({ default: v })}
            />
            <NumberInput entry={entry} label="Min" value={draft.min ?? ""} placeholder="No min" onChange={(v) => onEdit({ min: v })} />
            <NumberInput entry={entry} label="Max" value={draft.max ?? ""} placeholder="No max" onChange={(v) => onEdit({ max: v })} />
          </div>
          {entry.lockable && (
            <label className="flex items-center gap-2 mt-3 text-xs text-gray-300 cursor-pointer">
              <input type="checkbox" checked={Boolean(draft.locked)} onChange={(e) => onEdit({ locked: e.target.checked })} />
              <Lock className="w-3.5 h-3.5" /> Lock: every run uses the default, whatever the user sends
            </label>
          )}
        </>
      )}

      {(entry.kind === "choice" || entry.kind === "subset") && (
        <div className="space-y-3">
          <div>
            <p className="text-xs text-gray-400 mb-2">Users may pick</p>
            <div className="flex flex-wrap gap-2">
              {(entry.options ?? []).map((o) => {
                const on = draft.allowed?.includes(o) ?? false
                return (
                  <label
                    key={String(o)}
                    className={cn(
                      "flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs cursor-pointer",
                      on ? "border-[#6BCAE2]/60 bg-[#6BCAE2]/10 text-white" : "border-gray-800 text-gray-400",
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={on}
                      onChange={(e) => {
                        const allowed = e.target.checked
                          ? [...(draft.allowed ?? []), o]
                          : (draft.allowed ?? []).filter((x) => x !== o)
                        // A default the admin just disallowed would be rejected; clear it instead.
                        const patch: Partial<Draft> = { allowed }
                        if (entry.kind === "choice" && !e.target.checked && draft.choiceDefault === o) patch.choiceDefault = null
                        onEdit(patch)
                      }}
                    />
                    {optionLabel(o)}
                  </label>
                )
              })}
            </div>
          </div>
          {entry.kind === "choice" && (
            <label className="flex flex-col gap-1 text-xs text-gray-400 max-w-xs">
              Default
              <select
                value={draft.choiceDefault == null ? "" : JSON.stringify(draft.choiceDefault)}
                onChange={(e) => onEdit({ choiceDefault: e.target.value === "" ? null : JSON.parse(e.target.value) })}
                className="bg-[#141721] text-white rounded-md px-3 py-2 border border-gray-800 focus:outline-none focus:border-[#6BCAE2]"
              >
                {(entry.code_default as ChoiceSetting).default == null && <option value="">None (engine's own)</option>}
                {(draft.allowed ?? []).map((o) => (
                  <option key={String(o)} value={JSON.stringify(o)}>
                    {optionLabel(o)}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      )}

      {error ? (
        <p className="text-xs text-red-400 mt-3">{error}</p>
      ) : (
        <p className="text-xs text-gray-400 mt-3">Code default: {describeValue(entry, entry.code_default)}</p>
      )}
    </AdminCard>
  )
}

function NumberInput({ entry, label, value, placeholder, onChange }: {
  entry: SettingEntry
  label: string
  value: string
  placeholder?: string
  onChange: (v: string) => void
}) {
  return (
    <label className="flex flex-col gap-1 text-xs text-gray-400">
      {label}
      <input
        type="number"
        inputMode={entry.type === "int" ? "numeric" : "decimal"}
        step={entry.type === "int" ? "1" : "any"}
        min={entry.bounds?.[0]}
        max={entry.bounds?.[1] ?? undefined}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className="bg-[#141721] text-white rounded-md px-3 py-2 border border-gray-800 focus:outline-none focus:border-[#6BCAE2] placeholder:text-gray-400"
      />
    </label>
  )
}

/** One-line reading of a value, for the "Code default" hint. */
function describeValue(entry: SettingEntry, value: SettingValue): string {
  const show = (v: unknown, none: string) => (v == null ? none : String(v))
  switch (entry.kind) {
    case "value":
      return String((value as ValueSetting).value)
    case "number": {
      const v = value as NumberSetting
      return `default ${show(v.default, "engine's own")}, min ${show(v.min, "none")}, max ${show(v.max, "none")}`
    }
    case "choice": {
      const v = value as ChoiceSetting
      return `${v.allowed.map(optionLabel).join(", ")}; default ${v.default == null ? "none" : optionLabel(v.default)}`
    }
    case "subset":
      return (value as SubsetSetting).allowed.map(optionLabel).join(", ") || "none"
  }
}
