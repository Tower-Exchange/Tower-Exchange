"use client";

import { useEffect, useId, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeftRight,
  Check,
  ChevronDown,
  Route,
  type LucideIcon,
} from "lucide-react";

import { cn } from "@/lib/utils";

export type TradeMode = "swap" | "bridge";

type TradeModeOption = {
  id: TradeMode;
  label: string;
  description: string;
  icon: LucideIcon;
};

// Add future trade modes (e.g. recurring orders) here.
const TRADE_MODES: TradeModeOption[] = [
  {
    id: "swap",
    label: "Swap",
    description: "Trade tokens on Arc at the best route.",
    icon: ArrowLeftRight,
  },
  {
    id: "bridge",
    label: "Bridge",
    description: "Move USDC and EURC across chains.",
    icon: Route,
  },
];

type TradeModeDropdownProps = {
  value: TradeMode;
  onSelect: (mode: TradeMode) => void;
  className?: string;
};

/**
 * Swap/Bridge mode picker for the top of the trade card. The menu spans the
 * nearest positioned ancestor (the card's header row), so give that row
 * `relative`.
 */
export default function TradeModeDropdown({
  value,
  onSelect,
  className,
}: TradeModeDropdownProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const active =
    TRADE_MODES.find((mode) => mode.id === value) ?? TRADE_MODES[0];
  const ActiveIcon = active.icon;

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const handleSelect = (mode: TradeMode) => {
    setOpen(false);
    if (mode !== value) {
      onSelect(mode);
    }
  };

  return (
    <div ref={containerRef} className={className}>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((current) => !current)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        className="inline-flex items-center gap-2 rounded-full border border-border bg-secondary px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
      >
        <ActiveIcon className="h-4 w-4 text-primary" aria-hidden />
        <span>{active.label}</span>
        <ChevronDown
          className={cn(
            "h-4 w-4 text-muted-foreground transition-transform duration-200",
            open && "rotate-180",
          )}
          aria-hidden
        />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            id={menuId}
            role="menu"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.15 }}
            className="absolute inset-x-0 top-full z-30 mt-2 rounded-2xl border border-border bg-card p-1.5 shadow-[0_16px_40px_rgba(0,0,0,0.45)]"
          >
            {TRADE_MODES.map((mode) => {
              const Icon = mode.icon;
              const isActive = mode.id === value;
              return (
                <button
                  key={mode.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={isActive}
                  onClick={() => handleSelect(mode.id)}
                  className={cn(
                    "flex w-full items-start gap-3 rounded-xl p-2.5 text-left transition-colors",
                    isActive ? "bg-accent" : "hover:bg-white/[0.04]",
                  )}
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
                    <Icon className="h-5 w-5" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium text-foreground">
                      {mode.label}
                    </span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">
                      {mode.description}
                    </span>
                  </span>
                  {isActive && (
                    <Check
                      className="mt-0.5 h-4 w-4 shrink-0 text-primary"
                      aria-hidden
                    />
                  )}
                </button>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
