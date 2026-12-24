"use client";

import { useId, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown } from "lucide-react";

import { cn } from "@/lib/utils";

export type DetailRow = {
  id: string;
  label: ReactNode;
  value: ReactNode;
};

type CollapsibleDetailsProps = {
  /** Optional line shown above the rows (e.g. a settlement badge). */
  header?: ReactNode;
  /** Rows that stay visible at all times. */
  summary?: DetailRow[];
  /** Rows hidden behind the "Details" toggle. */
  details?: DetailRow[];
  /** Extra content (e.g. an explanation) shown below hidden rows when expanded. */
  detailsFooter?: ReactNode;
  defaultOpen?: boolean;
  className?: string;
};

function Row({ label, value }: Omit<DetailRow, "id">) {
  return (
    <div className="flex items-center justify-between gap-4 py-1">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right font-medium text-foreground tabular-nums">
        {value}
      </span>
    </div>
  );
}

/**
 * Compact info card: key rows always visible, the rest tucked behind a
 * "Details (N more)" toggle so the swap/bridge forms stay uncluttered.
 */
export function CollapsibleDetails({
  header,
  summary = [],
  details = [],
  detailsFooter,
  defaultOpen = false,
  className,
}: CollapsibleDetailsProps) {
  const [open, setOpen] = useState(defaultOpen);
  const panelId = useId();
  const hasDetails = details.length > 0 || Boolean(detailsFooter);
  const hasTopContent = Boolean(header) || summary.length > 0;

  return (
    <div
      className={cn(
        "rounded-xl border border-border bg-[#121211] px-3 text-xs",
        className,
      )}
    >
      {hasTopContent && (
        <div className="py-2">
          {header}
          {summary.map(({ id, ...row }) => (
            <Row key={id} {...row} />
          ))}
        </div>
      )}

      {hasDetails && (
        <>
          <button
            type="button"
            onClick={() => setOpen((value) => !value)}
            aria-expanded={open}
            aria-controls={panelId}
            className={cn(
              "flex w-full items-center justify-between py-2.5 text-muted-foreground transition-colors hover:text-foreground",
              hasTopContent && "border-t border-dashed border-border",
            )}
          >
            <span>
              {open
                ? "Hide details"
                : details.length > 0
                  ? `Details (${details.length} more)`
                  : "Details"}
            </span>
            <ChevronDown
              className={cn(
                "h-4 w-4 transition-transform duration-200",
                open && "rotate-180",
              )}
            />
          </button>

          <AnimatePresence initial={false}>
            {open && (
              <motion.div
                id={panelId}
                key="details"
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.2, ease: "easeInOut" }}
                className="overflow-hidden"
              >
                <div className="pb-2.5">
                  {details.map(({ id, ...row }) => (
                    <Row key={id} {...row} />
                  ))}
                  {detailsFooter && (
                    <div className="pt-1.5 leading-5 text-muted-foreground">
                      {detailsFooter}
                    </div>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </>
      )}
    </div>
  );
}

export default CollapsibleDetails;
