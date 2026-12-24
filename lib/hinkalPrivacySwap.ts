"use client";

import { getAddress, isAddress, zeroAddress } from "viem";
import type { Config, Connector } from "wagmi";
import { readContract } from "wagmi/actions";
import {
  getTowerSwapExecutorAddress,
  TOWER_SWAP_EXECUTOR_READ_ABI,
} from "@/lib/towerSwapExecutorV2";

const BPS_DENOMINATOR = 10_000n;

type DepositAndBridgeQuote = {
  sourceChainId: number;
  sourceTokenAddress: string;
  destinationChainId: number;
  destinationTokenAddress: string;
  expectedAmounts: bigint[];
  [key: string]: unknown;
};

type DepositAndSendExtendedResult = {
  depositTxHash: string;
  scheduleId: string;
};

type ScheduledTransactionByIdResponse = {
  scheduleId: string;
  chainId: number;
  transactions: Array<{
    status: string;
    scheduledTime: string;
    txHash: string | null;
  }>;
};

type HinkalSdk = {
  getDepositAndBridgeQuote: (
    chainId: number,
    erc20Address: string,
    destinationChainId: number,
    destinationErc20Address: string,
    sendAmounts: bigint[],
    recipientAddresses: string[],
    slippagePercent?: number,
  ) => Promise<DepositAndBridgeQuote>;
  depositAndBridgeWithQuote: (
    chainId: number,
    erc20Address: string,
    quote: DepositAndBridgeQuote,
  ) => Promise<DepositAndSendExtendedResult>;
  checkSendTransactionStatus: (
    scheduleId: string,
  ) => Promise<ScheduledTransactionByIdResponse>;
};

export type HinkalPlatformFee = {
  feeBps: number;
  recipientAddress: string;
  sourceAmount: bigint;
};

export type HinkalPrivacyQuote = {
  sourceChainId: number;
  sourceTokenAddress: string;
  destinationChainId: number;
  destinationTokenAddress: string;
  /** Amount Hinkal will deposit after the Tower platform fee is reserved. */
  depositSourceAmount: bigint;
  expectedAmount: bigint;
  platformFee: HinkalPlatformFee | null;
  /**
   * Contains route-only information (including temporary-account material), so
   * it must remain in memory and must never be logged or persisted.
   */
  raw: DepositAndBridgeQuote;
};

type TowerPrivacyFee = {
  feeBps: number;
  recipientAddress: string;
};

const getTowerPrivacyFee = async (
  wagmiConfig: Config,
  chainId: number,
): Promise<TowerPrivacyFee | null> => {
  const executorAddress = getTowerSwapExecutorAddress(chainId);
  if (!executorAddress) {
    return null;
  }

  const [onChainFeeBps, treasury] = await Promise.all([
    readContract(wagmiConfig, {
      address: executorAddress,
      abi: TOWER_SWAP_EXECUTOR_READ_ABI,
      functionName: "platformFeeBps",
      chainId,
    }),
    readContract(wagmiConfig, {
      address: executorAddress,
      abi: TOWER_SWAP_EXECUTOR_READ_ABI,
      functionName: "treasury",
      chainId,
    }),
  ]);
  const feeBps = Number(onChainFeeBps);

  if (!Number.isSafeInteger(feeBps) || feeBps < 0 || feeBps >= 10_000) {
    throw new Error("Tower privacy fee configuration is invalid.");
  }
  if (feeBps === 0) {
    return null;
  }
  if (!isAddress(treasury) || treasury.toLowerCase() === zeroAddress) {
    throw new Error("Tower privacy fee treasury is not configured.");
  }

  return { feeBps, recipientAddress: getAddress(treasury) };
};

export type HinkalPrivacyClient = {
  getPublicToPublicSwapQuote: (params: {
    chainId: number;
    sourceTokenAddress: string;
    destinationTokenAddress: string;
    amount: bigint;
    recipientAddress: string;
    slippagePercent: number;
    paidPlatformFee?: HinkalPlatformFee | null;
  }) => Promise<HinkalPrivacyQuote>;
  executePublicToPublicSwap: (
    quote: HinkalPrivacyQuote,
  ) => Promise<DepositAndSendExtendedResult>;
  getScheduleStatus: (
    scheduleId: string,
  ) => Promise<ScheduledTransactionByIdResponse>;
};

/**
 * Creates an EVM Hinkal session from the already-connected Wagmi wallet.
 *
 * The enclave sign-in variant is intentional: it preserves a stable Hinkal
 * identity for smart-contract wallets and wallets with non-deterministic
 * signatures. Imports stay dynamic so the sizeable privacy SDK is loaded only
 * after a user requests a private quote.
 */
export const createHinkalPrivacyClient = async (
  connector: Connector,
  wagmiConfig: Config,
): Promise<HinkalPrivacyClient> => {
  if (typeof window === "undefined") {
    throw new Error("Private swaps are available only in a browser wallet.");
  }

  const [{ prepareWagmiHinkalWithEnclaveSignIn }] =
    await Promise.all([
      import("@hinkal/common/providers/prepareWagmiHinkal"),
    ]);
  const hinkal = (await prepareWagmiHinkalWithEnclaveSignIn(
    connector,
    wagmiConfig,
    { generateProofRemotely: true },
  )) as unknown as HinkalSdk;

  return {
    getPublicToPublicSwapQuote: async ({
      chainId,
      sourceTokenAddress,
      destinationTokenAddress,
      amount,
      recipientAddress,
      slippagePercent,
      paidPlatformFee,
    }) => {
      const towerFee = paidPlatformFee
        ? {
            feeBps: paidPlatformFee.feeBps,
            recipientAddress: paidPlatformFee.recipientAddress,
          }
        : await getTowerPrivacyFee(wagmiConfig, chainId);
      const feeSourceAmount = paidPlatformFee
        ? paidPlatformFee.sourceAmount
        : towerFee
        ? (amount * BigInt(towerFee.feeBps)) / BPS_DENOMINATOR
        : 0n;
      const userSourceAmount = amount - feeSourceAmount;

      if (userSourceAmount <= 0n) {
        throw new Error("The configured privacy fee leaves no amount to swap.");
      }

      const raw = await hinkal.getDepositAndBridgeQuote(
        chainId,
        sourceTokenAddress,
        chainId,
        destinationTokenAddress,
        [userSourceAmount],
        [recipientAddress],
        slippagePercent,
      );
      const expectedAmount = raw.expectedAmounts?.[0];

      if (typeof expectedAmount !== "bigint" || expectedAmount <= 0n) {
        throw new Error(
          "Hinkal could not return a private route for this token pair.",
        );
      }

      return {
        sourceChainId: chainId,
        sourceTokenAddress,
        destinationChainId: chainId,
        destinationTokenAddress,
        depositSourceAmount: userSourceAmount,
        expectedAmount,
        platformFee:
          feeSourceAmount > 0n && towerFee
            ? {
                feeBps: towerFee.feeBps,
                recipientAddress: towerFee.recipientAddress,
                sourceAmount: feeSourceAmount,
              }
            : null,
        raw,
      };
    },
    executePublicToPublicSwap: (quote) =>
      hinkal.depositAndBridgeWithQuote(
        quote.sourceChainId,
        quote.sourceTokenAddress,
        quote.raw,
      ),
    getScheduleStatus: (scheduleId) =>
      hinkal.checkSendTransactionStatus(scheduleId),
  };
};
