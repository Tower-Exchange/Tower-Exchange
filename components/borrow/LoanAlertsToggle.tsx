"use client";

import { useEffect, useState } from "react";
import type { useLendingWallet } from "@/lib/hooks/useLendingWallet";
import { getBorrowWebhookUrl } from "@/lib/lending/config";
import { getLendingErrorMessage } from "@/lib/lending/format";
import { getLendingKit } from "@/lib/lending/kit";

const storageKey = (loanId: string) => `tower-loan-alerts:${loanId}`;

/**
 * Lets the loan's owner subscribe Tower to Circle's loan-health notices for
 * one loan. Registering is a wallet signature only: no transaction, no gas.
 * Hidden until NEXT_PUBLIC_BORROW_WEBHOOK_URL is configured.
 */
export default function LoanAlertsToggle({
  loanId,
  wallet,
}: {
  loanId: string;
  wallet: ReturnType<typeof useLendingWallet>;
}) {
  const webhookUrl = getBorrowWebhookUrl();
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
    try {
      setEnabled(window.localStorage.getItem(storageKey(loanId)) === "1");
    } catch {
      setEnabled(false);
    }
  }, [loanId]);

  if (!webhookUrl) {
    return null;
  }

  const toggle = async () => {
    setBusy(true);
    setError(null);

    try {
      // Omitting the URL removes the loan's current webhook.
      await getLendingKit().borrow.registerWebhook({
        from: { adapter: await wallet.getWriteAdapter(), chain: wallet.chain },
        loanId,
        ...(enabled ? {} : { webhookUrl }),
      });

      try {
        if (enabled) {
          window.localStorage.removeItem(storageKey(loanId));
        } else {
          window.localStorage.setItem(storageKey(loanId), "1");
        }
      } catch {
        // Storage can be unavailable; the registration itself still applied.
      }
      setEnabled(!enabled);
    } catch (toggleError) {
      console.error("Loan alert registration failed", toggleError);
      setError(
        getLendingErrorMessage(toggleError, "Couldn't update loan alerts."),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <div className="flex items-center justify-between gap-3 text-xs sm:text-sm">
        <span className="font-light text-muted-foreground">
          Loan-health alerts
        </span>
        <button
          type="button"
          onClick={() => void toggle()}
          disabled={busy}
          className="font-medium text-primary transition-opacity hover:opacity-80 disabled:opacity-50"
        >
          {busy ? "Sign in your wallet..." : enabled ? "On · Turn off" : "Turn on"}
        </button>
      </div>
      {error ? <p className="mt-1 text-[11px] text-red-300">{error}</p> : null}
    </div>
  );
}
