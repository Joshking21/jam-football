// The tactics table's screen as seen from across the room (SPEC §11.25.3, docs/design/tactics).
// It draws the same board as TacticsScreen.tsx, so when the camera settles over the table and the live board fades
// in on top, nothing jumps. Two kinds of size, as in the live board:
//  - the pitch, lines, labels and arrows are an SVG in board units (1050 x 790): drawn here in board units;
//  - the magnets, names and rating badges are fixed CSS pixels whatever the board's size: drawn here at the live
//    board's scale (setPixelScale), which the table reports while the coach looks down at it.
import * as THREE from 'three';
import { FORMATIONS } from '../../config/formations';
import { getPrimaryOvr, ovrAt } from '../../core/player/ratings';
import type { Club, Player, PlayerId } from '../../core/types';
import { ARROW_BLUE, ARROW_RED, arrowEnd, computeSlotArrows } from '../../config/tacticalArrows';

/** Board units, shared with TacticsScreen.tsx (P, BENCH_Y, BENCH_X0, BENCH_DX, TREAT_X). */
const BW = 1050;
const BH = 790;
const P = { x: 34, y: 24, w: 982, h: 620 };
const BENCH_Y = 728;
const BENCH_X0 = 160;
const BENCH_DX = 86;
const TREAT_X = 966;
const S = 2; // texture pixels per board unit

const BOARD = '#E9ECEA';
const INK = '#1E2A38';
const BLUE = '#1F4FBF';
const RED = '#C42B2B';
const HEAD = "'Barlow Condensed', system-ui, sans-serif";
/** CSS 'line-height: normal' for Barlow Condensed. */
const LINE = 1.2;

/** The live board's magnet columns (TacticsScreen: disc, 2px gap, name; the column is centred on the slot). */
const STARTER = { disc: 44, ring: 2.5, num: 16, name: 12, namePad: 1, nameMax: 84, nameBg: true };
const BENCH = { disc: 36, ring: 2, num: 13, name: 11, namePad: 0, nameMax: 64, nameBg: false };
type Column = typeof STARTER | typeof BENCH;

export class TacticsBoard {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  public texture: THREE.CanvasTexture;
  private last: { club: Club; players: Record<PlayerId, Player> } | null = null;
  /** When physical 3D pawns stand on this board (office screen_table), omit duplicate 2D circles underneath them. */
  public omitPawns = false;
  /** CSS pixels per board unit on the live board. Until the table reports it, guess from the window. */
  private k = typeof window !== 'undefined' ? (0.74 * window.innerHeight) / BH : 0.7;

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = BW * S;
    this.canvas.height = BH * S;
    this.ctx = this.canvas.getContext('2d')!;
    this.redraw();

    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    // glTF UVs have their origin at the top left; a canvas drawn the right way up needs no flip.
    this.texture.flipY = false;
    this.texture.anisotropy = 8;
    this.texture.needsUpdate = true;

    // The board text uses the UI font; redraw once it has loaded so the first frame isn't in the fallback face.
    document.fonts?.ready.then(() => this.redraw());
  }

  /** The live board's width in CSS px / 1050. Redraws only when it really changes. */
  setPixelScale(k: number) {
    if (!(k > 0.05) || Math.abs(k - this.k) / this.k < 0.004) return;
    this.k = k;
    this.redraw();
  }

  update(club: Club, players: Record<PlayerId, Player>) {
    this.last = { club, players };
    this.redraw();
  }

  public setOmitPawns(omit: boolean) {
    if (this.omitPawns === omit) return;
    this.omitPawns = omit;
    this.redraw();
  }

  private redraw() {
    const ctx = this.ctx;
    ctx.setTransform(S, 0, 0, S, 0, 0);
    this.drawSurface();
    this.drawPitch();
    if (this.last) {
      // Team marks and the players' instruction arrows show even under the 3D pawns (only the magnets are skipped).
      const ins = this.last.club.tactics.instructions;
      this.drawInstructionMarks(ins.line, ins.pressing, ins.width, ins.focus, ins.offsideTrap);
      this.drawSlotArrows(this.last.club);
      if (!this.omitPawns) this.drawTeam(this.last.club, this.last.players);
    }
    if (this.texture) this.texture.needsUpdate = true;
  }

  private drawTeam(club: Club, players: Record<PlayerId, Player>) {
    const tactics = club.tactics;

    const { primary, secondary } = club.colors;
    const form = FORMATIONS[tactics.formation];
    form?.slots.forEach((slot) => {
      const player = players[tactics.lineup[slot.slot] as PlayerId];
      const x = P.x + (slot.anchor.x / 105) * P.w;
      const y = P.y + (slot.anchor.y / 68) * P.h;
      let badge: { text: string; color: string } | undefined;
      if (player) {
        const slotOvr = ovrAt(player, slot.position);
        const natural = slotOvr >= getPrimaryOvr(player) - 2;
        badge = {
          text: String(slotOvr),
          color: natural ? '#1E7B3C' : slotOvr >= 65 ? '#B7791F' : RED,
        };
      }
      this.drawColumn(
        x,
        y,
        STARTER,
        primary,
        secondary,
        String(player?.squadNumber ?? slot.slot + 1),
        player ? player.lastName : slot.role,
        INK,
        badge,
      );
    });

    (tactics.bench ?? []).slice(0, 8).forEach((id, i) => {
      const player = players[id];
      this.drawColumn(
        BENCH_X0 + i * BENCH_DX,
        BENCH_Y,
        BENCH,
        primary,
        secondary,
        String(player?.squadNumber ?? `B${i + 1}`),
        player ? player.lastName : `B${i + 1}`,
        INK,
      );
    });

    const injured = Object.values(players).find((p) => p.clubId === club.id && p.injury !== null);
    if (injured) {
      this.ctx.save();
      this.ctx.globalAlpha = 0.65;
      this.drawColumn(
        TREAT_X,
        BENCH_Y,
        BENCH,
        RED,
        '#FFFFFF',
        '+',
        injured.lastName,
        RED,
        undefined,
        false,
      );
      this.ctx.restore();
    }
  }

  /** Each starter's orders as marker strokes (config/tacticalArrows.ts): cobalt attacking, crimson dashed defending. */
  private drawSlotArrows(club: Club) {
    const ctx = this.ctx;
    const t = club.tactics;
    const form = FORMATIONS[t.formation];
    if (!form) return;
    const X = (m: number) => P.x + (m / 105) * P.w;
    const Y = (m: number) => P.y + (m / 68) * P.h;
    form.slots.forEach((slot) => {
      if (!t.lineup[slot.slot]) return;
      const arrows = computeSlotArrows(
        slot.anchor.x,
        slot.anchor.y,
        (t.attInstructions ?? t.playerInstructions)?.[slot.slot],
        t.defInstructions?.[slot.slot],
        (t.attRoles ?? t.roles)?.[slot.slot],
        t.defRoles?.[slot.slot],
      );
      for (const a of arrows) {
        const pts = a.points.map(([x, y]) => [X(x), Y(y)] as [number, number]);
        const color = a.kind === 'att' ? ARROW_BLUE : ARROW_RED;
        ctx.save();
        ctx.strokeStyle = color;
        ctx.fillStyle = color;
        ctx.globalAlpha = a.subtle ? 0.32 : 0.78;
        ctx.lineWidth = a.subtle ? 2.5 : 3.5;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.setLineDash(a.dashed ? [10, 8] : []);
        ctx.beginPath();
        ctx.moveTo(pts[0]![0], pts[0]![1]);
        if (a.curve && pts.length === 3) ctx.quadraticCurveTo(pts[1]![0], pts[1]![1], pts[2]![0], pts[2]![1]);
        else for (const p of pts.slice(1)) ctx.lineTo(p[0], p[1]);
        ctx.stroke();
        ctx.setLineDash([]);
        const e = arrowEnd(a, pts);
        if (a.head === 'arrow') {
          const hl = 14;
          ctx.beginPath();
          ctx.moveTo(e.x, e.y);
          ctx.lineTo(e.x - e.ux * hl - e.uy * hl * 0.55, e.y - e.uy * hl + e.ux * hl * 0.55);
          ctx.lineTo(e.x - e.ux * hl + e.uy * hl * 0.55, e.y - e.uy * hl - e.ux * hl * 0.55);
          ctx.closePath();
          ctx.fill();
        } else if (a.head === 'bar') {
          this.line(e.x - e.uy * 10, e.y + e.ux * 10, e.x + e.uy * 10, e.y - e.ux * 10);
        }
        ctx.restore();
      }
    });
  }

  /** The whiteboard: off-white with a few old marker ghosts, as in the reference. */
  private drawSurface() {
    const ctx = this.ctx;
    ctx.fillStyle = BOARD;
    ctx.fillRect(0, 0, BW, BH);
    const ghost = (x: number, y: number, r: number, a: number) => {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(30,42,56,${a})`);
      g.addColorStop(1, 'rgba(30,42,56,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    };
    ghost(300, 210, 160, 0.035);
    ghost(760, 520, 200, 0.03);
    ghost(620, 140, 90, 0.025);
  }

  /** The live board's pitch SVG, element for element. */
  private drawPitch() {
    const ctx = this.ctx;
    ctx.save();
    ctx.strokeStyle = INK;
    ctx.fillStyle = INK;
    ctx.globalAlpha = 0.35;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    const cx = P.x + P.w / 2;
    const cy = P.y + P.h / 2;

    ctx.strokeRect(P.x, P.y, P.w, P.h);
    this.line(cx, P.y, cx, P.y + P.h);
    ctx.beginPath();
    ctx.arc(cx, cy, P.h * 0.135, 0, Math.PI * 2);
    ctx.stroke();

    const pw = P.w * 0.157;
    const ph = P.h * 0.59;
    const gw = P.w * 0.052;
    const gh = P.h * 0.27;
    ctx.strokeRect(P.x, cy - ph / 2, pw, ph);
    ctx.strokeRect(P.x, cy - gh / 2, gw, gh);
    ctx.strokeRect(P.x + P.w - pw, cy - ph / 2, pw, ph);
    ctx.strokeRect(P.x + P.w - gw, cy - gh / 2, gw, gh);
    // The Ds: SVG arcs of radius 0.135h from (edge, cy ∓ 0.11h), the minor arc bulging away from goal.
    const r = P.h * 0.135;
    const half = P.h * 0.11;
    const d = Math.sqrt(r * r - half * half);
    const a = Math.atan2(half, d);
    ctx.beginPath();
    ctx.arc(P.x + pw - d, cy, r, -a, a);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(P.x + P.w - pw + d, cy, r, Math.PI - a, Math.PI + a);
    ctx.stroke();

    ctx.globalAlpha = 0.4;
    for (const x of [cx, P.x + P.w * 0.105, P.x + P.w * 0.895]) {
      ctx.beginPath();
      ctx.arc(x, cy, 3, 0, Math.PI * 2);
      ctx.fill();
    }

    // Bench divider, BENCH label, treatment-corner divider and INJURED label
    ctx.globalAlpha = 0.25;
    ctx.lineWidth = 2;
    ctx.lineCap = 'butt';
    ctx.setLineDash([4, 8]);
    this.line(P.x, P.y + P.h + 26, P.x + P.w, P.y + P.h + 26);
    ctx.setLineDash([]);
    ctx.globalAlpha = 0.2;
    ctx.lineWidth = 1.5;
    this.line(TREAT_X - 60, P.y + P.h + 32, TREAT_X - 60, BENCH_Y + 28);
    ctx.globalAlpha = 0.55;
    this.text('BENCH', P.x + 8, BENCH_Y + 6, 18, 0.08, INK);
    ctx.globalAlpha = 0.65;
    this.text('INJURED', TREAT_X - 44, P.y + P.h + 20, 16, 0.06, RED);
    ctx.restore();
  }

  /** LINE / PRESS markers and the width and focus arrows (the "with ball" view the live board opens on). */
  private drawInstructionMarks(
    line: string,
    pressing: string,
    width: string,
    focus: string,
    trap: boolean,
  ) {
    const ctx = this.ctx;
    const lineX = line === 'High' ? 0.33 : line === 'Deep' ? 0.16 : 0.24;
    const pressX = pressing === 'High' ? 0.8 : pressing === 'Low' ? 0.52 : 0.65;
    const marker = (x: number, color: string, label: string) => {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = 3;
      ctx.globalAlpha = 0.65;
      ctx.setLineDash([12, 10]);
      this.line(x, P.y + 16, x, P.y + P.h - 16);
      ctx.restore();
      this.text(label, x + 10, P.y + 36, 18, 0.06, color);
    };
    marker(Math.round(P.x + lineX * P.w), BLUE, trap ? 'LINE · TRAP' : 'LINE');
    marker(Math.round(P.x + pressX * P.w), RED, 'PRESS');

    const arrows = (paths: number[][], alpha: number) => {
      ctx.save();
      ctx.strokeStyle = BLUE;
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.globalAlpha = alpha;
      for (const [x1, y1, x2, y2, h1x, h1y, h2x, h2y] of paths) {
        ctx.beginPath();
        ctx.moveTo(x1!, y1!);
        ctx.lineTo(x2!, y2!);
        ctx.moveTo(h1x!, h1y!);
        ctx.lineTo(x2!, y2!);
        ctx.lineTo(h2x!, h2y!);
        ctx.stroke();
      }
      ctx.restore();
    };
    if (width === 'Wide')
      arrows(
        [
          [525, 80, 525, 40, 517, 48, 533, 48],
          [525, 588, 525, 628, 517, 620, 533, 620],
        ],
        0.6,
      );
    if (width === 'Narrow')
      arrows(
        [
          [525, 40, 525, 80, 517, 72, 533, 72],
          [525, 628, 525, 588, 517, 596, 533, 596],
        ],
        0.6,
      );
    const fy = focus === 'Left' ? 120 : focus === 'Centre' ? 334 : focus === 'Right' ? 548 : 0;
    if (fy) arrows([[720, fy, 860, fy, 850, fy - 8, 850, fy + 8]], 0.7);
  }

  /**
   * One magnet column as the live board lays it out: disc, 2px gap, name, the whole column centred on (x, y).
   * Sizes are CSS px, converted to board units with the live scale.
   */
  private drawColumn(
    x: number,
    y: number,
    c: Column,
    fill: string,
    rim: string,
    num: string,
    name: string,
    nameColor: string,
    badge?: { text: string; color: string },
    shadow = true,
  ) {
    const ctx = this.ctx;
    const u = 1 / this.k; // board units per CSS px
    const nameH = c.name * LINE + 2 * c.namePad;
    const colH = c.disc + 2 + nameH;
    const discY = y + (-colH / 2 + c.disc / 2) * u;
    const nameY = y + (colH / 2 - nameH / 2) * u;
    const R = (c.disc / 2) * u;

    ctx.save();
    if (shadow) {
      ctx.shadowColor = 'rgba(0,0,0,0.25)';
      ctx.shadowBlur = 5 * S;
      ctx.shadowOffsetY = 2 * S;
    }
    ctx.beginPath();
    ctx.arc(x, discY, R, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.lineWidth = c.ring * u;
    ctx.strokeStyle = rim;
    ctx.beginPath();
    ctx.arc(x, discY, R - (c.ring / 2) * u, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = rim;
    ctx.font = `700 ${c.num * u}px ${HEAD}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(num, x, discY + 0.5 * u);
    ctx.restore();

    // Name, ellipsised at the live board's max width
    ctx.save();
    ctx.font = `600 ${c.name * u}px ${HEAD}`;
    if ('letterSpacing' in ctx && c.nameBg) ctx.letterSpacing = `${0.02 * c.name * u}px`;
    let t = name;
    const max = c.nameMax * u;
    if (ctx.measureText(t).width > max) {
      while (t.length > 1 && ctx.measureText(t + '…').width > max) t = t.slice(0, -1);
      t += '…';
    }
    if (c.nameBg) {
      const w = ctx.measureText(t).width + 8 * u;
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath();
      ctx.roundRect(x - w / 2, nameY - (nameH / 2) * u, w, nameH * u, 2 * u);
      ctx.fill();
    }
    ctx.fillStyle = nameColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(t, x, nameY + 0.5 * u);
    ctx.restore();

    // Rating badge: top -6px, right -10px of the disc's padding box (inside the ring)
    if (badge) {
      ctx.save();
      ctx.font = `700 ${11 * u}px ${HEAD}`;
      const bw = ctx.measureText(badge.text).width + 8 * u;
      const bh = 13 * u;
      const right = x + R + (10 - c.ring) * u;
      const top = discY - R + (c.ring - 6) * u;
      ctx.shadowColor = 'rgba(0,0,0,0.3)';
      ctx.shadowBlur = 3 * S;
      ctx.shadowOffsetY = 1 * S;
      ctx.fillStyle = badge.color;
      ctx.beginPath();
      ctx.roundRect(right - bw, top, bw, bh, 2 * u);
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(badge.text, right - bw / 2, top + bh / 2 + 0.5 * u);
      ctx.restore();
    }
  }

  private line(x1: number, y1: number, x2: number, y2: number) {
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }

  /** SVG-style text: left aligned on its baseline, with letter spacing in em. */
  private text(s: string, x: number, y: number, size: number, spacingEm: number, color: string) {
    const ctx = this.ctx;
    ctx.save();
    ctx.font = `700 ${size}px ${HEAD}`;
    if ('letterSpacing' in ctx) ctx.letterSpacing = `${spacingEm * size}px`;
    ctx.fillStyle = color;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(s, x, y);
    ctx.restore();
  }

  dispose() {
    this.texture.dispose();
  }
}
