import { ShieldAlert, ShieldCheck } from "lucide-react";

/**
 * Marks a vault as Circle guarded (monitored by Circle) or not. Both states
 * are always shown on mainnet so a user can tell the two apart at a glance.
 */
export default function VaultGuardBadge({ guarded }: { guarded: boolean }) {
  return guarded ? (
    <span
      title="Circle monitors this vault."
      className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#07D54F]/15 px-2 py-0.5 text-[11px] font-medium text-[#07D54F]"
    >
      <ShieldCheck className="h-3 w-3" aria-hidden />
      Circle guarded
    </span>
  ) : (
    <span
      title="Circle does not monitor this vault. Check the vault manager and its risks before depositing."
      className="inline-flex shrink-0 items-center gap-1 rounded-full bg-yellow-500/15 px-2 py-0.5 text-[11px] font-medium text-yellow-300"
    >
      <ShieldAlert className="h-3 w-3" aria-hidden />
      Not Circle guarded
    </span>
  );
}
