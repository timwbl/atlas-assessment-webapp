import type { Pose } from "./companion.types";
import type { AirFrame } from "./air";

export const stride = 58;
export const napDuration = 2100;
export const wakeDuration = 760;
const clamp = (v: number) => Math.max(0, Math.min(1, v));
const smooth = (t: number) => { const v = clamp(t); return v * v * (3 - 2 * v); };
const phase = (t: number, from: number, until: number) => smooth((t - from) / (until - from));
const sin = Math.sin;
const pi = Math.PI;
const move = (x: number, y: number) => `translate(${x} ${y})`;
const rot = (v: number) => `rotate(${v})`;
const scale = (x: number, y = x) => `scale(${x} ${y})`;

// 62% stance. Forward motion exactly cancels the local velocity of each
// planted paw. The swing is shorter, with a separate arc for ground clearance.
export function step(cycles: number) {
  const t = cycles - Math.floor(cycles);
  if (t <= .62) return { x: stride * (t - .31), y: 0 };
  const swing = (t - .62) / .38;
  return { x: stride * .31 * (1 - 2 * smooth(swing)), y: -12 * sin(pi * swing) };
}

export function rig(svg: SVGSVGElement) {
  const parts = new Map(Array.from(svg.querySelectorAll<SVGElement>("[data-part]"), part => [part.dataset.part, part]));
  function set(key: string, value: string, property = "transform") {
    const part = parts.get(key)!;
    if (part.getAttribute(property) !== value) part.setAttribute(property, value);
  }
  const alpha = (part: string, value: number | boolean) => set(part, String(Number(value)), "opacity");

  return function paint(pose: Pose, ms = 0, direction = 1, cycles = 0, standing = 0, still = false, pivot = 0, air?: AirFrame) {
    const time = still ? 0 : ms;
    const pet = pose === "pet" ? (still ? 1 : sin(pi * clamp(ms / 1050))) : 0;
    const walk = pose === "walk" ? standing : 0;
    const lie = pose === "lie", wake = pose === "wake", sleep = pose === "sleep";
    const yawn = lie ? phase(ms, 50, 350) * (1 - phase(ms, 680, 990)) : 0;
    const low = sleep ? 1 : lie ? phase(ms, 710, 1630) : wake ? 1 - phase(ms, 225, 755) : 0;
    const rest = sleep ? 1 : lie ? phase(ms, 1040, 1930) : wake ? 1 - phase(ms, 175, 665) : 0;
    const wrap = sleep ? 1 : lie ? phase(ms, 1240, napDuration) : wake ? 1 - phase(ms, 130, 610) : 0;
    const doze = sleep ? sin(time / 3200 * 2 * pi) : 0;
    const happy = pose === "correct" || pose === "review";
    const gesture = pose === "wave" || pose === "paw" || pose === "review";
    const lift = gesture ? (still ? 1 : phase(ms, 0, 220) * (1 - phase(ms, 1060, 1350))) : 0;
    const tilt = pose === "encourage" || pose === "paw";
    const thought = pose === "partial";
    const grip = air?.grip ?? 0, swing = air?.swing ?? 0, crouch = air?.crouch ?? 0;
    const flight = air?.balloon ? air.rise : 0;
    const jump = air && !air.balloon ? air.rise : 0;
    const dip = 10 * crouch - 6 * flight - 5 * jump;
    const glance = (pose === "walk" || pose === "look") ? 1 : grip + jump;
    const blink = pose === "blink" ? Math.pow(sin(pi * clamp(ms / 180)), 2) : 0;
    const closed = sleep || (lie && (ms < 850 || ms > 1530)) || (wake && ms < 130) || pet > .12 || happy || crouch > .78;
    const ear = pose === "ear" ? sin(pi * clamp(ms / 410)) : 0;
    const bounce = sin(4 * pi * cycles) * walk;
    const turn = direction < 0 ? "translate(224 0) scale(-1 1)" : "";
    set("facing", turn);
    const shadow = air?.shadow ?? 0;
    set("shadow", move(112, 151 + shadow) + scale(1 + walk * .19 + low * .13 - .44 * clamp(shadow / 145), 1) + move(-112, -151));
    alpha("shadow", .16 * (1 - phase(shadow, 0, 175)));
    alpha("line", air?.opacity ?? 0);
    const arm = phase(grip, 0, .17);
    alpha("carry", arm);
    if (air?.balloon) {
      // The paw and the first point of the cord share one wrist coordinate.
      const sx = 74, sy = 111 + dip;
      const x = sx - 40 * grip - 13 * sin(pi * grip) + 2 * swing, y = sy + 29 - 54 * grip - 5 * flight;
      const dx = x - sx, dy = y - sy;
      set("sleeve", move(sx, sy) + rot(Math.atan2(dx, -dy) * 180 / pi) + scale(1, Math.hypot(dx, dy) / 36));
      set("grip", move(x, y) + rot(-14 + 6 * swing));
      const drop = air.release;
      const held = phase(grip, .8, 1) * (1 - drop);
      set("line", move(34 + (x - 34) * held, 86 + (y - 86) * held - 29 * drop) + rot(3 + 3 * swing + 1.5 * sin(ms / 570)));
      set("ball", move(36, -108) + rot(6 * sin(ms / 500 - .6)) + scale(.93 + .07 * air.opacity));
      set("latex", air.colour, "fill");
    }
    const hip = 121 - 9 * pivot + walk * 17 + low * 11;
    const tailSwing = pose === "pet" ? 14 * sin(time / 1050 * pi * 3) * pet
      : pose === "ear" ? 6 * sin(pi * clamp((ms - 120) / 410)) : 0;
    set("tail", move(hip + 3 - pivot * 23, 132 - 25 * walk + low * 3 + dip * .65) +
      rot(-6 - walk * (10 + sin(2 * pi * cycles - 1) * 7) + tailSwing + wrap * 29 + 14 * flight + 7 * swing - 15 * jump - 8 * crouch) + scale(1 - wrap * .25 - pivot * .52));
    alpha("tail", 1 - phase(wrap, .08, .8));
    set("body", move(102 + pivot * 10 + walk * 5 + low * 16, 113 - walk * 11 + low * 11 + bounce * 1.4 - doze * .8 + dip)
      + scale(1 + .36 * walk + .24 * low + .11 * crouch, 1 - .23 * walk - .3 * low + doze * .019 - .24 * crouch));
    set("haunch", move(hip, 130 - walk * 23 + low * 2 + bounce + dip * .6) + rot(-12 * walk - 12 * jump) + scale(1, 1 - .21 * crouch));
    const legs = [
      // sit, shoulder, landing, sleep, phase offset
      [77, 134, 140, 124, .5], [86, 76, 73, 59, .32],
      [122, 137, 144, 139, 0], [101, 80, 76, 82, .82]
    ];
    legs.forEach(([sit, top, base, down, offset], i) => {
      const foot = step(cycles + offset);
      const shift = ([84, 101, 140, 123][i] - sit) * pivot;
      const x = sit + shift + (base - sit + foot.x) * walk + (down - sit) * low
        + [-5,-21,15,-19][i] * jump + [0,0,10,-8][i] * flight + 5 * swing;
      const y = 151 + walk * foot.y - 6 * sin(pivot * pi) * (i % 2)
        - [7,17,8,14][i] * jump + [0,0,2,-2][i] * flight + (i % 2 ? 2 : -2) * swing;
      const sx = sit + shift + (top - sit) * walk + (i % 2 ? 8 : 0) * low;
      const sy = 113 - 7 * walk + 17 * low + bounce + dip;
      const dx = x - sx, dy = y - sy - 5;
      set("leg" + i, move(sx, sy) + rot(-Math.atan2(dx, dy) * 180 / pi) + scale(.94, Math.hypot(dx, dy) / 32));
      set("foot" + i, move(x, y));
      const opacity = i === 1 ? 1 - lift - arm : i === 0 ? 1 - lift * (1 - walk) - arm : 1;
      alpha("leg" + i, opacity * (i === 0 || i === 2 ? walk : 1));
      alpha("foot" + i, opacity);
    });

    const hx = 92 + 23 * pivot - 27 * walk - 13 * rest - 3 * glance + 2 * yawn - 4 * pet + 12 * grip - 4 * jump;
    const hy = 65 + 1.8 * bounce + 5 * walk + 52 * rest - 3 * yawn + 4 * pet - 2 * Number(happy) + dip;
    set("scarf", move(hx + 3 + 12 * walk + 18 * low, 90 + 2 * bounce + 8 * walk + 28 * low + dip)
      + rot(7 * walk - 12 * low) + scale(1, 1 - .18 * walk - .38 * low));
    set("compass", move(-6, 16) + scale(direction, 1));
    set("head", move(hx, hy) + rot((tilt ? -10 : thought ? 7 : pose === "look" ? -5 : 0)
      - pet * 11 + 3 * rest - 4 * yawn + 2 * bounce + 10 * grip + 3 * swing + 5 * jump - 5 * crouch));
    const droop = 18 * rest + 8 * yawn + pet * 12 - (happy ? 7 : 0) + 13 * jump + 9 * crouch + 4 * swing;
    set("leftEar", move(-32, -13) + rot(-droop - 15 * ear - (thought ? 26 : 0) - (tilt ? 9 : 0) + (wake ? 19 * phase(ms, 0, 120) * rest : 0)));
    set("rightEar", move(32, -13) + rot(droop + 5 + (tilt ? 7 : 0)));
    set("face", move(-5 * walk - 2 * glance - 2 * rest, -4 * grip));
    for (const side of ["left", "right"]) {
      const sign = side === "left" ? -1 : 1;
      const half = thought && sign === 1;
      set(side + "Brow", move(0, half ? 4 : tilt ? -1 : 0) + rot(tilt ? -sign * 10 : 0));
      set(side + "Eye", scale(1, Math.max(.04, 1 - blink - (half ? .24 : happy ? .1 : 0))));
      set(side + "Iris", move(-glance * 1.9 + (thought ? 1.4 : 0) - .7 * sign, tilt ? 1 : thought ? -1.6 : -2 * grip));
      alpha(side + "Eye", !closed);
      alpha(side + "Lid", closed);
      set(side + "Lid", scale(1, rest > .2 || yawn > .2 ? -1 : 1));
    }
    alpha("smile", !thought && !happy && yawn < .1 && rest < .65);
    alpha("soft", thought);
    alpha("yawn", happy ? 1 : yawn);
    set("yawn", move(0, 12) + scale(1, happy ? .8 : .2 + .8 * yawn) + move(0, -12));
    set("smile", scale(happy ? 1.25 : tilt ? .73 : 1, 1));
    alpha("raised", lift);
    set("raised", move(72, 111) + rot(-128 + lift * (pose === "paw" ? 72 : 89)
      + (pose === "wave" ? 16 * sin(4 * pi * time / 1100) * lift : 0)));
    alpha("curl", wrap);
    set("curl", move(180 + (1 - wrap) * 12, 153) + rot(24 * (1 - wrap)) + scale(.4 + wrap * .6, 1));
  };
}
