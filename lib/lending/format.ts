import type { HealthBand } from "@/lib/lending/types";

export const formatPercent = (ratio: number | null | undefined, digits = 2) =>
  ratio == null || !Number.isFinite(ratio)
    ? "—"
    : `${(ratio * 100).toFixed(digits)}%`;

export const formatCompactUsd = (value: number | null | undefined) => {
  if (value == null || !Number.isFinite(value)) {
    return "—";
  }

  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    notation: "compact",
    maximumFractionDigits: 2,
  }).format(value);
};

export const formatTokenAmount = (
  value: string | number | null | undefined,
  maximumFractionDigits = 6,
) => {
  const numeric = typeof value === "string" ? Number(value) : value;
  if (numeric == null || !Number.isFinite(numeric)) {
    return "—";
  }

  return new Intl.NumberFormat("en-US", { maximumFractionDigits }).format(
    numeric,
  );
};

export const isPositiveAmount = (value: string) => {
  const numeric = Number(value);
  return value.trim() !== "" && Number.isFinite(numeric) && numeric > 0;
};

// Keep amount inputs to digits, a single decimal point, and no more decimal
// places than the token has (the kits reject or truncate extra digits).
export const sanitizeAmountInput = (value: string, maxDecimals: number) => {
  const cleaned = value.replace(/[^0-9.]/g, "");
  const [whole, ...rest] = cleaned.split(".");
  return rest.length > 0
    ? `${whole}.${rest.join("").slice(0, maxDecimals)}`
    : whole;
};

// Cut a decimal string to the token's precision without rounding up, so a
// "max" amount never exceeds what the wallet or position actually holds.
export const truncateAmount = (value: string | number, maxDecimals: number) => {
  const text = typeof value === "number" ? value.toFixed(maxDecimals + 2) : value;
  const [whole, fraction = ""] = text.split(".");
  const trimmed = fraction.slice(0, maxDecimals).replace(/0+$/, "");
  return trimmed ? `${whole}.${trimmed}` : whole;
};

// Fresh key per intended write. Resubmitting the same request by hand reuses
// it, so the Borrow Service cannot apply one loan action twice.
export const createIdempotencyKey = () => crypto.randomUUID();

export const HEALTH_BAND_LABEL: Record<HealthBand, string> = {
  SAFE: "Safe",
  WARN: "Warning",
  URGENT: "Urgent",
  IMMINENT: "At risk",
  LIQUIDATABLE: "Liquidatable",
};

export const HEALTH_BAND_CLASS: Record<HealthBand, string> = {
  SAFE: "text-[#07D54F]",
  WARN: "text-yellow-400",
  URGENT: "text-orange-400",
  IMMINENT: "text-red-400",
  LIQUIDATABLE: "text-red-500",
};

export const getLendingErrorMessage = (error: unknown, fallback: string) => {
  const message = error instanceof Error ? error.message : "";
  if (/user rejected|user denied|cancel/i.test(message)) {
    return "You cancelled the request in your wallet.";
  }

  return message || fallback;
};
