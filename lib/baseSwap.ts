import { getAddress, type Address } from "viem";

import {
  BRIDGE_EURC_ADDRESSES,
  BRIDGE_USDC_ADDRESSES,
} from "@/lib/bridgeNetworks";

/** Base mainnet. This is intentionally separate from Arc's network-mode setting. */
export const BASE_SWAP_CHAIN_ID = 8453;
export const BASE_SWAP_NETWORK_KEY = "base" as const;
export const BASE_SWAP_RPC_URL = "https://mainnet.base.org";
export const BASE_SWAP_EXPLORER_URL = "https://basescan.org";

export type BaseStablecoinSymbol = "USDC" | "EURC";

/** Canonical Circle stablecoins already represented in Tower's bridge registry. */
export const BASE_STABLECOINS = {
  USDC: {
    symbol: "USDC",
    name: "USD Coin",
    address: getAddress(BRIDGE_USDC_ADDRESSES.base) as Address,
    decimals: 6,
  },
  EURC: {
    symbol: "EURC",
    name: "Euro Coin",
    address: getAddress(BRIDGE_EURC_ADDRESSES.base) as Address,
    decimals: 6,
  },
} as const satisfies Record<
  BaseStablecoinSymbol,
  {
    symbol: BaseStablecoinSymbol;
    name: string;
    address: Address;
    decimals: number;
  }
>;

export type BaseDexSupport =
  | "supported"
  | "requires-provider-validation"
  | "not-supported";

export type BaseDexExecution =
  | "requires-executor-and-adapter"
  | "requires-provider-validation"
  | "not-available";

export type BaseDexCapability = {
  id: string;
  name: string;
  baseSupport: BaseDexSupport;
  execution: BaseDexExecution;
  supportedStablecoins: readonly BaseStablecoinSymbol[];
  /** Human-readable guardrail surfaced by the API while Base is scaffolded. */
  reason: string;
};

/**
 * A venue is executable only after Tower's Base executor and its matching
 * adapter have been deployed and allowlisted on-chain.
 */
export const BASE_DEX_CAPABILITIES = [
  {
    id: "aerodrome",
    name: "Aerodrome",
    baseSupport: "supported",
    execution: "requires-executor-and-adapter",
    supportedStablecoins: ["USDC", "EURC"],
    reason:
      "Aerodrome is available on Base; Tower needs a Base-specific adapter and executor allowlist.",
  },
  {
    id: "uniswap",
    name: "Uniswap",
    baseSupport: "supported",
    execution: "requires-executor-and-adapter",
    supportedStablecoins: ["USDC", "EURC"],
    reason:
      "Uniswap is deployed on Base; Tower's Arc-only v4 integration needs a Base adapter and executor allowlist.",
  },
  {
    id: "kyberswap",
    name: "KyberSwap",
    baseSupport: "supported",
    execution: "requires-executor-and-adapter",
    supportedStablecoins: ["USDC", "EURC"],
    reason:
      "KyberSwap Aggregator supports Base; production enablement needs a Base API quote/build smoke test and a Tower adapter.",
  },
  {
    id: "dzap",
    name: "DZap",
    baseSupport: "requires-provider-validation",
    execution: "requires-provider-validation",
    supportedStablecoins: ["USDC", "EURC"],
    reason:
      "DZap must return a live Base quote for the canonical pair before Tower exposes it as executable.",
  },
  {
    id: "tower-dex",
    name: "Tower DEX",
    baseSupport: "not-supported",
    execution: "not-available",
    supportedStablecoins: [],
    reason: "Tower DEX contracts are currently deployed and configured only for Arc.",
  },
  {
    id: "unitflow",
    name: "UnitFlow",
    baseSupport: "not-supported",
    execution: "not-available",
    supportedStablecoins: [],
    reason: "UnitFlow's current router, pool, and adapter configuration is Arc-specific.",
  },
  {
    id: "synthra",
    name: "Synthra",
    baseSupport: "not-supported",
    execution: "not-available",
    supportedStablecoins: [],
    reason: "Synthra is currently configured by Tower only on Arc.",
  },
  {
    id: "aero",
    name: "Aero",
    baseSupport: "not-supported",
    execution: "not-available",
    supportedStablecoins: [],
    reason:
      "Tower's existing Aero integration points to Arc contracts. It is distinct from a Base Aerodrome integration.",
  },
] as const satisfies readonly BaseDexCapability[];

export const getBaseSwapDexCapabilities = () => BASE_DEX_CAPABILITIES;

export const isBaseSwapChain = (chainId: number) =>
  chainId === BASE_SWAP_CHAIN_ID;
