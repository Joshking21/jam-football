// SPEC §14.11 People: shared rig, clip mixer with fallbacks, sitting and marks
import * as THREE from 'three';
import type { FaceMood } from './types';
import { FaceController } from './faces';
import { loadModelAsset, cloneModelScene } from '../render3d/modelLoader';
import { PersonMotion, LOCO_CLIPS } from './motion';
import { createContactShadow, pickNativeClip } from './rigUtil';

export interface PersonInstance {
  id: string;
  name: string;
  role: 'coach' | 'theo' | 'player' | 'owner' | 'reporter' | 'director';
  group: THREE.Group;
  faceController: FaceController;
  currentClip: string;
  isSitting: boolean;
  position: [number, number, number];
  facingY: number;
  mixer?: THREE.AnimationMixer;
  actions?: Map<string, THREE.AnimationAction>;
  /** The life layer over the clips (motion.ts): speed-blended walk, breathing, glances, leans. */
  motion?: PersonMotion;
  /** The placeholder sphere head that the face controller turns; gone once a model with its own face loads. */
  fallbackHead?: THREE.Object3D;
}

/** Models with a real modelled face: the placeholder head and painted face patch are removed for them. */
const HAS_OWN_FACE = new Set([
  'models/coach.glb',
  'models/pitchside/coach.glb',
  'models/pitchside/manager.glb',
  'models/pitchside/photographer.glb',
  'models/pitchside/steward.glb',
  'models/pitchside/groundsman.glb',
  'models/pitchside/ballboy.glb',
  'models/pitchside/mascot.glb',
]);

function modelPathForRole(role: PersonInstance['role']): string {
  switch (role) {
    case 'coach':
      return 'models/coach.glb';
    case 'player':
      return 'models/player.glb';
    case 'theo':
      return 'models/pitchside/coach.glb';
    case 'reporter':
      return 'models/pitchside/photographer.glb';
    case 'owner':
    case 'director':
    default:
      return 'models/pitchside/manager.glb';
  }
}

/**
 * The coach's tie is modelled in a flat key green (tools/fal/ref.py): recolour those texels to the club colour,
 * keeping the texture's shading. Applied in the shader so one texture serves every club.
 */
export function applyClubTie(root: THREE.Object3D, color: THREE.Color) {
  const uTie = { value: color };
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mat = mesh.material as THREE.MeshStandardMaterial;
    if (!mat?.isMeshStandardMaterial) return;
    const m = mat.clone();
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uTie = uTie;
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec3 uTie;')
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
          {
            vec3 c = diffuseColor.rgb;
            float g = c.g - max(c.r, c.b);
            float key = smoothstep(0.06, 0.16, g) * step(0.12, c.g);
            float shade = clamp(c.g / 0.55, 0.0, 1.4);
            diffuseColor.rgb = mix(c, uTie * shade, key);
          }`,
        );
    };
    m.customProgramCacheKey = () => 'club-tie';
    mesh.material = m;
  });
}

function clubPrimary(): THREE.Color {
  const css =
    typeof document !== 'undefined'
      ? getComputedStyle(document.documentElement).getPropertyValue('--club-primary').trim()
      : '';
  try {
    return new THREE.Color(css || '#1f3d7a');
  } catch {
    return new THREE.Color('#1f3d7a');
  }
}

export class PeopleManager {
  private people: Map<string, PersonInstance> = new Map();

  /** Creates a character instance with procedural capsule and face layer fallback */
  public createPerson(
    id: string,
    name: string,
    role: PersonInstance['role'],
    pos: [number, number, number],
    facingY = 0,
    tint = 0x3b82f6,
  ): PersonInstance {
    const group = new THREE.Group();
    group.name = `Person_${id}`;
    group.position.set(...pos);
    group.rotation.y = facingY;

    // Capsule fallback body (height 1.78, radius 0.28)
    const bodyGeo = new THREE.CapsuleGeometry(0.28, 1.22, 8, 16);
    const bodyMat = new THREE.MeshStandardMaterial({
      color: role === 'theo' ? 0x2563eb : role === 'owner' ? 0x1e293b : tint,
      roughness: 0.8,
    });
    const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
    bodyMesh.name = 'FallbackBody';
    bodyMesh.position.y = 0.89;
    bodyMesh.castShadow = true;
    group.add(bodyMesh);

    // Head (sphere)
    const headGeo = new THREE.SphereGeometry(0.14, 16, 16);
    const headMat = new THREE.MeshStandardMaterial({
      color: 0xc68b63, // skin tone
      roughness: 0.6,
    });
    const headMesh = new THREE.Mesh(headGeo, headMat);
    headMesh.name = 'Head';
    headMesh.position.set(0, 1.62, 0);
    headMesh.castShadow = true;
    group.add(headMesh);

    // Face patch parented to Head
    const faceController = new FaceController();
    const faceMesh = faceController.createFaceMesh();
    faceMesh.position.set(0, 0, 0.141);
    headMesh.add(faceMesh);

    // Soft floor contact shadow keeps every person grounded even when shadow maps are off on Low.
    group.add(createContactShadow(0.46, 0.46, 0.44, 0.015));

    const instance: PersonInstance = {
      id,
      name,
      role,
      group,
      faceController,
      currentClip: 'Idle',
      isSitting: false,
      position: [...pos],
      facingY,
      fallbackHead: headMesh,
    };

    this.people.set(id, instance);

    // Asynchronously upgrade to GLTF rigged mesh if available
    this.tryUpgradeToGlb(instance);

    return instance;
  }

  private async tryUpgradeToGlb(instance: PersonInstance) {
    const modelPath = modelPathForRole(instance.role);

    try {
      let gltf = await loadModelAsset(modelPath);
      let usedPath = modelPath;
      if (!gltf && modelPath !== 'models/coach.glb') {
        gltf = await loadModelAsset('models/coach.glb');
        usedPath = 'models/coach.glb';
      }
      if (!gltf) return;

      const model = cloneModelScene(gltf);
      model.name = 'SkinnedMesh';
      model.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          child.castShadow = true;
          child.receiveShadow = true;
        }
      });

      // Remove fallback capsule body
      const fallback = instance.group.getObjectByName('FallbackBody');
      if (fallback) instance.group.remove(fallback);
      // A model with its own face replaces the placeholder head and painted face patch.
      if (HAS_OWN_FACE.has(usedPath) && instance.fallbackHead) {
        instance.group.remove(instance.fallbackHead);
        instance.fallbackHead = undefined;
      }
      if (usedPath === 'models/coach.glb') applyClubTie(model, clubPrimary());

      instance.group.add(model);

      // Setup AnimationMixer
      if (gltf.animations && gltf.animations.length > 0) {
        const mixer = new THREE.AnimationMixer(model);
        const actions = new Map<string, THREE.AnimationAction>();

        for (const clip of gltf.animations) {
          const action = mixer.clipAction(clip);
          // 0.95 - 1.05 random playback rate (§14.11.1)
          action.timeScale = 0.95 + Math.random() * 0.1;
          actions.set(clip.name, action);
        }

        instance.mixer = mixer;
        instance.actions = actions;

        if (actions.has('Idle') && actions.has('Walk')) {
          instance.motion = new PersonMotion(instance.group, model, actions, gltf.animations);
          // Created mid-scene in a one-off pose (seated): hand over to it.
          if (!LOCO_CLIPS.has(instance.currentClip))
            this.playClip(instance.id, instance.currentClip);
        } else {
          const fallbackClip = pickNativeClip(gltf.animations);
          const initialAction =
            actions.get(instance.currentClip) ||
            actions.get('Idle') ||
            (fallbackClip ? actions.get(fallbackClip.name) : undefined);
          if (initialAction) initialAction.play();
        }
      }
    } catch (e) {
      console.warn(`Could not load GLB model for ${instance.id}:`, e);
    }
  }

  public getPerson(id: string): PersonInstance | undefined {
    return this.people.get(id);
  }

  public getAll(): PersonInstance[] {
    return Array.from(this.people.values());
  }

  public setMood(id: string, mood: FaceMood) {
    const p = this.people.get(id);
    if (p) p.faceController.setMood(mood);
  }

  public playClip(id: string, clipName: string) {
    const p = this.people.get(id);
    if (!p) return;
    p.currentClip = clipName;
    const oneOff = clipName === 'Sit' || clipName === 'SitDown' || clipName === 'StandUp';

    if (p.motion) {
      p.motion.seated = oneOff;
      // Idle/Walk/Run are blended by how fast he really moves (motion.ts); asking for one just hands back to it.
      if (LOCO_CLIPS.has(clipName)) p.motion.enterLoco(clipName === 'Idle' ? 0.3 : 0.2);
      else p.motion.leaveLoco();
    }

    if (p.actions && p.mixer && !(p.motion && LOCO_CLIPS.has(clipName))) {
      const targetAction = p.actions.get(clipName) || p.actions.get('Idle');
      if (targetAction) {
        // Transitions (SitDown, StandUp) play once and hold their last pose; the rest loop.
        const once = clipName === 'SitDown' || clipName === 'StandUp';
        targetAction.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity);
        targetAction.clampWhenFinished = once;
        // The scene moves him in step with the transitions (sit.ts), so they run at their true speed.
        if (once) targetAction.timeScale = 0; // ClubScene samples the exact pose for each hip offset.
        // Crossfade over 0.25s (§14.11.1)
        targetAction.reset().fadeIn(0.25).play();
        // Fade out everything else that still shows, including a finished SitDown/StandUp held on its last frame
        // (isRunning() is false for those, and left on they averaged their pose into every clip after them).
        for (const [name, act] of p.actions.entries()) {
          if (name !== clipName && act.enabled && act.getEffectiveWeight() > 0) {
            act.fadeOut(0.25);
          }
        }
      }
    }

    // His height is the scene's to set (ClubScene's sit motion lowers and raises him in step with these clips);
    // setting it here from where he first stood made him pop up the moment StandUp began.
    p.isSitting = clipName === 'Sit';
  }

  public update(dt: number, speakerId: string | null, analyser: AnalyserNode | null) {
    let speakerPos: [number, number, number] | null = null;
    if (speakerId) {
      const sp = this.people.get(speakerId);
      if (sp) speakerPos = sp.position;
    }

    for (const [id, person] of this.people.entries()) {
      const isSpeaking = id === speakerId;
      person.faceController.update(dt, isSpeaking, analyser, speakerPos, person.position);

      if (person.mixer) {
        if (person.motion) {
          person.motion.update(dt);
          person.motion.beforeMixer();
        }
        person.mixer.update(dt);
        person.motion?.afterMixer(dt);
      }

      // Only the placeholder head: a rig's Head bone has its own rest rotation and animation.
      const head = person.fallbackHead;
      if (head) {
        head.rotation.copy(person.faceController.getHeadRotation());
      }
    }
  }

  /** Turn his head to a world point (a thing he can use), or let him look about (null). */
  public setLookAt(id: string, at: THREE.Vector3 | null) {
    const p = this.people.get(id);
    if (p?.motion) p.motion.lookAt = at;
  }

  public clear() {
    this.people.clear();
  }
}
