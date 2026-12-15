import styles from "./MembershipSign.module.css";

import type { BrandVariant } from "@/lib/brandAssets";

export function MembershipSign({ variant, intro = false }: { variant: BrandVariant; intro?: boolean }) {
  if (variant === "admin" && intro) {
    return <svg aria-hidden="true" viewBox="0 0 36 36" fill="none" stroke="currentColor"
      strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" className={styles.intro} data-sign="admin">
      <path d="M6 25.5 2 10.5 11 16 18 4.5 25 16 34 10.5 30 25.5Z" pathLength="1"/>
      <path className={styles.base} d="M8 31.5H28" pathLength="1"/>
      <circle cx="18" cy="18.5" r="1.85" fill="currentColor" stroke="none"/>
    </svg>;
  }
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
