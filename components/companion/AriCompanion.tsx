"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { ArrowDownLeft, ArrowDownRight, ArrowUpLeft, ArrowUpRight, ChevronLeft, EyeOff, Footprints, HandHeart, MapPin } from "lucide-react";
import { AriFigure } from "./AriFigure";
import type { Point } from "./companion.types";
import { connect, type Menu, type Options } from "./controller";
import styles from "./Ari.module.css";

const corners = [
  [0, 0, "Oben links", ArrowUpLeft], [1, 0, "Oben rechts", ArrowUpRight],
  [0, 1, "Unten links", ArrowDownLeft], [1, 1, "Unten rechts", ArrowDownRight]
] as const;

export default function AriCompanion({ owner, path, position, reduced, scene, hide }: Options & {
  owner: string; position: { current: Point | null }; hide: () => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const handle = useRef<ReturnType<typeof connect> | null>(null);
  const [ui, setUi] = useState<{ menu: Menu; fixed: boolean }>({ menu: "closed", fixed: false });
  useLayoutEffect(() => {
    const control = connect(root.current!, owner, position, (menu, fixed) => setUi({ menu, fixed }));
    handle.current = control;
    return () => { control.dispose(); handle.current = null; };
  }, [owner, position]);
  useLayoutEffect(() => { handle.current?.update({ path, scene, reduced }); }, [path, scene, reduced]);
  useLayoutEffect(() => { handle.current?.bar(); }, [ui]);
  const open = ui.menu !== "closed";
  return <div className={`ari-companion ${styles.root}`} ref={root}>
    <button type="button" className={styles.fox} aria-label="ARI, Lernbegleiter" aria-expanded={open}
      aria-controls="ari-actions" onContextMenu={e => e.preventDefault()}>
      <AriFigure/>
    </button>
    <div role="group" id="ari-actions" className={styles.bar} aria-label="ARI bedienen" inert={!open} aria-hidden={!open}>
      {ui.menu === "places" ? <>
        <button type="button" title="Zurück" aria-label="Zurück" onClick={e => handle.current?.places(!e.detail)}><ChevronLeft/></button>
        {corners.map(([x, y, title, Icon]) => <button type="button" key={title} title={title} aria-label={title}
          onClick={e => handle.current?.place({ x, y }, !e.detail)}><Icon/></button>)}
      </> : <>
        <button type="button" title="Streicheln" aria-label="Streicheln" onClick={e => handle.current?.pet(!e.detail)}><HandHeart/></button>
        <button type="button" title="Platz wählen" aria-label="Platz wählen" onClick={e => handle.current?.places(!e.detail)}><MapPin/></button>
        {ui.fixed && <button type="button" title="Freilaufen" aria-label="Freilaufen" onClick={e => handle.current?.place(null, !e.detail)}><Footprints/></button>}
        <button type="button" title="Ausblenden" aria-label="Ausblenden" onClick={hide}><EyeOff/></button>
      </>}
    </div>
  </div>;
}
