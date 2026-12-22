"use client"

import type React from "react"
import { useState } from "react"
import { Eye, EyeOff } from "lucide-react"
import { createAdminUser } from "@/app/AllApiCalls"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useToast } from "@/components/ui/use-toast"
import { AdminCard } from "./admin-ui"

// The backend's column limits; it answers 400 past them.
const EMAIL_MAX_LENGTH = 60
const PROFILE_MAX_LENGTH = 20

type TextField =
  | "email" | "password" | "username" | "phoneno" | "firstname" | "lastname"
  | "gender" | "position" | "city" | "state" | "country"

const PROFILE_FIELDS: [TextField, string][] = [
  ["username", "Username"],
  ["phoneno", "Phone"],
  ["firstname", "First name"],
  ["lastname", "Last name"],
  ["gender", "Gender"],
  ["position", "Position"],
  ["city", "City"],
  ["state", "State"],
  ["country", "Country"],
]

const EMPTY_TEXT = Object.fromEntries(
  (["email", "password", ...PROFILE_FIELDS.map(([key]) => key)] as TextField[]).map((key) => [key, ""]),
) as Record<TextField, string>

const LABEL_CLASS = "text-xs font-normal text-gray-400"
const INPUT_CLASS = "bg-[#141721] text-white border-gray-800 placeholder:text-gray-600 focus-visible:ring-[#6BCAE2] focus-visible:ring-offset-0"
const CHECKBOX_CLASS = "border-gray-500 data-[state=checked]:bg-[#6BCAE2] data-[state=checked]:border-[#6BCAE2] data-[state=checked]:text-black"
// globals.css sets --background to a hex, which makes bg-background transparent; give it valid HSL here.
const TOAST_CLASS = "[--background:231_25%_16%] [--foreground:0_0%_100%] [--border:217_19%_27%]"

interface AdminCreateUserProps {
  onCreated?: () => void
}

/** Staff-only form that creates an account through POST /api/admin/users/. */
export function AdminCreateUser({ onCreated }: AdminCreateUserProps) {
  const { toast } = useToast()
  const [text, setText] = useState(EMPTY_TEXT)
  const [isStaff, setIsStaff] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({})

  const setField = (key: TextField, value: string) => setText((current) => ({ ...current, [key]: value }))

  const reset = () => {
    setText(EMPTY_TEXT)
    setIsStaff(false)
    setShowPassword(false)
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (isStaff && !window.confirm("This account will have full admin access. Create it?")) return

    // Blank optional fields are left out rather than sent as "". is_active is
    // left to the backend, which makes the account active.
    const body: Record<string, string | boolean> = { is_staff: isStaff }
    for (const [key, value] of Object.entries(text)) {
      const trimmed = key === "password" ? value : value.trim()
      if (trimmed) body[key] = trimmed
    }

    setSubmitting(true)
    setError(null)
    setFieldErrors({})
    try {
      const account = await createAdminUser(body)
      toast({ title: `Account created: ${account.email}`, className: TOAST_CLASS })
      reset()
      onCreated?.()
    } catch (err: any) {
      setError(err?.message || "Failed to create account")
      setFieldErrors(err?.errors ?? {})
    } finally {
      setSubmitting(false)
    }
  }

  const errorsFor = (key: TextField) =>
    fieldErrors[key]?.map((message) => (
      <p key={message} className="text-xs text-red-400">{message}</p>
    ))

  return (
    <AdminCard title="Create account">
      <form onSubmit={submit} className="space-y-4">
        <p className="text-xs text-gray-500">
          The user logs in with email, username or phone. No email is sent.
        </p>
        {error && (
          <p className="bg-red-500/10 border border-red-500/40 text-red-200 rounded-md px-3 py-2 text-sm">{error}</p>
        )}

        <div className="grid gap-4 md:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="create-user-email" className={LABEL_CLASS}>
              Email <span className="text-red-400">*</span>
            </Label>
            <Input
              id="create-user-email"
              type="email"
              required
              maxLength={EMAIL_MAX_LENGTH}
              autoComplete="off"
              value={text.email}
              onChange={(e) => setField("email", e.target.value)}
              className={INPUT_CLASS}
            />
            {errorsFor("email")}
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="create-user-password" className={LABEL_CLASS}>
              Password <span className="text-red-400">*</span>
            </Label>
            <div className="relative">
              <Input
                id="create-user-password"
                type={showPassword ? "text" : "password"}
                required
                autoComplete="new-password"
                value={text.password}
                onChange={(e) => setField("password", e.target.value)}
                className={`${INPUT_CLASS} pr-10`}
              />
              <button
                type="button"
                onClick={() => setShowPassword((shown) => !shown)}
                className="absolute inset-y-0 right-0 flex items-center px-3 text-gray-400 hover:text-white"
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <p className="text-xs text-gray-500">
              8+ characters, not common, not all digits, not too similar to the email or username.
            </p>
            {errorsFor("password")}
          </div>

          {PROFILE_FIELDS.map(([key, label]) => (
            <div key={key} className="flex flex-col gap-1.5">
              <Label htmlFor={`create-user-${key}`} className={LABEL_CLASS}>{label}</Label>
              <Input
                id={`create-user-${key}`}
                type={key === "phoneno" ? "tel" : "text"}
                maxLength={PROFILE_MAX_LENGTH}
                autoComplete="off"
                value={text[key]}
                onChange={(e) => setField(key, e.target.value)}
                className={INPUT_CLASS}
              />
              {errorsFor(key)}
            </div>
          ))}
        </div>

        <div className="flex flex-wrap gap-6">
          <div className="flex items-center gap-2">
            <Checkbox
              id="create-user-staff"
              checked={isStaff}
              onCheckedChange={(checked) => setIsStaff(checked === true)}
              className={CHECKBOX_CLASS}
            />
            <Label htmlFor="create-user-staff" className="text-sm font-normal text-gray-200">Admin (staff)</Label>
          </div>
        </div>

        <div className="flex justify-end">
          <Button
            type="submit"
            disabled={submitting}
            className="bg-[#6BCAE2] hover:bg-[#5AB9D1] text-black rounded-full px-5"
          >
            {submitting ? "Creating…" : "Create account"}
          </Button>
        </div>
      </form>
    </AdminCard>
  )
}
