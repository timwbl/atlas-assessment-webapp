import type { Point } from "./companion.types";
import { balloonClearance, type AirKind, type Trip } from "./air";

export type Box = { left: number; right: number; top: number; bottom: number };
export type Space = { bounds: Box; width: number; height: number; blocks: Box[]; header?: number };
export const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

export function fromAnchor({ x, y }: Point, { bounds: b }: Space) {
  return { x: b.left + x * (b.right - b.left), y: b.top + y * (b.bottom - b.top) };
}
export function toAnchor(p: Point, { bounds: b }: Space) {
  return { x: clamp((p.x - b.left) / Math.max(1, b.right - b.left), 0, 1),
    y: clamp((p.y - b.top) / Math.max(1, b.bottom - b.top), 0, 1) };
}

// Expand visible obstacles by the entire sprite (including tail, toes and
// shadow). A horizontal run is valid iff both ends lie in the SAME interval.
export function lanes({ bounds, blocks }: Space, y: number) {
  const result: [number, number][] = [];
  let left = bounds.left;
  for (const block of blocks) {
    if (y <= block.top || y >= block.bottom || block.right <= left) continue;
    if (block.left >= left) result.push([left, Math.min(block.left, bounds.right)]);
    left = Math.max(left, block.right);
    if (left > bounds.right) break;
  }
  if (left <= bounds.right) result.push([left, bounds.right]);
  return result;
}

export function nearest(space: Space, target: Point, preferRun = false) {
  const { bounds: b, blocks } = space;
  if (b.bottom < b.top || b.right < b.left) return null;
  const ys = new Set([clamp(target.y, b.top, b.bottom), b.top, b.bottom]);
  for (const r of blocks) {
    if (r.top >= b.top && r.top <= b.bottom) ys.add(r.top);
    if (r.bottom >= b.top && r.bottom <= b.bottom) ys.add(r.bottom);
  }
  let best: Point | null = null, distance = Infinity;
  for (const y of Array.from(ys).sort((a, b) => Math.abs(a - target.y) - Math.abs(b - target.y))) {
    if (Math.abs(y - target.y) > distance) break;
    for (const [left, right] of lanes(space, y)) {
      const x = clamp(target.x, left, right);
      const cost = Math.hypot(x - target.x, y - target.y)
        + (preferRun && right - left < space.width * .84 ? space.height * 1.8 : 0);
      if (cost < distance) { best = { x, y }; distance = cost; }
    }
  }
  return best;
}

export function excursion(space: Space, p: Point, random: number, preferred = 0) {
  const lane = lanes(space, p.y).find(([a, b]) => p.x >= a && p.x <= b);
  if (!lane) return null;
  const [a, b] = lane;
  const target = preferred < 0 && p.x - a >= space.width ? a
    : preferred > 0 && b - p.x >= space.width ? b : p.x - a > b - p.x ? a : b;
  const delta = target - p.x;
  if (Math.abs(delta) < .78 * space.width) return null;
  return p.x + delta * (random > .77 ? 1 : Math.min(1, (1.5 + random * 4) * space.width / Math.abs(delta)));
}

// Blocks are already expanded by the sprite. Test the full swept rectangle,
// including its return to the ground and the space above the fox for the balloon.
export function clearTrip(space: Space, trip: Trip) {
  const { x, y, height, dx } = trip;
  const left = Math.min(x, x + dx), right = Math.max(x, x + dx);
  const top = y - height - (trip.kind === "balloon" ? space.width * balloonClearance : 0);
  const b = space.bounds;
  return left >= b.left && right <= b.right && top >= b.top - .01 && y <= b.bottom &&
    !space.blocks.some(r => r.right > left && r.left < right && r.top < y && r.bottom > top + .01);
}

export function planTrip(space: Space, p: Point, kind: AirKind, facing: number): Trip | null {
  const lane = lanes(space, p.y).find(([a, b]) => p.x >= a && p.x <= b);
  if (!lane) return null;
  const [left, right] = lane;
  const { width, bounds, blocks } = space;
  const flight = kind === "balloon";
  const margin = flight ? width * balloonClearance : 0;
  const candidates = new Set([p.x]);
  if (flight) {
    // If the current spot has a low ceiling, walk to a clear column first.
    candidates.add(left); candidates.add(right);
    for (let x = left + width / 2; x < right; x += width / 2) candidates.add(x);
  }
  let best: Trip | null = null, score = -Infinity;
  for (const x of candidates) {
    let ceiling = bounds.top;
    for (const r of blocks) {
      if (r.left >= x) break;
      if (r.right > x && r.bottom <= p.y) ceiling = Math.max(ceiling, r.bottom);
    }
    const height = Math.min(p.y - ceiling - margin, flight ? Infinity : width * .62);
    if (height < width * (flight ? .7 : .23)) continue;
    const value = height - .32 * Math.abs(x - p.x);
    if (value <= score) continue;
    const trip = { kind, x, y: p.y, height, dx: flight ? 0 : -facing * width * .82 };
    if (!clearTrip(space, trip)) trip.dx = 0;
    best = trip;
    score = value;
  }
  return best;
}

// The fox may sit immediately beneath a fixed header. That header is inside
// the viewport, but none of its area is available to the menu.
export function barArea(space: Space, p: Point, obstacles: Box[]) {
  const { bounds: b } = space;
  const area = { ...b, right: b.right + space.width, bottom: b.bottom + space.height };
  for (const r of obstacles) {
    if (r.bottom <= p.y || r.top >= p.y + space.height) continue;
    if (r.right <= p.x) area.left = Math.max(area.left, r.right + 5);
    if (r.left >= p.x + space.width) area.right = Math.min(area.right, r.left - 5);
  }
  return area;
}

export function barPosition(space: Space, p: Point, width: number, height: number, obstacles: Box[] = []) {
  const area = barArea(space, p, obstacles);
  const x = clamp(p.x + space.width / 2 - width / 2, area.left, area.right - width);
  for (const r of obstacles) {
    if (r.right <= x || r.left >= x + width) continue;
    if (r.bottom <= p.y) area.top = Math.max(area.top, r.bottom + 5);
    if (r.top >= p.y + space.height) area.bottom = Math.min(area.bottom, r.top - 5);
  }
  const above = p.y - 5 - area.top;
  const under = area.bottom - p.y - space.height - 5;
  const below = above < height && under > above;
  const y = below ? p.y + space.height + 5 : p.y - height - 5;
  return { x: x - p.x, y: clamp(y, area.top, area.bottom - height) - p.y, below };
}

export function barObstacles() {
  const selector = ".app-topbar,.atlas-account-chrome,.main-nav,.mobile-nav,[data-ari-protect]";
  return Array.from(document.querySelectorAll(selector), el => el.getBoundingClientRect())
    .filter(rect => rect.width > 0 && rect.height > 0);
}

const protect = [
  "nav", "button", "a", "audio", "video", "iframe", "img", "svg", "canvas", "input", "select",
  "textarea", "label", "summary", "time", "[contenteditable]", "[role=button]", "[role=timer]",
  "[role=menu]", "[role=listbox]", "[role=progressbar]", "[role=radio]", "[role=switch]",
  ".app-topbar", ".atlas-account-chrome", ".quiz-question-card", ".quiz-feedback", ".quiz-action-row",
  ".atlas-quiz-progress-row", ".quiz-progress-nav", ".atlas-quiz-answer-list", "[data-ari-protect]"
].join(",");
export function measure(root: HTMLElement): Space | null {
  if (document.hidden || document.querySelector('dialog[open],[aria-modal=true],[role=dialog],main[aria-busy=true],.quiz-mode-exam') ||
      document.activeElement?.matches('textarea,select,input,[contenteditable=true]')) return null;
  const style = getComputedStyle(root);
  const w = root.offsetWidth, h = root.offsetHeight;
  const viewport = window.visualViewport;
  const left = viewport?.offsetLeft ?? 0, top = viewport?.offsetTop ?? 0;
  const right = left + (viewport?.width ?? (document.documentElement.clientWidth || innerWidth)), bottom = top + (viewport?.height ?? innerHeight);
  const bounds = { left: left + parseFloat(style.paddingLeft) + 5, top: top + parseFloat(style.paddingTop) + 5,
    right: right - w - parseFloat(style.paddingRight) - 5, bottom: bottom - h - parseFloat(style.paddingBottom) - 5 };
  const blocks: Box[] = [];
  const visible = (r: DOMRect) => r.right > left && r.left < right && r.bottom > top && r.top < bottom;
  function add(r: DOMRect) {
    if (!r.width || !r.height || !visible(r)) return;
    blocks.push({ left: r.left - w - 5, top: r.top - h - 5, right: r.right + 5, bottom: r.bottom + 5 });
  }
  const text = document.createRange();
  let count = 0;
  // Skip whole offscreen subtrees. Measure text fragments, not the whitespace
  // of a full-width container. Geometry is cached until a layout invalidation.
  function visit(element: Element) {
    if (element.contains(root) && element !== root) { for (const el of element.children) visit(el); return; }
    if (element === root || element.matches("script,style,template,noscript,[hidden]") || ++count > 1800) return;
    const rect = element.getBoundingClientRect();
    if ((rect.width || rect.height) && !visible(rect)) return;
    if (element.matches(protect)) { add(rect); return; }
    if (!rect.width && !rect.height && getComputedStyle(element).display === "none") return;
    for (const child of element.childNodes) {
      if (child instanceof Element) visit(child);
      else if (child.nodeType === Node.TEXT_NODE && child.textContent?.trim()) {
        text.selectNodeContents(child);
        for (const r of text.getClientRects()) add(r);
      }
    }
  }
  for (const el of document.body.children) visit(el);
  if (count > 1800 || !w || !h) return null;
  const header = document.querySelector(".quiz-session-header")?.getBoundingClientRect();
  return { bounds, width: w, height: h, blocks: blocks.sort((a, b) => a.left - b.left),
    header: header && header.top + (header.height - h) / 2 };
}
