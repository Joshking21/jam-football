// What the referee and the two assistant referees signal, read from the last few seconds of the director's plans.
// Kept as a pure function of the plays and positions (tested in tests/render3d/officialSignals.test.ts); the scene
// hands the gestures to the officials' rigs (mocapRig.setGesture) and the targets/facings to their steering.
//
// The signals are the Laws of the Game's (Law 5/6 guidance):
//  - Assistant: throw-in, flag up at 45 deg toward the team awarded it; offside, flag straight up, then (once the
//    referee whistles) pointed across the pitch: down for the near third, level for the middle, up for the far third;
//    corner, at the corner flag, flag pointed down at the arc; goal kick, level with the goal area, flag held across.
//  - Referee: whistle at the lips; direct free kick, arm up at 45 deg toward the attack; indirect (offside), arm
//    straight up until it is taken; penalty, pointing at the spot; card held straight up in front of the player;
//    goal, pointing to the centre spot; full time, whistle and arm raised.
import * as THREE from 'three';
import { attacksToward105 } from '../core/match/frames';
import type { Side } from '../core/types';
import type { ArmAim, Gesture } from './mocapRig';

/** The part of a director plan the officials read (choreographer.ts Plan). */
export interface SignalPlan {
  t: number;
  type: string;
  side: Side;
  half: 1 | 2;
  kicker: string | null;
  kickT: number;
  celebrateFrom: number;
}

export interface OfficialCue {
  gesture: Gesture | null;
  /** Stand here (scene x/z) instead of the usual line. */
  target?: { x: number; z: number };
  /** Face this way (rad, as facingAngle) instead of the ball. */
  face?: number;
  /** A card in the referee's raised hand. */
  card?: 'yellow' | 'red';
}

export interface SignalInput {
  pt: number;
  /** Plans of the last ~12 s, oldest first. */
  plans: SignalPlan[];
  ball: THREE.Vector3;
  referee: THREE.Vector3;
  linesmen: THREE.Vector3[];
  playerPos: (id: string) => THREE.Vector3 | null;
}

const PITCH_HALF_W = 34;
const dir = (x: number, y: number, z: number): ArmAim => ({ kind: 'dir', dir: new THREE.Vector3(x, y, z).normalize() });
const UP: ArmAim = { kind: 'dir', dir: new THREE.Vector3(0, 1, 0.12).normalize() };
const MOUTH: ArmAim = { kind: 'mouth' };
const other = (s: Side): Side => (s === 'home' ? 'away' : 'home');
/** +1 when the side attacks toward scene +x this half. */
const attack = (s: Side, half: 1 | 2) => (attacksToward105(s, half) ? 1 : -1);
const faceToward = (from: THREE.Vector3, x: number, z: number) => Math.atan2(x - from.x, z - from.z);

export function officialCues(inp: SignalInput): { referee: OfficialCue; linesmen: OfficialCue[] } {
  const { pt, plans, ball } = inp;
  const referee: OfficialCue = { gesture: null };
  const linesmen: OfficialCue[] = inp.linesmen.map(() => ({ gesture: null }));
  const cur = plans[plans.length - 1];
  if (!cur) return { referee, linesmen };
  const prev = plans[plans.length - 2];
  const e = pt - cur.t;
  const afterOffside = !!prev && prev.type === 'OFFSIDE' && cur.t - prev.t < 12;

  // The assistant on a touchline (z < 0 or z > 0) and the one covering an end (x < 0 or x > 0): each runs one half.
  const onLine = (zSign: number) => inp.linesmen.findIndex((l) => Math.sign(l.z || 1) === zSign);
  const forEnd = (xSign: number) => inp.linesmen.findIndex((l) => (l.z < 0 ? -1 : 1) === xSign);
  const acrossFace = (l: THREE.Vector3) => (l.z < 0 ? 0 : Math.PI);
  const flagCue = (i: number, aim: ArmAim, x?: number): void => {
    const l = inp.linesmen[i];
    if (!l) return;
    linesmen[i] = {
      gesture: { main: aim, flag: true },
      target: { x: x ?? l.x, z: l.z },
      face: acrossFace(l),
    };
  };
  // Offside, second stage: the flag across the pitch, angled by where the offside player stood; he stands still now
  // (he got level with the player while the flag was up).
  const offsideAcross = (off: SignalPlan) => {
    if (pt - off.t > 6) return;
    const a = attack(off.side, off.half);
    const i = forEnd(a);
    const l = inp.linesmen[i];
    if (!l) return;
    const p = off.kicker ? inp.playerPos(off.kicker) : null;
    const zs = l.z < 0 ? -1 : 1;
    const fromLine = Math.abs((p?.z ?? ball.z) - zs * PITCH_HALF_W);
    const y = fromLine < 68 / 3 ? -1 : fromLine < (2 * 68) / 3 ? 0 : 1;
    flagCue(i, dir(0, y, -zs));
  };

  switch (cur.type) {
    case 'OFFSIDE': {
      const a = attack(cur.side, cur.half);
      if (e < 1.6) {
        const i = forEnd(a);
        const p = cur.kicker ? inp.playerPos(cur.kicker) : null;
        if (i >= 0) flagCue(i, dir(0, 1, 0), p ? THREE.MathUtils.clamp(p.x, -52, 52) : undefined);
      } else offsideAcross(cur);
      if (e > 0.5 && e < 1.1) referee.gesture = { main: MOUTH };
      else if (e >= 1.1 && e < 8) referee.gesture = { main: UP, side: 'Right' };
      break;
    }
    case 'FREE_KICK': {
      if (afterOffside) {
        offsideAcross(prev!);
        if (pt < cur.kickT + 0.3) referee.gesture = { main: UP, side: 'Right' };
      } else if (e < 2.5 && pt < cur.kickT) {
        referee.gesture = { main: dir(attack(cur.side, cur.half), 0.95, 0) };
      }
      break;
    }
    case 'FOUL': {
      if (e < 0.7) referee.gesture = { main: MOUTH };
      else if (e < 3.5) referee.gesture = { main: dir(attack(other(cur.side), cur.half), 0.95, 0) };
      break;
    }
    case 'YELLOW':
    case 'RED': {
      const p = cur.kicker ? inp.playerPos(cur.kicker) : null;
      if (p) {
        // Up to the player, square on, card held straight up.
        const r = inp.referee;
        const dx = r.x - p.x;
        const dz = r.z - p.z;
        const d = Math.hypot(dx, dz) || 1;
        referee.target = { x: p.x + (dx / d) * 2.2, z: p.z + (dz / d) * 2.2 };
        referee.face = faceToward(r, p.x, p.z);
        if (e < 5.5 && (d < 6 || e > 2.5) && e > 0.6) {
          referee.gesture = { main: UP, side: 'Right' };
          referee.card = cur.type === 'YELLOW' ? 'yellow' : 'red';
        }
      }
      break;
    }
    case 'PENALTY_AWARDED': {
      if (e < 0.8) referee.gesture = { main: MOUTH };
      else if (e < 4.5) {
        const sx = attack(cur.side, cur.half) * 41.5;
        const r = inp.referee;
        const h = Math.hypot(sx - r.x, -r.z) || 1;
        referee.gesture = { main: dir((sx - r.x) / h, -0.45, -r.z / h) };
      }
      break;
    }
    case 'GOAL': {
      const ce = pt - cur.celebrateFrom;
      if (ce > 1.5 && ce < 4.5) {
        const r = inp.referee;
        const h = Math.hypot(r.x, r.z) || 1;
        referee.gesture = { main: dir(-r.x / h, -0.12, -r.z / h) };
      }
      break;
    }
    case 'THROW_IN': {
      const a = attack(cur.side, cur.half);
      const i = onLine(ball.z < 0 ? -1 : 1);
      const l = inp.linesmen[i];
      if (l && pt < cur.kickT && e < 3 && Math.abs(l.x - ball.x) < 35) flagCue(i, dir(a, 1, 0));
      if (e < 1.8 && pt < cur.kickT) referee.gesture = { main: dir(a, 0.35, 0) };
      break;
    }
    case 'CORNER': {
      const cx = Math.sign(ball.x || 1);
      const i = onLine(ball.z < 0 ? -1 : 1);
      const l = inp.linesmen[i];
      if (l && pt < cur.kickT && forEnd(cx) === i) flagCue(i, dir(cx * 0.6, -1, 0), cx * 50.5);
      if (e < 2.5 && pt < cur.kickT) {
        const r = inp.referee;
        const h = Math.hypot(cx * 52.5 - r.x, ball.z - r.z) || 1;
        referee.gesture = { main: dir((cx * 52.5 - r.x) / h, 0.9, (ball.z - r.z) / h) };
      }
      break;
    }
    case 'GOAL_KICK': {
      const gx = Math.sign(ball.x || 1);
      const i = forEnd(gx);
      const l = inp.linesmen[i];
      if (l && pt < cur.kickT) flagCue(i, dir(0, 0.05, l.z < 0 ? 1 : -1), gx * 47);
      if (e < 2.5 && pt < cur.kickT) {
        const r = inp.referee;
        const h = Math.hypot(gx * 49 - r.x, -r.z) || 1;
        referee.gesture = { main: dir((gx * 49 - r.x) / h, -0.25, -r.z / h) };
      }
      break;
    }
    case 'KICKOFF': {
      if (pt > cur.kickT - 0.7 && pt < cur.kickT + 0.15) referee.gesture = { main: MOUTH };
      break;
    }
    case 'HALF_TIME':
    case 'FULL_TIME': {
      if (e < 2.5) referee.gesture = { main: UP, off: e < 1.2 ? MOUTH : null, side: 'Right' };
      break;
    }
  }
  return { referee, linesmen };
}
