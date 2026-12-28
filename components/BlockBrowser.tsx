"use client";

import { useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ListTree, Search } from "lucide-react";
import Link from "./LearningLink";
import { AtlasDialog } from "./ui/AtlasDialog";
import { searchWords } from "@/lib/lectureSearch";
import { AtlasIcon, type AtlasIconName } from "./AtlasIcon";
import { blockRegistry, teachingTerms, type StudyBlock } from "@/lib/blockRegistry";
import { blockAreas, blockHref, type BlockArea } from "@/lib/blockNavigation";
import styles from "./BlockBrowser.module.css";

export type BlockEntry = { block: StudyBlock; status: ReactNode };
type Props = {
  area: BlockArea;
  entries: BlockEntry[];
  selected: string;
  onSelect: (key: string) => void;
  onLocate: (block: StudyBlock) => void;
  children: (block: StudyBlock) => ReactNode;
};

type BrowserBlock = {
  id: string; atlasId: string; name: string; label: string; color: string; icon: AtlasIconName;
};
type BrowserProps<T extends BrowserBlock> = {
  area: BlockArea | "psychology";
  entries: {block: T; status: ReactNode}[];
  selected: string;
  onSelect: (key: string) => void;
  children: (block: T) => ReactNode;
  medical?: { resolve: (block: T) => StudyBlock; onLocate: Props["onLocate"] };
};

function Identity({ block }: { block: BrowserBlock }) {
  return (
    <span className={styles.identity}>
      <span className={styles.icon} style={{ "--course": block.color } as CSSProperties}>
        <AtlasIcon name={block.icon} size={24} />
      </span>
      <span>
        <span className={styles.unit}>{block.label}</span>
        <strong>{block.name}</strong>
      </span>
    </span>
  );
}

function Register({ onPick, onClose }: { onPick: (block: StudyBlock) => void; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const words = searchWords(query).split(" ");
  const matches = blockRegistry.filter((b) => {
    const text = searchWords([b.label, b.name, b.exam, b.term, b.id, b.year === 3 ? "TB" + b.number : ""].join(" "));
    return words.every((word) => text.includes(word));
  });
  return (
    <AtlasDialog className={styles.register} label="Blockregister" onDismiss={onClose}>
      {(dismiss) => (
        <>
          <div className={styles.head}>
            <h2>Blockregister</h2>
            <button type="button" aria-label="Schliessen" onClick={dismiss}>
              <AtlasIcon name="x" />
            </button>
            <label>
              <Search size={18} aria-hidden />
              <input
                type="search"
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="Blöcke suchen"
                placeholder="Name, Blocknummer oder Prüfung"
              />
            </label>
          </div>
          <div className={styles.matches}>
            {teachingTerms.map(({ id: term, title }) => {
              const group = matches.filter((b) => b.term === term);
              return group.length ? (
                <section key={term}>
                  <h3>{title}</h3>
                  {group.map((block) => (
                    <button key={block.id} type="button" onClick={() => onPick(block)}>
                      <Identity block={block} />
                      <small>{block.exam}</small>
                      <AtlasIcon name="chevronRight" size={16} />
                    </button>
                  ))}
                </section>
              ) : null;
            })}
            {!matches.length && <p role="status">Keine passenden Blöcke</p>}
          </div>
        </>
      )}
    </AtlasDialog>
  );
}

// Opening another semester can remount the entire view while its catalogue loads.
let jump: { area: BlockArea; id?: string; time: number } | undefined;

export function animateBlockGroup(area: BlockArea) {
  jump = {area, time:performance.now()};
}

// Only carry the previous tab's visual position through the Next route change.
// The URL, not this ephemeral hint, determines the year, exam and selected block.
let transition: { href: string; top: number; time: number; from: number } | undefined;
const ease = "cubic-bezier(.2,.8,.2,1)";

export function BlockBrowser({onLocate, ...props}: Props) {
  return <BlockView<StudyBlock> {...props} medical={{resolve: block => block, onLocate}} />;
}

// Uses the same keyboard, narrow-screen and focus behaviour without exposing
// the medical registry or its navigation destinations.
export function PsychologyBlockBrowser(props: Omit<BrowserProps<BrowserBlock>, "area" | "medical">) {
  return <BlockView {...props} area="psychology" />;
}

function BlockView<T extends BrowserBlock>({ area, entries, selected, onSelect, medical, children }: BrowserProps<T>) {
  const id = useId();
  const [showRegister, setShowRegister] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLSpanElement>(null);
  const split = useRef<HTMLDivElement>(null);
  const sidebar = useRef<HTMLDivElement>(null);
  const detail = useRef<HTMLElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const animation = useRef<Animation | null>(null);
  const intent = useRef<{ key: string; back: boolean } | null>(null);
  const [target, setTarget] = useState(area);
  const active = entries.find((e) => e.block.atlasId === selected);
  const current = active || entries[0];
  const currentId = current?.block.id;
  const hasEntries = !!currentId;
  const open = !!active;
  const [compact, setCompact] = useState(false);

  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const measure = () => setCompact(el.clientWidth <= 740);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasEntries]);

  useLayoutEffect(() => {
    const node = root.current;
    if (!node || !currentId) return;
    const pending = jump?.area === area && performance.now() - jump.time < 10000 ? jump : undefined;
    const located = pending?.id === currentId && open;
    const groupChanged = pending && !pending.id;
    if (located || groupChanged) jump = undefined;
    const move = located ? { key: selected, back: false } : intent.current;
    intent.current = null;
    const route =
      area !== "psychology" && transition &&
      transition.href === window.location.pathname + window.location.search &&
      performance.now() - transition.time < 10000
        ? transition
        : null;
    if (!move && !route && !groupChanged) return;
    const narrow = node.clientWidth <= 740;
    if (route) {
      if (area !== "psychology") transition = undefined;
      node.querySelector<HTMLElement>('[aria-current="page"]')?.focus({ preventScroll: true });
      const delta = node.getBoundingClientRect().top - Math.max(64, route.top);
      if (Math.abs(delta) > 1) window.scrollBy({ top: delta, behavior: "instant" });
    }
    const returning = move?.back && narrow;
    const pane = groupChanged ? split.current : returning || (!open && narrow) ? sidebar.current : detail.current;
    if (located && !narrow) {
      sidebar.current
        ?.querySelector<HTMLButtonElement>('[data-block-id="' + currentId + '"]')
        ?.focus({ preventScroll: true });
    }
    if (move && narrow) {
      const focus = returning
        ? Array.from(sidebar.current?.querySelectorAll("button") || []).find((b) => b.dataset.block === move.key)
        : back.current;
      focus?.focus({ preventScroll: true });
      if (returning) focus?.scrollIntoView({ block: "nearest", behavior: "instant" });
    }
    if (move && !returning && (located || node.getBoundingClientRect().top < 48))
      node.scrollIntoView({ block: "start", behavior: "instant" });
    animation.current?.cancel();
    if (pane?.animate && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      // If a cached page mounts before the underline finishes, continue the
      // same curve at the elapsed time instead of snapping to its endpoint.
      if (route && performance.now() - route.time < 240 && line.current?.animate) {
        const to = blockAreas.findIndex((a) => a.id === area);
        const slide = line.current.animate(
          [{ transform: "translateX(" + route.from * 100 + "%)" }, { transform: "translateX(" + to * 100 + "%)" }],
          { duration: 240, easing: ease },
        );
        slide.currentTime = performance.now() - route.time;
      }
      animation.current = pane.animate(
        [
          { opacity: 0.45, transform: "translateX(" + (route ? 0 : returning ? -8 : 8) + "px)" },
          { opacity: 1, transform: "translateX(0px)" },
        ],
        { duration: route ? 160 : 240, easing: ease },
      );
    }
  }, [currentId, open, area, selected]);

  if (!current) return null;
  function pick(key: string) {
    if (key === active?.block.atlasId) return;
    intent.current = { key: key || current.block.atlasId, back: !key };
    onSelect(key);
  }
  const position = blockAreas.findIndex((a) => a.id === target);
  return (
    <div
      className={styles.root}
      data-block-area={area}
      ref={root}
      onKeyDown={(event) => {
        if (
          event.key === "Escape" &&
          compact &&
          open &&
          !event.defaultPrevented &&
          !document.querySelector("dialog[open],[role=dialog],[role=listbox]")
        ) {
          event.preventDefault();
          pick("");
        }
      }}
    >
      {medical && <div className={styles.nav} role="navigation" aria-label="Lernbereiche dieses Blocks">
        <span ref={line} className={styles.line} style={{ transform: "translateX(" + position * 100 + "%)" }} />
        {blockAreas.map((a) => {
          const href = blockHref(a.id, medical.resolve(current.block), open || !compact);
          const label = (
            <>
              <AtlasIcon name={a.icon} />
              {a.label}
            </>
          );
          return area === a.id ? (
            <span key={a.id} aria-current="page" tabIndex={-1}>
              {label}
            </span>
          ) : (
            <Link
              key={a.id}
              href={href}
              prefetch={false}
              scroll={false}
              onClick={(e) => {
                if (e.button || e.altKey || e.shiftKey || e.ctrlKey || e.metaKey || e.defaultPrevented) return;
                setTarget(a.id);
                transition = {
                  href,
                  from: position,
                  top: e.currentTarget.getBoundingClientRect().top,
                  time: performance.now(),
                };
              }}
            >
              {label}
            </Link>
          );
        })}
      </div>}
      <div className={styles.split} ref={split} data-open={open}>
        <div
          className={styles.sidebar}
          ref={sidebar}
          role="group"
          aria-label={medical ? "Blöcke" : "Fachgebiete"}
          onKeyDown={(event) => {
            const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>("[data-block-id]"));
            const at = buttons.indexOf(event.target as HTMLButtonElement);
            if (at < 0) return;
            const offset = ["ArrowDown", "ArrowRight"].includes(event.key)
              ? 1
              : ["ArrowUp", "ArrowLeft"].includes(event.key)
                ? -1
                : 0;
            if (!offset && event.key !== "Home" && event.key !== "End") return;
            event.preventDefault();
            const next =
              event.key === "Home"
                ? 0
                : event.key === "End"
                  ? buttons.length - 1
                  : (at + offset + buttons.length) % buttons.length;
            buttons[next].focus({ preventScroll: true });
            buttons[next].scrollIntoView({ block: "nearest", behavior: "instant" });
            if (!compact) buttons[next].click();
          }}
        >
          {entries.map(({ block, status }) => (
            <button
              key={block.id}
              type="button"
              className={styles.side}
              aria-pressed={current.block.id === block.id && (!compact || open)}
              aria-controls={id}
              data-block={block.atlasId}
              data-block-id={block.id}
              onClick={() => pick(block.atlasId)}
            >
              <Identity block={block} />
              <span className={styles.stat}>{status}</span>
            </button>
          ))}
          {medical && <button
            className={styles.indexButton}
            type="button"
            aria-haspopup="dialog"
            onClick={() => setShowRegister(true)}
          >
            <ListTree size={17} aria-hidden />
            Blockregister
          </button>}
        </div>
        <section
          ref={detail}
          id={id}
          className={styles.detail}
          aria-label={current.block.label + " · " + current.block.name}
        >
          <button className={styles.back} ref={back} type="button" onClick={() => pick("")}>
            <AtlasIcon name="arrowLeft" size={16} />
            {medical ? "Alle Blöcke" : "Alle Fachgebiete"}
          </button>
          <div className={styles.dtitle}>
            <Identity block={current.block} />
            <span className={styles.stat}>{current.status}</span>
          </div>
          <div key={current.block.id} className={styles.content}>
            {children(current.block)}
          </div>
        </section>
      </div>
      {showRegister && medical && area !== "psychology" && (
        <Register
          onClose={() => setShowRegister(false)}
          onPick={(block) => {
            setShowRegister(false);
            if (entries.some((e) => e.block.id === block.id)) {
              if (active && medical.resolve(active.block) === block) {
                sidebar.current?.querySelector<HTMLButtonElement>('[data-block-id="' + block.id + '"]')?.focus();
                return;
              }
              pick(block.atlasId);
            } else {
              jump = { area, id: block.id, time: performance.now() };
              medical.onLocate(block);
            }
          }}
        />
      )}
    </div>
  );
}
