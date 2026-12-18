// Implements SPEC §14, §18, §21 3D Match Types and Options
import * as THREE from 'three';
import { Club, Player, Side } from '../core/types';

export type QualityPreset = 'Low' | 'Medium' | 'High';
export type CameraMode = 'broadcast' | 'tactical' | 'player' | 'orbit' | 'coach';
export type TimeSlot = 'night' | 'evening' | 'afternoon';
export type WeatherType = 'dry' | 'rain' | 'snow';

export interface Player3DVisual {
  id: string;
  side: Side;
  number: number;
  name: string;
  group: THREE.Group;
  torso: THREE.Mesh;
  head: THREE.Mesh;
  hair: THREE.Mesh;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  shadow: THREE.Mesh;
  nameTag?: THREE.Sprite;
  /** Number-only chip shown in the tactical view. */
  numberTag?: THREE.Sprite;
  currentSpeed: number;
  limbPhase: number;
  isKicking: boolean;
  isTackling: boolean;
  isDiving: boolean;
  /** Kit and footedness for the skinned rig (§14.12.5). */
  rigKit?: import('./playerRig').RigKit;
  footed?: 'Left' | 'Right' | 'Both';
  /** The skinned rig once player.glb has loaded; the procedural figure is hidden then. */
  rig?: import('./playerRig').PlayerRig;
  /** Recorded-move body (mocapRig.ts), in place of `rig` while the mocap test runs. */
  mocap?: import('./mocapRig').MocapRig;
}

export interface Match3DContext {
  container: HTMLElement;
  homeClub: Club;
  awayClub: Club;
  homePlayers: Player[];
  awayPlayers: Player[];
  weather: WeatherType;
  timeSlot?: TimeSlot;
  quality?: QualityPreset;
  choreographer?: any;
  /** The substitutes, seated in each dugout in their tracksuit jackets. */
  homeBench?: Player[];
  awayBench?: Player[];
  /** The user's side: his coach stands in that technical area. */
  userSide?: 'home' | 'away';
}
