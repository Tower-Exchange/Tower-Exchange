"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useAccount } from "wagmi";
import { isBorrowEnabled } from "@/lib/lending/config";

// The banner pulls in Circle's kit, so it is only loaded for connected
// wallets when Borrow is switched on.
const LoanHealthBanner = dynamic(
  () => import("@/components/lending/LoanHealthBanner"),
  { ssr: false },
);

export default function LoanHealthBannerGate() {
  const { isConnected } = useAccount();
  const pathname = usePathname();

  if (!isBorrowEnabled() || !isConnected) {
    return null;
  }

  return <LoanHealthBanner onBorrowPage={pathname === "/borrow"} />;
}
