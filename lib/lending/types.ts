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
