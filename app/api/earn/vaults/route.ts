import { NextRequest, NextResponse } from "next/server";
import { AppKit } from "@circle-fin/app-kit";
import { withFrontendOriginGate } from "@/lib/server/frontendRequestGuard";
import {
  getLendingChain,
  isEarnEnabled,
  parseLendingNetworkMode,
} from "@/lib/lending/config";
import type { EarnVault } from "@/lib/lending/types";

const CACHE_TTL_MS = 60_000;
const cache = new Map<string, { expiresAt: number; vaults: EarnVault[] }>();

let kit: AppKit | null = null;

// Optional Circle API key ("App Kits" permission). Keys are per environment,
// and the SDK refuses them in a browser, so they are only ever used here.
const getApiKey = (mode: "mainnet" | "testnet") =>
  (mode === "mainnet"
    ? process.env.CIRCLE_APP_KITS_API_KEY
    : process.env.CIRCLE_APP_KITS_TESTNET_API_KEY) || undefined;

export const GET = withFrontendOriginGate(async (request: NextRequest) => {
  if (!isEarnEnabled()) {
    return NextResponse.json({ error: "Earn is not enabled" }, { status: 404 });
  }

  const mode = parseLendingNetworkMode(
    request.nextUrl.searchParams.get("network"),
  );
  const chain = getLendingChain(mode);

  const cached = cache.get(chain);
  if (cached && cached.expiresAt > Date.now()) {
    return NextResponse.json({ vaults: cached.vaults });
  }

  try {
    kit ??= new AppKit();
    const apiKey = getApiKey(mode);
    const result = await kit.earn.exploreVaults({
      chain,
      sortBy: "tvl",
      ...(apiKey ? { config: { apiKey } } : {}),
    });

    // Only vaults Circle marks as guarded, that are open for deposits and
    // that currently pay a yield. The rest are unvetted, test, low-liquidity
    // or idle vaults. Testnet vaults are never guarded, so every active one
    // is listed there.
    const vaults: EarnVault[] = result.vaults
      .filter(
        (vault) =>
          vault.status === "active" &&
          (mode === "testnet" || (vault.circleGuarded && vault.currentApy > 0)),
      )
      .map((vault) => ({
        vaultAddress: vault.vaultAddress,
        name: vault.name,
        asset: vault.asset,
        assetAddress: vault.assetAddress,
        apy: vault.currentApy,
        apy30d: vault.apyProfile?.d30 ?? null,
        totalDeposits: Number(vault.totalDeposits ?? 0),
        liquidity: Number(vault.liquidity ?? 0),
        manager: vault.manager?.name ?? null,
        performanceFee: vault.fee?.performance ?? 0,
        managementFee: vault.fee?.management ?? 0,
        status: vault.status,
        collateral: (vault.collateral ?? [])
          .filter((entry) => entry.asset && entry.asset !== "Idle")
          .map((entry) => ({
            asset: entry.asset,
            allocationPct: entry.allocationPct ?? 0,
          }))
          .sort((a, b) => b.allocationPct - a.allocationPct),
        hasRewards: (vault.rewards ?? []).length > 0,
      }))
      .sort((a, b) => b.totalDeposits - a.totalDeposits);

    cache.set(chain, { expiresAt: Date.now() + CACHE_TTL_MS, vaults });
    return NextResponse.json({ vaults });
  } catch (error) {
    console.error("Failed to load Earn vaults", error);
    return NextResponse.json(
      { error: "Failed to load Earn vaults" },
      { status: 502 },
    );
  }
});
