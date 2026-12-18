// The office wall TV left on (playtest 18 Dec, brief §5): Meridian Sports News, channel 1, playing in the room
// whenever the coach isn't using the set. The save's own news rotates through the main story (8 s each), the top
// five sits at the right, and a ticker of the latest results runs along the bottom. Drawn on a canvas laid on
// office.glb's screen_tv (officeModel.ts), redrawn a few times a second while the office is drawn.
import type { Club, GameState } from '../core/types';

export const TV_W = 1024;
export const TV_H = 577; // 2.2 x 1.24 m

const COND = '"Barlow Condensed", "Arial Narrow", sans-serif';
const SANS = 'Inter, "Segoe UI", Arial, sans-serif';

interface Feed {
  stories: { headline: string; body: string; matchday: number }[];
  table: { pos: number; name: string; pts: number; me: boolean }[];
  ticker: string;
  primary: string;
  secondary: string;
}

/** What the feed shows for this save (cheap to keep; rebuilt when the state changes). */
export function tvFeed(gs: GameState, club: Club): Feed {
  const news = [...gs.news].reverse().slice(0, 6);
  const stories = news.length
    ? news.map((n) => ({ headline: n.headline, body: n.body, matchday: n.matchday }))
    : [{ headline: `${club.name} prepare for the new season`, body: '', matchday: gs.matchday }];
  const table = gs.table.slice(0, 5).map((r, i) => ({
    pos: i + 1,
    name: gs.clubs[r.clubId]?.name ?? r.clubId,
    pts: r.pts,
    me: r.clubId === club.id,
  }));
  const played = gs.fixtures.filter((f) => f.result).sort((a, b) => b.matchday - a.matchday);
  const lastMd = played[0]?.matchday;
  const results = played
    .filter((f) => f.matchday === lastMd)
    .map((f) => `${gs.clubs[f.homeId]?.code ?? ''} ${f.result!.homeGoals}–${f.result!.awayGoals} ${gs.clubs[f.awayId]?.code ?? ''}`);
  const ticker =
    (lastMd ? `MATCHDAY ${lastMd} RESULTS   ·   ${results.join('   ·   ')}   ·   ` : '') +
    news
      .slice(0, 4)
      .map((n) => n.headline.toUpperCase())
      .join('   ·   ');
  return { stories, table, ticker, primary: club.colors.primary, secondary: club.colors.secondary };
}

function wrap(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number, lh: number, max: number) {
  const words = text.split(/\s+/);
  let line = '';
  let n = 0;
  for (const w of words) {
    const t = line ? `${line} ${w}` : w;
    if (ctx.measureText(t).width > maxW && line) {
      if (n === max - 1) {
        ctx.fillText(`${line}…`, x, y + n * lh);
        return;
      }
      ctx.fillText(line, x, y + n * lh);
      n++;
      line = w;
    } else line = t;
  }
  if (line) ctx.fillText(line, x, y + n * lh);
}

/** One frame of the broadcast at time t (s). */
export function paintTv(ctx: CanvasRenderingContext2D, feed: Feed, t: number) {
  const W = TV_W;
  const H = TV_H;
  // Studio backdrop: deep navy with a soft light pool and a slow sweep.
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#08142a');
  bg.addColorStop(1, '#0d2348');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  const sweepX = ((t * 40) % (W * 1.6)) - W * 0.3;
  const sw = ctx.createLinearGradient(sweepX - 160, 0, sweepX + 160, 0);
  sw.addColorStop(0, 'rgba(120,170,255,0)');
  sw.addColorStop(0.5, 'rgba(120,170,255,0.07)');
  sw.addColorStop(1, 'rgba(120,170,255,0)');
  ctx.fillStyle = sw;
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(255,255,255,0.04)';
  ctx.lineWidth = 1;
  for (let x = 0; x < W; x += 48) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x - 120, H);
    ctx.stroke();
  }

  // Channel bug and LIVE.
  ctx.fillStyle = '#ffffff';
  ctx.font = `800 26px ${COND}`;
  ctx.fillText('MERIDIAN SPORTS', 34, 50);
  ctx.fillStyle = feed.secondary;
  ctx.fillRect(34, 58, 186, 3);
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = `600 16px ${COND}`;
  ctx.fillText('NEWS · CH 1', 34, 80);
  const blink = Math.sin(t * 4) > -0.3;
  ctx.fillStyle = '#d7262e';
  ctx.fillRect(W - 112, 30, 78, 28);
  ctx.fillStyle = '#fff';
  ctx.font = `800 18px ${COND}`;
  ctx.fillText('LIVE', W - 86, 51);
  if (blink) {
    ctx.beginPath();
    ctx.arc(W - 98, 44, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  // The main story, rotating.
  const n = feed.stories.length;
  const idx = Math.floor(t / 8) % n;
  const s = feed.stories[idx] ?? feed.stories[0]!;
  const phase = (t % 8) / 8;
  const fade = Math.min(1, phase * 10, (1 - phase) * 10);
  ctx.save();
  ctx.globalAlpha = fade;
  ctx.fillStyle = feed.secondary;
  ctx.fillRect(34, 128, 8, 214);
  ctx.fillStyle = feed.secondary;
  ctx.font = `700 18px ${COND}`;
  ctx.fillText(`LEAGUE NEWS · MATCHDAY ${s.matchday}`, 60, 146);
  ctx.fillStyle = '#ffffff';
  ctx.font = `800 46px ${COND}`;
  wrap(ctx, s.headline.toUpperCase(), 60, 196, 600, 48, 3);
  ctx.fillStyle = 'rgba(225,232,245,0.82)';
  ctx.font = `400 19px ${SANS}`;
  if (s.body) wrap(ctx, s.body, 60, 360, 600, 26, 3);
  ctx.restore();
  // Story dots.
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = i === idx ? '#ffffff' : 'rgba(255,255,255,0.25)';
    ctx.fillRect(60 + i * 22, 448, 14, 4);
  }

  // Top five.
  const tx = 714;
  ctx.fillStyle = 'rgba(4,10,22,0.6)';
  ctx.fillRect(tx, 118, 276, 300);
  ctx.fillStyle = '#ffffff';
  ctx.font = `800 20px ${COND}`;
  ctx.fillText('THE TABLE', tx + 18, 148);
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  ctx.font = `600 15px ${COND}`;
  ctx.fillText('PTS', tx + 236, 148);
  feed.table.forEach((r, i) => {
    const y = 192 + i * 46;
    if (r.me) {
      ctx.fillStyle = feed.secondary;
      ctx.globalAlpha = 0.28;
      ctx.fillRect(tx + 8, y - 30, 260, 42);
      ctx.globalAlpha = 1;
    }
    ctx.fillStyle = r.me ? '#ffffff' : 'rgba(230,236,246,0.86)';
    ctx.font = `${r.me ? 800 : 600} 22px ${COND}`;
    ctx.fillText(String(r.pos), tx + 18, y);
    let name = r.name.toUpperCase();
    while (ctx.measureText(name).width > 170 && name.length > 4) name = name.slice(0, -1);
    ctx.fillText(name, tx + 46, y);
    ctx.textAlign = 'right';
    ctx.fillText(String(r.pts), tx + 258, y);
    ctx.textAlign = 'left';
  });

  // Ticker.
  const ty = H - 62;
  ctx.fillStyle = feed.secondary;
  ctx.fillRect(0, ty, 150, 44);
  ctx.fillStyle = '#0b1424';
  ctx.font = `800 20px ${COND}`;
  ctx.fillText('LATEST', 38, ty + 30);
  ctx.fillStyle = 'rgba(4,10,22,0.86)';
  ctx.fillRect(150, ty, W - 150, 44);
  ctx.save();
  ctx.beginPath();
  ctx.rect(150, ty, W - 150, 44);
  ctx.clip();
  ctx.fillStyle = '#ffffff';
  ctx.font = `600 20px ${COND}`;
  const text = feed.ticker + '   ·   ';
  const tw = Math.max(1, ctx.measureText(text).width);
  const off = (t * 70) % tw;
  for (let x = 170 - off; x < W; x += tw) ctx.fillText(text, x, ty + 30);
  ctx.restore();
}
