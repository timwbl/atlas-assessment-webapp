import styles from "./Pending.module.css";

type Shape = "inline" | "line" | "list" | "panel" | "ring" | "detail" | "review";

// Reserve space immediately. CSS delays the indicator, never the content.
// Only the status is announced. The outlines carry no estimated values.
export function Pending({
  label,
  shape = "inline",
  withinStatus = false,
}: {
  label: string;
  shape?: Shape;
  /** The enclosing status or live region also announces this label. */
  withinStatus?: boolean;
}) {
  const ring = shape === "ring" || shape === "detail" || shape === "review";
  const list = shape === "list" || shape === "panel";
  return (
    <span
      className={styles.pending}
      data-shape={shape}
      role={label && !withinStatus ? "status" : undefined}
      aria-hidden={!label || undefined}
    >
      {label && <span className={styles.label}>{label}</span>}
      {(list || shape === "line") && (
        <span className={styles.lines} aria-hidden="true">
          <i />
          {list && (
            <>
              <i />
              <i />
            </>
          )}
        </span>
      )}
      {shape !== "line" && (
        <span className={styles.activity} aria-hidden="true">
          <svg
            width={ring ? 17 : 18}
            height={ring ? 17 : 18}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.6"
            strokeLinecap="round"
          >
            {Array.from({ length: 8 }, (_, n) => (
              <path key={n} d="M12 2v4" transform={"rotate(" + n * 45 + " 12 12)"} opacity={(n + 1) / 8} />
            ))}
          </svg>
        </span>
      )}
    </span>
  );
}

// Keep the button and its accessible name stable while awaiting a response.
export function ActionLabel({ busy, children }: { busy: boolean; children: React.ReactNode }) {
  if (!busy) return <>{children}</>;
  return (
    <span className={styles.action}>
      <span>{children}</span>
      <span aria-hidden="true">
        <Pending label="" />
      </span>
    </span>
  );
}
