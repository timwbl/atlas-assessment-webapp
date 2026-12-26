import type { Point, Pose, Reaction } from "./companion.types";
import { airFrame, nextColour, type AirFrame, type AirKind, type Trip } from "./air";
import { napDuration, stride, wakeDuration } from "./rig";

export const timing = {
  first: [3000, 6000], next: [8500, 16500], nap: [65000, 105000],
  order: ["walk", "jump", "balloon", "walk", "jump", "walk", "balloon"] as ("walk" | AirKind)[],
  blink: [3400, 7800], ear: [7800, 16000], snooze: [8500, 15000],
  reaction: 1800, pet: 1050, look: 410, rise: 330, cycle: 490, maxStrides: 12
};

export const randomTime = ([a, b]: number[]) => a + Math.random() * (b - a);
const smooth = (t: number) => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);

export function gait(elapsed: number, distance: number, width: number) {
  const steps = Math.abs(distance) / (stride * width / 224);
  const duration = steps * timing.cycle;
  const ramp = Math.min(timing.rise, duration / 2);
  const t = Math.max(0, elapsed - timing.look - timing.rise);
  // Integrate speed with short, symmetric acceleration and braking ramps.
  const end = duration + ramp;
  const travel = t < ramp ? t * t / (2 * ramp) : t < duration ? t - ramp / 2
    : t < end ? duration - (end - t) ** 2 / (2 * ramp) : duration;
  const weight = smooth((elapsed - timing.look) / timing.rise) * (1 - smooth((t - end) / timing.rise));
  return { progress: travel / duration, cycles: travel / timing.cycle, weight,
    done: t >= end + timing.rise, looking: elapsed < timing.look };
}

type Stage = {
  paint: (pose: Pose, ms: number, direction: number, cycles: number, standing: number, still: boolean, pivot: number, air?: AirFrame) => void;
  point: () => Point;
  walkTo: (preferred: number) => number | null;
  trip: (kind: AirKind, facing: number) => Trip | null;
  move: (point: Point) => void;
  width: () => number;
};

export function director(stage: Stage) {
  let pose: Pose = "idle", facing = 1, since = 0, start = 0, distance = 0;
  let turning = false, preferred = 0, step = 0;
  let trip: Trip | null = null, colour = "";
  let automatic = false, reduced = false, locked = false, visible = false;
  let nextPlay = Infinity, nap = Infinity, blink = Infinity, ear = Infinity, wake = Infinity;
  let frame = 0, timer = 0, walkingTo = 0;
  let heldAt: number | null = null;
  function cancel() {
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    frame = timer = 0;
  }
  function enter(next: Pose, now: number) {
    heldAt = null;
    if (next !== "walk" && next !== "jump" && next !== "balloon") trip = null;
    pose = next;
    since = now;
  }
  function schedule(now: number) {
    nextPlay = automatic ? now + randomTime(timing.first) : Infinity;
    nap = now + randomTime(timing.nap);
    blink = now + randomTime(timing.blink);
    ear = now + randomTime(timing.ear);
  }
  function launch(now: number) {
    if (!trip) return;
    if (trip.kind === "balloon") colour = nextColour();
    enter(trip.kind, now);
  }
  function play(now: number) {
    const action = timing.order[step++ % timing.order.length];
    nextPlay = now + randomTime(timing.next);
    trip = action === "walk" ? null : stage.trip(action, facing);
    start = stage.point().x;
    if (trip && Math.abs(trip.x - start) < .01) { launch(now); return; }
    const end = trip?.x ?? stage.walkTo(preferred);
    if (end === null || Math.abs(end - start) < .01) {
      // A narrow margin can still fit an upright hop.
      trip = stage.trip("jump", facing);
      if (trip) launch(now);
      return;
    }
    const limit = trip ? Infinity : timing.maxStrides * stride * stage.width() / 224;
    distance = Math.sign(end - start) * Math.min(limit, Math.abs(end - start));
    walkingTo = start + distance;
    preferred = -Math.sign(distance);
    turning = facing !== preferred;
    enter("walk", now);
  }
  function tick() {
    cancel();
    if (!visible) return;
    const now = performance.now();
    let ms = now - since;
    let air: AirFrame | undefined;
    let delay = Infinity, cycles = 0, standing = 0, pivot = 0;
    if (pose === "idle" && !locked && !reduced) {
      if (now >= nap) enter("lie", now);
      else if (now >= nextPlay) play(now);
      else if (now >= ear) {
        enter("ear", now);
        ear = now + randomTime(timing.ear);
      } else if (now >= blink) {
        enter("blink", now);
        blink = now + randomTime(timing.blink);
      }
      ms = now - since;
      delay = Math.min(nap, nextPlay, blink, ear) - now;
    }
    if (pose === "walk") {
      const gaitFrame = gait(ms, distance, stage.width());
      if (turning && ms < timing.look) pivot = smooth(1 - Math.abs(2 * ms / timing.look - 1));
      if (ms > timing.look / 2) facing = distance < 0 ? 1 : -1;
      stage.move({ x: start + distance * gaitFrame.progress, y: stage.point().y });
      cycles = gaitFrame.cycles;
      standing = gaitFrame.weight;
      delay = 0;
      if (gaitFrame.done) {
        if (trip) launch(now);
        else { enter("idle", now); nextPlay = now + randomTime(timing.next); }
      }
    } else if ((pose === "jump" || pose === "balloon") && trip) {
      air = airFrame(pose, ms, trip.height, colour, stage.width());
      stage.move({ x: trip.x + trip.dx * air.progress, y: trip.y - air.offset });
      delay = 0;
      if (air.done) {
        enter("idle", now);
        air = undefined;
        nextPlay = now + randomTime(timing.next);
      }
    } else if (pose === "lie") {
      delay = 0;
      if (ms >= napDuration) {
        enter("sleep", now);
        wake = now + randomTime(timing.snooze);
      }
    } else if (pose === "sleep") {
      delay = 60;
      if (now >= wake) enter("wake", now);
    } else if (pose !== "idle" && pose !== "look") {
      const limit = pose === "wake" ? wakeDuration : pose === "blink" ? 180 : pose === "ear" ? 530 :
        pose === "pet" ? timing.pet : timing.reaction;
      const alive = ["blink","ear","wake","pet","wave","paw","review"].includes(pose);
      delay = alive && !reduced ? 0 : limit - ms;
      if (ms >= limit) {
        if (pose === "wake") schedule(now);
        enter(locked ? "look" : "idle", now);
        delay = 0;
      }
    }
    stage.paint(pose, now - since, facing, cycles, standing, reduced, pivot, air);
    if (delay <= 16) frame = requestAnimationFrame(tick);
    else if (Number.isFinite(delay)) timer = window.setTimeout(tick, delay);
  }
  return {
    pause() { visible = false; cancel(); },
    holdTravel() {
      if (heldAt !== null || (pose !== "walk" && !trip)) return;
      heldAt = performance.now();
      cancel();
    },
    resume(canWalk: boolean, still: boolean) {
      const changed = automatic !== canWalk || reduced !== still;
      automatic = canWalk;
      reduced = still;
      if (!visible || changed) {
        visible = true;
        schedule(performance.now());
        enter(locked ? "look" : "idle", performance.now());
        tick();
      } else if (heldAt !== null) {
        // Resume the same stride or flight without skipping the time spent scrolling.
        since += performance.now() - heldAt;
        heldAt = null;
        tick();
      }
    },
    stopTravel() {
      if (pose === "walk" || trip) {
        const now = performance.now();
        enter("idle", now);
        nextPlay = now + randomTime(timing.next);
        tick();
      }
    },
    interact(active: boolean, instant = false) {
      locked = active;
      const now = performance.now();
      const asleep = pose === "sleep" || (pose === "lie" && now - since > 1300);
      if (active) enter(asleep && !instant && !reduced ? "wake" : "look", now);
      else {
        schedule(now);
        if (pose !== "pet" && pose !== "wake") enter("idle", now);
      }
      tick();
    },
    pet(instant: boolean) {
      if (!visible || pose === "pet") return;
      enter("pet", performance.now());
      if (instant) {
        cancel();
        stage.paint("pet", 0, facing, 0, 0, true, 0);
        timer = window.setTimeout(() => { enter(locked ? "look" : "idle", performance.now()); tick(); }, timing.pet);
      } else tick();
    },
    react(reaction?: Reaction) {
      if (!visible || locked || pose === "pet") return;
      if (!reaction && !["correct","partial","encourage","paw","wave","review"].includes(pose)) return;
      enter(reaction || "idle", performance.now());
      tick();
    },
    activity() { nap = performance.now() + randomTime(timing.nap); },
    get pose() { return pose; },
    get destination() { return walkingTo; },
    get trip() { return trip; }
  };
}
