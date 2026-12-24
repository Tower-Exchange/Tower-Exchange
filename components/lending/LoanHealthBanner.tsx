"use client";

import Link from "next/link";
import { useLoans } from "@/lib/hooks/useBorrow";
import { useLendingWallet } from "@/lib/hooks/useLendingWallet";
import { HEALTH_BAND_LABEL } from "@/lib/lending/format";
import { HEALTH_BANDS_AT_RISK, type HealthBand } from "@/lib/lending/types";

const BAND_CLASS: Record<HealthBand, string> = {
  SAFE: "",
  WARN: "border-yellow-500/40 bg-yellow-500/10 text-yellow-200",
  URGENT: "border-orange-500/40 bg-orange-500/10 text-orange-200",
  IMMINENT: "border-red-500/40 bg-red-500/10 text-red-200",
  LIQUIDATABLE: "border-red-500/60 bg-red-500/15 text-red-200",
};

/**
 * Site-wide warning when one of the connected wallet's loans is getting close
 * to liquidation. Reads live loan data, so it needs no webhook to work.
 */
export default function LoanHealthBanner({ onBorrowPage }: { onBorrowPage: boolean }) {
  const wallet = useLendingWallet();
  const { data: loans = [] } = useLoans(wallet.chain, wallet.walletAddress);

  // The loan closest to liquidation decides the message.
  const riskiest = loans
    .filter(
      (loan) =>
        loan.healthFactorBand != null &&
        HEALTH_BANDS_AT_RISK.includes(loan.healthFactorBand),
    )
    .sort(
      (a, b) =>
        HEALTH_BANDS_AT_RISK.indexOf(b.healthFactorBand as HealthBand) -
        HEALTH_BANDS_AT_RISK.indexOf(a.healthFactorBand as HealthBand),
    )[0];

  if (!riskiest?.healthFactorBand) {
    return null;
  }

  const band = riskiest.healthFactorBand;
  const health = riskiest.healthFactor?.toFixed(2);

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pt-4 sm:px-6">
      <div
        role="alert"
        className={`flex flex-col gap-2 rounded-[14px] border px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between ${BAND_CLASS[band]}`}
      >
        <p>
          {band === "LIQUIDATABLE"
            ? "One of your loans can be liquidated now."
            : "One of your loans is getting close to liquidation."}{" "}
          Loan health: {health ?? "—"} ({HEALTH_BAND_LABEL[band]}). Add
          collateral or repay to make it safer.
        </p>
        {onBorrowPage ? null : (
          <Link
            href="/borrow"
            className="shrink-0 font-semibold underline underline-offset-2"
          >
            Manage loan
          </Link>
        )}
      </div>
    </div>
  );
}
