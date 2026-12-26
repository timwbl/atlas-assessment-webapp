import { readAnchor, store } from "./companionStorage";
import { rig } from "./rig";
import { director, timing } from "./motion";
import { barArea, barObstacles, barPosition, clearTrip, excursion, fromAnchor, lanes, measure, nearest, planTrip, toAnchor, type Space } from "./space";
import type { Point, QuizScene } from "./companion.types";

type Grip = { id: number; origin: Point; pointer: Point; moved: boolean };
export type Menu = "closed" | "actions" | "places";
export type Options = { path: string; reduced: boolean; scene: QuizScene | null };
export function connect(root: HTMLElement, owner: string, position: { current: Point | null },
  show: (menu: Menu, fixed: boolean) => void) {
  const trigger = root.querySelector("button")!;
  const panel = root.querySelector<HTMLElement>('[role="group"]')!;
  const paint = rig(trigger.querySelector("svg")!);
  const media = matchMedia("(prefers-reduced-motion: reduce)");
  const events = new AbortController();
  const signal = events.signal;
  let place = { x: 0, y: 0 }, anchor = readAnchor(owner);
  let options: Options, space: Space | null = null, grip: Grip | null = null;
  let menu: Menu = "closed", pendingFocus = false;
  let dirty = 0, wait = 0, notify = 0, active = false;
  let keepSpot = false;
  let receipt: QuizScene | null = null, lastScene: QuizScene | null = null;
  const reduced = () => options.reduced || media.matches;
  const roam = () => !anchor && /^\/(?:assessments|downloads|altfragen)?(?:\/.*)?$/.test(options.path) && !options.scene;
  const free = () => !wait && !grip && menu === "closed" && !trigger.matches(":focus-visible");

  function move(point: Point) {
    place = point;
    root.style.transform = `translate3d(${place.x}px,${place.y}px,0)`;
  }
  const motion = director({
    paint(...args) {
      if (root.dataset.pose !== args[0]) root.dataset.pose = args[0];
      paint(...args);
    },
    point: () => place, width: () => space!.width,
    walkTo: preferred => space && free() ? excursion(space, place, Math.random(), preferred) : null,
    trip: (kind, facing) => space && free() ? planTrip(space, place, kind, facing) : null,
    move(p) { keepSpot = false; move(p); position.current = toAnchor(p, space!); }
  });

  function bar() {
    if (!space || menu === "closed") return;
    const obstacles = barObstacles();
    const area = barArea(space, place, obstacles);
    panel.style.maxWidth = area.right - area.left + "px";
    const p = barPosition(space, place, panel.offsetWidth, panel.offsetHeight, obstacles);
    panel.style.left = p.x + "px";
    panel.style.top = p.y + "px";
    panel.style.transformOrigin = `${space.width / 2 - p.x}px ${p.below ? "top" : "bottom"}`;
    if (pendingFocus) {
      panel.querySelector("button")?.focus({ preventScroll: true });
      pendingFocus = false;
    }
  }
  function setMenu(next: Menu, keyboard = false, restore = false) {
    menu = next;
    pendingFocus = keyboard && next !== "closed";
    root.dataset.keyboard = String(keyboard);
    motion.interact(next !== "closed", keyboard);
    show(next, !!anchor);
    if (restore) trigger.focus({ preventScroll: true });
  }
  function release() {
    const id = grip?.id;
    grip = null;
    delete root.dataset.drag;
    if (id !== undefined && trigger.hasPointerCapture(id)) trigger.releasePointerCapture(id);
  }
  function resetScroll() {
    clearTimeout(wait);
    wait = 0;
    keepSpot = false;
  }
  function suspend() {
    resetScroll();
    if (!active) return;
    active = false;
    release();
    setMenu("closed");
    cancelAnimationFrame(notify);
    motion.pause();
    root.style.visibility = "hidden";
  }
  function layout() {
    dirty = 0;
    if (wait || grip) return;
    const previousSpace = space;
    space = measure(root);
    if (!space) { suspend(); return; }
    const home = fromAnchor(anchor || position.current || { x: .97, y: .99 }, space);
    if (!anchor && space.header !== undefined && space.width < 100 && options.scene?.state === "training") {
      home.x = space.bounds.right;
      home.y = space.header;
    }
    // A scroll changes the page behind the fixed layer, not the fox's anchor.
    // Keep that exact pixel position through delayed layout and image updates.
    const b = space.bounds;
    if (previousSpace?.width !== space.width || previousSpace.bounds.right !== b.right ||
        place.x < b.left || place.x > b.right ||
        place.y < b.top || place.y > b.bottom) keepSpot = false;
    const next = keepSpot ? place : nearest(space, home, roam() && !position.current);
    if (!next) { suspend(); return; }
    const shifted = Math.hypot(place.x - next.x, place.y - next.y) > 1;
    if (motion.trip && (shifted || previousSpace?.width !== space.width || !clearTrip(space, motion.trip)))
      motion.stopTravel();
    if (motion.pose === "walk" && (shifted ||
      !lanes(space, place.y).some(([a,b]) => place.x >= a && place.x <= b && motion.destination >= a && motion.destination <= b)))
      motion.stopTravel();
    if (next !== place) move(next);
    if (!anchor && !position.current && !options.scene) position.current = toAnchor(next, space);
    active = true;
    root.style.visibility = "visible";
    root.dataset.reduced = String(reduced());
    motion.resume(roam(), reduced());
    if (lastScene !== receipt) {
      // Let a feedback-triggered scroll settle before consuming the event.
      cancelAnimationFrame(notify);
      motion.react();
      notify = requestAnimationFrame(() => {
        if (!active || document.hidden) return;
        receipt = lastScene;
        if (receipt?.reaction && performance.now() - receipt.at < timing.reaction) motion.react(receipt.reaction);
      });
    }
    bar();
  }
  function invalidate() {
    if (!dirty && !wait && !grip) dirty = requestAnimationFrame(layout);
  }
  function scroll() {
    if (grip) return;
    if (active) {
      keepSpot = true;
      motion.holdTravel();
    }
    clearTimeout(wait);
    wait = window.setTimeout(() => {
      wait = 0;
      if (dirty) cancelAnimationFrame(dirty);
      layout();
    }, 140);
  }
  function choose(point: Point | null, keyboard = false) {
    if (!space) return;
    resetScroll();
    if (point) {
      const safe = nearest(space, point);
      if (!safe) { suspend(); return; }
      anchor = toAnchor(safe, space);
      move(safe);
    } else {
      anchor = null;
      position.current = toAnchor(place, space);
    }
    store(owner, "anchor", anchor);
    setMenu("closed", keyboard, keyboard);
    layout();
  }
  function abort() {
    if (!grip) return;
    move(grip.origin);
    release();
    motion.interact(menu !== "closed");
    invalidate();
  }
  function down(event: PointerEvent) {
    if (!active || !event.isPrimary || grip || event.button !== 0) return;
    event.stopPropagation();
    try { trigger.setPointerCapture(event.pointerId); } catch { return; }
    grip = { id: event.pointerId, origin: place, pointer: { x: event.clientX, y: event.clientY }, moved: false };
    root.dataset.keyboard = "false";
    motion.interact(true);
  }
  function drag(event: PointerEvent) {
    if (!grip || event.pointerId !== grip.id) return;
    const dx = event.clientX - grip.pointer.x, dy = event.clientY - grip.pointer.y;
    if (!grip.moved && Math.hypot(dx, dy) < 5) return;
    if (!grip.moved) {
      grip.moved = true;
      root.dataset.drag = "true";
      menu = "closed";
      show(menu, !!anchor);
    }
    move({ x: grip.origin.x + dx, y: grip.origin.y + dy });
  }
  function up(event: PointerEvent) {
    if (!grip || event.pointerId !== grip.id) return;
    event.preventDefault();
    event.stopPropagation();
    drag(event);
    const moved = grip.moved;
    release();
    if (!moved) {
      menu = menu === "closed" ? "actions" : "closed";
      if (menu === "closed") motion.interact(false);
      show(menu, !!anchor);
    } else {
      space = measure(root);
      if (space) choose(place);
      else suspend();
    }
  }
  trigger.addEventListener("pointerdown", down, { signal });
  trigger.addEventListener("pointermove", drag, { signal });
  trigger.addEventListener("pointerup", up, { signal });
  for (const type of ["lostpointercapture", "pointercancel"] as const)
    trigger.addEventListener(type, e => { if (grip?.id === e.pointerId) abort(); }, { signal });
  trigger.addEventListener("click", e => {
    e.preventDefault(); e.stopPropagation();
    if (!e.detail && !grip) setMenu(menu === "closed" ? "actions" : "closed", true);
  }, { signal });
  document.addEventListener("pointerdown", e => {
    if (grip && e.pointerId !== grip.id) { abort(); e.stopPropagation(); return; }
    if (root.contains(e.target as Node)) return;
    if (menu !== "closed") setMenu("closed");
    motion.activity();
  }, { capture: true, signal });
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && (menu !== "closed" || grip)) {
      e.preventDefault(); e.stopPropagation(); abort(); setMenu("closed", true, true);
    } else motion.activity();
  }, { capture: true, signal });
  document.addEventListener("focusin", e => {
    if (!root.contains(e.target as Node) && menu !== "closed") setMenu("closed", true);
    if ((e.target as Element).matches("input,textarea,select,[contenteditable=true]")) suspend();
    else invalidate();
  }, { signal });
  document.addEventListener("focusout", invalidate, { signal });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) { receipt = lastScene; suspend(); } else invalidate();
  }, { signal });
  window.addEventListener("blur", abort, { signal });
  window.addEventListener("pagehide", suspend, { signal });
  window.addEventListener("pageshow", invalidate, { signal });
  window.addEventListener("scroll", scroll, { capture: true, passive: true, signal });
  window.addEventListener("resize", invalidate, { signal });
  window.visualViewport?.addEventListener("resize", invalidate, { signal });
  window.visualViewport?.addEventListener("scroll", scroll, { signal });
  media.addEventListener("change", invalidate, { signal });
  const resize = new ResizeObserver(invalidate);
  resize.observe(document.body);
  resize.observe(root);
  resize.observe(panel);
  const mutations = new MutationObserver(changes => {
    if (changes.some(change => !root.contains(change.target))) invalidate();
  });
  mutations.observe(document.body, { subtree: true, childList: true, attributes: true,
    attributeFilter: ["open", "class", "hidden", "aria-modal", "aria-busy", "aria-expanded"] });
  document.fonts?.ready.then(() => { if (!signal.aborted) invalidate(); });
  return {
    update(next: Options) {
      if (options && (options.path !== next.path || options.scene !== next.scene)) resetScroll();
      if (options && options.path !== next.path) { abort(); setMenu("closed"); motion.stopTravel(); }
      options = next;
      lastScene = next.scene;
      if (document.hidden) receipt = lastScene;
      if (dirty) cancelAnimationFrame(dirty);
      layout();
    },
    bar,
    pet(keyboard: boolean) { motion.pet(keyboard); },
    places(keyboard: boolean) { setMenu(menu === "actions" ? "places" : "actions", keyboard); },
    place(point: Point | null, keyboard: boolean) { if (space) choose(point && fromAnchor(point, space), keyboard); },
    dispose() {
      events.abort(); mutations.disconnect(); resize.disconnect();
      cancelAnimationFrame(dirty); cancelAnimationFrame(notify); resetScroll(); release(); motion.pause();
    }
  };
}
