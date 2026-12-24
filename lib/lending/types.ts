export interface EarnVault {
  vaultAddress: string;
  name: string;
  asset: string;
  assetAddress: string;
  apy: number;
  apy30d: number | null;
  totalDeposits: number;
  liquidity: number;
  manager: string | null;
  performanceFee: number;
  managementFee: number;
  status: string;
  // What the vault lends against, largest allocation first.
  collateral: { asset: string; allocationPct: number }[];
  // Whether the vault runs a rewards programme on top of its yield.
  hasRewards: boolean;
  // Whether Circle marks the vault as guarded (monitored by Circle).
  circleGuarded: boolean;
  // Risk warnings Circle attaches to the vault, e.g. a long timelock.
  warnings: { type: string; level: string }[];
}

export interface BorrowMarket {
  marketId: string;
  loanSymbol: string;
  loanAddress: string;
  loanDecimals: number;
  collateralSymbol: string;
  collateralAddress: string;
  collateralDecimals: number;
  lltv: number;
  borrowApy: number;
  liquidity: number;
  borrowed: number;
  utilization: number;
}

export type HealthBand = "SAFE" | "WARN" | "URGENT" | "IMMINENT" | "LIQUIDATABLE";

// Activity-history entries for Earn and Borrow. The names deliberately avoid
// the words "swap" and "bridge": badge and partner checks count activities
// whose type contains either word.
export type LendingActivityType =
  | "Earn Deposit"
  | "Earn Withdraw"
  | "Borrow"
  | "Loan Repay"
  | "Add Collateral"
  | "Withdraw Collateral"
  | "Close Loan"
  | "Claim Rewards";

export const LENDING_ACTIVITY_PATTERN =
  /^(earn (deposit|withdraw)|borrow|loan repay|add collateral|withdraw collateral|close loan|claim rewards)$/i;

export const HEALTH_BANDS_AT_RISK: HealthBand[] = [
  "WARN",
  "URGENT",
  "IMMINENT",
  "LIQUIDATABLE",
];
