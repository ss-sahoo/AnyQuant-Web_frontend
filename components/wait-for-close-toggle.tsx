"use client"

import { ChevronDown } from "lucide-react"
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

interface WaitForCloseToggleProps {
  checked: boolean
  onToggle: () => void
}

/** The ▾ after a builder input. Its menu sets "Waits for closes" (the input's `wait: "yes"`). */
export function WaitForCloseToggle({ checked, onToggle }: WaitForCloseToggleProps) {
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="Input options"
          title={checked ? "Waits for closes" : "Input options"}
          className={`flex h-6 w-6 items-center justify-center rounded-md transition-colors duration-200 ${checked
            ? "bg-[#85e1fe] text-black"
            : "bg-[#2A2D42] text-white hover:bg-[#3A3D47]"
            }`}
        >
          <ChevronDown className="h-3.5 w-3.5" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="border-[#2A2D42] bg-[#1A1D2D] text-white">
        <DropdownMenuCheckboxItem
          checked={checked}
          onCheckedChange={onToggle}
          className="text-white focus:bg-[#2A2D42] focus:text-white"
        >
          Waits for closes
        </DropdownMenuCheckboxItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
