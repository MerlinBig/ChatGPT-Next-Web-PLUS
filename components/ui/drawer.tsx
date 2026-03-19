"use client";

import * as React from "react";

// Lightweight Drawer implementation (bottom sheet style) without external deps.
// API compatible with shadcn/ui drawer usage in this project context.

export interface DrawerProps {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  children?: React.ReactNode;
}

export function Drawer({ open, onOpenChange, children }: DrawerProps) {
  React.useEffect(() => {
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") onOpenChange?.(false);
    };
    if (open) document.addEventListener("keydown", onEsc);
    return () => document.removeEventListener("keydown", onEsc);
  }, [open, onOpenChange]);

  return (
    <div aria-hidden={!open}>
      {open && (
        <div className="fixed inset-0 z-50">
          <div
            className="absolute inset-0 bg-black/50"
            onClick={() => onOpenChange?.(false)}
          />
          {children}
        </div>
      )}
    </div>
  );
}

export function DrawerContent({ children, className = "" }: { children?: React.ReactNode; className?: string }) {
  return (
    <div className={`absolute left-0 right-0 bottom-0 bg-white rounded-t-2xl shadow-2xl border-t p-0 ${className}`}>
      {children}
    </div>
  );
}

export function DrawerHeader({ children }: { children?: React.ReactNode }) {
  return (
    <div className="px-4 pt-4 pb-2 border-b">
      {children}
    </div>
  );
}

export function DrawerTitle({ children }: { children?: React.ReactNode }) {
  return <div className="text-base font-semibold">{children}</div>;
}

export function DrawerFooter({ children, className = "" }: { children?: React.ReactNode; className?: string }) {
  return <div className={`px-4 py-3 border-t bg-white ${className}`}>{children}</div>;
}

export function DrawerClose({ asChild, children }: { asChild?: boolean; children?: React.ReactElement<any> }) {
  if (asChild && React.isValidElement(children)) {
    return children;
  }
  return (
    <button className="text-sm text-gray-600 hover:text-gray-900" type="button">
      关闭
    </button>
  );
}
