export type AirKind = "jump" | "balloon";
export type Trip = { kind: AirKind; x: number; y: number; height: number; dx: number };
export const colours = ["#f33245", "#1676f5", "#ffc31a", "#15bd70", "#9845ef", "#ff509c", "#ff7722"];
// Allow the entire envelope, knot and loose ribbon to clear the top edge.
export const balloonClearance = .78;
let previous = -1;
export function nextColour() {
  const index = Math.floor(Math.random() * (colours.length - Number(previous >= 0)));
  previous = previous >= 0 && index >= previous ? index + 1 : index;
  return colours[previous];
}

const unit = (t: number) => Math.max(0, Math.min(1, t));
function phase(ms: number, start: number, end: number) {
  const t = unit((ms - start) / (end - start));
  return t * t * (3 - 2 * t);
}

// The root and the articulated figure use one clock. Ground distance is
// measured in CSS pixels here and converted to viewBox units for the shadow.
export function airFrame(kind: AirKind, ms: number, height: number, colour: string, width = 224) {
  const balloon = kind === "balloon";
  const launch = balloon ? 830 : 210;
  const climb = Math.min(3150, 1350 + height * 2.7);
  const crest = launch + climb;
  const fall = crest + 640;
  const land = balloon ? fall + climb * .91 : launch + Math.sqrt(8 * height / 1460) * 1000;
  const t = unit((ms - launch) / (land - launch));
  const rise = balloon ? phase(ms, launch, crest) - phase(ms, fall, land) : 4 * t * (1 - t);
  const bend = phase(ms, balloon ? 490 : 0, launch - 65) - phase(ms, launch - 65, launch + 20);
  const settle = phase(ms, land - 34, land + 78) - phase(ms, land + 78, land + 300);
  const grip = balloon ? phase(ms, 0, 420) - phase(ms, land + 220, land + 660) : 0;
  const release = balloon ? phase(ms, land + 165, land + 630) : 0;
  const opacity = balloon ? phase(ms, 120, 390) - phase(ms, land + 220, land + 590) : 0;
  return { balloon, colour, rise, offset: height * rise, shadow: height * rise * 224 / width, progress: t, grip, release, opacity,
    crouch: (bend + settle) * (balloon ? .55 : 1),
    swing: Math.sin(2 * Math.PI * (ms - launch) / 1950) * rise,
    done: ms >= land + (balloon ? 680 : 310) };
}
export type AirFrame = ReturnType<typeof airFrame>;
