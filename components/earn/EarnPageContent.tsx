"use client";

import { useMemo, useState } from "react";
import Image from "next/image";
import { useQueryClient } from "@tanstack/react-query";
import EarnActionModal, {
  type EarnAction,
} from "@/components/earn/EarnActionModal";
import VaultGuardBadge from "@/components/earn/VaultGuardBadge";
import RewardsCard from "@/components/lending/RewardsCard";
import { useEarnPositions, useEarnVaults } from "@/lib/hooks/useEarn";
import { useLendingWallet } from "@/lib/hooks/useLendingWallet";
import {
  formatCompactUsd,
  formatPercent,
  formatTokenAmount,
} from "@/lib/lending/format";
import { getLendingKit } from "@/lib/lending/kit";
import type { EarnVault } from "@/lib/lending/types";
import { getTokenIcon } from "@/lib/tokenIcons";

export default function EarnPageContent() {
  const wallet = useLendingWallet();
  const queryClient = useQueryClient();
  const vaultsQuery = useEarnVaults(wallet.mode);
  const vaults = useMemo(() => vaultsQuery.data ?? [], [vaultsQuery.data]);
  const positionsQuery = useEarnPositions({
    vaults,
    chain: wallet.chain,
    walletAddress: wallet.walletAddress,
    getReadAdapter: wallet.getReadAdapter,
  });
  const positions = positionsQuery.data ?? {};
  const [selected, setSelected] = useState<{
    vault: EarnVault;
    action: EarnAction;
  } | null>(null);

  // USDC and EURC are different currencies, so totals stay per asset.
  const depositedByAsset = vaults.reduce<Record<string, number>>(
    (totals, vault) => {
      const deposited = Number(positions[vault.vaultAddress] ?? 0);
      if (deposited > 0) {
        totals[vault.asset] = (totals[vault.asset] ?? 0) + deposited;
      }
      return totals;
    },
    {},
  );
  const depositedSummary =
    Object.entries(depositedByAsset)
      .map(([asset, total]) => `${formatTokenAmount(total, 2)} ${asset}`)
      .join(" · ") || "0.00";

  const refreshPositions = () => {
    const refresh = () => {
      void queryClient.invalidateQueries({ queryKey: ["earn-positions"] });
      void queryClient.invalidateQueries({ queryKey: ["earn-vaults"] });
    };

    // The Earn Service can take a few seconds to index a new transaction.
    refresh();
    window.setTimeout(refresh, 6_000);
  };

  const openAction = (vault: EarnVault, action: EarnAction) => {
    if (!wallet.walletAddress) {
      wallet.login();
      return;
    }

    setSelected({ vault, action });
  };

  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 sm:py-8">
      <h1 className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl md:text-3xl">
        Earn
      </h1>
      <p className="mt-1 text-sm font-light text-muted-foreground">
        Deposit USDC or EURC into lending vaults on Arc and earn a variable
        yield. Withdraw whenever the vault has liquidity.
      </p>

      {wallet.walletAddress ? (
        <div className="mt-4 rounded-[20px] border border-border bg-card px-5 py-4">
          <p className="text-sm font-light text-muted-foreground">
            Your deposits
          </p>
          <p className="mt-2 text-[24px] font-semibold leading-none tracking-tight text-foreground tabular-nums sm:text-[32px]">
            {positionsQuery.isLoading ? "…" : depositedSummary}
          </p>
          {positionsQuery.isError ? (
            <p className="mt-2 text-xs text-red-300">
              Couldn&apos;t load your positions. Refresh to try again.
            </p>
          ) : null}
        </div>
      ) : null}

      {vaults
        .filter(
          (vault) =>
            vault.hasRewards && Number(positions[vault.vaultAddress] ?? 0) > 0,
        )
        .map((vault) => (
          <RewardsCard
            key={vault.vaultAddress}
            title={`Rewards from ${vault.name}`}
            source={`earn:${vault.vaultAddress}`}
            wallet={wallet}
            loadRewards={async (adapter) =>
              (
                await getLendingKit().earn.getClaimRewardsQuote({
                  from: { adapter, chain: wallet.chain },
                  vaultAddress: vault.vaultAddress,
                })
              ).rewards
            }
            claim={async (adapter) => {
              const result = await getLendingKit().earn.claimRewards({
                from: { adapter, chain: wallet.chain },
                vaultAddress: vault.vaultAddress,
              });
              return result.status === "claimed" ? result.txHash : null;
            }}
          />
        ))}

      {wallet.mode === "mainnet" ? (
        <p className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-light text-muted-foreground">
          <VaultGuardBadge guarded />
          vaults are monitored by Circle. Vaults marked
          <VaultGuardBadge guarded={false} />
          are listed too but are not monitored, so they carry more risk.
        </p>
      ) : null}

      <div className="mt-3 overflow-hidden rounded-[20px] border border-border bg-card">
        <div className="hidden grid-cols-[2fr_1fr_1fr_1fr_1.4fr] gap-3 border-b border-border px-5 py-3 text-xs font-light text-muted-foreground md:grid">
          <span>Vault</span>
          <span>APY</span>
          <span>Total deposits</span>
          <span>Your deposit</span>
          <span />
        </div>

        {vaultsQuery.isLoading ? (
          <p className="px-5 py-8 text-center text-sm text-muted-foreground">
            Loading vaults…
          </p>
        ) : vaultsQuery.isError ? (
          <p className="px-5 py-8 text-center text-sm text-red-300">
            Couldn&apos;t load vaults. Refresh to try again.
          </p>
        ) : vaults.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-muted-foreground">
            No vaults are available right now.
          </p>
        ) : (
          vaults.map((vault) => {
            const icon = getTokenIcon(vault.asset);
            const deposited = Number(positions[vault.vaultAddress] ?? 0);

            return (
              <div
                key={vault.vaultAddress}
                className="grid grid-cols-2 items-center gap-3 border-b border-border px-5 py-4 last:border-b-0 md:grid-cols-[2fr_1fr_1fr_1fr_1.4fr]"
              >
                <div className="col-span-2 flex min-w-0 items-center gap-3 md:col-span-1">
                  {icon ? (
                    <Image
                      src={icon}
                      alt=""
                      width={28}
                      height={28}
                      className="h-7 w-7 shrink-0 rounded-full"
                    />
                  ) : null}
                  <div className="min-w-0">
                    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                      <p className="truncate text-sm font-medium text-foreground">
                        {vault.name}
                      </p>
                      {wallet.mode === "mainnet" ? (
                        <VaultGuardBadge guarded={vault.circleGuarded} />
                      ) : null}
                      {vault.status === "low_liquidity" ? (
                        <span className="inline-flex shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                          Low liquidity
                        </span>
                      ) : null}
                    </div>
                    <p className="truncate text-xs font-light text-muted-foreground">
                      {vault.manager ? `Managed by ${vault.manager}` : vault.asset}
                      {vault.collateral.length > 0
                        ? ` · Lends against ${vault.collateral
                            .slice(0, 2)
                            .map((entry) => entry.asset)
                            .join(", ")}`
                        : ""}
                    </p>
                  </div>
                </div>

                <div>
                  <p className="text-xs font-light text-muted-foreground md:hidden">
                    APY
                  </p>
                  <p className="text-sm font-medium text-[#07D54F] tabular-nums">
                    {formatPercent(vault.apy)}
                  </p>
                </div>

                <div>
                  <p className="text-xs font-light text-muted-foreground md:hidden">
                    Total deposits
                  </p>
                  <p className="text-sm text-foreground tabular-nums">
                    {vault.asset === "USDC"
                      ? formatCompactUsd(vault.totalDeposits)
                      : `${formatTokenAmount(vault.totalDeposits, 0)} ${vault.asset}`}
                  </p>
                </div>

                <div>
                  <p className="text-xs font-light text-muted-foreground md:hidden">
                    Your deposit
                  </p>
                  <p className="text-sm text-foreground tabular-nums">
                    {wallet.walletAddress
                      ? `${formatTokenAmount(deposited, 2)} ${vault.asset}`
                      : "—"}
                  </p>
                </div>

                <div className="col-span-2 flex gap-2 md:col-span-1 md:justify-end">
                  <button
                    type="button"
                    onClick={() => openAction(vault, "deposit")}
                    disabled={vault.status === "low_liquidity"}
                    title={
                      vault.status === "low_liquidity"
                        ? "This vault has too little liquidity to deposit into safely."
                        : undefined
                    }
                    className="inline-flex h-9 flex-1 items-center justify-center rounded-full bg-primary px-4 text-sm font-semibold text-black transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground md:flex-none"
                  >
                    Deposit
                  </button>
                  {deposited > 0 ? (
                    <button
                      type="button"
                      onClick={() => openAction(vault, "withdraw")}
                      className="inline-flex h-9 flex-1 items-center justify-center rounded-full border border-border px-4 text-sm font-semibold text-foreground transition-colors hover:bg-muted md:flex-none"
                    >
                      Withdraw
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })
        )}
      </div>

      <p className="mt-4 text-[11px] font-light leading-snug text-muted-foreground">
        Vaults are run by third-party managers on the Morpho lending protocol
        and accessed through Circle&apos;s Earn Kit. Tower does not hold your
        funds. Yields are variable, not guaranteed, and you can lose money.
      </p>

      <EarnActionModal
        vault={selected?.vault ?? null}
        action={selected?.action ?? "deposit"}
        positionBalance={
          selected ? (positions[selected.vault.vaultAddress] ?? "0") : "0"
        }
        wallet={wallet}
        onClose={() => setSelected(null)}
        onCompleted={refreshPositions}
      />
    </main>
  );
}
