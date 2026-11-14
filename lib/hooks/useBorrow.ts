"use client";

import { useQuery } from "@tanstack/react-query";
import type { BridgeNetworkMode } from "@/lib/bridgeNetworks";
import type { LendingChain } from "@/lib/lending/config";
import { getLendingKit } from "@/lib/lending/kit";
import type { BorrowMarket } from "@/lib/lending/types";

export function useBorrowMarkets(mode: BridgeNetworkMode) {
  return useQuery({
    queryKey: ["borrow-markets", mode],
    queryFn: async () => {
      const response = await fetch(`/api/borrow/markets?network=${mode}`, {
        cache: "no-store",
      });
      const data = (await response.json()) as {
        markets?: BorrowMarket[];
        error?: string;
      };
      if (!response.ok) {
        throw new Error(data.error || "Failed to load Borrow markets");
      }

      return data.markets ?? [];
    },
    staleTime: 60_000,
  });
}

const MAX_LOAN_PAGES = 10;

/** The connected wallet's open loans. Needs no signature. */
export function useLoans(chain: LendingChain, walletAddress: string | null) {
  return useQuery({
    queryKey: ["borrow-loans", chain, walletAddress],
    enabled: Boolean(walletAddress),
    queryFn: async () => {
      const kit = getLendingKit();
      const loans = [];
      let pageAfter: string | undefined;

      // getLoans is paged by an opaque cursor; closed loans stay in the list.
      for (let page = 0; page < MAX_LOAN_PAGES; page += 1) {
        const result = await kit.borrow.getLoans({
          chain,
          walletAddress: walletAddress as string,
          ...(pageAfter ? { pageAfter } : {}),
        });
        loans.push(...result.loans);
        pageAfter = result.pagination.pageAfter;
        if (!pageAfter) {
          break;
        }
      }

      return loans.filter((loan) => loan.status !== "closed");
    },
    // A new loan reports dataStatus PENDING until the service indexes it.
    refetchInterval: (query) =>
      query.state.data?.some((loan) => loan.dataStatus === "PENDING")
        ? 5_000
        : 30_000,
  });
}

export type Loan = NonNullable<ReturnType<typeof useLoans>["data"]>[number];
