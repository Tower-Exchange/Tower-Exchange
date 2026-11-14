"use client";

import { useMemo } from "react";
import Link from "next/link";
import { useLoans } from "@/lib/hooks/useBorrow";
import { useEarnPositions, useEarnVaults } from "@/lib/hooks/useEarn";
import { useLendingWallet } from "@/lib/hooks/useLendingWallet";
import { isBorrowEnabled, isEarnEnabled } from "@/lib/lending/config";
import {
  HEALTH_BAND_CLASS,
  HEALTH_BAND_LABEL,
  formatPercent,
  formatTokenAmount,
} from "@/lib/lending/format";

/**
 * The connected wallet's Earn deposits and open loans, for the profile page.
 */
export default function LendingPositionsCard() {
  const wallet = useLendingWallet();
  const earnEnabled = isEarnEnabled();
  const borrowEnabled = isBorrowEnabled();
  const vaultsQuery = useEarnVaults(wallet.mode);
  const vaults = useMemo(
    () => (earnEnabled ? (vaultsQuery.data ?? []) : []),
    [earnEnabled, vaultsQuery.data],
  );
  const positionsQuery = useEarnPositions({
    vaults,
    chain: wallet.chain,
    walletAddress: wallet.walletAddress,
    getReadAdapter: wallet.getReadAdapter,
  });
  const loansQuery = useLoans(
    wallet.chain,
    borrowEnabled ? wallet.walletAddress : null,
  );

  if (!wallet.walletAddress) {
    return null;
  }

  const deposits = vaults
    .map((vault) => ({
      vault,
      balance: Number(positionsQuery.data?.[vault.vaultAddress] ?? 0),
    }))
    .filter((entry) => entry.balance > 0);
  const loans = (loansQuery.data ?? []).filter(
    (loan) => loan.dataStatus !== "PENDING",
  );
  const loading = positionsQuery.isLoading || loansQuery.isLoading;

  return (
    <div className="mt-4 overflow-hidden rounded-2xl border border-border bg-card">
      <div className="flex items-center justify-between gap-3 p-6 pb-4">
        <h3 className="text-xl font-semibold">Earn &amp; Borrow</h3>
        <div className="flex gap-3 text-sm font-medium text-primary">
          {earnEnabled ? (
            <Link href="/earn" className="hover:opacity-80">
              Earn
            </Link>
          ) : null}
          {borrowEnabled ? (
            <Link href="/borrow" className="hover:opacity-80">
              Borrow
            </Link>
          ) : null}
        </div>
      </div>

      {loading ? (
        <p className="px-6 pb-6 text-sm text-muted-foreground">Loading…</p>
      ) : deposits.length === 0 && loans.length === 0 ? (
        <p className="px-6 pb-6 text-sm text-muted-foreground">
          {positionsQuery.isError || loansQuery.isError
            ? "Couldn't load your Earn and Borrow positions."
            : "No Earn deposits or open loans yet."}
        </p>
      ) : (
        <div className="divide-y divide-border border-t border-border">
          {deposits.map(({ vault, balance }) => (
            <div
              key={vault.vaultAddress}
              className="flex items-center justify-between gap-3 px-6 py-4"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-foreground">
                  {vault.name}
                </p>
                <p className="text-xs font-light text-muted-foreground">
                  Earn deposit · {formatPercent(vault.apy)} APY
                </p>
              </div>
              <p className="shrink-0 text-sm font-medium text-foreground tabular-nums">
                {formatTokenAmount(balance, 2)} {vault.asset}
              </p>
            </div>
          ))}
          {loans.map((loan) => (
            <div
              key={loan.loanId}
              className="flex items-center justify-between gap-3 px-6 py-4"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-foreground">
                  Loan against {formatTokenAmount(loan.collateral?.amount)}{" "}
                  {loan.collateral?.token}
                </p>
                <p
                  className={`text-xs font-light ${
                    loan.healthFactorBand
                      ? HEALTH_BAND_CLASS[loan.healthFactorBand]
                      : "text-muted-foreground"
                  }`}
                >
                  Loan health:{" "}
                  {loan.healthFactorBand
                    ? `${loan.healthFactor?.toFixed(2) ?? "—"} · ${HEALTH_BAND_LABEL[loan.healthFactorBand]}`
                    : "—"}
                </p>
              </div>
              <p className="shrink-0 text-sm font-medium text-foreground tabular-nums">
                −{formatTokenAmount(loan.borrowed?.amount, 2)}{" "}
                {loan.borrowed?.token}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
