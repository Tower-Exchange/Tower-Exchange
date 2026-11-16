"use client";

import { useEffect, useState } from "react";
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
import { LENDING_USDC_GAS_BUFFER } from "@/lib/lending/config";
import {
  formatPercent,
  formatTokenAmount,
  getLendingErrorMessage,
  isPositiveAmount,
  sanitizeAmountInput,
  truncateAmount,
} from "@/lib/lending/format";
import { getLendingKit } from "@/lib/lending/kit";
import VaultGuardBadge from "@/components/earn/VaultGuardBadge";
import type { EarnVault } from "@/lib/lending/types";

export type EarnAction = "deposit" | "withdraw";

interface EarnActionModalProps {
  vault: EarnVault | null;
  action: EarnAction;
  // The wallet's current balance in the vault, in the vault's asset.
  positionBalance: string;
  wallet: ReturnType<typeof useLendingWallet>;
  onClose: () => void;
  onCompleted: () => void;
}

// USDC and EURC both use 6 decimals through their ERC-20 interface on Arc.
const ASSET_DECIMALS = 6;

export default function EarnActionModal({
  vault,
  action,
  positionBalance,
  wallet,
  onClose,
  onCompleted,
}: EarnActionModalProps) {
  const [amount, setAmount] = useState("");
  const [debouncedAmount] = useDebounce(amount, 500);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [txHash, setTxHash] = useState<string | null>(null);
  const risk = useRiskAcknowledgement("earn", wallet.walletAddress);
  // Asked every time, not remembered: each non-guarded vault has its own risks.
  const [unguardedTicked, setUnguardedTicked] = useState(false);

  useEffect(() => {
    setAmount("");
    setError(null);
    setTxHash(null);
    setUnguardedTicked(false);
  }, [vault?.vaultAddress, action]);

  const { data: rawWalletBalance } = useReadContract({
    abi: erc20Abi,
    address: vault?.assetAddress as `0x${string}` | undefined,
    functionName: "balanceOf",
    args: wallet.walletAddress
      ? [wallet.walletAddress as `0x${string}`]
      : undefined,
    chainId: ARC_NETWORK_CHAIN_ID[wallet.mode],
    query: { enabled: Boolean(vault && wallet.walletAddress) },
  });

  const isDeposit = action === "deposit";
  const walletBalance =
    rawWalletBalance == null
      ? null
      : Number(formatUnits(rawWalletBalance, ASSET_DECIMALS));
  const available = isDeposit ? walletBalance : Number(positionBalance);
  const exceedsAvailable =
    available != null && isPositiveAmount(amount) && Number(amount) > available;

  // Preview only: shows what the vault will give back and any fees before
  // the user signs. It asks the wallet for its address and nothing else.
  const quoteQuery = useQuery({
    queryKey: [
      "earn-quote",
      wallet.chain,
      vault?.vaultAddress,
      action,
      wallet.walletAddress,
      debouncedAmount,
    ],
    enabled:
      Boolean(vault && wallet.walletAddress) &&
      isPositiveAmount(debouncedAmount) &&
      !exceedsAvailable,
    queryFn: async () => {
      const params = {
        from: { adapter: await wallet.getReadAdapter(), chain: wallet.chain },
        vaultAddress: vault!.vaultAddress,
        amount: debouncedAmount,
      };
      const kit = getLendingKit();

      if (isDeposit) {
        const quote = await kit.earn.getDepositQuote(params);
        return { fees: quote.fees, shares: quote.expectedShares.amount };
      }

      const quote = await kit.earn.getWithdrawalQuote(params);
      return { fees: quote.fees, shares: quote.sharesToRedeem.amount };
    },
    retry: false,
    staleTime: 15_000,
  });

  if (!vault) {
    return null;
  }

  const quote =
    isPositiveAmount(amount) && amount === debouncedAmount
      ? quoteQuery.data
      : undefined;

  const handleMax = () => {
    if (available == null) {
      return;
    }

    // USDC pays for gas on Arc, so a max deposit leaves a little behind.
    const max =
      isDeposit && vault.asset === "USDC"
        ? Math.max(available - LENDING_USDC_GAS_BUFFER, 0)
        : available;
    setAmount(truncateAmount(isDeposit ? max : positionBalance, ASSET_DECIMALS));
  };

  const handleSubmit = async () => {
    setSubmitting(true);
    setError(null);

    try {
      const adapter = await wallet.getWriteAdapter();
      const params = {
        from: { adapter, chain: wallet.chain },
        vaultAddress: vault.vaultAddress,
        amount,
      };
      const kit = getLendingKit();
      const result = isDeposit
        ? await kit.earn.deposit(params)
        : await kit.earn.withdraw(params);
      const hash = "txHash" in result ? result.txHash : "";

      risk.persist();
      recordLendingActivity({
        walletAddress: wallet.walletAddress,
        type: isDeposit ? "Earn Deposit" : "Earn Withdraw",
        token: vault.asset,
        amount,
        mode: wallet.mode,
        transactionHash: hash || null,
      });
      setTxHash(hash);
      onCompleted();
    } catch (submitError) {
      console.error(`Earn ${action} failed`, submitError);
      setError(
        getLendingErrorMessage(
          submitError,
          isDeposit ? "Deposit failed." : "Withdrawal failed.",
        ),
      );
    } finally {
      setSubmitting(false);
    }
  };

  const title = `${isDeposit ? "Deposit" : "Withdraw"} ${vault.asset}`;
  const needsRiskTick = isDeposit && risk.needsAcknowledgement;
  const needsUnguardedTick =
    isDeposit && wallet.mode === "mainnet" && !vault.circleGuarded;
  const warning = exceedsAvailable
    ? `Amount is more than your ${isDeposit ? "wallet balance" : "deposit"}.`
    : quoteQuery.isError && isPositiveAmount(amount)
      ? getLendingErrorMessage(quoteQuery.error, "Couldn't get a quote.")
      : null;

  return (
    <LendingModal isOpen onClose={onClose} title={title}>
      <div className="mt-1 flex flex-wrap items-center justify-center gap-2 text-xs font-light text-muted-foreground">
        <span>{vault.name}</span>
        {wallet.mode === "mainnet" ? (
          <VaultGuardBadge guarded={vault.circleGuarded} />
        ) : null}
      </div>

      {txHash !== null ? (
        <div className="mt-4 space-y-3 text-center">
          <p className="text-sm text-foreground">
            {isDeposit ? "Deposit" : "Withdrawal"} submitted.
          </p>
          {txHash ? (
            <a
              href={getArcExplorerTxUrl(txHash, wallet.mode)}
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
            onChange={(value) =>
              setAmount(sanitizeAmountInput(value, ASSET_DECIMALS))
            }
            symbol={vault.asset}
            disabled={submitting}
            balanceLabel={`${isDeposit ? "Wallet" : "Deposited"}: ${formatTokenAmount(available)} ${vault.asset}`}
            onMax={available ? handleMax : undefined}
          />

          <div className="mt-3 space-y-2 rounded-[20px] bg-card px-3.5 py-3 shadow-[inset_0_0_0_1px_#2F2F2F] sm:px-4">
            <LendingDetailRow
              label={isDeposit ? "Vault shares you receive" : "Vault shares redeemed"}
              value={
                quote
                  ? formatTokenAmount(quote.shares)
                  : quoteQuery.isFetching
                    ? "…"
                    : "—"
              }
            />
            {quote && quote.fees.length > 0 ? (
              quote.fees.map((fee, index) => (
                <LendingDetailRow
                  key={`${fee.type ?? "fee"}-${index}`}
                  label={fee.type === "circle" ? "Circle fee" : "Fee"}
                  value={`${formatTokenAmount(fee.amount)} ${fee.symbol}`}
                />
              ))
            ) : (
              <LendingDetailRow
                label={isDeposit ? "Deposit fee" : "Withdrawal fee"}
                value={quote ? "None" : "—"}
              />
            )}
            <LendingDetailRow label="Current APY" value={formatPercent(vault.apy)} />
            <LendingDetailRow label="Vault manager" value={vault.manager ?? "—"} />
            <LendingDetailRow
              label="Vault fees"
              value={`${formatPercent(vault.performanceFee)} performance · ${formatPercent(vault.managementFee)} management`}
            />
          </div>

          {isDeposit ? (
            <p className="mt-3 text-[11px] font-light leading-snug text-muted-foreground">
              Your deposit goes into a third-party lending vault, not to Tower.
              Returns are variable and not guaranteed, and you can lose funds.
              Withdrawals depend on the vault&apos;s available liquidity.
            </p>
          ) : null}

          {needsUnguardedTick ? (
            <div className="mt-3 rounded-[14px] bg-yellow-500/10 px-3 py-2 text-xs text-yellow-200">
              <p>
                Circle does not monitor this vault. Its manager can change how
                your deposit is used, and its withdrawal terms may differ from
                guarded vaults.
              </p>
              {vault.warnings.length > 0 ? (
                <p className="mt-1">
                  Warnings from Circle:{" "}
                  {vault.warnings
                    .map((warning) => `${warning.type.replace(/_/g, " ")} (${warning.level.toLowerCase()})`)
                    .join(", ")}
                  .
                </p>
              ) : null}
              <LendingRiskCheckbox
                checked={unguardedTicked}
                onChange={setUnguardedTicked}
                disabled={submitting}
              >
                I understand this vault is not Circle guarded and I am
                depositing at my own risk.
              </LendingRiskCheckbox>
            </div>
          ) : null}

          {needsRiskTick ? (
            <LendingRiskCheckbox
              checked={risk.checked}
              onChange={risk.setChecked}
              disabled={submitting}
            >
              I understand these risks and that Tower does not hold or
              guarantee my deposit.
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
              exceedsAvailable ||
              (needsRiskTick && !risk.checked) ||
              (needsUnguardedTick && !unguardedTicked)
            }
            className="mt-3 inline-flex h-11 w-full mt-3 items-center justify-center rounded-full bg-primary text-sm font-semibold text-black transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground sm:mt-4 sm:h-12"
          >
            {submitting
              ? "Confirm in your wallet..."
              : isDeposit
                ? "Deposit"
                : "Withdraw"}
          </button>
        </>
      )}
    </LendingModal>
  );
}
