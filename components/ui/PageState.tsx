import { AtlasPageLoading } from "../AtlasPageLoading";

type PageStateProps = {
  eyebrow?: string;
  title: string;
  message: string;
  loading?: boolean;
  actionLabel?: string;
  onAction?: () => void;
};

export function PageState({
  eyebrow,
  title,
  message,
  loading = false,
  actionLabel,
  onAction
}: PageStateProps) {
  if (loading) return <AtlasPageLoading title={title}/>;
  return (
    <main className="shell page-state-shell">
      <section className="card page-state-card" role="alert">
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h1>{title}</h1>
        <p>{message}</p>
        {actionLabel && onAction && (
          <button className="btn-primary" type="button" onClick={onAction}>
            {actionLabel}
          </button>
        )}
      </section>
    </main>
  );
}
