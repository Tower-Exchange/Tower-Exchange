"use client";

import { useCallback, useMemo } from "react";
import { useAccount, useSwitchChain } from "wagmi";
import { ensureWalletOnArcNetwork } from "@/lib/arcWalletNetwork";
import { useTowerNetworkMode } from "@/lib/hooks/useTowerNetworkMode";
import { getLendingChain } from "@/lib/lending/config";
import { createLendingAdapter } from "@/lib/lending/kit";
import { useRainbowKitAuth } from "@/lib/use-rainbowkit-auth";

/**
 * Wallet context shared by the Earn and Borrow pages: the connected address,
 * the Circle chain for the current network mode, and adapter factories.
 */
export function useLendingWallet() {
  const { authenticated, login, ready, address } = useRainbowKitAuth();
  const { connector } = useAccount();
  const { switchChainAsync } = useSwitchChain();
  const { mode } = useTowerNetworkMode();
  const chain = getLendingChain(mode);
  const walletAddress = ready && authenticated && address ? address : null;

  // Adapter for reads. Position reads only ask the wallet for its address,
  // so this never prompts or switches networks.
  const getReadAdapter = useCallback(async () => {
    if (!connector?.getProvider) {
      throw new Error("Connect your wallet first.");
    }

    return createLendingAdapter(
      (await connector.getProvider()) as Parameters<
        typeof createLendingAdapter
      >[0],
    );
  }, [connector]);

  // Adapter for transactions: moves the wallet onto Arc first.
  const getWriteAdapter = useCallback(async () => {
    await ensureWalletOnArcNetwork(mode, switchChainAsync);
    return getReadAdapter();
  }, [getReadAdapter, mode, switchChainAsync]);

  return useMemo(
    () => ({
      ready,
      walletAddress,
      login,
      mode,
      chain,
      getReadAdapter,
      getWriteAdapter,
    }),
    [chain, getReadAdapter, getWriteAdapter, login, mode, ready, walletAddress],
  );
}
