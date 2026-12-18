// The award winner in person beside his plaque on the office TV (AwardCeremony): the coach in his suit and club tie,
// or the player on his own Meshy body in his kit. He walks up toward the screen from the back of the frame, stops,
// faces you and settles: the coach with his hands together in front of him, the player with a short clap before he
// stands easy. Its own small renderer while the card is up; a fresh canvas each mount, freed when it closes, and no
// figure at all (never a broken screen) if the browser won't give another WebGL context.
import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import type { Club, Player } from '../../core/types';
import { loadModelAsset, cloneModelScene } from '../../render3d/modelLoader';
import { dressPlayer, loadSquadBodies } from '../../club3d/squadBodies';
import { applyClubTie } from '../../club3d/people';
import { resolveMatchKits } from '../../core/match/kits';

const START_Z = -3.4; // the back of the frame
const WALK_SPEED = 1.35; // m/s, a composed walk up

export const AwardFigure: React.FC<{
  who: { kind: 'manager' } | { kind: 'player'; player: Player };
  club: Club;
  /** Seconds before he sets off (the second figure follows the first). */
  delay?: number;
  width?: number;
  height?: number;
}> = ({ who, club, delay = 0.3, width = 165, height = 285 }) => {
  const ref = useRef<HTMLDivElement>(null);
  const playerId = who.kind === 'player' ? who.player.id : null;

  useEffect(() => {
    const host = ref.current;
    if (!host) return;
    let disposed = false;
    const canvas = document.createElement('canvas');
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    canvas.style.display = 'block';
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
    } catch {
      return;
    }
    host.appendChild(canvas);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(width, height, false);
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;

    // Studio light: a warm key from the front left, a cool rim behind, soft fill from the sky.
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x3a3028, 1.1));
    const key = new THREE.DirectionalLight(0xfff1dc, 2.4);
    key.position.set(-2, 3, 4);
    const rim = new THREE.DirectionalLight(0xbfd4ff, 1.6);
    rim.position.set(2.5, 2.5, -3);
    scene.add(key, rim);
    const camera = new THREE.PerspectiveCamera(26, width / height, 0.1, 40);
    camera.position.set(0, 1.0, 4.5);
    camera.lookAt(0, 0.93, 0);

    // A soft shadow under his feet, so he stands on something.
    const shadowTex = (() => {
      const c = document.createElement('canvas');
      c.width = c.height = 64;
      const g = c.getContext('2d')!;
      const grad = g.createRadialGradient(32, 32, 2, 32, 32, 32);
      grad.addColorStop(0, 'rgba(0,0,0,0.55)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, 64, 64);
      return new THREE.CanvasTexture(c);
    })();
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(0.9, 0.9),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }),
    );
    shadow.rotation.x = -Math.PI / 2;
    scene.add(shadow);

    const man = new THREE.Group();
    man.position.z = START_Z;
    scene.add(man);
    let mixer: THREE.AnimationMixer | null = null;
    const actions = new Map<string, THREE.AnimationAction>();
    let current: THREE.AnimationAction | null = null;
    const play = (name: string, fade = 0.35, once = false) => {
      const next = actions.get(name) ?? actions.get('Idle');
      if (!next || next === current) return;
      next.reset().setEffectiveWeight(1);
      next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
      next.clampWhenFinished = once;
      next.play();
      if (current) current.crossFadeTo(next, fade, false);
      current = next;
    };
    let ready = false;
    let settle: string = 'Idle';

    void (async () => {
      if (who.kind === 'manager') {
        const gltf = await loadModelAsset('models/coach.glb');
        if (!gltf || disposed) return;
        const root = cloneModelScene(gltf);
        applyClubTie(root, new THREE.Color(club.colors.primary));
        man.add(root);
        mixer = new THREE.AnimationMixer(root);
        for (const c of gltf.animations) actions.set(c.name, mixer.clipAction(c));
        settle = 'RubHands';
      } else {
        const lib = await loadSquadBodies();
        if (!lib || disposed) return;
        const p = who.player;
        const isGK = p.positions[0]?.pos === 'GK';
        const kits = resolveMatchKits(club, club);
        const dressed = dressPlayer(lib, p, isGK ? kits.homeGk : kits.homeOutfield, isGK);
        man.add(dressed.group);
        mixer = dressed.mixer;
        dressed.actions.forEach((a, n) => actions.set(n, a));
        settle = actions.has('Clap') ? 'Clap' : 'Idle';
      }
      man.traverse((o) => {
        o.frustumCulled = false;
      });
      play('Idle', 0);
      ready = true;
    })();

    const clock = new THREE.Clock();
    let t = 0;
    let phase: 'wait' | 'walk' | 'turn' | 'pose' = 'wait';
    let poseT = 0;
    let raf = 0;
    const tick = () => {
      if (disposed) return;
      const dt = Math.min(0.05, clock.getDelta());
      if (ready) {
        t += dt;
        if (phase === 'wait' && t >= delay) {
          phase = 'walk';
          play('Walk', 0.3);
        } else if (phase === 'walk') {
          man.position.z = Math.min(0, man.position.z + WALK_SPEED * dt);
          if (man.position.z >= 0) {
            phase = 'pose';
            play('Idle', 0.35);
            poseT = 0;
          }
        } else if (phase === 'pose') {
          poseT += dt;
          // A beat to stop, then his pose: the coach clasps his hands in front, the player claps then stands easy.
          if (poseT > 0.45 && current === actions.get('Idle')) {
            if (settle === 'Clap') {
              play('Clap', 0.3, true);
              window.setTimeout(() => !disposed && play('Idle', 0.5), 2600);
              settle = 'done';
            } else if (settle === 'RubHands') {
              play('RubHands', 0.4);
              settle = 'done';
            }
          }
        }
        shadow.position.z = man.position.z;
        mixer?.update(dt);
      }
      renderer.render(scene, camera);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      mixer?.stopAllAction();
      // Only what was made here: the bodies' geometry and textures are shared with the rest of the game.
      shadow.geometry.dispose();
      (shadow.material as THREE.Material).dispose();
      shadowTex.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    };
    // The figure depends on who it is, not on re-renders of the card.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [who.kind, playerId, club.id, width, height]);

  return <div ref={ref} style={{ width, height }} aria-hidden />;
};
