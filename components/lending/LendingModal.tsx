"use client";

import { useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { X } from "lucide-react";

interface LendingModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}

export default function LendingModal({
  isOpen,
  onClose,
  title,
  children,
}: LendingModalProps) {
  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [isOpen]);

  if (typeof document === "undefined") {
    return null;
  }

  return createPortal(
    <AnimatePresence>
      {isOpen ? (
        <motion.div
          key="lending-modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-[200] flex items-center justify-center overflow-y-auto bg-black/70 px-4 backdrop-blur-md"
          style={{
            paddingTop: "max(5.5rem, env(safe-area-inset-top))",
            paddingBottom: "max(6.5rem, env(safe-area-inset-bottom))",
          }}
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.22 }}
            className="relative w-full max-w-[480px] rounded-[30px] bg-card px-5 py-4 sm:px-6 sm:py-5"
            onClick={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              onClick={onClose}
              aria-label={`Close ${title}`}
              className="absolute right-3 top-3 inline-flex h-8 w-8 items-center justify-center text-foreground transition-opacity hover:opacity-80 sm:right-4 sm:top-3.5"
            >
              <X className="h-5 w-5" />
            </button>

            <h2 className="pr-8 text-center text-base font-medium text-foreground sm:text-lg">
              {title}
            </h2>

            {children}
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>,
    document.body,
  );
}

export function LendingDetailRow({
  label,
  value,
  valueClassName = "text-foreground",
}: {
  label: string;
  value: ReactNode;
  valueClassName?: string;
}) {
  return (
    <div className="flex items-center justify-between gap-3 text-xs sm:text-sm">
      <span className="font-light text-muted-foreground">{label}</span>
      <span className={`font-medium tabular-nums ${valueClassName}`}>
        {value}
      </span>
    </div>
  );
}

export function LendingAmountInput({
  value,
  onChange,
  symbol,
  balanceLabel,
  onMax,
  disabled,
}: {
  value: string;
  onChange: (value: string) => void;
  symbol: string;
  balanceLabel?: string;
  onMax?: () => void;
  disabled?: boolean;
}) {
  return (
    <div className="mt-3 rounded-[20px] bg-card px-3.5 py-3 shadow-[inset_0_0_0_1px_#2F2F2F] sm:px-4">
      <div className="flex items-center gap-3">
        <input
          type="text"
          inputMode="decimal"
          placeholder="0.00"
          value={value}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
          className="min-w-0 flex-1 bg-transparent text-2xl font-medium text-foreground outline-none placeholder:text-muted-foreground"
        />
        <span className="shrink-0 text-sm font-medium text-foreground">
          {symbol}
        </span>
      </div>
      {balanceLabel || onMax ? (
        <div className="mt-2 flex items-center justify-between text-xs font-light text-muted-foreground">
          <span>{balanceLabel}</span>
          {onMax ? (
            <button
              type="button"
              onClick={onMax}
              disabled={disabled}
              className="font-medium text-primary transition-opacity hover:opacity-80 disabled:opacity-50"
            >
              Max
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export function LendingRiskCheckbox({
  checked,
  onChange,
  disabled,
  children,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <label className="mt-3 flex cursor-pointer items-start gap-2 text-[11px] font-light leading-snug text-muted-foreground">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-[var(--color-primary)]"
      />
      <span>{children}</span>
    </label>
  );
}
