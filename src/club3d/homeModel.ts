// Manager's Coastal Cottage interior (docs/design/town/CONCEPT-HOUSE-TOWN-DRIVING.md):
// Loads models/town/home.glb, paints The Local Gazette morning newspaper, live living-room TV league table,
// framed club crest above the fireplace, and the Port Calloway harbour skyline outside the south bay window.
import * as THREE from 'three';
import { GlbRoomModel, BEAT_LIGHT, clubColors } from './roomModel';
import { generateCrestSvg, CLUB_EMBLEMS } from '../assets/procedural/crest';
import type { GameState } from '../core/types';
import type { TimeOfDayBeat } from './types';

function makeCanvasMat(
  w: number,
  h: number,
  draw: (g: CanvasRenderingContext2D, w: number, h: number) => void,
  emissive = 0.25,
  roughness = 0.45,
): THREE.MeshStandardMaterial {
  if (typeof document === 'undefined') return new THREE.MeshStandardMaterial({ color: '#18202c', roughness });
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  draw(g, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = false; // glTF plane UVs
  return new THREE.MeshStandardMaterial({
    map: tex,
    emissiveMap: tex,
    emissive: new THREE.Color('#ffffff'),
    emissiveIntensity: emissive,
    roughness,
    metalness: 0.05,
  });
}

export class HomeModel extends GlbRoomModel {
  private gs: GameState | null = null;
  private coachPos = new THREE.Vector3(0, 0, 0.8);
  private frontDoorAngle = 0;
  private fireT = 0;
  private fireLight: THREE.PointLight | null = null;
  private windowMat: THREE.MeshBasicMaterial | null = null;

  constructor(group: THREE.Group) {
    super(group, {
      url: 'models/town/home.glb',
      position: [0, 0, 0],
      rotationY: 0,
      lights: [
        {
          match: /^light_home_[01]$/,
          kind: 'point',
          color: '#ffd9a8',
          distance: 10,
          intensity: { day: 18, night: 42 },
          glow: { day: 2.5, night: 8 },
        },
        {
          match: /^light_home_hall$/,
          kind: 'point',
          color: '#ffe0b8',
          distance: 8,
          intensity: { day: 12, night: 28 },
          glow: { day: 2, night: 7 },
        },
        {
          match: /^light_home_lamp$/,
          kind: 'point',
          color: '#ffca82',
          distance: 6,
          intensity: { day: 6, night: 26 },
          glow: { day: 1.5, night: 8 },
        },
        {
          match: /^light_fire$/,
          kind: 'point',
          color: '#ff8a3a',
          distance: 6,
          intensity: { day: 4, night: 22 },
          glow: { day: 2, night: 7 },
        },
      ],
      ambient: {
        day: { color: '#dde8f5', intensity: 1.05 },
        night: { color: '#6b7aa0', intensity: 0.48 },
      },
    });
  }

  public setCoachPosition(p: THREE.Vector3) {
    this.coachPos.copy(p);
  }

  protected override onLoaded() {
    this.group.traverse((o) => {
      const l = o as THREE.PointLight;
      if (l.isPointLight && o.position.x < -3.0 && o.position.y < 0.8) {
        this.fireLight = l;
      }
    });
    this.drawSurfaces();
    this.drawHarbourWindow(this.beat ?? 'monday_morning');
  }

  public override applyState(gs: GameState) {
    this.gs = gs;
    this.drawSurfaces();
  }

  protected override applyBeat(beat: TimeOfDayBeat, force = false) {
    super.applyBeat(beat, force);
    this.drawHarbourWindow(beat);
  }

  public override update(dt: number, beat: TimeOfDayBeat) {
    super.update(dt, beat);
    // Subtle cosy fireplace ember flicker
    this.fireT += dt;
    if (this.fireLight) {
      const base = BEAT_LIGHT[beat] === 'night' ? 22 : 5;
      this.fireLight.intensity = base * (0.88 + 0.12 * Math.sin(this.fireT * 7.3) * Math.cos(this.fireT * 4.1));
    }
    // Proximity front door swing as the coach walks toward the driveway
    const d = Math.hypot(this.coachPos.x - 0, this.coachPos.z - 3.9);
    const want = d < 1.9 ? -1.15 : 0;
    this.frontDoorAngle += (want - this.frontDoorAngle) * (1 - Math.exp(-6 * dt));
    const door = this.byName.get('door_home_front');
    if (door) door.rotation.y = this.frontDoorAngle;
  }

  private drawHarbourWindow(beat: TimeOfDayBeat) {
    if (!this.model || typeof document === 'undefined') return;
    const mesh = this.byName.get('window_view') as THREE.Mesh | undefined;
    if (!mesh?.isMesh) return;
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 220;
    const g = c.getContext('2d')!;
    const grad = g.createLinearGradient(0, 0, 0, 150);
    if (beat === 'matchday') {
      grad.addColorStop(0, '#0a1226');
      grad.addColorStop(1, '#1c2b48');
    } else if (beat === 'friday_evening') {
      grad.addColorStop(0, '#182138');
      grad.addColorStop(1, '#4c3e4f');
    } else if (beat === 'wednesday_afternoon') {
      grad.addColorStop(0, '#8fb8df');
      grad.addColorStop(1, '#f0d4b0');
    } else {
      grad.addColorStop(0, '#9db4cc');
      grad.addColorStop(1, '#dbe4ec');
    }
    g.fillStyle = grad;
    g.fillRect(0, 0, 512, 150);
    // Coastal sea horizon
    g.fillStyle = BEAT_LIGHT[beat] === 'night' ? '#091525' : '#2e526b';
    g.fillRect(0, 150, 512, 70);
    // Distant terraced roofs & harbour cranes
    g.fillStyle = BEAT_LIGHT[beat] === 'night' ? '#121822' : '#4a4340';
    for (let x = 10; x < 490; x += 48) {
      const h = 24 + ((x * 17) % 28);
      g.fillRect(x, 150 - h, 42, h);
    }
    g.strokeStyle = '#9c3c28';
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(110, 150);
    g.lineTo(110, 82);
    g.lineTo(175, 76);
    g.moveTo(390, 150);
    g.lineTo(390, 74);
    g.lineTo(330, 70);
    g.stroke();
    // Floodlight glow on matchnight
    if (beat === 'matchday') {
      const rad = g.createRadialGradient(440, 72, 2, 440, 72, 68);
      rad.addColorStop(0, 'rgba(255,248,225,0.95)');
      rad.addColorStop(1, 'rgba(255,248,225,0)');
      g.fillStyle = rad;
      g.fillRect(360, 0, 152, 150);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.flipY = false;
    this.windowMat?.dispose();
    this.windowMat = new THREE.MeshBasicMaterial({ map: tex });
    mesh.material = this.windowMat;
  }

  private drawSurfaces() {
    if (!this.model) return;
    const gs = this.gs;
    const cc = clubColors();
    const club = gs ? gs.clubs[gs.userClubId] : null;
    const primary = club?.colors.primary ?? cc.primary;
    const secondary = club?.colors.secondary ?? cc.secondary;
    const clubName = (club?.name ?? 'Port Calloway FC').toUpperCase();
    const mgrName = (gs?.managerName ?? 'Gaffer').toUpperCase();

    // 1. Living-Room TV: Live Meridian League Standings & Next Fixture
    const tvMesh = this.byName.get('screen_home_tv') as THREE.Mesh | undefined;
    if (tvMesh?.isMesh) {
      const next = gs?.fixtures
        .filter((f) => !f.result && (f.homeId === gs.userClubId || f.awayId === gs.userClubId))
        .sort((a, b) => a.matchday - b.matchday)[0];
      const oppName = next
        ? (gs?.clubs[next.homeId === gs.userClubId ? next.awayId : next.homeId]?.shortName ?? 'OPP').toUpperCase()
        : 'SEASON PREP';
      const rows = (gs?.table ?? []).slice(0, 6);
      tvMesh.material = makeCanvasMat(
        768,
        432,
        (g, w, h) => {
          g.fillStyle = '#0c1322';
          g.fillRect(0, 0, w, h);
          g.fillStyle = primary;
          g.fillRect(0, 0, w, 66);
          g.fillStyle = secondary;
          g.fillRect(0, 66, w, 6);
          g.fillStyle = '#f8fafc';
          g.font = "800 32px 'Barlow Condensed', sans-serif";
          g.fillText('MERIDIAN SPORT · MORNING BRIEFING', 28, 44);
          g.font = "700 22px 'Barlow Condensed', sans-serif";
          g.fillStyle = '#94a3b8';
          g.fillText(`MD ${gs?.matchday ?? 0}  ·  NEXT: ${clubName} V ${oppName}`, 28, 108);

          // League table preview
          let y = 152;
          g.font = "700 22px 'Inter', sans-serif";
          if (rows.length) {
            rows.forEach((r, idx) => {
              const isUser = r.clubId === gs?.userClubId;
              if (isUser) {
                g.fillStyle = 'rgba(234, 179, 8, 0.22)';
                g.fillRect(22, y - 24, w - 44, 34);
              }
              g.fillStyle = isUser ? '#fde047' : '#e2e8f0';
              const cName = gs?.clubs[r.clubId]?.name ?? r.clubId;
              g.fillText(`${idx + 1}.  ${cName}`, 34, y);
              g.textAlign = 'right';
              g.fillText(`${r.played}P   ${r.points} PTS`, w - 34, y);
              g.textAlign = 'left';
              y += 40;
            });
          } else {
            g.fillStyle = '#e2e8f0';
            g.fillText(`NEW ERA BEGINS AT ${clubName}`, 34, 210);
            g.fillStyle = '#94a3b8';
            g.fillText('HEAD TO THE DRIVEWAY TO COMMUTE TO THE GROUND', 34, 258);
          }
        },
        0.55,
        0.2,
      );
    }

    // 2. The Local Gazette morning newspaper on the breakfast table
    const paperMesh = this.byName.get('screen_home_paper') as THREE.Mesh | undefined;
    if (paperMesh?.isMesh) {
      const latestNews = gs?.news?.[gs.news.length - 1]?.headline ?? `${mgrName} TAKES THE REINS AT ${clubName}`;
      paperMesh.material = makeCanvasMat(
        512,
        384,
        (g, w, h) => {
          g.fillStyle = '#efe7d6';
          g.fillRect(0, 0, w, h);
          g.fillStyle = '#18181b';
          g.fillRect(18, 18, w - 36, 4);
          g.fillRect(18, 72, w - 36, 2);
          g.font = "800 34px 'Georgia', serif";
          g.textAlign = 'center';
          g.fillText('THE LOCAL GAZETTE', w / 2, 56);
          g.font = "800 28px 'Barlow Condensed', sans-serif";
          g.fillText(latestNews.slice(0, 38).toUpperCase(), w / 2, 118);
          // Print columns
          g.fillStyle = '#3f3f46';
          g.textAlign = 'left';
          g.font = "500 16px 'Georgia', serif";
          g.fillText(`PORT CALLOWAY — Fans gathered along`, 24, 162);
          g.fillText(`the harbour ahead of matchday ${Math.max(1, gs?.matchday ?? 1)}.`, 24, 186);
          g.fillText(`Board confidence stands at ${club?.boardConfidence ?? 65}%.`, 24, 216);
          g.fillText(`Supporters mood: ${club?.fanMood ?? 60}/100.`, 24, 240);
          g.fillStyle = primary;
          g.fillRect(300, 148, 186, 130);
          g.fillStyle = '#f8fafc';
          g.font = "700 20px 'Barlow Condensed', sans-serif";
          g.textAlign = 'center';
          g.fillText(clubName.slice(0, 18), 393, 220);
        },
        0.04,
        0.88,
      );
    }

    // 3. Framed Club Crest Portrait over the Fireplace
    const crestMesh = this.byName.get('screen_home_crest') as THREE.Mesh | undefined;
    if (crestMesh?.isMesh && typeof document !== 'undefined') {
      const c = document.createElement('canvas');
      c.width = 512;
      c.height = 360;
      const g = c.getContext('2d')!;
      g.fillStyle = primary;
      g.fillRect(0, 0, 512, 360);
      g.strokeStyle = secondary;
      g.lineWidth = 10;
      g.strokeRect(18, 18, 476, 324);
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.flipY = false;
      crestMesh.material = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.45 });
      if (typeof Image !== 'undefined') {
        const code = (club?.shortName ?? 'PCF').slice(0, 3).toUpperCase();
        const emblem = CLUB_EMBLEMS[club?.id ?? 'c01'] || 'anchor';
        const img = new Image();
        img.onload = () => {
          g.drawImage(img, 160, 48, 192, 208);
          g.fillStyle = '#f4f6fa';
          g.font = "700 34px 'Barlow Condensed', sans-serif";
          g.textAlign = 'center';
          g.fillText(clubName, 256, 312);
          tex.needsUpdate = true;
        };
        img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(generateCrestSvg(code, primary, secondary, emblem));
      }
    }
  }
}
