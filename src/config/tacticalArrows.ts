// Player instruction arrows for the tactics board (2D TacticsScreen and the office table's TacticsBoard texture).
// Pure: a slot's spot on the pitch and its instructions in, marker strokes out, in pitch metres (x 0..105 toward
// the opponents' goal, y 0..68 from the top touchline). Attacking orders are cobalt, defensive ones crimson dashed.
import type { DefInstruction, DefRoleId, PlayerInstruction, RoleId } from '../core/types';

export const ARROW_BLUE = '#1F4FBF';
export const ARROW_RED = '#C42B2B';

export type ArrowKind = 'att' | 'def';

export interface SlotArrow {
  kind: ArrowKind;
  /** Polyline in metres; with `curve`, three points = a quadratic (start, control, end). */
  points: [number, number][];
  curve?: boolean;
  dashed: boolean;
  /** How the stroke ends: an arrowhead, a stop bar, or nothing. */
  head: 'arrow' | 'bar' | 'none';
  /** Short board tag (CUT IN, PRESS...). */
  tag: string;
  /** A role default rather than an order given: drawn fainter. */
  subtle?: boolean;
}

const PITCH = { w: 105, h: 68 };
const clampPt = ([x, y]: [number, number]): [number, number] => [
  Math.min(PITCH.w - 1, Math.max(1, x)),
  Math.min(PITCH.h - 1, Math.max(1, y)),
];

/** -1 above the middle (top touchline side), +1 below. */
const side = (y: number) => (y < PITCH.h / 2 ? -1 : 1);

function attArrow(pi: PlayerInstruction, x: number, y: number, subtle = false): SlotArrow | null {
  const s = side(y);
  const inward = -s; // toward the middle
  const wide = Math.abs(y - PITCH.h / 2) > 14;
  const a = (points: [number, number][], tag: string, curve = false, head: SlotArrow['head'] = 'arrow') =>
    ({ kind: 'att', points: points.map(clampPt), curve, dashed: false, head, tag, subtle }) as SlotArrow;
  switch (pi) {
    case 'sitNarrower':
      return a([[x, y], [x + 7, y], [x + 12, y + inward * (wide ? 9 : 5)]], 'CUT IN', true);
    case 'getForward':
      return a([[x, y], [x + 15, y]], 'GET FWD');
    case 'stayWider':
      return a([[x, y], [x + 6, s < 0 ? 3 : PITCH.h - 3], [x + 14, s < 0 ? 3 : PITCH.h - 3]], 'WIDE', true);
    case 'holdPosition':
      return a([[x + 3.5, y - 3], [x + 3.5, y + 3]], 'HOLD', false, 'none');
    case 'roam':
      return a([[x, y], [x + 6, y - 9], [x + 11, y - 4]], 'ROAM', true);
    case 'dribbleMore':
      return a([[x, y], [x + 3, y - 1.6], [x + 6, y + 1.6], [x + 9, y - 1.6], [x + 12, y]], 'DRIBBLE');
    case 'crossFromByline':
      return a([[x, y], [Math.max(x + 6, 100), y], [97, PITCH.h / 2 + s * 6]], 'BYLINE');
    case 'crossFromDeep':
    case 'crossMore':
      return a([[x + 1, y], [x + 10, y + inward * 2 - s * 4], [91, PITCH.h / 2 + s * 4]], 'CROSS', true);
    case 'shootMore':
      return a([[x + 1, y], [PITCH.w - 1, PITCH.h / 2]], 'SHOOT');
    case 'riskyPasses':
      return a([[x + 1, y], [x + 11, y + inward * 6 - 4], [x + 24, y + (PITCH.h / 2 - y) * 0.5]], 'RISKY', true);
    case 'playSafe':
      return a([[x, y], [x - 4, y + inward * 6]], 'SAFE');
    default:
      return null;
  }
}

function defArrow(di: DefInstruction, x: number, y: number, subtle = false): SlotArrow | null {
  const s = side(y);
  const d = (points: [number, number][], tag: string, head: SlotArrow['head'] = 'arrow', curve = false) =>
    ({ kind: 'def', points: points.map(clampPt), curve, dashed: true, head, tag, subtle }) as SlotArrow;
  switch (di) {
    case 'closeDownMore':
      return d([[x + 1, y], [x + 10, y + (PITCH.h / 2 - y) * 0.15]], 'PRESS');
    case 'trackRuns':
      return d([[x - 1, y], [x - 10, y + s * 3], [x - 20, y + s * 5]], 'TRACK', 'arrow', true);
    case 'standOff':
      return d([[x - 1, y], [x - 7, y]], 'STAND OFF', 'bar');
    case 'markTighter':
      return d([[x + 1, y], [x + 4.5, y - s * 1.5]], 'MARK');
    case 'tackleHarder':
      return d([[x + 1, y + 1.5], [x + 5, y - 1.5]], 'TACKLE');
    case 'stayOnFeet':
      return d([[x + 2.5, y - 2.5], [x + 2.5, y + 2.5]], 'ON FEET', 'none');
    default:
      return null;
  }
}

/** What a role does by itself, as the order it is closest to (drawn subtle). */
const ATT_ROLE_DEFAULT: Record<string, PlayerInstruction> = {
  inside_forward: 'sitNarrower',
  winger: 'crossFromByline',
  fb_overlapping: 'getForward',
  fb_inverted: 'sitNarrower',
  box_to_box: 'getForward',
  runner: 'getForward',
  shadow_striker: 'getForward',
  deep_playmaker: 'riskyPasses',
  playmaker: 'riskyPasses',
  wide_playmaker: 'sitNarrower',
  anchor: 'holdPosition',
  poacher: 'shootMore',
  advanced_forward: 'getForward',
  false_nine: 'roam',
};
const DEF_ROLE_DEFAULT: Partial<Record<DefRoleId, DefInstruction>> = {
  fb_track: 'trackRuns',
  cm_track: 'trackRuns',
  w_track: 'trackRuns',
  fb_press: 'closeDownMore',
  cm_press: 'closeDownMore',
  am_press: 'closeDownMore',
  w_press: 'closeDownMore',
  st_press: 'closeDownMore',
  dm_win: 'tackleHarder',
  cb_step: 'closeDownMore',
  dm_drop: 'standOff',
  cb_cover: 'standOff',
};

/**
 * The arrows for one slot. `x`, `y` are where the magnet stands (metres). Orders given are drawn in full; with none
 * of a kind, the role's own habit is drawn subtle (unless `roleDefaults` is off).
 */
export function computeSlotArrows(
  x: number,
  y: number,
  att: readonly PlayerInstruction[] | undefined,
  def: readonly DefInstruction[] | undefined,
  attRole?: RoleId,
  defRole?: DefRoleId,
  roleDefaults = true,
): SlotArrow[] {
  const out: SlotArrow[] = [];
  const attOrders = (att ?? []).map((pi) => attArrow(pi, x, y)).filter((a): a is SlotArrow => !!a);
  if (attOrders.length) out.push(...attOrders);
  else if (roleDefaults && attRole && ATT_ROLE_DEFAULT[attRole]) {
    const a = attArrow(ATT_ROLE_DEFAULT[attRole]!, x, y, true);
    if (a) out.push(a);
  }
  const defOrders = (def ?? []).map((di) => defArrow(di, x, y)).filter((a): a is SlotArrow => !!a);
  if (defOrders.length) out.push(...defOrders);
  else if (roleDefaults && defRole && DEF_ROLE_DEFAULT[defRole]) {
    const d = defArrow(DEF_ROLE_DEFAULT[defRole]!, x, y, true);
    if (d) out.push(d);
  }
  return out;
}

/** The arrow's end and its direction there (for the arrowhead / bar / tag), in the same units as `pts`. */
export function arrowEnd(a: { points: [number, number][]; curve?: boolean }, pts = a.points) {
  const n = pts.length;
  const end = pts[n - 1]!;
  const prev = pts[n - 2] ?? end;
  const dx = end[0] - prev[0];
  const dy = end[1] - prev[1];
  const len = Math.hypot(dx, dy) || 1;
  return { x: end[0], y: end[1], ux: dx / len, uy: dy / len };
}
