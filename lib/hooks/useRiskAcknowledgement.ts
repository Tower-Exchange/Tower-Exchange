"use client";

import { useCallback, useState, useSyncExternalStore } from "react";

const storageKey = (feature: "earn" | "borrow", walletAddress: string) =>
  `tower-lending-risk-ack:${feature}:${walletAddress.toLowerCase()}`;

const subscribeToStorage = (onChange: () => void) => {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
};

const readStored = (key: string | null) => {
  if (!key) {
    return false;
  }

  try {
    return window.localStorage.getItem(key) === "1";
  } catch {
    // Storage can be unavailable (private mode); ask again next time.
    return false;
  }
};

/**
 * Tracks whether a wallet has accepted the Earn or Borrow risk notice.
 * `needsAcknowledgement` stays true until a first transaction succeeds, so
 * the checkbox does not vanish the moment it is ticked.
 */
export function useRiskAcknowledgement(
  feature: "earn" | "borrow",
  walletAddress: string | null,
) {
  const key = walletAddress ? storageKey(feature, walletAddress) : null;
  const storedBefore = useSyncExternalStore(
    subscribeToStorage,
    () => readStored(key),
    () => false,
  );
  // Both are remembered per wallet, so switching accounts starts unticked.
  const [checkedKey, setCheckedKey] = useState<string | null>(null);
  const [persistedKey, setPersistedKey] = useState<string | null>(null);
  const checked = key != null && checkedKey === key;
  const stored = storedBefore || (key != null && persistedKey === key);

  const setChecked = useCallback(
    (value: boolean) => setCheckedKey(value ? key : null),
    [key],
  );

  // Remember the acceptance once the wallet has actually transacted.
  const persist = useCallback(() => {
    if (!key || !checked) {
      return;
    }

    try {
      window.localStorage.setItem(key, "1");
    } catch {
      // Storage can be unavailable (private mode); ask again next time.
    }
    setPersistedKey(key);
  }, [checked, key]);

  return {
    needsAcknowledgement: !stored,
    acknowledged: stored || checked,
    checked,
    setChecked,
    persist,
  };
}
