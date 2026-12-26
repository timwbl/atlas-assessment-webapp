import styles from "./Pending.module.css";

type Shape = "inline" | "line" | "list" | "panel" | "ring" | "detail" | "review";

// Reserve space immediately. CSS delays the indicator, never the content.
// Only the status is announced. The outlines carry no estimated values.
export function Pending({
  label,
  shape = "inline",
  layout = "rows",
  withinStatus = false,
}: {
  label: string;
  shape?: Shape;
  layout?: "rows" | "table" | "cards" | "feature" | "compact";
  /** The enclosing status or live region also announces this label. */
  withinStatus?: boolean;
}) {
  const ring = shape === "ring" || shape === "detail" || shape === "review";
  const list = shape === "list" || shape === "panel";
  const feature = shape === "panel" || layout === "feature";
  const count = feature || layout === "compact" ? 1 : 3;
  const activity = (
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
  );
  return (
    <span
      className={styles.pending}
      data-shape={shape}
      data-layout={list ? (feature ? "feature" : layout) : undefined}
      role={label && !withinStatus ? "status" : undefined}
      aria-hidden={!label || undefined}
    >
      {label && <span className={styles.label}>{label}</span>}
      {list ? (
        Array.from({ length: count }, (_, n) => (
          <span key={n} className={styles.row} aria-hidden="true">
            <span className={styles.lines}>
              {feature && <i className={styles.eyebrow} />}
              <i className={styles.title} />
              <i className={styles.subtitle} />
            </span>
            {layout === "table" && (
              <span className={styles.metrics}>
                <i />
                <i />
                <i />
              </span>
            )}
            <span className={styles.end}>{n === 0 && activity}</span>
          </span>
        ))
      ) : shape === "line" ? (
        <i className={styles.title} aria-hidden="true" />
      ) : activity}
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
