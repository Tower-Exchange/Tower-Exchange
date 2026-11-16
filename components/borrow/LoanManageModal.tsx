"use client";

import { useEffect, useState } from "react";
import { isRetryableError } from "@circle-fin/app-kit";
import { useQuery } from "@tanstack/react-query";
import { useDebounce } from "use-debounce";
import { erc20Abi, formatUnits } from "viem";
import { useReadContract } from "wagmi";
import LoanAlertsToggle from "@/components/borrow/LoanAlertsToggle";
import GasNotice from "@/components/lending/GasNotice";
import LendingModal, {
  LendingAmountInput,
  LendingDetailRow,
} from "@/components/lending/LendingModal";
import { ARC_NETWORK_CHAIN_ID, getArcExplorerTxUrl } from "@/lib/arcNetwork";
import type { Loan } from "@/lib/hooks/useBorrow";
import type { useLendingWallet } from "@/lib/hooks/useLendingWallet";
import { recordLendingActivity } from "@/lib/lending/activity";
import {
  LENDING_USDC_GAS_BUFFER,
  isBorrowFeeEnabled,
} from "@/lib/lending/config";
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
import { getLendingKit, getLoanFeeRequestConfig } from "@/lib/lending/kit";
import type { HealthBand, LendingActivityType } from "@/lib/lending/types";

type LoanAction =
  | "borrowMore"
  | "repay"
  | "addCollateral"
  | "withdrawCollateral"
  | "close";

const ACTION_LABEL: Record<LoanAction, string> = {
  borrowMore: "Borrow more",
  repay: "Repay",
  addCollateral: "Add collateral",
  withdrawCollateral: "Withdraw collateral",
  close: "Close loan",
};

const ACTION_ACTIVITY: Record<LoanAction, LendingActivityType> = {
  borrowMore: "Borrow",
  repay: "Loan Repay",
  addCollateral: "Add Collateral",
  withdrawCollateral: "Withdraw Collateral",
  close: "Close Loan",
};

// What an action would do, from the Borrow Service. `spend` is the most the
// action can pull from the wallet beyond the amount typed in.
interface LoanPreview {
  spend: { token: string; amount: string } | null;
  resultingHealthFactor: number | null;
  resultingBand: HealthBand | null;
  liquidationPrice: { token: string; amount: string } | null;
  // Tower's fee, for actions that borrow.
  fees: { token: string; amount: string }[];
}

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
  const [debouncedAmount] = useDebounce(amount, 500);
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

  const chainId = ARC_NETWORK_CHAIN_ID[wallet.mode];
  const balanceArgs = wallet.walletAddress
    ? ([wallet.walletAddress as `0x${string}`] as const)
    : undefined;
  const { data: rawLoanAssetBalance } = useReadContract({
    abi: erc20Abi,
    address: loan?.borrowed?.tokenAddress as `0x${string}` | undefined,
    functionName: "balanceOf",
    args: balanceArgs,
    chainId,
    query: { enabled: Boolean(loan?.borrowed && wallet.walletAddress) },
  });
  const { data: rawCollateralBalance } = useReadContract({
    abi: erc20Abi,
    address: loan?.collateral?.tokenAddress as `0x${string}` | undefined,
    functionName: "balanceOf",
    args: balanceArgs,
    chainId,
    query: { enabled: Boolean(loan?.collateral && wallet.walletAddress) },
  });

  const needsAmount = action !== "close";
  // Amounts are typed in the collateral token when moving collateral, and in
  // the loan asset when borrowing or repaying.
  const amountInCollateral =
    action === "addCollateral" || action === "withdrawCollateral";

  // Preview only: no signature, safe to call while the user types.
  const previewQuery = useQuery({
    queryKey: [
      "borrow-loan-preview",
      wallet.chain,
      loan?.loanId,
      action,
      needsAmount ? debouncedAmount : "",
    ],
    enabled: Boolean(loan) && (!needsAmount || isPositiveAmount(debouncedAmount)),
    queryFn: async (): Promise<LoanPreview> => {
      const kit = getLendingKit();
      const loanId = loan!.loanId;
      const chain = wallet.chain;
      const shared = (quote: {
        resultingHealthFactor: number | null;
        resultingBand: HealthBand | null;
        liquidationPrice: { token: string; amount: string } | null;
      }) => ({
        resultingHealthFactor: quote.resultingHealthFactor,
        resultingBand: quote.resultingBand,
        liquidationPrice: quote.liquidationPrice,
      });

      if (action === "borrowMore") {
        const quote = await kit.borrow.getBorrowQuote({
          loanId,
          borrowAmount: debouncedAmount,
          config: getLoanFeeRequestConfig(),
        });
        return {
          spend: quote.collateralAmount,
          fees: quote.fees.map((fee) => ({
            token: fee.amount.token,
            amount: fee.amount.amount,
          })),
          ...shared(quote),
        };
      }
      if (action === "repay") {
        const quote = await kit.borrow.getRepayQuote({
          chain,
          loanId,
          repayAmount: debouncedAmount,
        });
        return { spend: null, fees: [], ...shared(quote) };
      }
      if (action === "addCollateral") {
        const quote = await kit.borrow.getAddCollateralQuote({
          chain,
          loanId,
          collateralAmount: debouncedAmount,
        });
        return { spend: null, fees: [], ...shared(quote) };
      }
      if (action === "withdrawCollateral") {
        const quote = await kit.borrow.getWithdrawCollateralRepayIfNeededQuote({
          chain,
          loanId,
          collateralAmount: debouncedAmount,
        });
        return { spend: quote.bundledRepayment, fees: [], ...shared(quote) };
      }

      const quote = await kit.borrow.getCloseLoanQuote({ chain, loanId });
      return { spend: quote.bundledRepayment, fees: [], ...shared(quote) };
    },
    retry: false,
    staleTime: 15_000,
  });

  if (!loan) {
    return null;
  }

  const loanSymbol = loan.borrowed?.token ?? "USDC";
  const collateralSymbol = loan.collateral?.token ?? "collateral";
  const loanAssetBalance =
    rawLoanAssetBalance == null
      ? null
      : Number(formatUnits(rawLoanAssetBalance, loan.borrowed?.decimals ?? 6));
  const collateralBalance =
    rawCollateralBalance == null
      ? null
      : Number(
          formatUnits(rawCollateralBalance, loan.collateral?.decimals ?? 8),
        );

  const amountSymbol = amountInCollateral ? collateralSymbol : loanSymbol;
  const amountDecimals = amountInCollateral
    ? (loan.collateral?.decimals ?? 8)
    : (loan.borrowed?.decimals ?? 6);
  const debt = Number(loan.borrowed?.amount ?? 0);
  const lockedCollateral = Number(loan.collateral?.amount ?? 0);

  const preview =
    !needsAmount || (isPositiveAmount(amount) && amount === debouncedAmount)
      ? previewQuery.data
      : undefined;

  // What the action takes out of the wallet, and from which balance.
  const typedAmount = isPositiveAmount(amount) ? Number(amount) : null;
  const spend =
    action === "repay"
      ? { symbol: loanSymbol, amount: typedAmount, balance: loanAssetBalance }
      : action === "addCollateral"
        ? {
            symbol: collateralSymbol,
            amount: typedAmount,
            balance: collateralBalance,
          }
        : action === "borrowMore"
          ? {
              symbol: collateralSymbol,
              amount: preview?.spend ? Number(preview.spend.amount) : null,
              balance: collateralBalance,
            }
          : {
              symbol: loanSymbol,
              amount: preview?.spend ? Number(preview.spend.amount) : null,
              balance: loanAssetBalance,
            };
  const insufficientBalance =
    spend.amount != null &&
    spend.amount > 0 &&
    spend.balance != null &&
    spend.amount > spend.balance;
  const exceedsLocked =
    action === "withdrawCollateral" &&
    typedAmount != null &&
    typedAmount > lockedCollateral;

  // The largest sensible amount for each action. USDC pays for gas on Arc, so
  // repaying keeps a little back.
  const maxAmount =
    action === "repay"
      ? loanAssetBalance == null
        ? null
        : Math.min(
            Math.max(
              loanAssetBalance -
                (loanSymbol === "USDC" ? LENDING_USDC_GAS_BUFFER : 0),
              0,
            ),
            debt,
          )
      : action === "addCollateral"
        ? collateralBalance
        : action === "withdrawCollateral"
          ? lockedCollateral
          : null;

  const changeAmount = (value: string) => {
    setAmount(value);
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
        const loanId = loan.loanId;

        if (action === "borrowMore") {
          result = await kit.borrow.borrow({
            from,
            loanId,
            borrowAmount: amount,
            idempotencyKey,
            config: getLoanFeeRequestConfig(),
          });
        } else if (action === "repay") {
          result = await kit.borrow.repay({
            from,
            loanId,
            repayAmount: amount,
            idempotencyKey,
          });
        } else if (action === "addCollateral") {
          result = await kit.borrow.addCollateral({
            from,
            loanId,
            collateralAmount: amount,
            idempotencyKey,
          });
        } else if (action === "withdrawCollateral") {
          result = await kit.borrow.withdrawCollateralRepayIfNeeded({
            from,
            loanId,
            collateralAmount: amount,
            idempotencyKey,
          });
        } else {
          result = await kit.borrow.closeLoan({ from, loanId, idempotencyKey });
        }
      }

      const txHash =
        "txHash" in result && typeof result.txHash === "string"
          ? result.txHash
          : null;

      recordLendingActivity({
        walletAddress: wallet.walletAddress,
        type: ACTION_ACTIVITY[action],
        token: action === "close" ? loanSymbol : amountSymbol,
        amount: action === "close" ? loan.borrowed?.amount : amount,
        mode: wallet.mode,
        transactionHash: txHash,
      });
      setRetryable(null);
      setDone({ txHash });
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

  const warning = exceedsLocked
    ? `This loan only holds ${formatTokenAmount(lockedCollateral)} ${collateralSymbol}.`
    : insufficientBalance
      ? `You need ${formatTokenAmount(spend.amount)} ${spend.symbol} but have ${formatTokenAmount(spend.balance)}.`
      : previewQuery.isError && (!needsAmount || isPositiveAmount(amount))
        ? getLendingErrorMessage(previewQuery.error, "Couldn't get a quote.")
        : null;

  // Adding collateral and repaying make a loan safer, so they stay available
  // even if the preview cannot load. The other actions need one, because the
  // service decides how much they pull from the wallet.
  const previewRequired =
    action === "borrowMore" ||
    action === "withdrawCollateral" ||
    action === "close";
  // The service reports no health factor once a loan carries no debt.
  const healthAfter = preview
    ? preview.resultingHealthFactor == null
      ? "No debt left"
      : `${preview.resultingHealthFactor.toFixed(2)}${
          preview.resultingBand
            ? ` · ${HEALTH_BAND_LABEL[preview.resultingBand]}`
            : ""
        }`
    : previewQuery.isFetching
      ? "…"
      : "—";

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
        <LoanAlertsToggle loanId={loan.loanId} wallet={wallet} />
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
            className="inline-flex h-11 w-full mt-3 items-center justify-center rounded-full bg-primary text-sm font-semibold text-black transition-colors hover:bg-primary/90"
          >
            Done
          </button>
        </div>
      ) : (
        <>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {(Object.keys(ACTION_LABEL) as LoanAction[]).map((key) => (
              <button
                key={key}
                type="button"
                disabled={submitting}
                onClick={() => setAction(key)}
                className={`h-8 rounded-full px-3 text-xs font-medium transition-colors ${
                  action === key
                    ? "bg-primary text-black"
                    : "bg-muted text-muted-foreground hover:text-foreground"
                }`}
              >
                {ACTION_LABEL[key]}
              </button>
            ))}
          </div>

          {needsAmount ? (
            <LendingAmountInput
              value={amount}
              onChange={(value) =>
                changeAmount(sanitizeAmountInput(value, amountDecimals))
              }
              symbol={amountSymbol}
              disabled={submitting}
              onMax={
                maxAmount
                  ? () => changeAmount(truncateAmount(maxAmount, amountDecimals))
                  : undefined
              }
              balanceLabel={
                action === "withdrawCollateral"
                  ? `In this loan: ${formatTokenAmount(lockedCollateral)} ${collateralSymbol}`
                  : action === "borrowMore"
                    ? `Wallet: ${formatTokenAmount(collateralBalance)} ${collateralSymbol}`
                    : `Wallet: ${formatTokenAmount(spend.balance)} ${spend.symbol}`
              }
            />
          ) : null}

          <div className="mt-3 space-y-2 rounded-[20px] bg-card px-3.5 py-3 shadow-[inset_0_0_0_1px_#2F2F2F] sm:px-4">
            {action === "borrowMore" ? (
              <LendingDetailRow
                label="Extra collateral locked"
                value={
                  preview?.spend
                    ? `${formatTokenAmount(preview.spend.amount)} ${preview.spend.token}`
                    : "—"
                }
              />
            ) : null}
            {action === "borrowMore" && isBorrowFeeEnabled() ? (
              <LendingDetailRow
                label="Tower fee"
                value={
                  preview
                    ? preview.fees.length > 0
                      ? preview.fees
                          .map(
                            (fee) => `${formatTokenAmount(fee.amount)} ${fee.token}`,
                          )
                          .join(" + ")
                      : "None"
                    : "—"
                }
              />
            ) : null}
            {action === "withdrawCollateral" || action === "close" ? (
              <LendingDetailRow
                label="Repaid from your wallet (up to)"
                value={
                  preview?.spend
                    ? `${formatTokenAmount(preview.spend.amount)} ${preview.spend.token}`
                    : "—"
                }
              />
            ) : null}
            {action === "close" ? (
              <LendingDetailRow
                label="You get back"
                value={`${formatTokenAmount(loan.collateral?.amount)} ${collateralSymbol}`}
              />
            ) : null}
            <LendingDetailRow
              label="Loan health after"
              value={healthAfter}
              valueClassName={
                preview?.resultingBand && preview.resultingHealthFactor != null
                  ? HEALTH_BAND_CLASS[preview.resultingBand]
                  : "text-foreground"
              }
            />
            {preview?.liquidationPrice ? (
              <LendingDetailRow
                label={`Liquidation price after (${collateralSymbol})`}
                value={`${formatTokenAmount(preview.liquidationPrice.amount, 2)} ${preview.liquidationPrice.token}`}
              />
            ) : null}
            {action === "withdrawCollateral" ? (
              <p className="text-[11px] font-light leading-snug text-muted-foreground">
                If the loan can&apos;t stay healthy without this collateral,
                part of the debt is repaid from your wallet in the same
                transaction. Withdrawing all of it repays the whole loan.
              </p>
            ) : null}
            {action === "close" ? (
              <p className="text-[11px] font-light leading-snug text-muted-foreground">
                Closing repays the whole debt and returns your collateral in
                one transaction. Anything not needed for the repayment is
                returned to your wallet.
              </p>
            ) : null}
          </div>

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
              insufficientBalance ||
              exceedsLocked ||
              (needsAmount && !isPositiveAmount(amount)) ||
              (previewRequired && !preview)
            }
            className="mt-3 inline-flex h-11 w-full mt-3 items-center justify-center rounded-full bg-primary text-sm font-semibold text-black transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground sm:mt-4 sm:h-12"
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
