// The office cork board by the door (playtest 18 Dec, brief §5, "Office Notice Corkboard"): what needs the manager's
// eye pinned where he sees it. Drawn from the save on a transparent canvas laid over the cork (officeModel.ts):
// a card for each of our fixtures (opponent, venue, score, a W/D/L sticker once played), and the urgent notes:
// the physio's list (overload when three or more are out), the league office on bans and players one booking
// from a ban, and a brief on the next opponent. Nothing invented: every line is the save's.
import type { Club, GameState, Player } from '../core/types';
import { nextFixture } from './corridorBoards';
import { BALANCE } from '../config/balance';

const COND = '"Barlow Condensed", "Arial Narrow", sans-serif';
const HAND = '"Segoe Print", "Bradley Hand", "Comic Sans MS", cursive';
const TYPE = '"Courier New", Courier, monospace';
export const CORK_W = 1600;
export const CORK_H = 1008;

/** Bookings that bring a ban (the accumulation resets after each ban). */
const BAN_AT = BALANCE.discipline.yellowSuspensionCount;

function pin(ctx: CanvasRenderingContext2D, x: number, y: number, colour: string) {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 5;
  ctx.shadowOffsetX = 3;
  ctx.shadowOffsetY = 4;
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.arc(x, y, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath();
  ctx.arc(x - 3.5, y - 3.5, 3.6, 0, Math.PI * 2);
  ctx.fill();
}

/** A sheet pinned at its top, turned by rot about its centre; draw() runs in the sheet's own frame (0,0 top-left). */
function sheet(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  rot: number,
  fill: string,
  pinColour: string,
  draw: () => void,
) {
  ctx.save();
  ctx.translate(x + w / 2, y + h / 2);
  ctx.rotate(rot);
  ctx.translate(-w / 2, -h / 2);
  ctx.save();
  ctx.shadowColor = 'rgba(20,10,0,0.42)';
  ctx.shadowBlur = 12;
  ctx.shadowOffsetX = 5;
  ctx.shadowOffsetY = 7;
  ctx.fillStyle = fill;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
  // A faint curl at the bottom corners and a darker top edge where the pin pulls it.
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, 'rgba(0,0,0,0.06)');
  g.addColorStop(0.12, 'rgba(0,0,0,0)');
  g.addColorStop(0.9, 'rgba(0,0,0,0)');
  g.addColorStop(1, 'rgba(0,0,0,0.07)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  draw();
  pin(ctx, w / 2, 16, pinColour);
  ctx.restore();
}

function lines(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number, lh: number, max = 9) {
  const words = text.split(/\s+/);
  let line = '';
  let n = 0;
  for (const w of words) {
    const t = line ? `${line} ${w}` : w;
    if (ctx.measureText(t).width > maxW && line) {
      ctx.fillText(line, x, y + n * lh);
      n++;
      line = w;
      if (n >= max) return n;
    } else line = t;
  }
  if (line) ctx.fillText(line, x, y + n * lh);
  return n + 1;
}

const surname = (p: Player) => p.knownAs ?? p.lastName;

/** The board's picture for this save, or the same canvas redrawn. */
export function paintCorkboard(c: HTMLCanvasElement, gs: GameState, club: Club) {
  c.width = CORK_W;
  c.height = CORK_H;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, CORK_W, CORK_H);
  ctx.textBaseline = 'alphabetic';

  // --- Results: a card per fixture, in order, a sticker once it's played -----------------------------------
  const mine = gs.fixtures
    .filter((f) => f.homeId === club.id || f.awayId === club.id)
    .sort((a, b) => a.matchday - b.matchday)
    .slice(0, 24);
  sheet(ctx, 52, 34, 300, 74, -0.015, '#f4efe2', '#2f6fd6', () => {
    ctx.fillStyle = '#1d2632';
    ctx.font = `700 40px ${COND}`;
    ctx.fillText(`${club.code} RESULTS`, 26, 58);
  });
  const cols = 4;
  const cw = 192;
  const ch = 136;
  mine.forEach((f, i) => {
    const r = Math.floor(i / cols);
    const k = i % cols;
    const x = 44 + k * (cw + 16);
    const y = 136 + r * (ch + 16);
    if (y + ch > CORK_H - 10) return;
    const home = f.homeId === club.id;
    const opp = gs.clubs[home ? f.awayId : f.homeId];
    const rot = (((i * 37) % 7) - 3) * 0.006;
    sheet(ctx, x, y, cw, ch, rot, '#fbf8f0', '#c8312b', () => {
      ctx.fillStyle = '#6a6458';
      ctx.font = `600 21px ${COND}`;
      ctx.fillText(`MD ${f.matchday} · ${home ? 'HOME' : 'AWAY'}`, 14, 50);
      ctx.fillStyle = '#1d2632';
      ctx.font = `700 42px ${COND}`;
      ctx.fillText(opp?.code ?? '???', 14, 98);
      if (f.result) {
        const us = home ? f.result.homeGoals : f.result.awayGoals;
        const them = home ? f.result.awayGoals : f.result.homeGoals;
        const o = us > them ? 'W' : us === them ? 'D' : 'L';
        ctx.font = `700 34px ${COND}`;
        ctx.fillText(`${us}–${them}`, 14, 128 - 2);
        ctx.fillStyle = o === 'W' ? '#2f8f46' : o === 'D' ? '#d9a21b' : '#c8312b';
        ctx.beginPath();
        ctx.arc(cw - 36, ch - 44, 24, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.font = `800 28px ${COND}`;
        ctx.textAlign = 'center';
        ctx.fillText(o, cw - 36, ch - 34);
        ctx.textAlign = 'left';
      } else {
        ctx.strokeStyle = 'rgba(29,38,50,0.25)';
        ctx.lineWidth = 2;
        ctx.strokeRect(14, 104, 64, 24);
      }
    });
  });

  // --- The urgent notes, right ------------------------------------------------------------------------------
  const squad = Object.values(gs.players).filter((p) => p.clubId === club.id);
  const injured = squad
    .filter((p) => p.injury)
    .sort((a, b) => (b.injury!.matchdaysOut ?? 0) - (a.injury!.matchdaysOut ?? 0));
  const banned = squad.filter((p) => p.suspendedMatches > 0);
  const onEdge = squad.filter((p) => p.suspendedMatches === 0 && p.yellowAccumulation === BAN_AT - 1);
  const X = 880;

  // Physio: a yellow sticky in the physio's hand.
  const overload = injured.length >= 3;
  sheet(ctx, X, 50, 300, 360, 0.03, '#f7e27a', '#1f7a3c', () => {
    ctx.fillStyle = '#2a2a22';
    ctx.font = `700 30px ${HAND}`;
    ctx.fillText('Physio room', 22, 72);
    ctx.strokeStyle = '#2a2a22';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(22, 82);
    ctx.lineTo(210, 84);
    ctx.stroke();
    ctx.font = `400 24px ${HAND}`;
    if (injured.length === 0) {
      ctx.fillText('All fit.', 22, 130);
      ctx.fillText('Touch wood.', 22, 164);
    } else {
      injured.slice(0, 6).forEach((p, i) => {
        const out = p.injury!.matchdaysOut;
        ctx.fillText(`${surname(p)}`, 22, 128 + i * 32);
        ctx.textAlign = 'right';
        ctx.fillText(out > 0 ? `${out} wk` : 'back', 280, 128 + i * 32);
        ctx.textAlign = 'left';
      });
    }
    if (overload) {
      ctx.save();
      ctx.translate(150, 318);
      ctx.rotate(-0.12);
      ctx.strokeStyle = '#c8312b';
      ctx.fillStyle = '#c8312b';
      ctx.lineWidth = 4;
      ctx.strokeRect(-104, -30, 208, 46);
      ctx.font = `800 30px ${COND}`;
      ctx.textAlign = 'center';
      ctx.fillText('OVERLOAD', 0, 4);
      ctx.restore();
    }
  });

  // League office: a typed letter on discipline.
  sheet(ctx, X + 332, 64, 340, 480, -0.025, '#ffffff', '#c8312b', () => {
    ctx.fillStyle = '#7a1d1d';
    ctx.font = `700 24px ${COND}`;
    ctx.fillText('MERIDIAN LEAGUE · DISCIPLINE', 20, 58);
    ctx.fillStyle = '#c8312b';
    ctx.fillRect(20, 68, 300, 3);
    ctx.fillStyle = '#222';
    ctx.font = `400 21px ${TYPE}`;
    let y = 108;
    const say = (t: string) => {
      const n = lines(ctx, t, 20, y, 300, 26, 4);
      y += n * 26 + 12;
    };
    if (banned.length === 0 && onEdge.length === 0) say('No cases pending against the club this week.');
    for (const p of banned.slice(0, 3))
      say(`${surname(p).toUpperCase()}: suspended, ${p.suspendedMatches} match${p.suspendedMatches > 1 ? 'es' : ''}.`);
    for (const p of onEdge.slice(0, 3)) say(`${surname(p).toUpperCase()}: ${BAN_AT - 1} cautions. One more is a ban.`);
    ctx.fillStyle = '#555';
    ctx.font = `italic 400 19px ${TYPE}`;
    ctx.fillText('— League office', 20, 450);
  });

  // The next opponent: a brief on a lined index card.
  const f = nextFixture(gs);
  if (f) {
    const home = f.homeId === club.id;
    const opp = gs.clubs[home ? f.awayId : f.homeId];
    const pos = gs.table.findIndex((r) => r.clubId === opp?.id) + 1;
    const row = gs.table.find((r) => r.clubId === opp?.id);
    sheet(ctx, X + 20, 590, 460, 330, 0.018, '#fdfcf7', '#2f6fd6', () => {
      ctx.strokeStyle = 'rgba(60,110,200,0.25)';
      ctx.lineWidth = 1.5;
      for (let ly = 98; ly < 320; ly += 40) {
        ctx.beginPath();
        ctx.moveTo(0, ly);
        ctx.lineTo(460, ly);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(200,50,40,0.35)';
      ctx.beginPath();
      ctx.moveTo(44, 40);
      ctx.lineTo(44, 330);
      ctx.stroke();
      ctx.fillStyle = '#1d2632';
      ctx.font = `700 36px ${COND}`;
      ctx.fillText(`NEXT · MD ${f.matchday} · ${home ? 'HOME' : 'AWAY'}`, 56, 80);
      ctx.font = `400 28px ${HAND}`;
      ctx.fillText(opp?.name ?? '', 56, 130);
      if (row) {
        ctx.fillText(`${pos}${['th', 'st', 'nd', 'rd'][pos % 10 > 3 || [11, 12, 13].includes(pos) ? 0 : pos % 10]} · ${row.pts} pts`, 56, 170);
        ctx.fillText(`Form: ${row.form.slice(-5).join(' ') || 'none yet'}`, 56, 210);
        ctx.fillText(`Scored ${row.gf}, let in ${row.ga}`, 56, 250);
      }
    });
  }

  // Spare pins.
  pin(ctx, CORK_W - 46, CORK_H - 50, '#e7e2d5');
  pin(ctx, 1450, 640, '#2f6fd6');
}
