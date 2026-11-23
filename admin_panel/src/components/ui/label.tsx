"use client"

import * as React from "react"
import { Label as LabelPrimitive } from "radix-ui"

import { cn } from "@/lib/utils"

function Label({
  className,
  ...props
}: React.ComponentProps<typeof LabelPrimitive.Root>) {
  return (
    <LabelPrimitive.Root
      data-slot="label"
      className={cn(
        "flex items-center gap-2 text-sm leading-none font-medium select-none group-data-[disabled=true]:pointer-events-none group-data-[disabled=true]:opacity-[var(--panel-appearance-opacity-d2cbad71f)] peer-disabled:cursor-not-allowed peer-disabled:opacity-[var(--panel-appearance-opacity-d2cbad71f)]",
        className
      )}
      {...props}
    />
  )
}

export { Label }
