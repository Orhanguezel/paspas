import * as React from "react"
import { Slot as SlotPrimitive } from "radix-ui"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const badgeVariants = cva(
  "inline-flex items-center justify-center rounded-full border px-2 py-0.5 text-xs font-medium w-fit whitespace-nowrap shrink-0 [&>svg]:size-3 gap-1 [&>svg]:pointer-events-none focus-visible:border-ring focus-visible:ring-ring/[var(--panel-appearance-color-opacity-28fdae8de)] focus-visible:ring-[length:var(--panel-appearance-ring-ac33ff910)] aria-invalid:ring-destructive/[var(--panel-appearance-color-opacity-dc934fe30)] dark:aria-invalid:ring-destructive/[var(--panel-appearance-color-opacity-b322f5a71)] aria-invalid:border-destructive transition-[color,box-shadow] overflow-hidden",
  {
    variants: {
      variant: {
        default:
          "border-transparent bg-primary text-primary-foreground [a&]:hover:bg-primary/[var(--panel-appearance-color-opacity-883caeb7c)]",
        secondary:
          "border-transparent bg-secondary text-secondary-foreground [a&]:hover:bg-secondary/[var(--panel-appearance-color-opacity-883caeb7c)]",
        destructive:
          "border-transparent bg-destructive text-white [a&]:hover:bg-destructive/[var(--panel-appearance-color-opacity-883caeb7c)] focus-visible:ring-destructive/[var(--panel-appearance-color-opacity-dc934fe30)] dark:focus-visible:ring-destructive/[var(--panel-appearance-color-opacity-b322f5a71)] dark:bg-destructive/[var(--panel-appearance-color-opacity-f35864389)]",
        outline:
          "text-foreground [a&]:hover:bg-accent [a&]:hover:text-accent-foreground",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

function Badge({
  className,
  variant,
  asChild = false,
  ...props
}: React.ComponentProps<"span"> &
  VariantProps<typeof badgeVariants> & { asChild?: boolean }) {
  const Comp = asChild ? SlotPrimitive.Slot : "span"

  return (
    <Comp
      data-slot="badge"
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    />
  )
}

export { Badge, badgeVariants }
