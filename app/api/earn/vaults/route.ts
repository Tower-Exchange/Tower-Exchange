import { NextRequest, NextResponse } from "next/server";
import { AppKit } from "@circle-fin/app-kit";
import { withFrontendOriginGate } from "@/lib/server/frontendRequestGuard";
import { getCircleApiKey } from "@/lib/server/circleApiKey";
import {
  getLendingChain,
  isEarnEnabled,
  parseLendingNetworkMode,
} from "@/lib/lending/config";
import type { EarnVault } from "@/lib/lending/types";

const CACHE_TTL_MS = 60_000;
const cache = new Map<string, { expiresAt: number; vaults: EarnVault[] }>();

let kit: AppKit | null = null;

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
    const apiKey = getCircleApiKey();
    const result = await kit.earn.exploreVaults({
      chain,
      sortBy: "tvl",
      ...(apiKey ? { config: { apiKey } } : {}),
    });

    // Every vault is listed. Circle's `circleGuarded` flag travels with it so
    // the page can mark which ones Circle monitors; guarded vaults come first.
    const vaults: EarnVault[] = result.vaults
      .map((vault) => ({
        vaultAddress: vault.vaultAddress,
        name: vault.name?.trim() || `Vault ${vault.vaultAddress.slice(0, 8)}`,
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
        circleGuarded: Boolean(vault.circleGuarded),
        warnings: (vault.warnings ?? vault.riskSignals?.warnings ?? []).map(
          (warning: { type: string; level: string }) => ({
            type: warning.type,
            level: warning.level,
          }),
        ),
      }))
      .sort(
        (a, b) =>
          Number(b.circleGuarded) - Number(a.circleGuarded) ||
          b.totalDeposits - a.totalDeposits,
      );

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
