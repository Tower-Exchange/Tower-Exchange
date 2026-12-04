"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import BorrowModal from "@/components/borrow/BorrowModal";
import LoanManageModal from "@/components/borrow/LoanManageModal";
import RewardsCard from "@/components/lending/RewardsCard";
import TokenPairIcon from "@/components/pool/TokenPairIcon";
import { useBorrowMarkets, useLoans, type Loan } from "@/lib/hooks/useBorrow";
import { useLendingWallet } from "@/lib/hooks/useLendingWallet";
import {
  HEALTH_BAND_CLASS,
  HEALTH_BAND_LABEL,
  formatCompactUsd,
  formatPercent,
  formatTokenAmount,
} from "@/lib/lending/format";
import { getLendingKit } from "@/lib/lending/kit";
import type { BorrowMarket } from "@/lib/lending/types";

export default function BorrowPageContent() {
  const wallet = useLendingWallet();
  const queryClient = useQueryClient();
  const marketsQuery = useBorrowMarkets(wallet.mode);
  const markets = marketsQuery.data ?? [];
  const loansQuery = useLoans(wallet.chain, wallet.walletAddress);
  const loans = loansQuery.data ?? [];
  const [borrowMarket, setBorrowMarket] = useState<BorrowMarket | null>(null);
  const [managedLoanSnapshot, setManagedLoan] = useState<Loan | null>(null);
  // Show the freshest copy of the loan being managed; fall back to the
  // snapshot once a closed loan drops out of the list.
  const managedLoan = managedLoanSnapshot
    ? (loans.find((loan) => loan.loanId === managedLoanSnapshot.loanId) ??
      managedLoanSnapshot)
    : null;

  const refreshLoans = () => {
    const refresh = () => {
      void queryClient.invalidateQueries({ queryKey: ["borrow-loans"] });
      void queryClient.invalidateQueries({ queryKey: ["borrow-markets"] });
    };

    // The Borrow Service can take a few seconds to index a new transaction.
    refresh();
    window.setTimeout(refresh, 6_000);
  };

  const openBorrow = (market: BorrowMarket) => {
    if (!wallet.walletAddress) {
      wallet.login();
      return;
    }

    setBorrowMarket(market);
  };

  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 sm:py-8">
      <h1 className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl md:text-3xl">
        Borrow
      </h1>
      <p className="mt-1 text-sm font-light text-muted-foreground">
        Lock collateral and borrow stablecoins on Arc. Repay to get your
        collateral back.
      </p>

      {wallet.walletAddress ? (
        <section className="mt-4 overflow-hidden rounded-[20px] border border-border bg-card">
          <h2 className="border-b border-border px-5 py-3 text-sm font-medium text-foreground">
            Your loans
          </h2>

          {loansQuery.isLoading ? (
            <p className="px-5 py-6 text-center text-sm text-muted-foreground">
              Loading your loans…
            </p>
          ) : loansQuery.isError ? (
            <p className="px-5 py-6 text-center text-sm text-red-300">
              Couldn&apos;t load your loans. Refresh to try again.
            </p>
          ) : loans.length === 0 ? (
            <p className="px-5 py-6 text-center text-sm text-muted-foreground">
              You have no open loans.
            </p>
          ) : (
            loans.map((loan) => (
              <div
                key={loan.loanId}
                className="grid grid-cols-2 items-center gap-3 border-b border-border px-5 py-4 last:border-b-0 md:grid-cols-[1.2fr_1.2fr_1fr_1fr_auto]"
              >
                {loan.dataStatus === "PENDING" ? (
                  // Not indexed yet: the service has no amounts to show.
                  <p className="col-span-2 text-sm text-muted-foreground md:col-span-4">
                    New loan is being set up…
                  </p>
                ) : (
                  <>
                    <div>
                      <p className="text-xs font-light text-muted-foreground">
                        Debt
                      </p>
                      <p className="text-sm font-medium text-foreground tabular-nums">
                        {formatTokenAmount(loan.borrowed?.amount, 2)}{" "}
                        {loan.borrowed?.token}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs font-light text-muted-foreground">
                        Collateral
                      </p>
                      <p className="text-sm text-foreground tabular-nums">
                        {formatTokenAmount(loan.collateral?.amount)}{" "}
                        {loan.collateral?.token}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs font-light text-muted-foreground">
                        Loan health
                      </p>
                      <p
                        className={`text-sm font-medium tabular-nums ${
                          loan.healthFactorBand
                            ? HEALTH_BAND_CLASS[loan.healthFactorBand]
                            : "text-foreground"
                        }`}
                      >
                        {loan.healthFactorBand
                          ? `${loan.healthFactor?.toFixed(2) ?? "—"} · ${HEALTH_BAND_LABEL[loan.healthFactorBand]}`
                          : "—"}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs font-light text-muted-foreground">
                        Liquidation price
                      </p>
                      <p className="text-sm text-foreground tabular-nums">
                        {loan.liquidationPrice
                          ? `${formatTokenAmount(loan.liquidationPrice.amount, 2)} ${loan.liquidationPrice.token}`
                          : "—"}
                      </p>
                    </div>
                  </>
                )}
                <button
                  type="button"
                  disabled={loan.dataStatus === "PENDING"}
                  onClick={() => setManagedLoan(loan)}
                  className="col-span-2 inline-flex h-9 items-center justify-center rounded-full border border-border px-4 text-sm font-semibold text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50 md:col-span-1"
                >
                  Manage
                </button>
              </div>
            ))
          )}
        </section>
      ) : null}

      <RewardsCard
        title="Borrow rewards"
        source="borrow"
        wallet={wallet}
        loadRewards={async (adapter) =>
          (
            await getLendingKit().borrow.getClaimRewardsQuote({
              from: { adapter, chain: wallet.chain },
            })
          ).rewards
        }
        claim={async (adapter) => {
          const result = await getLendingKit().borrow.claimRewards({
            from: { adapter, chain: wallet.chain },
          });
          return result.status === "claimed" ? result.txHash : null;
        }}
      />

      <section className="mt-4 overflow-hidden rounded-[20px] border border-border bg-card">
        <div className="hidden grid-cols-[2fr_1fr_1fr_1fr_auto] gap-3 border-b border-border px-5 py-3 text-xs font-light text-muted-foreground md:grid">
          <span>Market</span>
          <span>Borrow APY</span>
          <span>Available</span>
          <span>Liquidation threshold</span>
          <span className="w-[92px]" />
        </div>

        {marketsQuery.isLoading ? (
          <p className="px-5 py-8 text-center text-sm text-muted-foreground">
            Loading markets…
          </p>
        ) : marketsQuery.isError ? (
          <p className="px-5 py-8 text-center text-sm text-red-300">
            Couldn&apos;t load markets. Refresh to try again.
          </p>
        ) : markets.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-muted-foreground">
            No markets are available right now.
          </p>
        ) : (
          markets.map((market) => (
            <div
              key={market.marketId}
              className="grid grid-cols-2 items-center gap-3 border-b border-border px-5 py-4 last:border-b-0 md:grid-cols-[2fr_1fr_1fr_1fr_auto]"
            >
              <div className="col-span-2 flex min-w-0 items-center gap-3 md:col-span-1">
                <TokenPairIcon
                  token0={market.collateralSymbol}
                  token1={market.loanSymbol}
                  size="sm"
                />
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-foreground">
                    Borrow {market.loanSymbol}
                  </p>
                  <p className="truncate text-xs font-light text-muted-foreground">
                    Collateral: {market.collateralSymbol}
                  </p>
                </div>
              </div>

              <div>
                <p className="text-xs font-light text-muted-foreground md:hidden">
                  Borrow APY
                </p>
                <p className="text-sm font-medium text-foreground tabular-nums">
                  {formatPercent(market.borrowApy)}
                </p>
              </div>

              <div>
                <p className="text-xs font-light text-muted-foreground md:hidden">
                  Available
                </p>
                <p className="text-sm text-foreground tabular-nums">
                  {market.loanSymbol === "USDC"
                    ? formatCompactUsd(market.liquidity)
                    : `${formatTokenAmount(market.liquidity, 0)} ${market.loanSymbol}`}
                </p>
              </div>

              <div>
                <p className="text-xs font-light text-muted-foreground md:hidden">
                  Liquidation threshold
                </p>
                <p className="text-sm text-foreground tabular-nums">
                  {formatPercent(market.lltv, 0)}
                </p>
              </div>

              <button
                type="button"
                onClick={() => openBorrow(market)}
                className="col-span-2 inline-flex h-9 w-full items-center justify-center rounded-full bg-primary px-4 text-sm font-semibold text-black transition-colors hover:bg-primary/90 md:col-span-1 md:w-[92px]"
              >
                Borrow
              </button>
            </div>
          ))
        )}
      </section>

      <p className="mt-4 text-[11px] font-light leading-snug text-muted-foreground">
        Loans run on Morpho lending markets and are accessed through
        Circle&apos;s Borrow Kit. Tower does not hold your collateral. If your
        loan health drops below 1.00, your collateral can be liquidated.
      </p>

      <BorrowModal
        market={borrowMarket}
        wallet={wallet}
        onClose={() => setBorrowMarket(null)}
        onCompleted={refreshLoans}
      />
      <LoanManageModal
        loan={managedLoan}
        wallet={wallet}
        onClose={() => setManagedLoan(null)}
        onCompleted={refreshLoans}
      />
    </main>
  );
}
