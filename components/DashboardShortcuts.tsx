"use client";

import { Pending } from "@/components/ui/Pending";
import Link from "./LearningLink";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Search } from "lucide-react";
import { blockColor } from "@/lib/blockColors";
import { formatBlockLabel } from "@/lib/blockLabels";
import { readTab, writeTab } from "@/lib/learningLocation";
import { searchLectures } from "@/lib/lectureSearch";
import { practiceHref } from "@/lib/practicePool";
import { blockIdForContent } from "@/lib/studyProgram";
import type { MobileLearningData } from "./mobile/useMobileLearningData";
import type { useStudyActions } from "./LearningActions";
import { blockIcons } from "./blockIcons";
import { AtlasIcon, type AtlasIconName } from "./AtlasIcon";
import styles from "./Dashboard.module.css";

type Actions = ReturnType<typeof useStudyActions>;
type Jump = { name: string; icon: AtlasIconName; hint: string; href: string; color?: string; detail?: string };
type Back = { id: string; q: string; scroll: number };

const names = {
  wrong: { name: "Fehler üben", icon: "target", color: "var(--atlas-orange)" },
  weak: { name: "Unsicher & geraten", icon: "brain", color: "var(--atlas-violet)" },
  marked: { name: "Markiert", icon: "bookmark", color: "var(--atlas-green)" },
} as const;

function shortcuts(
  assessments: MobileLearningData["assessments"],
  { rounds, library, review, history, daily, allowance }: Actions,
) {
  const links: Jump[] = [];
  // Only offer a random set from an actual recent lecture without an open
  // session. A single tap here must never implicitly replace a saved round.
  const source = history.find((entry) => !entry.session && entry.assessment.questionCount)?.assessment;
  if (source && !daily) {
    const count = Math.min(5, source.questionCount);
    links.push({
      name: count + (count === 1 ? " Zufallsfrage" : " Zufallsfragen"),
      icon: "play",
      hint: formatBlockLabel(source.block) + " · " + source.lectureCode,
      href: practiceHref(source.id) + "?mode=training&quick=random&limit=" + count,
    });
  }
  if (!daily) {
    for (const kind of ["wrong", "weak", "marked"] as const) {
      const available = review.filter((row) => row.kind === kind);
      if (!available.length) continue;
      // Several eligible exams need a real choice rather than a silent first match.
      if (available.length > 1) {
        links.push({ ...names[kind], hint: "Prüfung wählen", href: "/train#" + kind });
        continue;
      }
      const row = available[0];
      if (!rounds.length && row === review[0]) continue;
      links.push({
        ...names[kind],
        hint: row.amount + " von " + row.count + " · " + row.exam,
        detail: names[kind].name + ", " + row.amount + " von " + row.count + (row.count===1 ? " Frage" : " Fragen") + " · " + row.exam,
        href: row.href,
      });
    }
  }
  if (!history.length && !daily) {
    const ids = new Set<string>();
    for (const item of assessments) {
      const id = blockIdForContent(item);
      if (!id || ids.has(id)) continue;
      ids.add(id);
      const count = assessments.filter((a) => blockIdForContent(a) === id).length;
      links.push({
        name: formatBlockLabel(item.block),
        icon: blockIcons[id] || "book",
        color: blockColor(id),
        hint: count + (count === 1 ? " Übung" : " Übungen"),
        href: library + (library.includes("?") ? "&" : "?") + "block=" + encodeURIComponent(id),
      });
    }
  }
  if (allowance) {
    if (rounds.length)
      links.push({
        name: "Tagesrunden",
        icon: "calendar",
        hint: allowance.short + " von 5 Kurzrunden übrig",
        href: "/train",
      });
    if (allowance.practice)
      links.push({ name: "Übung wählen", icon: "book", hint: "1 Runde übrig", href: library });
    if (rounds.length || allowance.short || allowance.practice)
      links.push({ name: "Unterlagen", icon: "folder", hint: "Zusammenfassungen", href: "/downloads" });
  }
  if (!daily && history.length && links.length < 4)
    links.push({ name: "Training", hint: "Runde anpassen", icon: "checklist", href: "/train" });
  if (links.length < 4 && !daily)
    links.push({ name: "Unterlagen", icon: "folder", hint: "Zusammenfassungen", href: "/downloads" });
  if (links.length < 4)
    links.push({ name: "Anki", icon: "layers", hint: "Stapel laden", href: "/downloads/anki" });

  return links;
}

export function DashboardShortcuts({ data, actions }: { data: MobileLearningData; actions: Actions }) {
  const { owner, assessments, loading } = data;
  const [q, setQ] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const matches = useMemo(() => (q.trim() ? searchLectures(assessments, q) : []), [assessments, q]);
  const choices = loading || q.trim() || data.error || data.ekpFailed ? [] : shortcuts(assessments, actions);
  const area = useRef<HTMLElement>(null);
  const query =
    actions.library + (actions.library.includes("?") ? "&" : "?") + "q=" + encodeURIComponent(q.trim());
  const resultLinks = () => area.current?.querySelectorAll<HTMLAnchorElement>("[data-hit]");
  useLayoutEffect(() => {
    if (loading || !owner) return;
    const saved = readTab<Back>(owner, "dashboard-search");
    if (!saved || !assessments.some((a) => a.id === saved.id)) return;
    setQ(saved.q);
    const frame = requestAnimationFrame(() => {
      const link = Array.from(resultLinks() || []).find((a) => a.dataset.hit === saved.id);
      link?.focus({ preventScroll: true });
      window.scrollTo({ top: saved.scroll, behavior: "instant" });
      if (link && link.getBoundingClientRect().bottom > window.innerHeight - 65)
        link.scrollIntoView({ block: "center" });
      // The detail's link to the library was an alternative to going back.
      // A later, independent visit must start at the block overview.
      const position = readTab<{ id: string; from?: string }>(owner, "return");
      if (position?.from === "dashboard" && position.id === saved.id) writeTab(owner, "return", null);
      writeTab(owner, "dashboard-search", null);
    });
    return () => cancelAnimationFrame(frame);
  }, [assessments, loading, owner]);
  function remember(id: string) {
    writeTab(owner, "dashboard-search", { id, q, scroll: window.scrollY });
    writeTab(owner, "return", { id, query: query.slice(query.indexOf("?")), scroll: 0, from: "dashboard" });
  }
  function clear() {
    setQ("");
    input.current?.focus();
  }
  function placeSearch() {
    const el = input.current;
    if (!el || el !== document.activeElement || innerWidth > 760) return;
    const top = el.getBoundingClientRect().top - (window.visualViewport?.offsetTop || 0);
    const space = (window.visualViewport?.height || innerHeight) - top;
    if ((space < 337 && top > 80) || top < 58) window.scrollBy({ top: top - 72, behavior: "instant" });
  }
  useEffect(() => {
    const viewport = window.visualViewport;
    viewport?.addEventListener("resize", placeSearch);
    return () => viewport?.removeEventListener("resize", placeSearch);
  }, []);
  return (
    <section
      className={styles.shortcuts}
      ref={area}
      aria-label="Direkt einsteigen"
      onKeyDown={(event) => {
        if (!q.trim() || event.nativeEvent.isComposing) return;
        if (event.key === "Escape") {
          event.preventDefault();
          clear();
          return;
        }
        if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
        const links = Array.from(resultLinks() || []);
        if (!links.length) return;
        event.preventDefault();
        const from = links.findIndex((link) => link === document.activeElement);
        const index = event.key === "ArrowDown" ? Math.min(from + 1, links.length - 1) : from - 1;
        (links[index] || input.current)?.focus();
      }}
    >
      <form
        role="search"
        aria-label="Vorlesungen"
        className={styles.search}
        onSubmit={(e) => {
          e.preventDefault();
          if (!q.trim()) return;
          const links = resultLinks();
          if (matches.length === 1) links?.[0]?.click();
          else links?.[0]?.focus();
        }}
      >
        <Search size={21} aria-hidden />
        <input
          ref={input}
          type="search"
          aria-label="Vorlesung suchen"
          autoCapitalize="none"
          autoComplete="off"
          autoCorrect="off"
          enterKeyHint="search"
          spellCheck={false}
          value={q}
          placeholder="Vorlesung suchen, z. B. KV 16"
          onFocus={placeSearch}
          onChange={(e) => {
            setQ(e.target.value);
            if (e.target.value.trim()) requestAnimationFrame(placeSearch);
          }}
        />
        {q && (
          <button type="button" onClick={clear} aria-label="Suche löschen">
            <AtlasIcon name="x" size={18} />
          </button>
        )}
      </form>
      {q.trim() ? (
        <div className={styles.hits}>
          <p role="status">
            {loading
              ? <Pending label="Vorlesungen suchen" withinStatus/>
              : data.error
                ? "Die Suche ist gerade nicht verfügbar."
                : matches.length
                  ? matches.length + (matches.length === 1 ? " Übung" : " Übungen")
                  : "Keine passende Übung in diesem Semester."}
          </p>
          {matches.slice(0, 3).map((a) => (
            <Link
              key={a.id}
              data-hit={a.id}
              prefetch={false}
              href={"/assessment/" + encodeURIComponent(a.id)}
              onClick={() => remember(a.id)}
            >
              <span>
                <small>
                  <i style={{ backgroundColor: blockColor(a.block) }} />
                  {a.lectureCode} · {formatBlockLabel(a.block)}
                </small>
                {a.title}
              </span>
              <AtlasIcon name="chevronRight" size={17} />
            </Link>
          ))}
          {!loading && (
            <Link prefetch={false} className="learn-link" href={query}>
              {matches.length > 3 ? "Alle " + matches.length + " Treffer" : "Suche in Übungen öffnen"}
              <AtlasIcon name="arrowRight" size={16} />
            </Link>
          )}
        </div>
      ) : (
        <div className={styles.quick} aria-busy={loading} data-count={loading ? 4 : choices.length}>
          {loading && [0,1,2,3].map(n=><div key={n} className={styles.jump} aria-hidden="true">
            <Pending shape="line" label=""/>
          </div>)}
          {choices.map(({ icon, name, color, hint, detail, href }) => (
            <Link
              className={styles.jump}
              aria-label={detail}
              style={{ "--shortcut": color || "var(--atlas-active-text)" } as CSSProperties}
              prefetch={false}
              key={href}
              href={href}
            >
              <AtlasIcon name={icon} size={23} />
              <span>
                {name}
                <small>{hint}</small>
              </span>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
