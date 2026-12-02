import {MusicTrack} from './utils/helper';

export const THEME = {
  primary: '#f59e0b',
  secondary: '#06b6d4',
  crimson: '#e11d48',
  azure: '#2563eb',
  emerald: '#10b981',
  gold: '#fbbf24',
  darkPanel: '#0b1120',
  fontFamily: "'Outfit', 'Nunito', sans-serif",
  displayFont: "'Bangers', 'Outfit', sans-serif",
};

/** Game configuration schema. */
export const CONFIG = {
  // --- Game ---
  title: {
    value: 'Aether Seas',
    type: 'string',
    label: 'Game Title',
    group: 'GAME',
  },
  baseCanvasWidth: {
    value: 1280,
    type: 'number',
    label: 'Base Canvas Width',
    group: 'GAME',
  },
  baseCanvasHeight: {
    value: 720,
    type: 'number',
    label: 'Base Canvas Height',
    group: 'GAME',
  },

  // --- Camera ---
  fov: {
    value: 62,
    type: 'number',
    label: 'Field of View',
    group: 'Camera',
    min: 40,
    max: 100,
    step: 2,
  },
  cameraX: {
    value: 0,
    type: 'number',
    label: 'Camera X Offset',
    group: 'Camera',
  },
  cameraY: {
    value: 6,
    type: 'number',
    label: 'Camera Y Offset',
    group: 'Camera',
  },
  cameraZ: {
    value: 11,
    type: 'number',
    label: 'Camera Z Distance',
    group: 'Camera',
  },

  // --- Visuals & Theme ---
  backgroundColor: {
    value: '#7dd3fc',
    type: 'color',
    label: 'Background Color',
    group: 'Visuals',
  },
  primaryColor: {
    value: '#f59e0b',
    type: 'color',
    label: 'Primary Color',
    group: 'THEME',
  },
  fontFamily: {
    value: "'Outfit', sans-serif",
    type: 'string',
    label: 'Font Family',
    group: 'THEME',
  },
  ambientColor: {
    value: '#bae6fd',
    type: 'color',
    label: 'Ambient Light Color',
    group: 'Visuals',
  },
  ambientIntensity: {
    value: 1.6,
    type: 'number',
    label: 'Ambient Intensity',
    group: 'Visuals',
    min: 1.5,
    max: 5,
    step: 0.1,
  },
  sunColor: {
    value: '#fffbeb',
    type: 'color',
    label: 'Sun Color',
    group: 'Visuals',
  },
  sunIntensity: {
    value: 3.4,
    type: 'number',
    label: 'Sun Intensity',
    group: 'Visuals',
    min: 3.0,
    max: 10,
    step: 0.1,
  },
  hemiSkyColor: {
    value: '#6ec6ff',
    type: 'color',
    label: 'Hemisphere Sky Color',
    group: 'Visuals',
  },
  hemiGroundColor: {
    value: '#155e75',
    type: 'color',
    label: 'Hemisphere Ground Color',
    group: 'Visuals',
  },
  hemiIntensity: {
    value: 0.75,
    type: 'number',
    label: 'Hemisphere Intensity',
    group: 'Visuals',
    min: 0.2,
    max: 2,
    step: 0.05,
  },

  // --- Physics & Rules ---
  gravity: {
    value: -26,
    type: 'number',
    label: 'Gravity',
    group: 'Physics',
    min: -45,
    max: -10,
    step: 1,
  },
  playerMoveSpeed: {
    value: 13,
    type: 'number',
    label: 'Move Speed',
    group: 'Physics',
    min: 6,
    max: 24,
    step: 1,
  },
  jumpVelocity: {
    value: 12.5,
    type: 'number',
    label: 'Jump Force',
    group: 'Physics',
    min: 8,
    max: 20,
    step: 0.5,
  },
  startingHealth: {
    value: 100,
    type: 'number',
    label: 'Base Health',
    group: 'Rules',
    min: 50,
    max: 500,
    step: 25,
  },
  startingEnergy: {
    value: 100,
    type: 'number',
    label: 'Base Energy',
    group: 'Rules',
    min: 50,
    max: 500,
    step: 25,
  },
  maxLevel: {
    value: 2550,
    type: 'number',
    label: 'Max Level',
    group: 'Rules',
    min: 100,
    max: 2550,
    step: 50,
  },
  swimDrainPerSec: {
    value: 4,
    type: 'number',
    label: 'Water Energy Drain',
    group: 'Rules',
    min: 1,
    max: 15,
    step: 1,
  },
  recallSeconds: {
    value: 1.2,
    type: 'number',
    label: 'Dock Recall Time (s)',
    group: 'Rules',
    min: 0.5,
    max: 3.0,
    step: 0.1,
  },

  // --- Controls ---
  touchDeadZone: {
    value: 0.15,
    type: 'number',
    label: 'Touch Stick Deadzone',
    group: 'CONTROLS',
  },
  touchSteerExpo: {
    value: 1.5,
    type: 'number',
    label: 'Touch Stick Curve',
    group: 'CONTROLS',
  },
  steerRate: {
    value: 12,
    type: 'number',
    label: 'Turn Response Rate',
    group: 'CONTROLS',
  },
  steerReturnRate: {
    value: 18,
    type: 'number',
    label: 'Turn Return Rate',
    group: 'CONTROLS',
  },
  stickRadiusPx: {
    value: 60,
    type: 'number',
    label: 'Stick Radius (px)',
    group: 'CONTROLS',
  },
  autoAccelerateOnTouch: {
    value: false,
    type: 'boolean',
    label: 'Auto Accelerate On Touch',
    group: 'CONTROLS',
  },
  aimAssistDegrees: {
    value: 14,
    type: 'number',
    label: 'Aim Assist Cone',
    group: 'CONTROLS',
  },

  // --- System ---
  targetFPS: {
    value: 60,
    type: 'number',
    label: 'Target FPS',
    group: 'System',
  },
  stepMs: {
    value: 1000 / 60,
    type: 'number',
    label: 'Step MS',
    group: 'System',
  },
  maxSubSteps: {
    value: 5,
    type: 'number',
    label: 'Max Sub Steps',
    group: 'System',
  },

  // --- Audio ---
  defaultMusicVolume: {
    value: 0.25,
    type: 'number',
    label: 'Default Music Volume',
    group: 'AUDIO',
    min: 0,
    max: 1,
    step: 0.05,
  },
  defaultSfxVolume: {
    value: 0.65,
    type: 'number',
    label: 'Default SFX Volume',
    group: 'AUDIO',
    min: 0,
    max: 1,
    step: 0.05,
  },
  backgroundMusicUrl: {
    value:
      'https://storage.googleapis.com/assets-gen-playground/musiclibrary/high_seas.mp3',
    type: 'string',
    label: 'Background Music URL',
    group: 'Audio',
  },
};

// Merge customized config values if present (injected by Playground)
const {playgroundConfig} = globalThis as {
  playgroundConfig?: Record<string, unknown>;
};
if (playgroundConfig) {
  for (const [key, value] of Object.entries(playgroundConfig)) {
    if (key in CONFIG) {
      Object.assign(CONFIG[key as keyof typeof CONFIG], {value});
    }
  }
}

export type ConfigKey = keyof typeof CONFIG;

export function getConfig<K extends ConfigKey>(
  key: K,
): (typeof CONFIG)[K]['value'] {
  return CONFIG[key].value;
}

export const PRESETS = {};

export const AVAILABLE_MUSIC_TRACKS: readonly MusicTrack[] = [
  {
    name: 'high_seas',
    url: 'https://storage.googleapis.com/assets-gen-playground/musiclibrary/high_seas.mp3',
    description: 'Swashbuckling ocean adventure shanty.',
  },
  {
    name: 'heroes_journey',
    url: 'https://storage.googleapis.com/assets-gen-playground/musiclibrary/heroes_journey.mp3',
    description: 'Uplifting orchestral adventure for exploration.',
  },
  {
    name: 'titan_clash',
    url: 'https://storage.googleapis.com/assets-gen-playground/musiclibrary/titan_clash.mp3',
    description: 'Epic orchestral battle theme for boss encounters.',
  },
];
