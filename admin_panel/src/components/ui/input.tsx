import * as React from "react"

import { cn } from "@/lib/utils"

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "file:text-foreground placeholder:text-muted-foreground selection:bg-primary selection:text-primary-foreground dark:bg-input/[var(--panel-appearance-color-opacity-aa57740de)] border-input h-9 w-full min-w-0 rounded-md border bg-transparent px-3 py-1 text-base shadow-xs transition-[color,box-shadow] outline-none file:inline-flex file:h-7 file:border-[length:var(--panel-appearance-border-33a3c91b4)] file:bg-transparent file:text-sm file:font-medium disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-[var(--panel-appearance-opacity-d2cbad71f)] md:text-sm",
        "focus-visible:border-ring focus-visible:ring-ring/[var(--panel-appearance-color-opacity-28fdae8de)] focus-visible:ring-[length:var(--panel-appearance-ring-ac33ff910)]",
        "aria-invalid:ring-destructive/[var(--panel-appearance-color-opacity-dc934fe30)] dark:aria-invalid:ring-destructive/[var(--panel-appearance-color-opacity-b322f5a71)] aria-invalid:border-destructive",
        className
      )}
      {...props}
    />
  )
}

export { Input }
