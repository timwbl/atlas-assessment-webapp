"use client";
import { useEffect, useState } from "react";
import { Search as Magnifier, Pin } from "lucide-react";
import { AtlasDialog } from "@/components/ui/AtlasDialog";
import { readAdminPeople } from "@/lib/adminInsights";
import { loadSummaryDownloads, loadAnkiDownloads, loadAltfragenDocuments } from "@/lib/summaryDownloads";
import { settingInfo, type ListResult } from "@/lib/editorial/model";
import { api, go, memory, remember } from "./client";
import s from "./Desk.module.css";
type Item = { id: string; label: string };
export default function Search({ items }: { items: Item[] }) {
  const [open, toggle] = useState(false),
    [text, type] = useState(""),
    [found, show] = useState<{ label: string; run: () => void }[]>([]),
    [missing, warn] = useState("");
  const [pins, pin] = useState<string[]>(() => memory("pins", [], true));
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        toggle((v) => !v);
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  useEffect(() => {
    show([]);
    warn("");
    if (!open || text.trim().length < 2) return;
    const control = new AbortController(),
      signal = control.signal;
    const timer = setTimeout(async () => {
      const q = text.trim();
      const [questions, people, files] = await Promise.allSettled([
        api<ListResult>({ op: "list", filters: { view: "all", search: q } }, signal),
        readAdminPeople(
          { query: q, page: 0, sort: "activity", year: "all", circle: "all", role: "all", confirmation: "all" },
          signal,
        ),
        Promise.all([loadSummaryDownloads(true), loadAnkiDownloads(), loadAltfragenDocuments(true)]),
      ]);
      if (signal.aborted) return;
      const entries: { label: string; run: () => void }[] = [];
      if (questions.status === "fulfilled")
        for (const r of questions.value.rows.slice(0, 9))
          entries.push({
            label:
              r.year +
              " · " +
              r.code +
              " · " +
              r.stem.slice(0, 126) +
              (r.count ? " · " + r.count + " Meldungen" : ""),
            run: () => go("quality", { view: "all", id: r.id }, r.key),
          });
      if (people.status === "fulfilled")
        for (const p of people.value.people.slice(0, 4))
          entries.push({
            label: "Konto · " + (p.displayName || p.email),
            run: () => {
              remember("person", p.id);
              go("users/manage");
            },
          });
      if (files.status === "fulfilled")
        files.value.forEach((list, i) =>
          list
            .filter((x) => (x.title + " " + x.fileName).toLowerCase().includes(q.toLowerCase()))
            .slice(0, 4)
            .forEach((x) =>
              entries.push({
                label: "Download · " + x.title,
                run: () => {
                  remember("download", { area: ["summaries", "anki", "altfragen"][i], id: x.id });
                  go("downloads");
                },
              }),
            ),
        );
      if ([questions, people, files].some((x) => x.status === "rejected"))
        warn("Einzelne Quellen konnten nicht durchsucht werden.");
      show(entries);
    }, 190);
    return () => {
      control.abort();
      clearTimeout(timer);
    };
  }, [open, text]);
  const recent = memory<string[]>("recent", []);
  const sorted = [...new Set([...pins, ...recent, ...items.map((i) => i.id)])]
    .map((id) => items.find((x) => x.id === id)!)
    .filter(Boolean);
  const close = () => {
    toggle(false);
    type("");
    show([]);
  };
  return (
    <>
      <button className={s.search} onClick={() => toggle(true)} aria-label="Admin durchsuchen">
        <Magnifier size={16} />
        <span>
          Suche <kbd>⌘ K</kbd>
        </span>
      </button>
      {open && (
        <AtlasDialog className="learn-dialog" label="Admin durchsuchen" onDismiss={close}>
          {() => (
            <div className={s.root}>
              <input
                autoFocus
                type="search"
                autoComplete="off"
                value={text}
                placeholder="Frage, Vorlesung, Konto oder Aktion"
                onChange={(e) => type(e.target.value)}
              />
              {!text && <small>Zuletzt verwendet und angeheftet</small>}
              <div className={s.scroll}>
                {found.map((v, i) => (
                  <button
                    key={i}
                    className={s.rule}
                    onClick={() => {
                      close();
                      v.run();
                    }}
                  >
                    {v.label}
                  </button>
                ))}
                {sorted
                  .filter((x) => x.label.toLowerCase().includes(text.toLowerCase()))
                  .map((x) => (
                    <div className={s.bar} key={x.id}>
                      <button
                        className={s.link}
                        onClick={() => {
                          close();
                          go(x.id);
                        }}
                      >
                        {x.label}
                      </button>
                      <button
                        className={s.icon}
                        aria-label={x.label + " anheften"}
                        aria-pressed={pins.includes(x.id)}
                        onClick={() => {
                          const next = pins.includes(x.id) ? pins.filter((id) => id !== x.id) : [x.id, ...pins];
                          pin(next);
                          remember("pins", next, true);
                        }}
                      >
                        <Pin size={16} />
                      </button>
                    </div>
                  ))}
                {text &&
                  Object.entries(settingInfo)
                    .filter(([, v]) => v.join(" ").toLowerCase().includes(text.toLowerCase()))
                    .map(([k, v]) => (
                      <button
                        className={s.rule}
                        key={k}
                        onClick={() => {
                          close();
                          remember("rule", k);
                          go("rules");
                        }}
                      >
                        {v[0]}
                      </button>
                    ))}
              </div>
              {missing && <small>{missing}</small>}
              <button className={s.soft} onClick={close}>
                Schliessen
              </button>
            </div>
          )}
        </AtlasDialog>
      )}
    </>
  );
}
