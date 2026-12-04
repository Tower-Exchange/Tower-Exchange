import type { BridgeNetworkMode } from "@/lib/bridgeNetworks";
import type { LendingActivityType } from "@/lib/lending/types";
import { insertActivity } from "@/lib/supabase";

/**
 * Log an Earn or Borrow transaction to the wallet's activity history.
 * Best effort: a failure here never affects the transaction itself.
 */
export function recordLendingActivity(params: {
  walletAddress: string | null;
  type: LendingActivityType;
  token: string;
  amount: string | number | null | undefined;
  mode: BridgeNetworkMode;
  transactionHash: string | null;
}) {
  // Only confirmed transactions are logged; a "submitted" batch has no hash.
  if (!params.walletAddress || !params.transactionHash) {
    return;
  }

  const amount = Number(params.amount);
  const hasAmount = params.amount != null && Number.isFinite(amount);

  void insertActivity({
    wallet_address: params.walletAddress.toLowerCase(),
    type: params.type,
    // The activities table caps tickers at 10 characters.
    source_currency_ticker: params.token.slice(0, 10),
    source_network_name: params.mode === "mainnet" ? "Arc" : "Arc Testnet",
    destination_currency_ticker: null,
    destination_network_name: null,
    amount: hasAmount ? amount : null,
    amount_usd: hasAmount && params.token === "USDC" ? amount : null,
    transaction_hash: params.transactionHash,
    status: "Successful",
  })
    .then((result) => {
      if (!result.success) {
        console.warn("Could not record lending activity:", result.error);
      }
    })
    .catch((error) => {
      console.warn("Could not record lending activity:", error);
    });
}
