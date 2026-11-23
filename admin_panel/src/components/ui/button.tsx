import * as React from "react"
import { Slot as SlotPrimitive } from "radix-ui"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-all disabled:pointer-events-none disabled:opacity-[var(--panel-appearance-opacity-d2cbad71f)] [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 shrink-0 [&_svg]:shrink-0 outline-none focus-visible:border-ring focus-visible:ring-ring/[var(--panel-appearance-color-opacity-28fdae8de)] focus-visible:ring-[length:var(--panel-appearance-ring-ac33ff910)] aria-invalid:ring-destructive/[var(--panel-appearance-color-opacity-dc934fe30)] dark:aria-invalid:ring-destructive/[var(--panel-appearance-color-opacity-b322f5a71)] aria-invalid:border-destructive",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary/[var(--panel-appearance-color-opacity-883caeb7c)]",
        destructive:
          "bg-destructive text-white hover:bg-destructive/[var(--panel-appearance-color-opacity-883caeb7c)] focus-visible:ring-destructive/[var(--panel-appearance-color-opacity-dc934fe30)] dark:focus-visible:ring-destructive/[var(--panel-appearance-color-opacity-b322f5a71)] dark:bg-destructive/[var(--panel-appearance-color-opacity-f35864389)]",
        outline:
          "border bg-background shadow-xs hover:bg-accent hover:text-accent-foreground dark:bg-input/[var(--panel-appearance-color-opacity-aa57740de)] dark:border-input dark:hover:bg-input/[var(--panel-appearance-color-opacity-28fdae8de)]",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-secondary/[var(--panel-appearance-color-opacity-f39dda099)]",
        ghost:
          "hover:bg-accent hover:text-accent-foreground dark:hover:bg-accent/[var(--panel-appearance-color-opacity-28fdae8de)]",
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        default: "h-9 px-4 py-2 has-[>svg]:px-3",
        sm: "h-8 rounded-md gap-1.5 px-3 has-[>svg]:px-2.5",
        lg: "h-10 rounded-md px-6 has-[>svg]:px-4",
        icon: "size-9",
        "icon-sm": "size-8",
        "icon-lg": "size-10",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
  }) {
  const Comp = asChild ? SlotPrimitive.Slot : "button"

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
