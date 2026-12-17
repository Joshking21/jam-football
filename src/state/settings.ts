// Implements SPEC §20.1 and §20.5 Settings state & localStorage persistence

export interface GameSettings {
  // Audio
  master: number;
  music: number;
  crowd: number;
  commentary: number;
  effects: number;
  voice: boolean;
  // Gameplay
  speed: 'Key highlights' | 'Extended' | 'Full';
  autoContinue: boolean;
  confirmInstant: boolean;
  /** Walk between rooms, or jump straight there (was tied to Reduce Motion). */
  clubNavigation: 'walk' | 'instant';
  /** Skip a cutscene you've already seen once (the matchday bus arrival). */
  autoSkipCutscenes: boolean;
  /** The club's controls strip: fades after a minute, always on, or only the small [H] pill. */
  controlsHint: 'auto' | 'always' | 'minimal';
  // Controls & camera
  lookSensitivity: number; // 0.4–2.0
  invertY: boolean;
  /** Click locks the mouse to look (and right-drag looks), or right-drag only (the cursor stays free). */
  lookMode: 'lockAndDrag' | 'dragOnly';
  followDistance: 'close' | 'default' | 'wide';
  // Graphics
  quality: 'Auto' | 'Low' | 'Medium' | 'High';
  shadows: 'off' | 'standard' | 'high';
  fps: boolean;
  // Accessibility
  reduceMotion: boolean;
  largerText: boolean;
  colorblind: boolean;
  captionSize: 'standard' | 'large';
}

const STORAGE_KEY = 'touchline.settings';

export function getDefaultSettings(): GameSettings {
  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  return {
    master: 80,
    music: 50,
    crowd: 70,
    commentary: 85,
    effects: 70,
    voice: true,
    speed: 'Key highlights',
    autoContinue: false,
    confirmInstant: true,
    clubNavigation: prefersReducedMotion ? 'instant' : 'walk',
    autoSkipCutscenes: false,
    controlsHint: 'auto',
    lookSensitivity: 1,
    invertY: false,
    lookMode: 'lockAndDrag',
    followDistance: 'default',
    quality: 'Auto',
    shadows: 'standard',
    fps: false,
    reduceMotion: !!prefersReducedMotion,
    largerText: false,
    colorblind: false,
    captionSize: 'standard',
  };
}

export function loadSettings(): GameSettings {
  const defaults = getDefaultSettings();
  if (typeof window === 'undefined' || !window.localStorage) {
    return defaults;
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    // Older saves tied room-to-room walks to Reduce Motion: keep what they had.
    if (parsed && parsed.clubNavigation === undefined && typeof parsed.reduceMotion === 'boolean')
      parsed.clubNavigation = parsed.reduceMotion ? 'instant' : 'walk';
    return { ...defaults, ...parsed };
  } catch {
    return defaults;
  }
}

export function saveSettings(settings: GameSettings): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    applySettingsToDom(settings);
  } catch (err) {
    console.warn('Failed to save settings to localStorage', err);
  }
}

export function applySettingsToDom(settings: GameSettings): void {
  if (typeof document === 'undefined') return;

  if (settings.reduceMotion) {
    document.body.classList.add('reduce-motion');
  } else {
    document.body.classList.remove('reduce-motion');
  }

  if (settings.largerText) {
    document.body.classList.add('large-text');
  } else {
    document.body.classList.remove('large-text');
  }

  if (settings.colorblind) {
    document.body.classList.add('colorblind');
  } else {
    document.body.classList.remove('colorblind');
  }
}
