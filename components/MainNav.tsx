import Link from "./LearningLink";
import { LockKeyhole } from "lucide-react";
import { AtlasIcon } from "./AtlasIcon";

const items = [
  { href: "/", icon: "dashboard", label: "Übersicht" },
  { href: "/assessments", icon: "book", label: "Übungen" },
  { href: "/train", icon: "play", label: "Training" },
  { href: "/progress", icon: "chart", label: "Fortschritt" },
  { href: "/downloads", icon: "folder", label: "Unterlagen" },
  { href: "/altfragen", icon: "archive", label: "Altfragen" }
] as const;

export function psychologyItems(admin?:boolean) {
  return [...items.slice(0,4), ...(admin ? [{href:"/admin",icon:"shield",label:"Admin"} as const] : [])];
}
type NavProps = {
  psychology?: boolean;
  admin?: boolean;
  free?: boolean;
  locked?: boolean;
  isAltfragenContext: boolean;
  pathname: string;
};

export function mainNavLocation({ pathname, isAltfragenContext }: NavProps): string {
  if (pathname.startsWith("/assessment/")) return isAltfragenContext ? "/altfragen" : "/assessments";
  if (pathname.startsWith("/blocks/")) return "/assessments";
  if (pathname.startsWith("/downloads/")) return "/downloads";
  return pathname;
}

export function MainNav(props: NavProps) {
  const location = mainNavLocation(props);

  return (
    <nav className="main-nav" id="atlas-main-nav" aria-label="Hauptnavigation">
      {(props.psychology ? psychologyItems(props.admin) : items).map((item) => {
        const active = location === item.href;
        return (
          <Link prefetch={false}
            aria-current={active ? (props.pathname === item.href ? "page" : "location") : undefined}
            className={active ? "main-nav-item is-active" : "main-nav-item"}
            href={props.psychology ? "/psychology" + (item.href === "/" ? "" : item.href) : item.href}
            key={item.href}
            title={item.label}
          >
            <AtlasIcon name={item.icon} />
            <span className="main-nav-label">{item.label}</span>
            {props.locked && item.href==="/altfragen" && <LockKeyhole size={14} aria-label="Gesperrt" />}
          </Link>
        );
      })}
      {props.free && <Link prefetch={false} href="/abo" className="main-nav-item" title="ATLAS+">
        <AtlasIcon name="spark"/><span className="main-nav-label">ATLAS+</span>
      </Link>}
    </nav>
  );
}
