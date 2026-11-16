import { AppKit } from "@circle-fin/app-kit";
import { createViemAdapterFromProvider } from "@circle-fin/adapter-viem-v2/next";
import { isBorrowFeeEnabled } from "@/lib/lending/config";
import { createPublicClient, http, type EIP1193Provider } from "viem";

// Circle App Kit for Earn and Borrow. Kept apart from the bridge's AppKit in
// lib/bridgeService.ts, which still wraps its adapter for the older
// Arc_Testnet-as-mainnet workaround. Earn and Borrow use the SDK's native
// "Arc" chain, so they need none of that.
let lendingKit: AppKit | null = null;

export const getLendingKit = () => {
  lendingKit ??= new AppKit();
  return lendingKit;
};

type WalletClientLike = {
  request?: EIP1193Provider["request"];
  transport?: { request?: EIP1193Provider["request"] };
};

/**
 * Adapter for the connected wallet, from the `/next` entry point. On Arc it
 * batches a plain wallet's calls into one transaction through Multicall3From,
 * which Borrow needs (approve + authorize + execute + revoke land together).
 */
export const createLendingAdapter = (walletClient: WalletClientLike) => {
  const request = walletClient.request ?? walletClient.transport?.request;
  if (!request) {
    throw new Error("Connect your wallet first.");
  }

  return createViemAdapterFromProvider({
    provider: {
      request,
      on: () => undefined,
      removeListener: () => undefined,
    } as unknown as EIP1193Provider,
    // Reads go through Tower's RPC proxy, like the bridge adapter.
    getPublicClient: ({ chain }) =>
      createPublicClient({
        chain,
        transport: http(`/api/rpc/${chain.id}`, {
          retryCount: 5,
          timeout: 60_000,
        }),
        pollingInterval: 2_000,
      }),
  });
};

export type LendingAdapter = ReturnType<typeof createLendingAdapter>;

// Sends a borrow and its quote through Tower's fee route when the fee is on.
export const getLoanFeeRequestConfig = () =>
  isBorrowFeeEnabled() ? { baseUrl: window.location.origin } : undefined;
