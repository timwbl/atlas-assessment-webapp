import { AtlasIcon, type AtlasIconName } from "../AtlasIcon";

type Props = {
  icon: AtlasIconName;
  badge: string;
  label: string;
  title: string;
  description?: string;
};

export function CatalogCardHeader({ icon, badge, label, title, description }: Props) {
  return (
    <>
      <div className="catalog-card-top">
        <span className="catalog-card-icon">
          <AtlasIcon name={icon} />
        </span>
        <span className="catalog-card-badge">{badge}</span>
      </div>
      <div className="catalog-card-copy">
        <p className="eyebrow">{label}</p>
        <h3>{title}</h3>
        {description && <p>{description}</p>}
      </div>
    </>
  );
}
