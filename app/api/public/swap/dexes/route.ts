import { NextRequest, NextResponse } from "next/server";
import { withDevApiAuth, handleCorsPreflight } from "@/lib/server/devApiMiddleware";
import { getSwapDexesResponse } from "@/app/api/swap/dexes/route";

export const OPTIONS = handleCorsPreflight;

export const GET = withDevApiAuth(
  "/api/public/swap/dexes",
  { requiredScope: null, computeUnits: 1 },
  async (request) => {
    const requestedChainId = Number(request.nextUrl.searchParams.get("chainId"));
    return getSwapDexesResponse(
      Number.isInteger(requestedChainId) ? requestedChainId : undefined,
    );
  }
);

export function POST() {
  return NextResponse.json(
    {
      success: false,
      error: "Method POST not allowed. Use GET /api/public/swap/dexes.",
      code: "METHOD_NOT_ALLOWED",
      status: 405,
    },
    { status: 405 }
  );
}
