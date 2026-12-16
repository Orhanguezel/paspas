"use client"

import * as React from "react"
import { Dialog as SheetPrimitive, Slot } from "radix-ui"
import { XIcon } from "lucide-react"

import { cn } from "@/lib/utils"

function Sheet({ ...props }: React.ComponentProps<typeof SheetPrimitive.Root>) {
  return <SheetPrimitive.Root data-slot="sheet" {...props} />
}

function SheetTrigger({
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Trigger>) {
  return <SheetPrimitive.Trigger data-slot="sheet-trigger" {...props} />
}

function SheetClose({
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Close>) {
  return <SheetPrimitive.Close data-slot="sheet-close" {...props} />
}

function SheetPortal({
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Portal>) {
  return <SheetPrimitive.Portal data-slot="sheet-portal" {...props} />
}

function SheetOverlay({
  className,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Overlay>) {
  return (
    <SheetPrimitive.Overlay
      data-slot="sheet-overlay"
      className={cn(
        "data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 fixed inset-0 z-50 bg-black/[var(--panel-appearance-color-opacity-28fdae8de)]",
        className
      )}
      {...props}
    />
  )
}

type SheetContentProps = React.ComponentProps<typeof SheetPrimitive.Content> & {
  side?: "top" | "right" | "bottom" | "left";
  variant?: "panel" | "navigation";
  scroll?: "panel" | "body";
  returnFocus?: () => HTMLElement | null;
};

const sideClasses = {
  right: "data-[state=closed]:slide-out-to-right data-[state=open]:slide-in-from-right inset-y-0 right-0 h-full border-l",
  left: "data-[state=closed]:slide-out-to-left data-[state=open]:slide-in-from-left inset-y-0 left-0 h-full border-r",
  top: "data-[state=closed]:slide-out-to-top data-[state=open]:slide-in-from-top inset-x-0 top-0 h-auto border-b",
  bottom: "data-[state=closed]:slide-out-to-bottom data-[state=open]:slide-in-from-bottom inset-x-0 bottom-0 h-auto border-t",
};

function SheetContent({
  className,
  children,
  side = "right",
  variant = "panel",
  scroll = "panel",
  returnFocus,
  onOpenAutoFocus,
  onCloseAutoFocus,
  ...props
}: SheetContentProps) {
  const panel = side === "right" && variant === "panel";
  const close = React.useRef<HTMLButtonElement>(null);

  return (
    <SheetPortal>
      <SheetOverlay data-sheet-kind={panel ? "panel" : undefined} />
      <SheetPrimitive.Content
        data-slot="sheet-content"
        data-sheet-kind={panel ? "panel" : undefined}
        className={cn(
          "bg-background data-[state=open]:animate-in data-[state=closed]:animate-out fixed z-50 flex flex-col shadow-lg transition ease-in-out data-[state=closed]:duration-[var(--panel-appearance-duration-13a634fef)] data-[state=open]:duration-[var(--panel-appearance-duration-c189a1108)]",
          sideClasses[side],
          !panel && "gap-4",
          !panel && (side === "left" || side === "right") && "w-3/4 sm:max-w-sm",
          className,
        )}
        onOpenAutoFocus={(event) => {
          onOpenAutoFocus?.(event);
          if (!panel || event.defaultPrevented) return;
          const title = event.target instanceof HTMLElement
            ? event.target.querySelector<HTMLElement>('[data-slot="sheet-title"]')
            : null;
          event.preventDefault();
          (title ?? close.current)?.focus();
        }}
        onCloseAutoFocus={(event) => {
          onCloseAutoFocus?.(event);
          if (event.defaultPrevented) return;
          const element = returnFocus?.();
          if (!element?.isConnected) return;
          event.preventDefault();
          element.focus();
        }}
        {...props}
      >
        {panel ? <div data-slot="sheet-viewport" data-sheet-scroll={scroll}>{children}</div> : children}
        <SheetPrimitive.Close
          ref={close}
          data-slot={panel ? "sheet-dismiss" : undefined}
          className={panel ? undefined : "ring-offset-background focus:ring-ring absolute top-4 right-4 rounded-xs p-1 focus:outline-hidden focus:ring-2"}
        >
          <XIcon className="size-4" aria-hidden="true" />
          <span className="sr-only">{panel ? "Paneli kapat" : "Close"}</span>
        </SheetPrimitive.Close>
      </SheetPrimitive.Content>
    </SheetPortal>
  )
}

function SheetBody({ asChild, ...props }: React.ComponentProps<"div"> & { asChild?: boolean }) {
  const Component = asChild ? Slot.Root : "div";
  return <Component data-slot="sheet-body" {...props} />;
}

function SheetForm(props: React.ComponentProps<"form">) {
  return <form data-slot="sheet-form" {...props} />;
}

function SheetHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sheet-header"
      className={cn("flex flex-col gap-1.5 p-4", className)}
      {...props}
    />
  )
}

function SheetFooter({ className, actions = "row", ...props }: React.ComponentProps<"div"> & { actions?: "row" | "grid" }) {
  return (
    <div
      data-slot="sheet-footer"
      data-sheet-actions={actions}
      className={cn("mt-auto flex flex-col gap-2 p-4", className)}
      {...props}
    />
  )
}

function SheetTitle({
  className,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Title>) {
  return (
    <SheetPrimitive.Title
      data-slot="sheet-title"
      tabIndex={-1}
      title={typeof props.children === "string" ? props.children : undefined}
      className={cn("text-foreground font-semibold", className)}
      {...props}
    />
  )
}

function SheetDescription({
  className,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Description>) {
  return (
    <SheetPrimitive.Description
      data-slot="sheet-description"
      className={cn("text-muted-foreground text-sm", className)}
      {...props}
    />
  )
}

export {
  Sheet,
  SheetTrigger,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetBody,
  SheetForm,
  SheetFooter,
  SheetTitle,
  SheetDescription,
}
