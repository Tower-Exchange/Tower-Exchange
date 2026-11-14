"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getArcExplorerTxUrl } from "@/lib/arcNetwork";
import type { useLendingWallet } from "@/lib/hooks/useLendingWallet";
import { recordLendingActivity } from "@/lib/lending/activity";
import { formatTokenAmount, getLendingErrorMessage } from "@/lib/lending/format";
import type { LendingAdapter } from "@/lib/lending/kit";

export interface ClaimableReward {
  symbol: string;
  amount: string;
}

interface RewardsCardProps {
  title: string;
  // Identifies this rewards source in the query cache.
  source: string;
  wallet: ReturnType<typeof useLendingWallet>;
  // Reads what can be claimed. Needs no signature.
  loadRewards: (adapter: LendingAdapter) => Promise<readonly ClaimableReward[]>;
  // Sends the claim transaction and returns its hash, if one was confirmed.
  claim: (adapter: LendingAdapter) => Promise<string | null>;
}

/**
 * Claimable rewards from an Earn vault or from Borrow. Renders nothing when
 * there is nothing to claim, which is the usual case.
 */
export default function RewardsCard({
  title,
  source,
  wallet,
  loadRewards,
  claim,
}: RewardsCardProps) {
  const queryClient = useQueryClient();
  const queryKey = ["lending-rewards", source, wallet.chain, wallet.walletAddress];
  const [claiming, setClaiming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [txHash, setTxHash] = useState<string | null>(null);

  const rewardsQuery = useQuery({
    queryKey,
    enabled: Boolean(wallet.walletAddress),
    queryFn: async () => {
      const rewards = await loadRewards(await wallet.getReadAdapter());
      return rewards.filter((reward) => Number(reward.amount) > 0);
    },
    retry: false,
    staleTime: 60_000,
  });
  const rewards = rewardsQuery.data ?? [];

  if (rewards.length === 0 && !txHash) {
    return null;
  }

  const handleClaim = async () => {
    setClaiming(true);
    setError(null);

    try {
      const hash = await claim(await wallet.getWriteAdapter());

      recordLendingActivity({
        walletAddress: wallet.walletAddress,
        type: "Claim Rewards",
        token: rewards[0]?.symbol ?? "",
        amount: rewards[0]?.amount,
        mode: wallet.mode,
        transactionHash: hash,
      });
      setTxHash(hash ?? "");
      void queryClient.invalidateQueries({ queryKey });
    } catch (claimError) {
      console.error("Reward claim failed", claimError);
      setError(getLendingErrorMessage(claimError, "Couldn't claim rewards."));
    } finally {
      setClaiming(false);
    }
  };

  return (
    <div className="mt-4 flex flex-col gap-3 rounded-[20px] border border-border bg-card px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <p className="text-sm font-light text-muted-foreground">{title}</p>
        <p className="mt-1 text-sm font-medium text-foreground tabular-nums">
          {rewards.length > 0
            ? rewards
                .map(
                  (reward) =>
                    `${formatTokenAmount(reward.amount)} ${reward.symbol}`,
                )
                .join(" · ")
            : "Rewards claimed."}
        </p>
        {txHash ? (
          <a
            href={getArcExplorerTxUrl(txHash, wallet.mode)}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-1 inline-block text-xs font-medium text-primary hover:opacity-80"
          >
            View transaction
          </a>
        ) : null}
        {error ? <p className="mt-1 text-xs text-red-300">{error}</p> : null}
      </div>

      {rewards.length > 0 ? (
        <button
          type="button"
          onClick={() => void handleClaim()}
          disabled={claiming}
          className="inline-flex h-9 shrink-0 items-center justify-center rounded-full bg-primary px-4 text-sm font-semibold text-black transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground"
        >
          {claiming ? "Confirm in your wallet..." : "Claim rewards"}
        </button>
      ) : null}
    </div>
  );
}
