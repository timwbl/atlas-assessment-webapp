import { Heart } from "lucide-react";
import styles from "./SupporterBadge.module.css";

export function SupporterBadge({ compact = false }: { compact?: boolean }) {
  return (
    <span className={compact ? styles.mark : styles.label} title="ATLAS Supporter*in">
      <Heart aria-hidden="true" fill="currentColor" strokeWidth={1.8} />
      {!compact && "ATLAS Supporter*in"}
    </span>
  );
}
