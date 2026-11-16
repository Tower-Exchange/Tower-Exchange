"use client";

import { useQuery } from "@tanstack/react-query";
import type { BridgeNetworkMode } from "@/lib/bridgeNetworks";
import type { LendingChain } from "@/lib/lending/config";
import { getLendingKit, type LendingAdapter } from "@/lib/lending/kit";
import type { EarnVault } from "@/lib/lending/types";

export function useEarnVaults(mode: BridgeNetworkMode) {
  return useQuery({
    queryKey: ["earn-vaults", mode],
    queryFn: async () => {
      const response = await fetch(`/api/earn/vaults?network=${mode}`, {
        cache: "no-store",
      });
      const data = (await response.json()) as {
        vaults?: EarnVault[];
        error?: string;
      };
      if (!response.ok) {
        throw new Error(data.error || "Failed to load Earn vaults");
      }

      return data.vaults ?? [];
    },
    staleTime: 60_000,
  });
}

// Earn Service code for "this wallet has no position in this vault yet".
const EARN_POSITION_NOT_REGISTERED = 380407;

const POSITION_READ_BATCH = 6;

const isPositionNotRegistered = (error: unknown) =>
  (error as { cause?: { trace?: { earnServiceCode?: number } } })?.cause?.trace
    ?.earnServiceCode === EARN_POSITION_NOT_REGISTERED;

/** The connected wallet's balance in each vault, keyed by vault address. */
export function useEarnPositions(options: {
  vaults: EarnVault[];
  chain: LendingChain;
  walletAddress: string | null;
  getReadAdapter: () => Promise<LendingAdapter>;
}) {
  const { vaults, chain, walletAddress, getReadAdapter } = options;

  return useQuery({
    queryKey: [
      "earn-positions",
      chain,
      walletAddress,
      vaults.map((vault) => vault.vaultAddress).join(","),
    ],
    enabled: Boolean(walletAddress) && vaults.length > 0,
    queryFn: async () => {
      const adapter = await getReadAdapter();
      const kit = getLendingKit();
      const readPosition = async (vault: EarnVault) => {
        try {
          const position = await kit.earn.getPosition({
            from: { adapter, chain },
            vaultAddress: vault.vaultAddress,
          });
          return [vault.vaultAddress, position.currentBalance] as const;
        } catch (error) {
          if (isPositionNotRegistered(error)) {
            return [vault.vaultAddress, "0"] as const;
          }
          throw error;
        }
      };

      // With dozens of vaults, read a few at a time to stay inside the
      // Earn Service's shared rate limit.
      const entries: (readonly [string, string])[] = [];
      for (let i = 0; i < vaults.length; i += POSITION_READ_BATCH) {
        entries.push(
          ...(await Promise.all(
            vaults.slice(i, i + POSITION_READ_BATCH).map(readPosition),
          )),
        );
      }

      return Object.fromEntries(entries) as Record<string, string>;
    },
    staleTime: 30_000,
  });
}
