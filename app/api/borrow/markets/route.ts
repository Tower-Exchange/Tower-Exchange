import { NextRequest, NextResponse } from "next/server";
import { AppKit } from "@circle-fin/app-kit";
import { withFrontendOriginGate } from "@/lib/server/frontendRequestGuard";
import {
  BORROW_LOAN_ASSETS,
  BORROW_MAX_APY,
  BORROW_MIN_LIQUIDITY,
  getLendingChain,
  isBorrowEnabled,
  parseLendingNetworkMode,
} from "@/lib/lending/config";
import type { BorrowMarket } from "@/lib/lending/types";

const CACHE_TTL_MS = 60_000;
const cache = new Map<string, { expiresAt: number; markets: BorrowMarket[] }>();

let kit: AppKit | null = null;

export const GET = withFrontendOriginGate(async (request: NextRequest) => {
  if (!isBorrowEnabled()) {
    return NextResponse.json(
      { error: "Borrow is not enabled" },
      { status: 404 },
    );
  }

  const mode = parseLendingNetworkMode(
    request.nextUrl.searchParams.get("network"),
  );
  const chain = getLendingChain(mode);

  const cached = cache.get(chain);
  if (cached && cached.expiresAt > Date.now()) {
    return NextResponse.json({ markets: cached.markets });
  }

  try {
    // Market reads are keyless: the Borrow Service rejects a configured key.
    kit ??= new AppKit();
    const markets: BorrowMarket[] = [];

    for await (const market of kit.borrow.exploreMarketsIterator({ chain })) {
      // Economics are null until the service has backfilled the market.
      if (
        market.lltv == null ||
        market.borrowApy == null ||
        market.liquidity == null ||
        market.borrowAssets == null
      ) {
        continue;
      }

      const liquidity = Number(market.liquidity.amount);
      // Testnet has a single low-liquidity market; keep the floor for mainnet.
      const minLiquidity = mode === "mainnet" ? BORROW_MIN_LIQUIDITY : 0;
      if (
        !BORROW_LOAN_ASSETS.includes(market.loanAsset.symbol) ||
        !(liquidity >= minLiquidity) ||
        market.borrowApy > BORROW_MAX_APY
      ) {
        continue;
      }

      markets.push({
        marketId: market.marketId,
        loanSymbol: market.loanAsset.symbol,
        loanAddress: market.loanAsset.address,
        loanDecimals: market.loanAsset.decimals,
        collateralSymbol: market.collateralAsset.symbol,
        collateralAddress: market.collateralAsset.address,
        collateralDecimals: market.collateralAsset.decimals,
        lltv: market.lltv,
        borrowApy: market.borrowApy,
        liquidity,
        borrowed: Number(market.borrowAssets.amount),
        utilization: market.utilization ?? 0,
      });
    }

    markets.sort((a, b) => b.liquidity - a.liquidity);
    cache.set(chain, { expiresAt: Date.now() + CACHE_TTL_MS, markets });
    return NextResponse.json({ markets });
  } catch (error) {
    console.error("Failed to load Borrow markets", error);
    return NextResponse.json(
      { error: "Failed to load Borrow markets" },
      { status: 502 },
    );
  }
});
