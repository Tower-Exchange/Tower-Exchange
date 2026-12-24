import { ShieldCheck } from "lucide-react";

/**
 * Marks a vault as Circle guarded (monitored by Circle). Vaults that are not
 * guarded show no badge.
 */
export default function VaultGuardBadge({ guarded }: { guarded: boolean }) {
  if (!guarded) return null;
  return (
    <span
      title="Circle monitors this vault."
      className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#07D54F]/15 px-2 py-0.5 text-[11px] font-medium text-[#07D54F]"
    >
      <ShieldCheck className="h-3 w-3" aria-hidden />
      Circle guarded
    </span>
  );
}
