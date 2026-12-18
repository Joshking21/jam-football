// The title menu (ui/screens/TitleScreen.tsx) and the 3D club behind it (ClubSpacesCanvas in title mode) meet here.
// The menu loads with the first frame; the club and three.js come later in their own chunk, so this file imports
// neither: the canvas registers itself, the menu asks.

import { splashDone } from '../ui/splash';

export interface TitleScene {
  /** The camera glides up to the front doors; resolves on arrival. */
  flyIn(): Promise<void>;
  /** The scene is out of the title: the coach inside the doors (Continue). */
  enter(): void;
}

let scene: TitleScene | null = null;
const readyListeners = new Set<(ready: boolean) => void>();
let ready = false;

export function setTitleScene(s: TitleScene | null) {
  scene = s;
  if (!s) setTitleReady(false);
}

/** The grounds are in and drawn: the menu fades the scene in. */
export function setTitleReady(r: boolean) {
  if (r === ready) return;
  ready = r;
  if (r) splashDone();
  readyListeners.forEach((l) => l(r));
}

export function onTitleReady(l: (ready: boolean) => void): () => void {
  readyListeners.add(l);
  l(ready);
  return () => readyListeners.delete(l);
}

/** Fly in, if the scene is up and showing; otherwise there's nothing to fly through. */
export async function titleFlyIn(): Promise<void> {
  if (scene && ready) await scene.flyIn();
}

export function titleEnter() {
  scene?.enter();
}

/** A black veil over everything, for the cut at the doors (CSS transition on .title-veil). */
export function setVeil(on: boolean) {
  if (typeof document === 'undefined') return;
  let el = document.querySelector<HTMLDivElement>('.title-veil');
  if (!el) {
    el = document.createElement('div');
    el.className = 'title-veil';
    document.body.appendChild(el);
  }
  el.classList.toggle('is-on', on);
}

// Dev captures inspect the link (tools/dev/capture.mjs).
if (typeof window !== 'undefined' && (import.meta as { env?: { DEV?: boolean } }).env?.DEV) {
  (window as unknown as { __titleLink?: unknown }).__titleLink = {
    get ready() {
      return ready;
    },
    get listeners() {
      return readyListeners.size;
    },
    get scene() {
      return !!scene;
    },
  };
}
