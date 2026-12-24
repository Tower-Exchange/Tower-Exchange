import { NextRequest, NextResponse } from "next/server";
import { AppKit } from "@circle-fin/app-kit";
import { isAddress } from "viem";
import { supabaseAdmin } from "@/lib/server/devApiSupabase";
import { isBorrowEnabled } from "@/lib/lending/config";
import type { HealthBand } from "@/lib/lending/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Receiver for Circle Borrow Kit loan-health notices
// (notificationType "morpho.healthBandCrossed"), registered per loan by its
// owner. Circle cannot yet sign these for a permissionless receiver, so a
// notice is only a prompt: the loan is read back from Circle before anything
// is stored, and the stored band is the one Circle reports, not the one the
// request claims.

const MAX_WEBHOOK_BODY_BYTES = 100_000;
const HEALTH_BANDS: HealthBand[] = [
  "SAFE",
  "WARN",
  "URGENT",
  "IMMINENT",
  "LIQUIDATABLE",
];
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Postgres unique-violation code: the event was stored by an earlier delivery.
const UNIQUE_VIOLATION = "23505";
// Borrow Kit error code for a loan ID the service does not know.
const BORROW_LOAN_NOT_FOUND = "BORROW_LOAN_NOT_FOUND";
// Repeats of the same band for the same loan inside this window are dropped.
const REPEAT_WINDOW_MS = 10 * 60 * 1000;

let kit: AppKit | null = null;

function noStoreJson(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

const isBand = (value: unknown): value is HealthBand =>
  typeof value === "string" && HEALTH_BANDS.includes(value as HealthBand);

export async function HEAD() {
  // Circle validates webhook endpoints with HEAD before it sends POSTs.
  return new NextResponse(null, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function POST(request: NextRequest) {
  if (!isBorrowEnabled()) {
    return noStoreJson({ error: "Borrow is not enabled." }, 404);
  }

  const rawBody = await request.text();
  if (rawBody.length > MAX_WEBHOOK_BODY_BYTES) {
    return noStoreJson({ error: "Webhook payload is too large." }, 413);
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody) as unknown;
  } catch {
    return noStoreJson({ error: "Invalid webhook payload." }, 400);
  }
  if (!isRecord(payload)) {
    return noStoreJson({ error: "Invalid webhook payload." }, 400);
  }

  if (payload.notificationType === "webhooks.test") {
    return noStoreJson({ received: true, test: true });
  }
  if (payload.notificationType !== "morpho.healthBandCrossed") {
    return noStoreJson({ received: true, ignored: "unsupported type" });
  }

  const notice = payload.notification;
  if (
    !isRecord(notice) ||
    typeof notice.event_id !== "string" ||
    !UUID_PATTERN.test(notice.event_id) ||
    typeof notice.loan_id !== "string" ||
    !UUID_PATTERN.test(notice.loan_id) ||
    typeof notice.walletAddress !== "string" ||
    !isAddress(notice.walletAddress) ||
    !isBand(notice.threshold)
  ) {
    return noStoreJson({ error: "Invalid webhook payload." }, 400);
  }

  const eventId = notice.event_id.toLowerCase();
  const loanId = notice.loan_id.toLowerCase();
  const walletAddress = notice.walletAddress.toLowerCase();

  try {
    // Delivery is at-least-once: the same crossing can arrive several times
    // under the same event_id.
    const { data: existing, error: existingError } = await supabaseAdmin
      .from("loan_health_alerts")
      .select("event_id")
      .eq("event_id", eventId)
      .maybeSingle();
    if (existingError) {
      throw new Error(existingError.message);
    }
    if (existing) {
      return noStoreJson({ received: true, duplicate: true });
    }

    // Confirm against Circle before storing: act on the band the loan really
    // is in, not the one this request names.
    kit ??= new AppKit();
    let loan: Awaited<ReturnType<AppKit["borrow"]["getPosition"]>>;
    try {
      loan = await kit.borrow.getPosition({ loanId });
    } catch (error) {
      if ((error as { name?: string }).name === BORROW_LOAN_NOT_FOUND) {
        return noStoreJson({ received: true, ignored: "unknown loan" });
      }
      throw error;
    }

    if (loan.wallet.toLowerCase() !== walletAddress) {
      return noStoreJson({ received: true, ignored: "wallet mismatch" });
    }

    const confirmedBand = loan.healthFactorBand;
    const since = new Date(Date.now() - REPEAT_WINDOW_MS).toISOString();
    let repeatQuery = supabaseAdmin
      .from("loan_health_alerts")
      .select("event_id")
      .eq("loan_id", loanId)
      .gte("created_at", since)
      .limit(1);
    repeatQuery =
      confirmedBand == null
        ? repeatQuery.is("confirmed_band", null)
        : repeatQuery.eq("confirmed_band", confirmedBand);
    const { data: repeats, error: repeatError } = await repeatQuery;
    if (repeatError) {
      throw new Error(repeatError.message);
    }
    if (repeats && repeats.length > 0) {
      return noStoreJson({ received: true, duplicate: true });
    }

    const { error: insertError } = await supabaseAdmin
      .from("loan_health_alerts")
      .insert({
        event_id: eventId,
        loan_id: loanId,
        wallet_address: walletAddress,
        chain: loan.chain,
        notified_band: notice.threshold,
        previous_band: isBand(notice.previous_threshold)
          ? notice.previous_threshold
          : null,
        confirmed_band: confirmedBand,
        health_factor: loan.healthFactor,
        source_block_number:
          typeof notice.source_block_number === "number"
            ? notice.source_block_number
            : null,
      });
    if (insertError && insertError.code !== UNIQUE_VIOLATION) {
      throw new Error(insertError.message);
    }

    return noStoreJson({ received: true, band: confirmedBand });
  } catch (error) {
    console.error("Circle Borrow webhook processing failed", {
      loanId,
      error: error instanceof Error ? error.message : error,
    });
    // A 5xx asks Circle to deliver the notice again.
    return noStoreJson({ error: "Webhook processing failed. Please retry." }, 500);
  }
}
