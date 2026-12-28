"use client";

import {
  Activity,
  Archive,
  ArrowDown,
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Atom,
  Bean,
  BicepsFlexed,
  Bone,
  BookOpen,
  Bookmark,
  Brain,
  BrainCircuit,
  CalendarDays,
  ChartNoAxesCombined,
  ChartScatter,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  CirclePlay,
  ClipboardList,
  Dna,
  Droplet,
  Earth,
  FileText,
  FlaskConical,
  Folder,
  Globe,
  Grid3X3,
  GripHorizontal,
  Handshake,
  Heart,
  HeartPulse,
  Hourglass,
  LayoutDashboard,
  Layers,
  Leaf,
  ListChecks,
  LoaderCircle,
  LogOut,
  Mail,
  Maximize,
  MessagesSquare,
  Microscope,
  Minus,
  Palette,
  PanelLeft,
  Pencil,
  PersonStanding,
  Plus,
  RefreshCw,
  Scale,
  Settings,
  ShieldCheck,
  Sparkles,
  Sprout,
  Star,
  Target,
  User,
  Users,
  UsersRound,
  Wind,
  X,
  ZoomIn,
  ZoomOut,
  createLucideIcon,
  type LucideIcon,
  type LucideProps,
} from "lucide-react";

const Stomach = createLucideIcon({
  name: "stomach",
  size: 24,
  node: [
    ["path", { d: "M7 2v2c0 4 4 4.5 4 7.5A2.5 2.5 0 0 1 8.5 14H7a5 5 0 0 0-5 5v3", key: "inner" }],
    ["path", {
      d: "M11 2v2a3 3 0 0 0 1.5 2.6C15 2 22 3.5 22 9c0 6-4 11-9 11-3 0-4.5-2-6-2a1 1 0 0 0-1 1v3",
      key: "outer",
    }],
    ["path", { d: "M18 11a6 6 0 0 1-4 5", key: "fold" }],
  ],
});

const ItemCurve = createLucideIcon({
  name: "item-curve",
  size: 24,
  node: [
    ["path", { d: "M3 3v18h18", key: "axes" }],
    ["path", { d: "M6 17c5 0 6-2 7.5-6S16 5 21 5", key: "curve" }],
  ],
});

const FactorModel = createLucideIcon({
  name: "factor-model",
  size: 24,
  node: [
    ["circle", { cx: "12", cy: "5.5", r: "3.5", key: "factor" }],
    ["path", { d: "M9.5 8 4 16 M12 9v7 M14.5 8l5.5 8", key: "loadings" }],
    ["path", { d: "M2 16h4v5H2z M10 16h4v5h-4z M18 16h4v5h-4z", key: "items" }],
  ],
});

const icons = {
  itemCurve: ItemCurve,
  factorModel: FactorModel,
  matrix: Grid3X3,
  dashboard: LayoutDashboard,
  book: BookOpen,
  spark: Sparkles,
  folder: Folder,
  layers: Layers,
  group: UsersRound,
  chart: ChartNoAxesCombined,
  calendar: CalendarDays,
  checklist: ListChecks,
  archive: Archive,
  play: CirclePlay,
  heart: Heart,
  brain: Brain,
  pulse: Activity,
  target: Target,
  atom: Atom,
  cells: Microscope,
  bone: Bone,
  shield: ShieldCheck,
  scale: Scale,
  leaf: Leaf,
  people: Users,
  muscle: BicepsFlexed,
  dna: Dna,
  clipboard: ClipboardList,
  settings: Settings,
  globe: Globe,
  palette: Palette,
  mail: Mail,
  logout: LogOut,
  user: User,
  sync: RefreshCw,
  download: ArrowDownToLine,
  fileText: FileText,
  pencil: Pencil,
  bookmark: Bookmark,
  sidebar: PanelLeft,
  chevronRight: ChevronRight,
  ethics: Handshake,
  planetary: Earth,
  psychosocial: MessagesSquare,
  movement: PersonStanding,
  development: Sprout,
  cardio: HeartPulse,
  metabolism: Stomach,
  kidney: Bean,
  blood: Droplet,
  endocrine: FlaskConical,
  neuro: BrainCircuit,
  respiration: Wind,
  epidemiology: ChartScatter,
  ageing: Hourglass,
  arrowLeft: ArrowLeft,
  arrowRight: ArrowRight,
  arrowUp: ArrowUp,
  arrowDown: ArrowDown,
  chevronDown: ChevronDown,
  chevronLeft: ChevronLeft,
  check: Check,
  x: X,
  plus: Plus,
  minus: Minus,
  star: Star,
  maximize: Maximize,
  zoomIn: ZoomIn,
  zoomOut: ZoomOut,
  loaderCircle: LoaderCircle,
  circleAlert: CircleAlert,
  gripHorizontal: GripHorizontal,
} satisfies Record<string, LucideIcon>;

export type AtlasIconName = keyof typeof icons;

type AtlasIconProps = Pick<LucideProps, "className" | "fill" | "nonScalingStroke" | "size"> & {
  name: AtlasIconName;
};

export function AtlasIcon({ name, className, fill = "none", nonScalingStroke, size = 20 }: AtlasIconProps) {
  const Icon = icons[name];

  return (
    <Icon
      aria-hidden="true"
      className={className ? `atlas-icon ${className}` : "atlas-icon"}
      data-atlas-icon={name}
      fill={fill}
      focusable="false"
      nonScalingStroke={nonScalingStroke}
      size={size}
      strokeWidth={2}
    />
  );
}
