"use client";

import dynamic from "next/dynamic";
import { notFound } from "next/navigation";
import { isEarnEnabled } from "@/lib/lending/config";

const EarnPageContent = dynamic(
  () => import("@/components/earn/EarnPageContent"),
  { ssr: false },
);

export default function EarnPage() {
  if (!isEarnEnabled()) {
    notFound();
  }

  return <EarnPageContent />;
}
