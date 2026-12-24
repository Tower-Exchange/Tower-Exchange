"use client";

import { useEffect, useState } from "react";
import { isRetryableError } from "@circle-fin/app-kit";
import { useQuery } from "@tanstack/react-query";
import { useDebounce } from "use-debounce";
import { erc20Abi, formatUnits } from "viem";
import { useReadContract } from "wagmi";
import GasNotice from "@/components/lending/GasNotice";
import LendingModal, {
  LendingAmountInput,
  LendingDetailRow,
  LendingRiskCheckbox,
} from "@/components/lending/LendingModal";
import { ARC_NETWORK_CHAIN_ID, getArcExplorerTxUrl } from "@/lib/arcNetwork";
import type { useLendingWallet } from "@/lib/hooks/useLendingWallet";
import { useRiskAcknowledgement } from "@/lib/hooks/useRiskAcknowledgement";
import { recordLendingActivity } from "@/lib/lending/activity";
import {
  HEALTH_BAND_CLASS,
  HEALTH_BAND_LABEL,
  createIdempotencyKey,
  formatPercent,
  formatTokenAmount,
  getLendingErrorMessage,
  isPositiveAmount,
  sanitizeAmountInput,
} from "@/lib/lending/format";
import { isBorrowFeeEnabled } from "@/lib/lending/config";
import { getLendingKit, getLoanFeeRequestConfig } from "@/lib/lending/kit";
import type { BorrowMarket } from "@/lib/lending/types";

interface BorrowModalProps {
  market: BorrowMarket | null;
  wallet: ReturnType<typeof useLendingWallet>;
  onClose: () => void;
  onCompleted: () => void;
}

export default function BorrowModal({
  market,
  wallet,
  onClose,
  onCompleted,
}: BorrowModalProps) {
  const [amount, setAmount] = useState("");
  const [debouncedAmount] = useDebounce(amount, 500);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A failed write the kit says is safe to run again from where it stopped.
  const [retryable, setRetryable] = useState<unknown>(null);
  const [done, setDone] = useState<{ txHash: string | null } | null>(null);
  // One key per intended borrow: clicking Borrow again after an unclear
  // failure repeats the same request instead of opening a second loan.
  const [idempotencyKey, setIdempotencyKey] = useState(createIdempotencyKey);
  const risk = useRiskAcknowledgement("borrow", wallet.walletAddress);

  useEffect(() => {
    setAmount("");
    setError(null);
    setRetryable(null);
    setDone(null);
    setIdempotencyKey(createIdempotencyKey());
  }, [market?.marketId]);

  const { data: rawCollateralBalance } = useReadContract({
    abi: erc20Abi,
    address: market?.collateralAddress as `0x${string}` | undefined,
    functionName: "balanceOf",
    args: wallet.walletAddress
      ? [wallet.walletAddress as `0x${string}`]
      : undefined,
    chainId: ARC_NETWORK_CHAIN_ID[wallet.mode],
    query: { enabled: Boolean(market && wallet.walletAddress) },
  });

  // Preview only: no signature, safe to call while the user types.
  const quoteQuery = useQuery({
    queryKey: [
      "borrow-quote",
      wallet.chain,
      market?.marketId,
      wallet.walletAddress,
      debouncedAmount,
    ],
    enabled:
      Boolean(market && wallet.walletAddress) &&
      isPositiveAmount(debouncedAmount),
    queryFn: () =>
      getLendingKit().borrow.getBorrowQuote({
        chain: wallet.chain,
        marketId: market!.marketId,
        walletAddress: wallet.walletAddress as string,
        borrowAmount: debouncedAmount,
        config: getLoanFeeRequestConfig(),
      }),
    retry: false,
    staleTime: 15_000,
  });

  if (!market) {
    return null;
  }

  const quote =
    isPositiveAmount(amount) && amount === debouncedAmount
      ? quoteQuery.data
      : undefined;
  const collateralBalance =
    rawCollateralBalance == null
      ? null
      : Number(formatUnits(rawCollateralBalance, market.collateralDecimals));
  const collateralNeeded = quote ? Number(quote.collateralAmount.amount) : null;
  const insufficientCollateral =
    collateralNeeded != null &&
    collateralBalance != null &&
    collateralNeeded > collateralBalance;
  const exceedsLiquidity =
    isPositiveAmount(amount) && Number(amount) > market.liquidity;

  const handleSubmit = async () => {
    setSubmitting(true);
    setError(null);

    try {
      const kit = getLendingKit();
      const result = retryable
        ? await kit.borrow.retry(retryable as Parameters<typeof kit.borrow.retry>[0])
        : await kit.borrow.borrow({
            from: { adapter: await wallet.getWriteAdapter(), chain: wallet.chain },
            marketId: market.marketId,
            borrowAmount: amount,
            idempotencyKey,
            config: getLoanFeeRequestConfig(),
          });

      const txHash = "txHash" in result ? (result.txHash ?? null) : null;

      risk.persist();
      recordLendingActivity({
        walletAddress: wallet.walletAddress,
        type: "Borrow",
        token: market.loanSymbol,
        amount,
        mode: wallet.mode,
        transactionHash: txHash,
      });
      setRetryable(null);
      setDone({ txHash });
      onCompleted();
    } catch (submitError) {
      console.error("Borrow failed", submitError);
      setRetryable(isRetryableError(submitError) ? submitError : null);
      setError(getLendingErrorMessage(submitError, "Borrow failed."));
    } finally {
      setSubmitting(false);
    }
  };

  const warning = exceedsLiquidity
    ? `This market only has ${formatTokenAmount(market.liquidity, 2)} ${market.loanSymbol} available.`
    : insufficientCollateral
      ? `You need ${formatTokenAmount(collateralNeeded)} ${market.collateralSymbol} as collateral but have ${formatTokenAmount(collateralBalance)}.`
      : quoteQuery.isError && isPositiveAmount(amount)
        ? getLendingErrorMessage(quoteQuery.error, "Couldn't get a quote.")
        : null;

  return (
    <LendingModal
      isOpen
      onClose={onClose}
      title={`Borrow ${market.loanSymbol}`}
    >
      <p className="mt-1 text-center text-xs font-light text-muted-foreground">
        Against {market.collateralSymbol} collateral
      </p>

      {done ? (
        <div className="mt-4 space-y-3 text-center">
          <p className="text-sm text-foreground">
            Loan submitted. It can take a moment to appear under your loans.
          </p>
          {done.txHash ? (
            <a
              href={getArcExplorerTxUrl(done.txHash, wallet.mode)}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs font-medium text-primary hover:opacity-80"
            >
              View transaction
            </a>
          ) : null}
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-11 w-full mt-3 items-center justify-center rounded-full bg-primary text-sm font-semibold text-black transition-colors hover:bg-primary/90"
          >
            Done
          </button>
        </div>
      ) : (
        <>
          <LendingAmountInput
            value={amount}
            onChange={(value) => {
              setAmount(sanitizeAmountInput(value, market.loanDecimals));
              setRetryable(null);
              setIdempotencyKey(createIdempotencyKey());
            }}
            symbol={market.loanSymbol}
            disabled={submitting}
            balanceLabel={`Your ${market.collateralSymbol}: ${formatTokenAmount(collateralBalance)}`}
          />

          <div className="mt-3 space-y-2 rounded-[20px] bg-card px-3.5 py-3 shadow-[inset_0_0_0_1px_#2F2F2F] sm:px-4">
            <LendingDetailRow
              label="Collateral locked"
              value={
                quote
                  ? `${formatTokenAmount(quote.collateralAmount.amount)} ${market.collateralSymbol}`
                  : quoteQuery.isFetching
                    ? "…"
                    : "—"
              }
            />
            <LendingDetailRow
              label="Loan health"
              value={
                quote?.resultingBand
                  ? `${quote.resultingHealthFactor?.toFixed(2) ?? "—"} · ${HEALTH_BAND_LABEL[quote.resultingBand]}`
                  : "—"
              }
              valueClassName={
                quote?.resultingBand
                  ? HEALTH_BAND_CLASS[quote.resultingBand]
                  : "text-foreground"
              }
            />
            <LendingDetailRow
              label={`Liquidation price (${market.collateralSymbol})`}
              value={
                quote?.liquidationPrice
                  ? `${formatTokenAmount(quote.liquidationPrice.amount, 2)} ${quote.liquidationPrice.token}`
                  : "—"
              }
            />
            {isBorrowFeeEnabled() ? (
              <LendingDetailRow
                label="Tower fee"
                value={
                  quote
                    ? quote.fees.length > 0
                      ? quote.fees
                          .map(
                            (fee) =>
                              `${formatTokenAmount(fee.amount.amount)} ${fee.amount.token}`,
                          )
                          .join(" + ")
                      : "None"
                    : "—"
                }
              />
            ) : null}
            <LendingDetailRow
              label="Borrow APY (variable)"
              value={formatPercent(quote?.borrowApy ?? market.borrowApy)}
            />
            <LendingDetailRow
              label="Liquidation threshold"
              value={formatPercent(market.lltv, 0)}
            />
          </div>

          <p className="mt-3 text-[11px] font-light leading-snug text-muted-foreground">
            If {market.collateralSymbol} falls to the liquidation price, your
            collateral can be sold to repay the loan. Interest accrues at a
            variable rate. The loan runs on a third-party lending market, not
            on Tower.
          </p>

          {risk.needsAcknowledgement ? (
            <LendingRiskCheckbox
              checked={risk.checked}
              onChange={risk.setChecked}
              disabled={submitting}
            >
              I understand my collateral can be liquidated and that Tower does
              not hold or guarantee my funds.
            </LendingRiskCheckbox>
          ) : null}

          <GasNotice walletAddress={wallet.walletAddress} mode={wallet.mode} />

          {error || warning ? (
            <p className="mt-3 rounded-[14px] bg-red-500/10 px-3 py-2 text-xs text-red-200">
              {error ?? warning}
            </p>
          ) : null}

          <button
            type="button"
            onClick={() => void handleSubmit()}
            disabled={
              submitting ||
              !quote ||
              insufficientCollateral ||
              exceedsLiquidity ||
              !risk.acknowledged
            }
            className="mt-3 inline-flex h-11 w-full mt-3 items-center justify-center rounded-full bg-primary text-sm font-semibold text-black transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground sm:mt-4 sm:h-12"
          >
            {submitting
              ? "Confirm in your wallet..."
              : retryable
                ? "Try again"
                : "Borrow"}
          </button>
        </>
      )}
    </LendingModal>
  );
}
