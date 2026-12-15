import styles from "./MembershipSign.module.css";

import type { BrandVariant } from "@/lib/brandAssets";

export function MembershipSign({ variant, intro = false }: { variant: BrandVariant; intro?: boolean }) {
  if (variant !== "circle" && variant !== "heart") return null;
  return (
    <svg aria-hidden="true" viewBox="0 0 32 32" fill="none" stroke="currentColor"
      strokeLinecap="round" strokeLinejoin="round"
      className={intro ? styles.intro : styles.inline} data-sign={variant}>
      {variant === "circle" ? (
        <path d="M16 2.5a13.5 13.5 0 1 1 0 27a13.5 13.5 0 1 1 0-27Z"
          strokeWidth="5" pathLength="1"/>
      ) : (
        <path d="M16 7C17.6 3.7 20 2 22.9 2C27 2 30 5.5 30 10C30 17 23.3 24 16 30C8.7 24 2 17 2 10C2 5.5 5 2 9.1 2C12 2 14.4 3.7 16 7Z"
          strokeWidth="4" fill="none" pathLength="1"/>
      )}
    </svg>
  );
}
