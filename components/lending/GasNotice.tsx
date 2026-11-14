"use client";

import Link from "next/link";
import { formatUnits } from "viem";
import { useBalance } from "wagmi";
import { ARC_NETWORK_CHAIN_ID } from "@/lib/arcNetwork";
import type { BridgeNetworkMode } from "@/lib/bridgeNetworks";
import { LENDING_MIN_GAS_USDC } from "@/lib/lending/config";

/**
 * Arc network fees are paid in USDC. Warns a wallet that holds too little to
 * send a transaction, which is common for borrowers who only hold collateral.
 */
export default function GasNotice({
  walletAddress,
  mode,
}: {
  walletAddress: string | null;
  mode: BridgeNetworkMode;
}) {
  const { data } = useBalance({
    address: walletAddress as `0x${string}` | undefined,
    chainId: ARC_NETWORK_CHAIN_ID[mode],
    query: { enabled: Boolean(walletAddress) },
  });

  if (!data) {
    return null;
  }

  // The native balance is the wallet's USDC, reported with 18 decimals.
  const usdc = Number(formatUnits(data.value, data.decimals));
  if (usdc >= LENDING_MIN_GAS_USDC) {
    return null;
  }

  return (
    <p className="mt-3 rounded-[14px] bg-yellow-500/10 px-3 py-2 text-xs text-yellow-200">
      Network fees on Arc are paid in USDC and your wallet has almost none. Get
      a little USDC first with a{" "}
      <Link href="/" className="font-medium underline">
        swap
      </Link>{" "}
      or a{" "}
      <Link href="/bridge" className="font-medium underline">
        bridge
      </Link>
      .
    </p>
  );
}
