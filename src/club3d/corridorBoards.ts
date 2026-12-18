// The corridor's walls, drawn from the save (playtest 18 Dec, brief §2, ref 01): the next match poster, the
// noticeboard (the league table and this week), and the honours board. Each is a canvas laid on a surface of
// corridor.glb (screen_poster, screen_noticeboard; the honours board gets its own panel over the oak).
//
// Nothing invented: the honours are what this save has won (monthly awards, a title), and the founding year; an
// empty board says the next line is yours.
import * as THREE from 'three';
import type { Club, Fixture, GameState } from '../core/types';

const SERIF = 'Georgia, "Times New Roman", serif';
const COND = '"Barlow Condensed", "Arial Narrow", sans-serif';

function texOf(c: HTMLCanvasElement, flipY: boolean): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.flipY = flipY;
  t.anisotropy = 4;
  return t;
}

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

/** Our next game: the one being played, else the first without a result. */
export function nextFixture(gs: GameState): Fixture | null {
  const mine = (f: Fixture) => f.homeId === gs.userClubId || f.awayId === gs.userClubId;
  // As the pre-match screen: this matchday's game, else the next one to come.
  const md = gs.matchday === 0 ? 1 : gs.matchday;
  const at = gs.fixtures.find((f) => mine(f) && f.matchday === md && !f.result);
  if (at) return at;
  return (
    gs.fixtures
      .filter((f) => mine(f) && !f.result && f.matchday > md)
      .sort((a, b) => a.matchday - b.matchday)[0] ?? null
  );
}

const KICKOFF: Record<string, string> = { Afternoon: '15:00', Evening: '17:30', Night: '19:45' };

function shield(ctx: CanvasRenderingContext2D, x: number, y: number, s: number) {
  ctx.beginPath();
  ctx.moveTo(x - s * 0.5, y - s * 0.55);
  ctx.lineTo(x + s * 0.5, y - s * 0.55);
  ctx.lineTo(x + s * 0.5, y + s * 0.05);
  ctx.quadraticCurveTo(x + s * 0.45, y + s * 0.45, x, y + s * 0.65);
  ctx.quadraticCurveTo(x - s * 0.45, y + s * 0.45, x - s * 0.5, y + s * 0.05);
  ctx.closePath();
}

/** Fit a line of text to a width by stepping the font size down. */
function fitText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxW: number,
  size: number,
  font: (px: number) => string,
) {
  let px = size;
  ctx.font = font(px);
  while (px > 10 && ctx.measureText(text).width > maxW) {
    px -= 2;
    ctx.font = font(px);
  }
  ctx.fillText(text, x, y);
}

/** The next home (or away) match poster: a matchday programme cover in the club's colours. */
export function paintPoster(gs: GameState, club: Club, flipY: boolean): THREE.CanvasTexture | null {
  const f = nextFixture(gs);
  const [c, ctx] = canvas(640, 920);
  const { primary, secondary } = club.colors;
  ctx.fillStyle = primary;
  ctx.fillRect(0, 0, 640, 920);
  // A big faint crest behind, and the club stripe down the left.
  ctx.globalAlpha = 0.12;
  ctx.fillStyle = secondary;
  shield(ctx, 400, 420, 520);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.fillRect(0, 0, 22, 920);
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = secondary;
  ctx.font = `700 34px ${COND}`;
  ctx.fillText('MERIDIAN LEAGUE', 60, 90);
  if (!f) {
    ctx.font = `700 92px ${COND}`;
    ctx.fillStyle = '#ffffff';
    ctx.fillText('SEE YOU', 60, 420);
    ctx.fillText('NEXT SEASON', 60, 520);
    return texOf(c, flipY);
  }
  const home = gs.clubs[f.homeId];
  const away = gs.clubs[f.awayId];
  const atHome = f.homeId === club.id;
  ctx.font = `700 150px ${COND}`;
  ctx.fillStyle = '#ffffff';
  ctx.fillText(`MD ${f.matchday}`, 56, 250);
  ctx.fillStyle = secondary;
  ctx.fillRect(60, 285, 120, 8);
  ctx.fillStyle = '#ffffff';
  fitText(ctx, (home?.name ?? '').toUpperCase(), 60, 400, 540, 70, (px) => `700 ${px}px ${COND}`);
  ctx.fillStyle = secondary;
  ctx.font = `italic 44px ${SERIF}`;
  ctx.fillText('versus', 60, 466);
  ctx.fillStyle = '#ffffff';
  fitText(ctx, (away?.name ?? '').toUpperCase(), 60, 548, 540, 70, (px) => `700 ${px}px ${COND}`);
  // The day, the time and the ground in a band at the foot.
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.fillRect(0, 690, 640, 230);
  ctx.fillStyle = secondary;
  ctx.font = `700 54px ${COND}`;
  ctx.fillText(`SATURDAY · ${KICKOFF[f.kickoff] ?? '15:00'}`, 60, 770);
  ctx.fillStyle = '#ffffff';
  ctx.font = `600 34px ${COND}`;
  ctx.fillText((home?.stadium.name ?? '').toUpperCase(), 60, 822);
  ctx.globalAlpha = 0.75;
  ctx.font = `500 26px ${COND}`;
  ctx.fillText(atHome ? 'HOME · GATES OPEN 90 MINUTES BEFORE KICK-OFF' : 'AWAY DAY · TRAVEL WITH THE CLUB', 60, 870);
  ctx.globalAlpha = 1;
  return texOf(c, flipY);
}

/** The noticeboard: the league table pinned on the left, this week's plan and Saturday's team on the right. */
export function paintNotice(gs: GameState, club: Club, flipY: boolean): THREE.CanvasTexture {
  const [c, ctx] = canvas(1440, 940);
  // Cork shows round the papers.
  ctx.fillStyle = '#a7774a';
  ctx.fillRect(0, 0, 1440, 940);
  const paper = (x: number, y: number, w: number, h: number, tilt: number) => {
    ctx.save();
    ctx.translate(x + w / 2, y + h / 2);
    ctx.rotate(tilt);
    ctx.shadowColor = 'rgba(0,0,0,0.35)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 6;
    ctx.fillStyle = '#f6f2e8';
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.restore();
  };
  // League table.
  paper(40, 36, 760, 868, -0.012);
  ctx.save();
  ctx.translate(420, 470);
  ctx.rotate(-0.012);
  ctx.translate(-420, -470);
  ctx.fillStyle = '#1c2530';
  ctx.font = `700 52px ${COND}`;
  ctx.fillText('MERIDIAN LEAGUE', 80, 110);
  ctx.font = `500 26px ${COND}`;
  ctx.fillStyle = '#5b6672';
  ctx.fillText(`AFTER MATCHDAY ${Math.max(0, gs.matchday - (gs.pendingMatch ? 1 : 0))}`, 80, 146);
  const cols = [
    ['', 80],
    ['CLUB', 130],
    ['P', 560],
    ['GD', 630],
    ['PTS', 710],
  ] as const;
  ctx.font = `700 24px ${COND}`;
  for (const [h, x] of cols) ctx.fillText(h, x, 196);
  ctx.fillStyle = '#1c2530';
  ctx.fillRect(80, 206, 680, 3);
  const rows = gs.table.slice(0, 18);
  const rowH = Math.min(38, 660 / Math.max(1, rows.length));
  rows.forEach((r, i) => {
    const y = 240 + i * rowH;
    const me = r.clubId === club.id;
    if (me) {
      ctx.fillStyle = club.colors.secondary;
      ctx.globalAlpha = 0.45;
      ctx.fillRect(74, y - rowH + 9, 692, rowH - 2);
      ctx.globalAlpha = 1;
    }
    ctx.fillStyle = '#1c2530';
    ctx.font = `${me ? 700 : 500} ${Math.round(rowH * 0.7)}px ${COND}`;
    ctx.fillText(String(i + 1), 80, y);
    ctx.fillText((gs.clubs[r.clubId]?.name ?? r.clubId).toUpperCase(), 130, y);
    ctx.fillText(String(r.p), 560, y);
    ctx.fillText(`${r.gd > 0 ? '+' : ''}${r.gd}`, 630, y);
    ctx.fillText(String(r.pts), 710, y);
  });
  ctx.restore();

  // This week.
  paper(850, 60, 540, 520, 0.02);
  ctx.save();
  ctx.translate(1120, 320);
  ctx.rotate(0.02);
  ctx.translate(-1120, -320);
  ctx.fillStyle = '#1c2530';
  ctx.font = `700 48px ${COND}`;
  ctx.fillText('THIS WEEK', 890, 130);
  const f = nextFixture(gs);
  const opp = f ? gs.clubs[f.homeId === club.id ? f.awayId : f.homeId] : null;
  const days: [string, string][] = [
    ['MON', 'Recovery · physio from 09:30'],
    ['WED', 'Training · 14:30, pitch 1'],
    ['FRI', 'Match prep · press 18:00'],
    ['SAT', opp ? `v ${opp.name}${f?.homeId === club.id ? ' (H)' : ' (A)'}` : 'No fixture'],
  ];
  days.forEach(([d, what], i) => {
    const y = 210 + i * 86;
    ctx.fillStyle = club.colors.primary;
    ctx.fillRect(890, y - 40, 92, 54);
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 34px ${COND}`;
    ctx.fillText(d, 902, y);
    ctx.fillStyle = '#1c2530';
    ctx.font = `500 32px ${COND}`;
    fitText(ctx, what, 1000, y, 350, 32, (px) => `500 ${px}px ${COND}`);
  });
  ctx.restore();

  // A handwritten-style note from the kit room.
  paper(900, 640, 440, 240, -0.03);
  ctx.save();
  ctx.translate(1120, 760);
  ctx.rotate(-0.03);
  ctx.translate(-1120, -760);
  ctx.fillStyle = '#26303a';
  ctx.font = `italic 34px ${SERIF}`;
  ctx.fillText('Boots in the drying room', 940, 720);
  ctx.fillText('by Friday please.', 940, 768);
  ctx.font = `italic 28px ${SERIF}`;
  ctx.fillText('— Kit room', 1120, 836);
  ctx.restore();
  // Pins.
  for (const [x, y, col] of [
    [420, 52, '#c0262b'],
    [1120, 74, '#2a55c4'],
    [1120, 652, '#d8a21a'],
  ] as const) {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(x, y, 10, 0, Math.PI * 2);
    ctx.fill();
  }
  return texOf(c, flipY);
}

/** The honours board: gilt lettering on the oak. What this save has won, the founding year, and room to come. */
export function paintHonours(gs: GameState, club: Club, flipY: boolean): THREE.CanvasTexture {
  const [c, ctx] = canvas(1500, 1400);
  // Dark oak with a fine border (the panel covers the board's face).
  const g = ctx.createLinearGradient(0, 0, 0, 1400);
  g.addColorStop(0, '#3b2414');
  g.addColorStop(1, '#2a180c');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 1500, 1400);
  for (let k = 0; k < 40; k++) {
    ctx.fillStyle = `rgba(0,0,0,${0.04 + (k % 3) * 0.02})`;
    ctx.fillRect(0, k * 35 + ((k * 13) % 9), 1500, 2);
  }
  const gold = ctx.createLinearGradient(0, 0, 0, 1400);
  gold.addColorStop(0, '#f3d27a');
  gold.addColorStop(1, '#b8892f');
  ctx.strokeStyle = gold;
  ctx.lineWidth = 6;
  ctx.strokeRect(40, 40, 1420, 1320);
  ctx.lineWidth = 2;
  ctx.strokeRect(58, 58, 1384, 1284);
  ctx.fillStyle = gold;
  ctx.textAlign = 'center';
  ctx.font = `700 92px ${SERIF}`;
  ctx.fillText('CLUB HONOURS', 750, 190);
  ctx.font = `italic 46px ${SERIF}`;
  ctx.fillText(`${club.name} · founded ${club.founded}`, 750, 262);
  ctx.fillRect(560, 296, 380, 3);

  // What this save has won.
  const lines: string[] = [];
  const awards = gs.awards;
  if (awards && gs.table[0]?.clubId === club.id) lines.push('Meridian League Champions');
  if (awards?.managerOfTheSeason === club.id) lines.push(`Manager of the Season · ${gs.managerName}`);
  const nth = ['', 'First', 'Second', 'Third', 'Fourth', 'Fifth'];
  for (const a of gs.monthlyAwards ?? []) {
    const when = `${nth[a.month] ?? ''} monthly award`.trim();
    if (a.motm === club.id) lines.push(`Manager of the Month · ${when}`);
    const p = gs.players[a.potm];
    if (a.potmClub === club.id && p) lines.push(`Player of the Month · ${p.lastName} · ${when}`);
  }
  ctx.font = `500 54px ${SERIF}`;
  if (lines.length === 0) {
    ctx.globalAlpha = 0.7;
    ctx.font = `italic 68px ${SERIF}`;
    ctx.fillText('The next line is yours.', 750, 700);
    ctx.globalAlpha = 1;
  } else {
    lines.slice(0, 12).forEach((l, i) => fitText(ctx, l, 750, 400 + i * 78, 1240, 54, (px) => `500 ${px}px ${SERIF}`));
  }
  ctx.font = `500 34px ${SERIF}`;
  ctx.globalAlpha = 0.8;
  ctx.fillText(`Manager: ${gs.managerName}`, 750, 1290);
  ctx.globalAlpha = 1;
  ctx.textAlign = 'left';
  return texOf(c, flipY);
}
