/**
 * Sitting down and standing up with the feet planted (ClubScene drives it, people.ts plays the clips).
 *
 * The SitDown / StandUp clips (tools/blender/build_coach.py) only turn the bones: the thighs swing forward by up to
 * 88 degrees about the hips while the shins stay upright. On their own that swings the feet forward through the air.
 * So the scene moves his hips back and down in step with the thighs, by exactly what keeps the feet where they stood:
 * back by `reach * sin(angle) / sin(88)` and down by `drop * (1 - cos(angle)) / (1 - cos(88))`.
 */

/** The clips' keys: [frame, sitting amount 0..1] at 30 fps over 24 frames (build_coach.py, first two columns). */
const SIT_KEYS = {
  down: [
    [1, 0],
    [9, 0.35],
    [17, 0.8],
    [24, 1],
  ],
  up: [
    [1, 1],
    [8, 0.8],
    [16, 0.35],
    [24, 0],
  ],
} as const;

/** Playback time for a controlled descent or rise. */
export const SIT_CLIP_SECONDS = 1.05;
/** The thighs' full swing in the seated pose (build_coach.py: UpLeg 88 degrees). */
const THIGH_DEG = 88;
/** Hip to knee on the coach: how far in front of the seat his feet stand when he lowers into it. */
export const SIT_REACH = 0.38;

/**
 * The clip's sitting amount (0 standing, 1 seated) at fraction u (0..1) of its run. Blender's auto-clamped curves:
 * a cubic between keys, flat at the ends and at any key that is a peak, sloped through the others.
 */
export function sitAmount(kind: 'down' | 'up', u: number): number {
  const keys = SIT_KEYS[kind];
  const f = 1 + 23 * Math.min(1, Math.max(0, u));
  const slope = (i: number) => {
    if (i === 0 || i === keys.length - 1) return 0;
    const [f0, v0] = keys[i - 1]!;
    const [f1, v1] = keys[i + 1]!;
    return (v1 - v0) / (f1 - f0);
  };
  for (let i = 0; i < keys.length - 1; i++) {
    const [fa, va] = keys[i]!;
    const [fb, vb] = keys[i + 1]!;
    if (f > fb && i < keys.length - 2) continue;
    const h = fb - fa;
    const t = (f - fa) / h;
    const t2 = t * t;
    const t3 = t2 * t;
    return (
      (2 * t3 - 3 * t2 + 1) * va + (t3 - 2 * t2 + t) * h * slope(i) + (-2 * t3 + 3 * t2) * vb + (t3 - t2) * h * slope(i + 1)
    );
  }
  return keys[keys.length - 1]![1];
}

/**
 * Where his hips are, from where his feet stand, at sitting amount `amount`: `back` metres behind the stand mark
 * (toward the seat) and `down` metres lower. `reach` is how far the stand mark is in front of the seat (SIT_REACH
 * when there is room; less, down to 0, when a desk is in the way and his feet slide under it), `drop` the total fall.
 */
export function hipOffset(amount: number, reach: number, drop: number): { back: number; down: number } {
  const a = (THIGH_DEG * Math.min(1, Math.max(0, amount)) * Math.PI) / 180;
  const full = (THIGH_DEG * Math.PI) / 180;
  return {
    back: (reach * Math.sin(a)) / Math.sin(full),
    down: (drop * (1 - Math.cos(a))) / (1 - Math.cos(full)),
  };
}
