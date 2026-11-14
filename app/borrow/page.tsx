"use client";

import dynamic from "next/dynamic";
import { notFound } from "next/navigation";
import { isBorrowEnabled } from "@/lib/lending/config";

const BorrowPageContent = dynamic(
  () => import("@/components/borrow/BorrowPageContent"),
  { ssr: false },
);

export default function BorrowPage() {
  if (!isBorrowEnabled()) {
    notFound();
  }

  return <BorrowPageContent />;
}
