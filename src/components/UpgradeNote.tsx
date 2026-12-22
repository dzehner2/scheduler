import Link from "next/link";
import { FEATURE_NOTE, isPlusFeature } from "@/lib/planRules";

/** Shown when someone reaches a Free limit. Explains it and points to the pricing page. */
export default function UpgradeNote({ feature }: { feature?: string | null }) {
  if (!isPlusFeature(feature)) return null;
  return (
    <div className="alert upgrade" role="status" data-testid="upgrade-note">
      <span>{FEATURE_NOTE[feature]}</span>{" "}
      <Link href="/pricing">See Plus</Link>
    </div>
  );
}
