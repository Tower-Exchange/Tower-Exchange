"use client";

import { useEffect, useState } from "react";
import { isRetryableError } from "@circle-fin/app-kit";
import { useQuery } from "@tanstack/react-query";
import { erc20Abi, formatUnits } from "viem";
import { useReadContract } from "wagmi";
import LendingModal, {
  LendingAmountInput,
  LendingDetailRow,
} from "@/components/lending/LendingModal";
import { ARC_NETWORK_CHAIN_ID, getArcExplorerTxUrl } from "@/lib/arcNetwork";
import type { Loan } from "@/lib/hooks/useBorrow";
import type { useLendingWallet } from "@/lib/hooks/useLendingWallet";
import { LENDING_USDC_GAS_BUFFER } from "@/lib/lending/config";
import {
  HEALTH_BAND_CLASS,
  HEALTH_BAND_LABEL,
  createIdempotencyKey,
  formatTokenAmount,
  getLendingErrorMessage,
  isPositiveAmount,
  sanitizeAmountInput,
  truncateAmount,
} from "@/lib/lending/format";
import { getLendingKit } from "@/lib/lending/kit";

type LoanAction = "repay" | "addCollateral" | "close";

const ACTION_LABEL: Record<LoanAction, string> = {
  repay: "Repay",
  addCollateral: "Add collateral",
  close: "Close loan",
};

interface LoanManageModalProps {
  loan: Loan | null;
  wallet: ReturnType<typeof useLendingWallet>;
  onClose: () => void;
  onCompleted: () => void;
}

export default function LoanManageModal({
  loan,
  wallet,
  onClose,
  onCompleted,
}: LoanManageModalProps) {
  const [action, setAction] = useState<LoanAction>("repay");
  const [amount, setAmount] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A failed write the kit says is safe to run again from where it stopped.
  const [retryable, setRetryable] = useState<unknown>(null);
  const [done, setDone] = useState<{ txHash: string | null } | null>(null);
  // One key per intended write: submitting again after an unclear failure
  // repeats the same request instead of applying the action twice.
  const [idempotencyKey, setIdempotencyKey] = useState(createIdempotencyKey);

  useEffect(() => {
    setAmount("");
    setError(null);
    setRetryable(null);
    setDone(null);
    setIdempotencyKey(createIdempotencyKey());
  }, [loan?.loanId, action]);

  // Repaying and closing spend the loan asset; adding collateral spends the
  // collateral token.
  const spendToken = action === "addCollateral" ? loan?.collateral : loan?.borrowed;

  const { data: rawSpendBalance } = useReadContract({
    abi: erc20Abi,
    address: spendToken?.tokenAddress as `0x${string}` | undefined,
    functionName: "balanceOf",
    args: wallet.walletAddress
      ? [wallet.walletAddress as `0x${string}`]
      : undefined,
    chainId: ARC_NETWORK_CHAIN_ID[wallet.mode],
    query: { enabled: Boolean(spendToken && wallet.walletAddress) },
  });

  // The most a full close will pull from the wallet, slippage included.
  const closeQuoteQuery = useQuery({
    queryKey: ["borrow-close-quote", wallet.chain, loan?.loanId],
    enabled: Boolean(loan) && action === "close",
    queryFn: () =>
      getLendingKit().borrow.getCloseLoanQuote({
        chain: wallet.chain,
        loanId: loan!.loanId,
      }),
    retry: false,
    staleTime: 15_000,
  });

  if (!loan) {
    return null;
  }

  const loanSymbol = loan.borrowed?.token ?? "USDC";
  const collateralSymbol = loan.collateral?.token ?? "collateral";
  const spendSymbol = action === "addCollateral" ? collateralSymbol : loanSymbol;
  const spendDecimals = spendToken?.decimals ?? 6;
  const spendBalance =
    rawSpendBalance == null
      ? null
      : Number(formatUnits(rawSpendBalance, spendDecimals));
  // USDC pays for gas on Arc, so keep a little back when spending it.
  const spendable =
    spendBalance == null
      ? null
      : Math.max(
          spendBalance - (spendSymbol === "USDC" ? LENDING_USDC_GAS_BUFFER : 0),
          0,
        );
  const needsAmount = action !== "close";
  const required = needsAmount
    ? isPositiveAmount(amount)
      ? Number(amount)
      : null
    : closeQuoteQuery.data
      ? Number(closeQuoteQuery.data.bundledRepayment.amount)
      : null;
  const insufficientBalance =
    required != null && spendBalance != null && required > spendBalance;

  const handleMax = () => {
    if (spendable == null) {
      return;
    }

    // Repaying more than the debt is not possible, so cap at what is owed.
    const debt = Number(loan.borrowed?.amount ?? 0);
    const max = action === "repay" ? Math.min(spendable, debt) : spendable;
    setAmount(truncateAmount(max, spendDecimals));
    setRetryable(null);
    setIdempotencyKey(createIdempotencyKey());
  };

  const handleSubmit = async () => {
    setSubmitting(true);
    setError(null);

    try {
      const kit = getLendingKit();
      // "confirmed" results carry a txHash; "submitted" ones only a batch ID.
      let result: object;

      if (retryable) {
        result = await kit.borrow.retry(
          retryable as Parameters<typeof kit.borrow.retry>[0],
        );
      } else {
        const from = {
          adapter: await wallet.getWriteAdapter(),
          chain: wallet.chain,
        };

        if (action === "repay") {
          result = await kit.borrow.repay({
            from,
            loanId: loan.loanId,
            repayAmount: amount,
            idempotencyKey,
          });
        } else if (action === "addCollateral") {
          result = await kit.borrow.addCollateral({
            from,
            loanId: loan.loanId,
            collateralAmount: amount,
            idempotencyKey,
          });
        } else {
          result = await kit.borrow.closeLoan({
            from,
            loanId: loan.loanId,
            idempotencyKey,
          });
        }
      }

      setRetryable(null);
      setDone({
        txHash:
          "txHash" in result && typeof result.txHash === "string"
            ? result.txHash
            : null,
      });
      onCompleted();
    } catch (submitError) {
      console.error(`Loan ${action} failed`, submitError);
      setRetryable(isRetryableError(submitError) ? submitError : null);
      setError(
        getLendingErrorMessage(submitError, `${ACTION_LABEL[action]} failed.`),
      );
    } finally {
      setSubmitting(false);
    }
  };

  const warning = insufficientBalance
    ? `You need ${formatTokenAmount(required)} ${spendSymbol} but have ${formatTokenAmount(spendBalance)}.`
    : action === "close" && closeQuoteQuery.isError
      ? getLendingErrorMessage(
          closeQuoteQuery.error,
          "Couldn't get a closing quote.",
        )
      : null;

  return (
    <LendingModal isOpen onClose={onClose} title="Manage loan">
      <div className="mt-3 space-y-2 rounded-[20px] bg-card px-3.5 py-3 shadow-[inset_0_0_0_1px_#2F2F2F] sm:px-4">
        <LendingDetailRow
          label="Debt"
          value={`${formatTokenAmount(loan.borrowed?.amount)} ${loanSymbol}`}
        />
        <LendingDetailRow
          label="Collateral"
          value={`${formatTokenAmount(loan.collateral?.amount)} ${collateralSymbol}`}
        />
        <LendingDetailRow
          label="Loan health"
          value={
            loan.healthFactorBand
              ? `${loan.healthFactor?.toFixed(2) ?? "—"} · ${HEALTH_BAND_LABEL[loan.healthFactorBand]}`
              : "—"
          }
          valueClassName={
            loan.healthFactorBand
              ? HEALTH_BAND_CLASS[loan.healthFactorBand]
              : "text-foreground"
          }
        />
      </div>

      {done ? (
        <div className="mt-4 space-y-3 text-center">
          <p className="text-sm text-foreground">
            {ACTION_LABEL[action]} submitted.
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
            className="inline-flex h-11 w-full items-center justify-center rounded-full bg-primary text-sm font-semibold text-black transition-colors hover:bg-primary/90"
          >
            Done
          </button>
        </div>
      ) : (
        <>
          <div className="mt-3 grid grid-cols-3 gap-1 rounded-full bg-muted p-1">
            {(Object.keys(ACTION_LABEL) as LoanAction[]).map((key) => (
              <button
                key={key}
                type="button"
                disabled={submitting}
                onClick={() => setAction(key)}
                className={`h-8 rounded-full text-xs font-medium transition-colors ${
                  action === key
                    ? "bg-primary text-black"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {ACTION_LABEL[key]}
              </button>
            ))}
          </div>

          {needsAmount ? (
            <LendingAmountInput
              value={amount}
              onChange={(value) => {
                setAmount(sanitizeAmountInput(value, spendDecimals));
                setRetryable(null);
                setIdempotencyKey(createIdempotencyKey());
              }}
              symbol={spendSymbol}
              disabled={submitting}
              onMax={spendable ? handleMax : undefined}
              balanceLabel={`Wallet: ${formatTokenAmount(spendBalance)} ${spendSymbol}`}
            />
          ) : (
            <div className="mt-3 space-y-2 rounded-[20px] bg-card px-3.5 py-3 shadow-[inset_0_0_0_1px_#2F2F2F] sm:px-4">
              <LendingDetailRow
                label="You repay up to"
                value={
                  closeQuoteQuery.data
                    ? `${formatTokenAmount(closeQuoteQuery.data.bundledRepayment.amount)} ${closeQuoteQuery.data.bundledRepayment.token}`
                    : closeQuoteQuery.isFetching
                      ? "…"
                      : "—"
                }
              />
              <LendingDetailRow
                label="You get back"
                value={`${formatTokenAmount(loan.collateral?.amount)} ${collateralSymbol}`}
              />
              <p className="text-[11px] font-light leading-snug text-muted-foreground">
                Closing repays the whole debt and returns your collateral in
                one transaction. Anything not needed for the repayment is
                returned to your wallet.
              </p>
            </div>
          )}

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
              insufficientBalance ||
              (needsAmount ? !isPositiveAmount(amount) : !closeQuoteQuery.data)
            }
            className="mt-3 inline-flex h-11 w-full items-center justify-center rounded-full bg-primary text-sm font-semibold text-black transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground sm:mt-4 sm:h-12"
          >
            {submitting
              ? "Confirm in your wallet..."
              : retryable
                ? "Try again"
                : ACTION_LABEL[action]}
          </button>
        </>
      )}
    </LendingModal>
  );
}
