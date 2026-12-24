import type { BridgeNetworkMode } from "@/lib/bridgeNetworks";

// Circle App Kit chain identifiers for Earn and Borrow. Both kits support Arc
// mainnet ("Arc") and Arc Testnet ("Arc_Testnet") from App Kit 1.22.
export type LendingChain = "Arc" | "Arc_Testnet";

export const getLendingChain = (mode: BridgeNetworkMode): LendingChain =>
  mode === "mainnet" ? "Arc" : "Arc_Testnet";

export const parseLendingNetworkMode = (
  value?: string | null,
): BridgeNetworkMode => (value === "testnet" ? "testnet" : "mainnet");

const parseBooleanEnv = (value?: string) => {
  if (!value) {
    return null;
  }

  const normalized = value.trim().toLowerCase();
  if (normalized === "false" || normalized === "0" || normalized === "off") {
    return false;
  }
  if (normalized === "true" || normalized === "1" || normalized === "on") {
    return true;
  }

  return null;
};

// Off in production until switched on; on by default in development.
const defaultEnabled = () => process.env.NODE_ENV !== "production";

export const isEarnEnabled = () =>
  parseBooleanEnv(process.env.NEXT_PUBLIC_EARN_ENABLED) ?? defaultEnabled();

export const isBorrowEnabled = () =>
  parseBooleanEnv(process.env.NEXT_PUBLIC_BORROW_ENABLED) ?? defaultEnabled();

// USDC is also Arc's gas token, so "max" deposits and repayments leave this
// much behind to pay for the transaction.
export const LENDING_USDC_GAS_BUFFER = 0.1;

// Markets below this much available liquidity (in the loan asset) or above
// this borrow APY are hidden: Arc has many empty or mispriced Morpho markets.
// On mainnet this currently leaves the cirBTC/USDC and cirBTC/EURC markets.
export const BORROW_MIN_LIQUIDITY = 100_000;
export const BORROW_MAX_APY = 1;
export const BORROW_LOAN_ASSETS = ["USDC", "EURC"];

export const isBorrowFeeEnabled = () =>
  parseBooleanEnv(process.env.NEXT_PUBLIC_BORROW_FEE_ENABLED) ?? true;

// Below this much USDC a wallet probably cannot pay Arc network fees.
export const LENDING_MIN_GAS_USDC = 0.02;

// Public URL Circle posts loan-health changes to (this app's
// /api/webhooks/circle/borrow). Alerts registration stays hidden until set.
export const getBorrowWebhookUrl = () =>
  process.env.NEXT_PUBLIC_BORROW_WEBHOOK_URL?.trim() || null;
