import { NextRequest, NextResponse } from "next/server";
import { withFrontendOriginGate } from "@/lib/server/frontendRequestGuard";
import { getCircleApiKey } from "@/lib/server/circleApiKey";
import { isBorrowEnabled, isBorrowFeeEnabled } from "@/lib/lending/config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Adds the API key to the two Borrow Service calls that carry the loan fee.

const CIRCLE_BORROW_API = "https://api.circle.com/v1/borrowKit";
const ALLOWED_PATHS = new Set(["loans/borrow", "loans/borrow/quote"]);
const MAX_BODY_BYTES = 20_000;

function noStoreJson(body: Record<string, unknown>, status: number) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export const POST = withFrontendOriginGate(
  async (
    request: NextRequest,
    context: { params: Promise<{ path: string[] }> },
  ) => {
    if (!isBorrowEnabled() || !isBorrowFeeEnabled()) {
      return noStoreJson({ error: "Not found." }, 404);
    }

    const path = (await context.params).path.join("/");
    if (!ALLOWED_PATHS.has(path)) {
      return noStoreJson({ error: "Not found." }, 404);
    }

    const body = await request.text();
    if (body.length > MAX_BODY_BYTES) {
      return noStoreJson({ error: "Request is too large." }, 413);
    }

    const apiKey = getCircleApiKey();
    let upstream: Response;
    try {
      upstream = await fetch(`${CIRCLE_BORROW_API}/${path}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
        },
        body,
        cache: "no-store",
        signal: AbortSignal.timeout(55_000),
      });
    } catch (error) {
      console.error("Borrow Service proxy request failed", {
        path,
        error: error instanceof Error ? error.message : error,
      });
      return noStoreJson({ error: "Borrow Service is unreachable." }, 502);
    }

    return new NextResponse(await upstream.text(), {
      status: upstream.status,
      headers: {
        "Content-Type":
          upstream.headers.get("content-type") ?? "application/json",
        "Cache-Control": "no-store",
      },
    });
  },
);
