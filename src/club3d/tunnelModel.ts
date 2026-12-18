// The players' tunnel and the pitch at its mouth (docs/design/tunnel/README.md): tunnel.glb from
// tools/blender/build_tunnel.py, built in world coordinates. The tunnel leaves the corridor's arch (x 9..12, z 1.5)
// and slopes down to the mouth (z 26); the pitch's near touchline is at z 29.
import * as THREE from 'three';
import { GlbRoomModel } from './roomModel';
import type { GameState, Player } from '../core/types';
import type { Club } from '../core/types';
import type { TimeOfDayBeat } from './types';
import { BEAT_LIGHT } from './roomModel';
import { LightPool } from './lightPool';
import { createStadium, type StadiumBundle } from '../render3d/stadium';
import { createPitch, type PitchMeshBundle } from '../render3d/pitch';
import { createGoals, type GoalsBundle } from '../render3d/goals';
import { createCrowd, type CrowdBundle } from '../render3d/crowd';
import { TunnelCover } from './tunnelCover';
import { createDugouts, type DugoutsBundle } from '../render3d/dugouts';
import { createTunnelLineup, type TunnelLineup } from './tunnelLineup';
import { loadModelAsset, cloneModelScene } from '../render3d/modelLoader';
import { createContactShadow, pickNativeClip } from './rigUtil';

/** The match stadium is laid out round the centre spot; in the club world the centre spot is here (pitch level). */
export const PITCH_CENTRE = new THREE.Vector3(10.5, -0.6, 63);

/** The sky over the ground by time of day (the same as the grounds outside: groundsModel.ts). */
export const SKY: Record<TimeOfDayBeat, string> = {
  monday_morning: '#b9c6d6',
  wednesday_afternoon: '#e7c9a3',
  friday_evening: '#1b2438',
  matchday: '#0d1424',
};

/** The model's own concertina hoops and dugout glass and seats (tools/blender/build_tunnel.py), by material. */
const OLD_PARTS = /^(Concertina|DugoutGlass|DugoutSeat)$/;
/** Where the model's old dugouts' concrete back walls stand (world): 6 x 2 m at x 10.5 +- 9, z 27.6. */
const OLD_DUGOUT_BACKS = [-9, 9].map(
  (dx) => new THREE.Box3(new THREE.Vector3(10.5 + dx - 3.1, -0.7, 27.45), new THREE.Vector3(10.5 + dx + 3.1, 1.5, 27.75)),
);

/** Drop the triangles of a mesh that lie wholly inside any of the boxes (world space). */
function cutOut(mesh: THREE.Mesh, boxes: THREE.Box3[]) {
  const g = mesh.geometry as THREE.BufferGeometry;
  const pos = g.getAttribute('position');
  if (!pos || !g.index) return;
  mesh.updateWorldMatrix(true, false);
  const inside = new Uint8Array(pos.count);
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
    inside[i] = boxes.some((b) => b.containsPoint(v)) ? 1 : 0;
  }
  const src = g.index.array;
  const keep: number[] = [];
  for (let t = 0; t < src.length; t += 3) {
    const a = src[t]!, b = src[t + 1]!, c = src[t + 2]!;
    if (!(inside[a] && inside[b] && inside[c])) keep.push(a, b, c);
  }
  if (keep.length !== src.length) g.setIndex(keep);
}

export class TunnelModel extends GlbRoomModel {
  private founded = 1884;
  private floods: THREE.SpotLight[] = [];
  private club: Club | null = null;
  private cover: TunnelCover | null = null;
  /** Counts ground (re)builds: the club's collisions for the tunnel are rebuilt when it changes (the pitch is solid). */
  public groundVersion = 0;
  private ground: {
    group: THREE.Group;
    stadium: StadiumBundle;
    pitch: PitchMeshBundle;
    goals: GoalsBundle;
    crowd: CrowdBundle | null;
    dugouts: DugoutsBundle;
    full: boolean;
  } | null = null;
  private opponent: Club | null = null;
  private awayDay = false;
  private talkDone = false;
  /** Matchday: both teams lined up in the tunnel before kick-off. */
  private lineup: TunnelLineup | null = null;
  /** The coach, in world space (ClubScene sets it each frame): the line-up's heads turn to him. */
  public coachPos: THREE.Vector3 | null = null;
  private coachLocal = new THREE.Vector3();
  private squads: { home: Player[]; away: Player[] } = { home: [], away: [] };
  private sun: THREE.DirectionalLight | null = null;
  private coachZ = 2;
  private stewardMixer: THREE.AnimationMixer | null = null;

  constructor(group: THREE.Group) {
    super(group, {
      url: 'models/tunnel/tunnel.glb',
      position: [0, 0, 0],
      rotationY: 0,
      lights: [
        {
          match: /^light_cage_\d+$/,
          kind: 'point',
          color: '#ffe2bd',
          distance: 6,
          intensity: { day: 7, night: 7 },
          glow: { day: 6, night: 8 },
        },
      ],
      ambient: {
        day: { color: '#dfe7f2', intensity: 0.9 },
        night: { color: '#5a6a8a', intensity: 0.35 },
      },
    });
  }

  /** The upper tiers of the main stand overlap the rooms alongside the tunnel. */
  public showGround(visible: boolean) {
    if (this.ground) this.ground.group.visible = visible;
  }

  /**
   * Occlusion-cull heavy stadium bowl parts that are mathematically hidden behind the 3 m concrete tunnel walls.
   * Looking down the tunnel (z < 18) only the pitch and far stand fall inside the tunnel mouth's sightline;
   * side stands, corners, pylons and goals appear smoothly before the coach reaches the mouth (z = 26).
   */
  public setCoachZ(z: number) {
    this.coachZ = z;
    this.applyGroundOcclusion();
  }

  private applyGroundOcclusion() {
    if (!this.ground) return;
    const z = this.coachZ;
    const nearMouth = z >= 18.0;
    const pastMouth = z >= 27.2;
    const st = this.ground.stadium.group;
    const near = st.getObjectByName('stand_near');
    const left = st.getObjectByName('stand_left');
    const right = st.getObjectByName('stand_right');
    const corners = st.getObjectByName('stadium_corners');
    const pylons = st.getObjectByName('stadium_pylons');
    if (near) near.visible = pastMouth;
    if (left) left.visible = nearMouth;
    if (right) right.visible = nearMouth;
    // Each stand's seats are their own mesh (stadium.ts buildSeats): hidden with the stand.
    const seats = (k: string) => st.getObjectByName(`Seats_${k}`);
    const sn = seats('near');
    const sl = seats('left');
    const sr = seats('right');
    if (sn) sn.visible = pastMouth;
    if (sl) sl.visible = nearMouth;
    if (sr) sr.visible = nearMouth;
    if (corners) corners.visible = nearMouth;
    if (pylons) pylons.visible = nearMouth;
    this.ground.goals.group.visible = nearMouth;
  }

  public override applyState(gs: GameState) {
    const club = gs.clubs[gs.userClubId];
    if (club?.founded) this.founded = club.founded;
    // The next opponent (the matchday crowd's away end).
    const next = gs.fixtures
      .filter((f) => !f.result && (f.homeId === gs.userClubId || f.awayId === gs.userClubId))
      .sort((a, b) => a.matchday - b.matchday)[0];
    const oppId = next ? (next.homeId === gs.userClubId ? next.awayId : next.homeId) : null;
    const opp = oppId ? (gs.clubs[oppId] ?? null) : null;
    // An away day: the ground round the tunnel is theirs (stands, colours, crowd), his side lines up as the visitors.
    const awayDay = !!next && next.awayId === gs.userClubId && gs.clubDay === 'matchday';
    const changed =
      (club && club.id !== this.club?.id) ||
      (this.ground?.full && (opp?.id !== this.opponent?.id || awayDay !== this.awayDay));
    if (club) this.club = club;
    this.opponent = opp;
    this.awayDay = awayDay;
    // The teams are in their dressing rooms until the talk is given; only then do they line up in the tunnel.
    this.talkDone = gs.teamTalkMd === gs.matchday;
    // Who lines up: each side's first eleven by squad number, fit men first (the line-up shows six of them).
    const side = (id: string | null) =>
      id
        ? Object.values(gs.players)
            .filter((p) => p.clubId === id && !p.injury)
            .sort((a, b) => (a.squadNumber ?? 99) - (b.squadNumber ?? 99))
            .slice(0, 11)
        : [];
    this.squads = awayDay
      ? { home: side(oppId), away: side(gs.userClubId) }
      : { home: side(gs.userClubId), away: side(oppId) };
    this.paintCover();
    this.drawPlate();
    if (changed && this.model) this.buildGround();
  }

  protected override onLoaded() {
    // Daylight over the open ground (the tunnel itself is roofed: its cage lights carry it).
    this.sun = new THREE.DirectionalLight('#ffe2c0', 2.5);
    this.sun.userData.noPresence = true;
    this.sun.position.set(PITCH_CENTRE.x - 60, 80, PITCH_CENTRE.z - 90);
    this.sun.target.position.copy(PITCH_CENTRE);
    this.group.add(this.sun, this.sun.target);
    // The pull-out cover at the mouth replaces the model's bare hoops (too low to walk under, and no fabric), and the
    // match's dugouts replace its plain ones. The model's meshes are merged by material (room_kit.merge_static), so
    // they go by material, and the old dugouts' back walls (part of the concrete) are cut out by place.
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const name = (m.material as THREE.Material).name;
      if (OLD_PARTS.test(name)) m.visible = false;
      else if (name === 'Concrete') cutOut(m, OLD_DUGOUT_BACKS);
    });
    this.cover = new TunnelCover();
    this.group.add(this.cover.group);
    this.paintCover();
    this.buildGround();
    this.drawPlate();
  }

  protected override async loadExtras() {
    // Live rigged Tunnel Steward posted outside the tunnel mouth on the pitch apron (clear of the 3 m walkway).
    const stewardGltf = await loadModelAsset('models/pitchside/steward.glb');
    if (!stewardGltf || !this.model) return;
    const root = cloneModelScene(stewardGltf);
    root.name = 'live_tunnel_steward';
    root.position.set(13.15, -0.6, 27.15);
    root.rotation.y = -Math.PI * 0.35;
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.castShadow = true;
      m.receiveShadow = true;
    });
    root.add(createContactShadow(0.46, 0.46, 0.44, 0.018));
    const clip = pickNativeClip(stewardGltf.animations, ['Watch', 'Stand', 'Idle']);
    if (clip) {
      const mixer = new THREE.AnimationMixer(root);
      const act = mixer.clipAction(clip);
      act.play();
      this.stewardMixer = mixer;
    }
    this.group.add(root);
  }

  /** The pitch's texture and the world rectangle it covers (x0, z0, x1, z1): the grass blades take its colours. */
  public groundMap(): { map: THREE.Texture; rect: THREE.Vector4 } | null {
    const m = this.ground?.pitch.mesh;
    const map = (m?.material as THREE.MeshStandardMaterial | undefined)?.map;
    if (!m || !map) return null;
    const g = (m.geometry as THREE.PlaneGeometry).parameters;
    const c = PITCH_CENTRE;
    return {
      map,
      rect: new THREE.Vector4(
        c.x - g.width / 2,
        c.z - g.height / 2,
        c.x + g.width / 2,
        c.z + g.height / 2,
      ),
    };
  }

  /**
   * The match ground round the main stand: the same stands, roofs, floodlight pylons, boards, pitch and goals the match
   * is played in (src/render3d), so walking out of the tunnel shows the ground you play in. The tunnel comes out
   * through the main stand's front; seats are empty except on matchday.
   */
  private buildGround() {
    const own = this.club;
    if (!own) return;
    const full = this.beat === 'matchday';
    // Whose ground: theirs on an away matchday (the empty ground on other days is always his own).
    const away = full && this.awayDay && !!this.opponent;
    const club = away ? this.opponent! : own;
    const visitors = away ? own : this.opponent;
    const rebuild = !!this.ground;
    if (this.ground) {
      this.group.remove(this.ground.group);
      this.ground.stadium.dispose();
      this.ground.pitch.dispose();
      this.ground.goals.dispose();
      this.ground.crowd?.dispose();
      this.ground.dugouts.dispose();
      this.lineup?.dispose();
      this.lineup = null;
      this.floods.forEach((f) => this.group.remove(f, f.target));
      this.floods = [];
    }
    const group = new THREE.Group();
    group.name = 'MatchGround';
    group.position.copy(PITCH_CENTRE);
    // The near (main) stand runs over the tunnel: its low rows are cut away where the tunnel's brick face stands
    // (tools/blender/build_tunnel.py: the face spans x 10.5 +- 14.5 at z 26.15, 5 m high from the pitch).
    const stadium = createStadium(club, 'Low', undefined, {
      occupancy: full ? 0.86 : 0,
      // The tunnel (3 m wide, tools/blender/build_tunnel.py) runs back under the stand to the corridor: its back
      // wall is left open there. Stand-local heights: the ground sits 0.6 m below the corridor floor.
      notch: { stand: 'near', halfWidth: 14.5, height: 5.0, front: -3.3, passage: { halfWidth: 1.75, height: 3.6 } },
    });
    const pitch = createPitch('dry', 'Low');
    pitch.mesh.receiveShadow = true;
    const goals = createGoals();
    // The match's dugouts and technical areas (the model's own plain dugouts are hidden on load).
    const dugouts = createDugouts(club, visitors, 'Low', -36.75);
    group.add(stadium.group, pitch.mesh, goals.group, dugouts.group);
    // Matchday: the crowd is in (the match's own supporters, the away end in the visitors' colours). Built every
    // day and hidden when the ground is empty, so the warm-up builds its shader (no freeze when matchday comes).
    const crowd: CrowdBundle = createCrowd(club, visitors ?? club, 'Low', {
      notch: { stand: 'near', halfWidth: 14.5, height: 5.0 },
    });
    crowd.group.visible = full;
    group.add(crowd.group);
    this.group.add(group);
    this.ground = { group, stadium, pitch, goals, crowd, dugouts, full };
    if (full) {
      this.lineup = createTunnelLineup(club, visitors, this.squads, (x, z) => this.floorAt(x, z));
      this.group.add(this.lineup.group);
    }
    this.groundVersion++;
    this.applyGroundOcclusion();
    // Floodlights: a spot from each pylon head onto the centre spot (on at night).
    for (const head of stadium.floodlightPositions) {
      const s = new THREE.SpotLight('#fff6e8', 0, 260, Math.PI / 6, 0.5, 2);
      s.userData.noPresence = true;
      s.position.copy(head).add(PITCH_CENTRE);
      s.target.position.copy(PITCH_CENTRE);
      this.group.add(s, s.target);
      this.floods.push(s);
    }
    // A rebuild after load: the new floodlights become pool fixtures like the rest (never drawn themselves, so the
    // shader set doesn't change: lightPool.ts).
    if (rebuild && this.group.userData.fixtures) LightPool.adopt(this.group);
    if (this.beat) this.applyBeat(this.beat, true);
  }

  public override update(dt: number, beat: TimeOfDayBeat) {
    super.update(dt, beat);
    this.stewardMixer?.update(dt);
    this.ground?.crowd?.update(dt);
    if (this.lineup) this.lineup.group.visible = this.talkDone;
    if (this.lineup?.group.visible) {
      const c = this.coachPos ? this.lineup.group.worldToLocal(this.coachLocal.copy(this.coachPos)) : null;
      this.lineup.update(dt, c);
    }
  }

  /** The tunnel floor's height at (x, z): it slopes down 0.6 m to the pitch. */
  private floorAt(x: number, z: number): number {
    const ray = new THREE.Raycaster(new THREE.Vector3(x, 1.2, z), new THREE.Vector3(0, -1, 0), 0, 3);
    const hits = this.model ? ray.intersectObject(this.model, true).filter((h) => (h.object as THREE.Mesh).visible) : [];
    return hits[0]?.point.y ?? -0.6 * THREE.MathUtils.clamp((z - 1.5) / 24.5, 0, 1);
  }

  protected override applyBeat(beat: TimeOfDayBeat, force = false) {
    super.applyBeat(beat, force);
    const night = beat === 'friday_evening' || beat === 'matchday';
    this.floods.forEach((s) => (s.intensity = night ? 26000 : 0));
    // Matchday fills the seats; any other day they're empty.
    if (this.ground && this.ground.full !== (beat === 'matchday')) {
      this.buildGround();
      return;
    }
    if (this.sun) {
      const dn = BEAT_LIGHT[beat];
      this.sun.intensity = dn === 'night' ? 0.25 : beat === 'wednesday_afternoon' ? 2.8 : 2.0;
      this.sun.color.set(
        dn === 'night' ? '#8fa6d8' : beat === 'wednesday_afternoon' ? '#ffd7a8' : '#f2f4ff',
      );
    }
  }

  private paintCover() {
    if (this.cover && this.club) this.cover.setColours(this.club.colors.primary, this.club.colors.secondary);
  }

  /** The touch plate carries the club's founding year, engraved. */
  private drawPlate() {
    const mesh = this.byName.get('live_plate') as THREE.Mesh | undefined;
    if (!mesh?.isMesh || typeof document === 'undefined') return;
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 320;
    const ctx = c.getContext('2d')!;
    const g = ctx.createLinearGradient(0, 0, 512, 320);
    g.addColorStop(0, '#c9a25a');
    g.addColorStop(0.5, '#f0d49a');
    g.addColorStop(1, '#a8823e');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 320);
    ctx.fillStyle = 'rgba(60,40,10,0.75)';
    ctx.font = "700 150px 'Barlow Condensed', serif";
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(this.founded), 256, 170);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.flipY = false;
    mesh.material = new THREE.MeshStandardMaterial({
      map: tex,
      metalness: 0.9,
      roughness: 0.25,
      side: THREE.DoubleSide,
    });
  }
}
