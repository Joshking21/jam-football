// One order for Esc everywhere in the club (UX brief §2B):
//   1. close an open modal  2. leave a surface (tablet, board, table)  3. release the mouse  4. open the pause menu.
// Modals and the browser's own pointer-lock release handle 1 and 3 themselves; this file only remembers that they
// did, so the scene's single Esc handler (ClubSpacesCanvas) doesn't also step back or open the pause menu.

const modalEsc = new WeakSet<Event>();
let lastUnlock = -Infinity;
let installed = false;

/** Is a modal (anything with aria-modal) on screen right now? */
export function modalOpen(): boolean {
  return typeof document !== 'undefined' && !!document.querySelector('[aria-modal="true"]');
}

/** Install once: notes, before any other listener runs, every Esc pressed while a modal is open. */
export function installEscapeTracker(): void {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape' && modalOpen()) modalEsc.add(e);
    },
    true,
  );
  document.addEventListener('pointerlockchange', () => {
    if (!document.pointerLockElement) lastUnlock = performance.now();
  });
}

/** True when this Esc was already used: by a modal, by a screen (preventDefault), or to release the mouse. */
export function escapeTaken(e: KeyboardEvent, now = performance.now()): boolean {
  return e.defaultPrevented || modalEsc.has(e) || now - lastUnlock < 250;
}

export type EscapeStep = 'modal' | 'surface' | 'pointer' | 'scene' | 'pause';

/** The step a fresh Esc takes, given what's open (pure; kept apart for the tests). */
export function escapeStep(s: {
  modal: boolean;
  focused: boolean;
  pointerLocked: boolean;
  sceneTakes: boolean;
}): EscapeStep {
  if (s.modal) return 'modal';
  if (s.focused) return 'surface';
  if (s.pointerLocked) return 'pointer';
  if (s.sceneTakes) return 'scene';
  return 'pause';
}
