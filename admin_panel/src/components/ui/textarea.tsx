import * as React from "react"

import { cn } from "@/lib/utils"

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "border-input placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-ring/[var(--panel-appearance-color-opacity-28fdae8de)] aria-invalid:ring-destructive/[var(--panel-appearance-color-opacity-dc934fe30)] dark:aria-invalid:ring-destructive/[var(--panel-appearance-color-opacity-b322f5a71)] aria-invalid:border-destructive dark:bg-input/[var(--panel-appearance-color-opacity-aa57740de)] flex field-sizing-content min-h-16 w-full rounded-md border bg-transparent px-3 py-2 text-base shadow-xs transition-[color,box-shadow] outline-none focus-visible:ring-[length:var(--panel-appearance-ring-ac33ff910)] disabled:cursor-not-allowed disabled:opacity-[var(--panel-appearance-opacity-d2cbad71f)] md:text-sm",
        className
      )}
      {...props}
    />
  )
}

export { Textarea }
