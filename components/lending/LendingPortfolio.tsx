"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Coins, Feather } from "lucide-react";
import { useLoans } from "@/lib/hooks/useBorrow";
import { useEarnPositions, useEarnVaults } from "@/lib/hooks/useEarn";
import { useLendingWallet } from "@/lib/hooks/useLendingWallet";
import { recordLendingActivity } from "@/lib/lending/activity";
import { isBorrowEnabled, isEarnEnabled } from "@/lib/lending/config";
import {
  HEALTH_BAND_CLASS,
  HEALTH_BAND_LABEL,
  formatPercent,
  formatTokenAmount,
  getLendingErrorMessage,
} from "@/lib/lending/format";
import { getLendingKit } from "@/lib/lending/kit";
import {
  DEFAULT_TOKEN_USD_PRICES,
  fetchArcTokenUsdPrices,
} from "@/lib/tokenUsdPrices";

interface RewardEntry {
  // Which claim sends it: an Earn vault, or Borrow.
  vaultAddress: string | null;
  symbol: string;
  amount: string;
}

// "$1,234" with the cents dimmed, like the rest of the portfolio views.
function UsdAmount({ value, className }: { value: number; className: string }) {
  const [whole, cents] = Math.abs(value).toFixed(2).split(".");

  return (
    <p className={className}>
      {value < 0 ? "-" : ""}$
      {Number(whole).toLocaleString("en-US")}
      <span className="text-muted-foreground">.{cents}</span>
    </p>
  );
}

function Pill({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-sm font-medium text-foreground">{label}</span>
      <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground tabular-nums">
        ${value.toLocaleString("en-US", { maximumFractionDigits: 2, minimumFractionDigits: 2 })}
      </span>
    </div>
  );
}

/**
 * The profile's Lending tab: account value, claimable rewards and every Earn
 * deposit and open loan of the connected wallet.
 */
export default function LendingPortfolio() {
  const wallet = useLendingWallet();
  const queryClient = useQueryClient();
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
  const pricesQuery = useQuery({
    queryKey: ["lending-token-prices"],
    queryFn: fetchArcTokenUsdPrices,
    staleTime: 60_000,
  });
  const prices = pricesQuery.data;
  const priceOf = (symbol: string) =>
    prices?.[symbol as keyof typeof DEFAULT_TOKEN_USD_PRICES] ??
    (symbol === "USDC" ? 1 : 0);

  const deposits = vaults
    .map((vault) => ({
      vault,
      balance: Number(positionsQuery.data?.[vault.vaultAddress] ?? 0),
    }))
    .filter((entry) => entry.balance > 0);
  const loans = (loansQuery.data ?? []).filter(
    (loan) => loan.dataStatus !== "PENDING",
  );

  const lentUsd = deposits.reduce(
    (sum, { vault, balance }) => sum + balance * priceOf(vault.asset),
    0,
  );
  const borrowedUsd = loans.reduce(
    (sum, loan) =>
      sum + Number(loan.borrowed?.amount ?? 0) * priceOf(loan.borrowed?.token ?? "USDC"),
    0,
  );
  const collateralUsd = loans.reduce(
    (sum, loan) =>
      sum +
      Number(loan.collateral?.amount ?? 0) * priceOf(loan.collateral?.token ?? ""),
    0,
  );
  const accountValue = lentUsd + collateralUsd - borrowedUsd;

  // Rewards: only vaults that run a programme are asked, plus Borrow.
  const rewardVaults = deposits
    .filter(({ vault }) => vault.hasRewards)
    .map(({ vault }) => vault.vaultAddress);
  const rewardsQuery = useQuery({
    queryKey: [
      "lending-portfolio-rewards",
      wallet.chain,
      wallet.walletAddress,
      rewardVaults.join(","),
      borrowEnabled,
    ],
    enabled: Boolean(wallet.walletAddress),
    retry: false,
    staleTime: 60_000,
    queryFn: async () => {
      const adapter = await wallet.getReadAdapter();
      const kit = getLendingKit();
      const entries: RewardEntry[] = [];

      for (const vaultAddress of rewardVaults) {
        const quote = await kit.earn.getClaimRewardsQuote({
          from: { adapter, chain: wallet.chain },
          vaultAddress,
        });
        entries.push(
          ...quote.rewards.map(({ symbol, amount }) => ({
            vaultAddress,
            symbol,
            amount,
          })),
        );
      }

      if (borrowEnabled) {
        const quote = await kit.borrow.getClaimRewardsQuote({
          from: { adapter, chain: wallet.chain },
        });
        entries.push(
          ...quote.rewards.map(({ symbol, amount }) => ({
            vaultAddress: null,
            symbol,
            amount,
          })),
        );
      }

      return entries.filter((entry) => Number(entry.amount) > 0);
    },
  });
  const rewards = rewardsQuery.data ?? [];
  const rewardsUsd = rewards.reduce(
    (sum, entry) => sum + Number(entry.amount) * priceOf(entry.symbol),
    0,
  );

  const [claiming, setClaiming] = useState(false);
  const [claimError, setClaimError] = useState<string | null>(null);

  const handleClaim = async () => {
    setClaiming(true);
    setClaimError(null);

    try {
      const adapter = await wallet.getWriteAdapter();
      const kit = getLendingKit();
      const from = { adapter, chain: wallet.chain };
      // One claim per source: each Earn vault, and Borrow, is its own transaction.
      const sources = [...new Set(rewards.map((entry) => entry.vaultAddress))];

      for (const vaultAddress of sources) {
        const result = vaultAddress
          ? await kit.earn.claimRewards({ from, vaultAddress })
          : await kit.borrow.claimRewards({ from });
        const first = rewards.find((entry) => entry.vaultAddress === vaultAddress);

        recordLendingActivity({
          walletAddress: wallet.walletAddress,
          type: "Claim Rewards",
          token: first?.symbol ?? "",
          amount: first?.amount,
          mode: wallet.mode,
          transactionHash: result.status === "claimed" ? result.txHash : null,
        });
      }

      void queryClient.invalidateQueries({ queryKey: ["lending-portfolio-rewards"] });
    } catch (error) {
      console.error("Reward claim failed", error);
      setClaimError(getLendingErrorMessage(error, "Couldn't claim rewards."));
    } finally {
      setClaiming(false);
    }
  };

  const positionCount = deposits.length + loans.length;
  const loading =
    Boolean(wallet.walletAddress) &&
    (positionsQuery.isLoading || loansQuery.isLoading);
  const hasError = positionsQuery.isError || loansQuery.isError;
  const canClaim = rewards.length > 0 && !claiming;

  return (
    <div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="flex min-h-[170px] flex-col justify-between rounded-[20px] border border-border bg-card px-6 py-5">
          <div>
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Coins className="h-4 w-4" aria-hidden />
              Lend Account Value (USD)
            </p>
            <UsdAmount
              value={accountValue}
              className="mt-3 text-[32px] font-semibold leading-none tracking-tight text-foreground tabular-nums sm:text-[40px]"
            />
          </div>
          <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-2">
            <Pill label="Lent" value={lentUsd} />
            <Pill label="Borrowed" value={borrowedUsd} />
          </div>
        </div>

        <div className="flex min-h-[170px] flex-col justify-between rounded-[20px] border border-border bg-card px-6 py-5">
          <div>
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Feather className="h-4 w-4" aria-hidden />
              Rewards
            </p>
            <UsdAmount
              value={rewardsUsd}
              className="mt-3 text-[28px] font-semibold leading-none tracking-tight text-foreground tabular-nums"
            />
            <p className="mt-2 text-xs font-light text-muted-foreground">
              Earned across your eligible lending positions.
            </p>
          </div>
          <div>
            {claimError ? (
              <p className="mb-2 text-xs text-red-300">{claimError}</p>
            ) : null}
            <button
              type="button"
              onClick={() => void handleClaim()}
              disabled={!canClaim}
              className="mt-4 inline-flex h-10 w-full items-center justify-center rounded-full bg-muted px-4 text-sm font-semibold text-foreground transition-colors enabled:bg-primary enabled:text-black enabled:hover:bg-primary/90 disabled:cursor-not-allowed disabled:text-muted-foreground"
            >
              {claiming ? "Confirm in your wallet..." : "Claim Rewards"}
            </button>
          </div>
        </div>
      </div>

      <p className="mt-2 text-[11px] font-light text-muted-foreground">
        Account value is your Earn deposits plus loan collateral, minus what you
        have borrowed.
      </p>

      <span className="mt-4 inline-flex rounded-full bg-muted px-3 py-1 text-xs font-medium text-foreground">
        Positions ({positionCount})
      </span>

      {loading ? (
        <p className="py-10 text-center text-sm text-muted-foreground">Loading…</p>
      ) : positionCount === 0 ? (
        <div className="flex flex-col items-center gap-3 py-12 text-center">
          <p className="text-sm font-medium text-foreground">
            {!wallet.walletAddress
              ? "Connect your wallet to see your lending positions."
              : hasError
                ? "We couldn't load your lending positions."
                : "Seems like you don't have any active lending positions."}
          </p>
          {wallet.walletAddress && (earnEnabled || borrowEnabled) ? (
            <Link
              href={earnEnabled ? "/earn" : "/borrow"}
              className="inline-flex h-9 items-center rounded-full bg-muted px-4 text-sm font-medium text-primary transition-colors hover:bg-muted/70"
            >
              Explore Markets
            </Link>
          ) : null}
        </div>
      ) : (
        <div className="mt-3 divide-y divide-border overflow-hidden rounded-[20px] border border-border bg-card">
          {deposits.map(({ vault, balance }) => (
            <div
              key={vault.vaultAddress}
              className="flex flex-wrap items-center justify-between gap-3 px-6 py-4"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-foreground">
                  {vault.name}
                </p>
                <p className="text-xs font-light text-muted-foreground">
                  Earn deposit · {formatPercent(vault.apy)} APY
                </p>
              </div>
              <div className="flex items-center gap-4">
                <p className="text-sm font-medium text-foreground tabular-nums">
                  {formatTokenAmount(balance, 2)} {vault.asset}
                </p>
                <Link
                  href="/earn"
                  className="text-xs font-medium text-primary hover:opacity-80"
                >
                  Manage
                </Link>
              </div>
            </div>
          ))}
          {loans.map((loan) => (
            <div
              key={loan.loanId}
              className="flex flex-wrap items-center justify-between gap-3 px-6 py-4"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-foreground">
                  Loan · {formatTokenAmount(loan.collateral?.amount)}{" "}
                  {loan.collateral?.token} locked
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
              <div className="flex items-center gap-4">
                <p className="text-sm font-medium text-foreground tabular-nums">
                  −{formatTokenAmount(loan.borrowed?.amount, 2)}{" "}
                  {loan.borrowed?.token}
                </p>
                <Link
                  href="/borrow"
                  className="text-xs font-medium text-primary hover:opacity-80"
                >
                  Manage
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
