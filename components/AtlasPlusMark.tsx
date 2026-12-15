import styles from "./AtlasPlusMark.module.css";

// Keep the existing ATLAS type and baseline. Both strokes share a fixed box.
export function AtlasPlusMark({ reveal = false }: { reveal?: boolean }) {
  return <span className={reveal ? styles.reveal : styles.lockup} role="img" aria-label="ATLAS+">
    <span className={styles.word} aria-hidden>ATLAS</span>
    <svg aria-hidden viewBox="0 0 20 20" className={styles.sign} fill="currentColor">
      <rect className={styles.crossbar} x="0" y="7.8" width="20" height="4.4" rx="2.2"/>
      <rect className={styles.stem} x="7.8" y="0" width="4.4" height="20" rx="2.2"/>
    </svg>
  </span>;
}
